import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import { accessSync,createReadStream,existsSync,mkdirSync,readFileSync,statSync,writeFileSync } from 'node:fs';
import { extname,isAbsolute,relative,resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
import worker from '../apps/worker/src/index.ts';
import { openDB,migrate,seed } from './sqlite.mjs';
import { scheduled } from '../apps/worker/src/jobs.ts';

const envFile=new URL('../.env.local',import.meta.url);
if(existsSync(envFile))process.loadEnvFile(envFile);
const command=process.argv[2];
const data=process.env.SIDEWORLD_DATA_DIR||resolve('.sideworld');
mkdirSync(data,{recursive:true});
const {DB,sqlite}=openDB(resolve(data,'development.sqlite'));
const migrations=migrate(sqlite);
if(command==='migrate'){console.log('Local schema ready ('+migrations.length+' migrations).');sqlite.close();process.exit();}
if(command==='seed'){seed(sqlite);console.log('Local authored fixtures seeded.');sqlite.close();process.exit();}
if(!existsSync('dist/index.html'))throw Error('Build the app first with pnpm build.');
seed(sqlite);
const port=Number(process.env.PORT??8787), host='127.0.0.1';
const tokenPath=resolve(data,'local-auth-token');
if(!existsSync(tokenPath))writeFileSync(tokenPath,randomBytes(24).toString('hex'),{mode:0o600,flag:'wx'});
const live=process.env.SIDEWORLD_LOCAL_LIVE==='true';
const flags=Object.fromEntries(Object.entries(process.env).filter(([k])=>k.startsWith('SIDEWORLD_FLAG_')).map(([k,v])=>[k.slice(15),v]));
const env={DB,AI_ENABLED:'true',SIM_ENABLED:'true',WEB_MEDIA_ENABLED:live?'true':'false',...flags,
  APP_ORIGIN:'http://'+host+':'+port,LOCAL_NODE_RUNTIME:true,LOCAL_AUTH_TOKEN:readFileSync(tokenPath,'utf8').trim(),
  DEPLOYMENT_MODE:live?'guarded_demo':'local',FIXTURE_MODE:live?'false':'true'};
if(live){
  env.UNOROUTER_API_KEY=process.env.UNOROUTER_API_KEY;
  env.GIPHY_API_KEY=process.env.GIPHY_API_KEY;
  env.AI_MODEL_ALLOWLIST??='nemotron-3-ultra-550b-a55b:free,gemini-3-flash:free,gemma-4-26b:free,nemotron-sea-lion-v4.8-120b-a12b:free';
  env.PAID_AI_MODEL_ALLOWLIST??='glm-5.3-flash,deepseek-v4.1-flash-1017';
  // Use the same combined action envelope in JSON mode. Tool wrappers can be enabled per model explicitly.
  env.AI_TOOL_MODELS??='';
  if(!env.UNOROUTER_API_KEY?.trim()||env.PROVIDER_TERMS_REVIEWED!=='true')
    throw Error('Live local inference requires UNOROUTER_API_KEY and SIDEWORLD_FLAG_PROVIDER_TERMS_REVIEWED=true.');
}
const imageAccount=process.env.SIDEWORLD_IMAGE_ACCOUNT_ID,imageToken=process.env.SIDEWORLD_IMAGE_API_TOKEN;
if(/^[a-f0-9]{32}$/i.test(imageAccount??'')&&imageToken){
  env.IMAGE_GEN_ENABLED=env.IMAGE_GEN_ENABLED??'true';
  env.IMAGE_AI={async run(model,input){
    const response=await fetch('https://api.cloudflare.com/client/v4/accounts/'+imageAccount+'/ai/run/'+model,{
      method:'POST',headers:{Authorization:'Bearer '+imageToken,'Content-Type':'application/json'},
      signal:AbortSignal.timeout(60_000),body:JSON.stringify(input)
    });
    const result=await response.json();
    if(!response.ok||!result.success)throw Error('Image provider unavailable');
    return result.result;
  }};
}
const headers={
  'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY',
  'Permissions-Policy':'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' https: blob: data:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'"
};
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.gif':'image/gif','.woff2':'font/woff2','.json':'application/json'};
const dist=resolve('dist');
const server=createServer(async(req,res)=>{
  try{
    const url=new URL(req.url,env.APP_ORIGIN);
    if(url.pathname==='/api'||url.pathname.startsWith('/api/')){
      const request=new Request(url,{method:req.method,headers:req.headers,...(!['GET','HEAD'].includes(req.method)?{body:Readable.toWeb(req),duplex:'half'}:{})});
      const response=await worker.fetch(request,env), responseHeaders=Object.fromEntries(response.headers);
      const cookies=response.headers.getSetCookie();if(cookies.length)responseHeaders['set-cookie']=cookies;
      res.writeHead(response.status,responseHeaders);
      if(response.body&&req.method!=='HEAD')Readable.fromWeb(response.body).pipe(res);else res.end();
      return;
    }
    if(!['GET','HEAD'].includes(req.method)){res.writeHead(405);res.end();return;}
    let path=resolve(dist,'.'+decodeURIComponent(url.pathname)),sub=relative(dist,path);
    if(sub.startsWith('..')||isAbsolute(sub)||sub.startsWith('_headers')){res.writeHead(404);res.end();return;}
    if(!existsSync(path)||!statSync(path).isFile()){
      if(extname(url.pathname)){res.writeHead(404,headers);res.end();return;}
      path=resolve(dist,'index.html');
    }
    accessSync(path);
    res.writeHead(200,{...headers,'Content-Type':mime[extname(path)]??'application/octet-stream',
      'Cache-Control':url.pathname.startsWith('/assets/')?'public,max-age=31536000,immutable':'no-cache'});
    if(req.method==='HEAD')res.end();else createReadStream(path).pipe(res);
  }catch(error){
    console.error('Local HTTP error',error.code??error.name);
    if(!res.headersSent)res.writeHead(500,{'Content-Type':'text/plain; charset=utf-8'});
    res.end('Local server error');
  }
});
server.listen(port,host,()=>console.log('Sideworld '+(live?'local (live inference)':'local fixture')+' at '+env.APP_ORIGIN+'\nLocal sign-in token file: '+tokenPath));
let busy=false;
async function background(){
  if(busy)return;
  busy=true;
  try{await scheduled(env);}catch(error){console.error('Local scheduler error',error.code??error.name,error.message);}
  finally{busy=false;}
}
const start=setTimeout(background,9_000);
const interval=setInterval(background,15_000);
function stop(){clearTimeout(start);clearInterval(interval);server.close(()=>{sqlite.close();process.exit();});}
process.on('SIGINT',stop);
process.on('SIGTERM',stop);
process.on('exit',()=>{try{sqlite.close();}catch{/* already closed */}});

