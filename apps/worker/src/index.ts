import { Hono } from 'hono';
import { admin } from './admin.ts';
import { auth,configuredProviders,loadViewer,me,mutationGuard } from './auth.ts';
import { characters,publicCard } from './characters.ts';
import { fail,HttpError,id,isFixture,isLocalNode,jsonify,one,run,type Binding,type Env } from './base.ts';
import { inferenceReady,privateReady } from './inference.ts';
import { jobRoutes,processJob,scheduled } from './jobs.ts';
import { messages } from './messages.ts';
import { imageGenerationReady,mediaRoutes,webMediaReady } from './media.ts';
import { social } from './social.ts';

export const api=new Hono<Binding>({strict:false});
api.use('*',async(c,next)=>{
  const rid=id();c.set('requestId',rid);
  c.header('X-Request-ID',rid);
  c.header('X-Content-Type-Options','nosniff');
  c.header('X-Frame-Options','DENY');
  c.header('Referrer-Policy','no-referrer');
  c.header('Cache-Control','private, no-store');
  if(!c.req.path.startsWith('/api/')){await next();return;}
  c.set('viewer',await loadViewer(c));
  if(!['GET','HEAD','OPTIONS'].includes(c.req.method)&&c.req.path.startsWith('/api/v1/'))mutationGuard(c);
  await next();
});
api.onError((error,c)=>{
  if(error instanceof HttpError){
    if(error.retryAfter)c.header('Retry-After',String(error.retryAfter));
    return c.json({error:{code:error.code,message:error.message,...(error.retryAfter?{retryAfter:error.retryAfter}:{})},requestId:c.get('requestId')},error.status as 400);
  }
  const message=String(error);
  if(/UNIQUE constraint failed/i.test(message))return c.json({error:{code:'conflict',message:'This action conflicts with a recent change.'},requestId:c.get('requestId')},409);
  if(/NOT NULL constraint failed: (?:posts.author|messages.sequence)/i.test(message))return c.json({error:{code:'changed',message:'The target changed before the action could be completed.'},requestId:c.get('requestId')},409);
  console.error(JSON.stringify({requestId:c.get('requestId'),method:c.req.method,code:'storage_unavailable'}));
  return c.json({error:{code:'storage_unavailable',message:'Data is temporarily unavailable. Try again shortly.'},requestId:c.get('requestId')},503);
});
api.route('/api/auth',auth);
const v1=new Hono<Binding>({strict:false});
v1.get('/status',async c=>{
  const env=c.env,db=env.DB,fixture=isFixture(env);
  const [tick,live,paused]=await Promise.all([
    one(db,"SELECT finished_at FROM ticks WHERE status='complete' ORDER BY finished_at DESC LIMIT 1"),
    one(db,"SELECT model,created_at FROM inference_runs WHERE status='succeeded' AND model<>'sideworld-fixture' AND role<>'dm_writer' ORDER BY created_at DESC LIMIT 1"),
    one(db,"SELECT value FROM app_config WHERE key='pause_ai'")
  ]);
  return jsonify(c,{mode:fixture?'fixture':env.READ_ONLY==='true'?'read_only':isLocalNode(env)?'local_live':'public',providers:configuredProviders(env),
    ai:paused?.value==='1'?'paused':inferenceReady(env,fixture)?fixture?'fixture':'available':'unavailable',
    privateAI:inferenceReady(env,fixture)&&privateReady(env,fixture)&&paused?.value!=='1',simulation:env.SIM_ENABLED==='true',
    imageGeneration:imageGenerationReady(env),webMedia:webMediaReady(env),
    lastTick:tick?.finished_at??null,live:live?{model:live.model,at:live.created_at}:null,version:'0.2.0'});
});
v1.get('/actors/:id/card',publicCard);
v1.route('/me',me);
v1.route('/characters',characters);
v1.route('/conversations',messages);
v1.route('/media',mediaRoutes);
v1.route('/admin',admin);
v1.route('/jobs',jobRoutes);
v1.route('/',social);
api.route('/api/v1',v1);
api.on(['GET','POST'],'/api/fixture/schedule',async c=>{
  const env=c.env;
  if(!isFixture(env)||!env.LOCAL_AUTH_TOKEN||c.req.method!=='POST'||c.req.header('X-Sideworld-Test')!==env.LOCAL_AUTH_TOKEN)
    return fail(404,'not_found','This route is unavailable.');
  await scheduled(env);
  return jsonify(c,{tick:true});
});
api.notFound(c=>c.json({error:{code:'not_found',message:'This route is unavailable.'},requestId:c.get('requestId')},404));
export default {
  fetch(req:Request,env:Env){
    const path=new URL(req.url).pathname;
    if(path!=='/api'&&!path.startsWith('/api/')&&env.ASSETS)return env.ASSETS.fetch(req);
    return api.fetch(req,env);
  },
  async scheduled(controller:{scheduledTime:number},env:Env){
    await scheduled(env,controller.scheduledTime);
  },
  async queue(batch:{messages:{body:{id:string};ack:()=>void;retry:()=>void}[]},env:Env){
    for(const message of batch.messages){
      if(!/^[a-f0-9-]{36}$/.test(message.body?.id??'')){message.ack();continue;}
      try{await processJob(env,message.body.id);message.ack();}
      catch{message.retry();}
    }
  }
};

