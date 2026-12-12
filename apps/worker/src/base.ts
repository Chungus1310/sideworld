import type { Context } from 'hono';
import { clean, length, type Identity } from '../../../packages/contracts/src/index.ts';
import { assess, unsafeControls } from '../../../packages/contracts/src/policy.ts';
export type Value=string|number|null|ArrayBuffer;
export interface Result<T=Record<string,unknown>> { results:T[]; meta:{changes:number;rows_read?:number;rows_written?:number} }
export interface Statement {
  bind(...values:Value[]):Statement;
  first<T=Record<string,unknown>>():Promise<T|null>;
  all<T=Record<string,unknown>>():Promise<Result<T>>;
  run():Promise<Result>;
}
export interface Database {prepare(sql:string):Statement;batch(statements:Statement[]):Promise<Result[]>}
export interface Env {
  DB:Database; ASSETS?:{fetch(request:Request):Promise<Response>}; JOBS_QUEUE?:{send(body:{id:string}):Promise<void>};
  IMAGE_AI?:{run(model:string,input:{prompt:string;steps:number}):Promise<{image?:string}>};
  IMAGE_GEN_ENABLED?:string; WEB_MEDIA_ENABLED?:string;
  APP_ORIGIN?:string; FIXTURE_MODE?:string; DEPLOYMENT_MODE?:string; LOCAL_AUTH_TOKEN?:string; LOCAL_NODE_RUNTIME?:true; AI_ENABLED?:string;
  SIM_ENABLED?:string; READ_ONLY?:string; PRIVATE_AI_ENABLED?:string; AI_MODEL_ALLOWLIST?:string; ALLOW_PAID_MODELS?:string;
  AI_TOOL_MODELS?:string;
  PAID_AI_MODEL_ALLOWLIST?:string; GIPHY_API_KEY?:string;
  MAX_DAILY_CALLS?:string; UNOROUTER_API_KEY?:string; DISCORD_CLIENT_ID?:string; DISCORD_CLIENT_SECRET?:string; GITHUB_CLIENT_ID?:string;
  GITHUB_CLIENT_SECRET?:string; AUTH_STATE_SECRET?:string; ADMIN_USER_IDS?:string; IP_HASH_SECRET?:string;
  PROVIDER_TERMS_REVIEWED?:string; PRIVATE_PROVIDER_TERMS_REVIEWED?:string;
  CLERK_FRONTEND_HOST?:string; CLERK_PUBLISHABLE_KEY?:string;
}
export type Binding={Bindings:Env;Variables:{requestId:string;viewer:Identity|null}};
export type C=Context<Binding>;
export type Row=Record<string,any>; // D1 row shapes are projected into DTOs at the query boundary.
export class HttpError extends Error {
  constructor(public status:number,public code:string,message:string,public retryAfter?:number){super(message);}
}
export const fail=(status:number,code:string,message:string,retryAfter?:number):never=>{throw new HttpError(status,code,message,retryAfter);};
export const id=()=>crypto.randomUUID();
export const utf8=new TextEncoder();
export const sql=(db:Database,query:string,...args:Value[])=>db.prepare(query).bind(...args);
export const one=<T=Row>(db:Database,query:string,...args:Value[])=>sql(db,query,...args).first<T>();
export const all=async <T=Row>(db:Database,query:string,...args:Value[])=>(await sql(db,query,...args).all<T>()).results;
export const run=(db:Database,query:string,...args:Value[])=>sql(db,query,...args).run();
export const jsonify=(c:C,data:unknown,meta?:Record<string,unknown>)=>c.json({data,...(meta?{meta}:{})});
export const viewer=(c:C)=>c.get('viewer');
export const session=(c:C)=>viewer(c)??fail(401,'unauthorized','Sign in to continue.');
export function member(c:C) {
  const user=session(c), actor=user.actor??fail(403,'onboarding_required','Create your persona to continue.');
  if(actor.status!=='active') fail(403,'inactive_actor','Your persona is unavailable.');
  return {user,actor};
}
export function moderator(c:C,admin=false) {
  const user=session(c);
  if(user.role==='user'||(admin&&user.role!=='admin')) fail(403,'forbidden','This area requires operator access.');
  return user;
}
export const isFixture=(env:Env)=>env.DEPLOYMENT_MODE==='local' && env.FIXTURE_MODE==='true';
export const isLocalNode=(env:Env)=>env.LOCAL_NODE_RUNTIME===true&&/^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(env.APP_ORIGIN??'');
export const localAuthReady=(env:Env)=>!!env.LOCAL_AUTH_TOKEN&&(isFixture(env)||isLocalNode(env));
export function origin(c:C) {
  const value=c.env.APP_ORIGIN || (isFixture(c.env)?new URL(c.req.url).origin:'');
  if(!value) fail(503,'setup_required','The canonical application URL is not configured.');
  return value;
}
export async function bounded(response:Request|Response,max:number) {
  if(Number(response.headers.get('Content-Length'))>max) fail(413,'payload_too_large','Data is larger than the supported limit.');
  const reader=response.body?.getReader();
  if(!reader) return '';
  const decode=new TextDecoder('utf-8',{fatal:true});
  let size=0,result='';
  try {
    while(true) {
      const chunk=await reader.read();
      if(chunk.done) return result+decode.decode();
      size+=chunk.value.byteLength;
      if(size>max) fail(413,'payload_too_large','Data is larger than the supported limit.');
      result+=decode.decode(chunk.value,{stream:true});
    }
  } finally { void reader.cancel().catch(()=>{}); reader.releaseLock(); }
}
export async function body(c:C,max=8192):Promise<Record<string,unknown>> {
  if(!/^application\/json(?:\s*;|$)/i.test(c.req.header('Content-Type')??'')) fail(415,'content_type','Send an application/json request.');
  const raw=await bounded(c.req.raw,max);
  let data:unknown;
  try{data=JSON.parse(raw);}catch{fail(400,'invalid_json','The request contains invalid JSON.');}
  if(!data||typeof data!=='object'||Array.isArray(data)) fail(400,'invalid_body','Expected a JSON object.');
  return data as Record<string,unknown>;
}
export function text(value:unknown,max:number,field:string,required=true) {
  const raw=typeof value==='string'?clean(value):'';
  if((required&&!raw)||length(raw)>max||unsafeControls.test(raw)) fail(422,'validation',field+' must contain '+(required?'1–':'at most ')+max+' valid characters.');
  return raw;
}
export function safe(s:string) {
  if(assess(s).decision!=='allow') fail(422,'moderation','This content needs a rewrite to meet the community guidelines.');
  return s;
}
export function content(value:unknown,max:number,field:string) {
  const s=safe(text(value,max,field));
  if((s.match(/https?:\/\//gi)?.length??0)>3 || (s.match(/@[a-z0-9_]{3,24}/gi)?.length??0)>5 || (s.match(/#[a-z0-9_]/gi)?.length??0)>5) fail(422,'validation','Use at most three links and five mentions or hashtags.');
  return s;
}
export const digest=async (s:string)=>hex(new Uint8Array(await crypto.subtle.digest('SHA-256',utf8.encode(s))));
const hex=(bytes:Uint8Array)=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
export const token=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
export async function hmac(key:string,s:string) {
  const k=await crypto.subtle.importKey('raw',utf8.encode(key),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  return hex(new Uint8Array(await crypto.subtle.sign('HMAC',k,utf8.encode(s))));
}
export function equal(a:string,b:string) {
  if(a.length!==b.length)return false;
  let d=0; for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);
  return d===0;
}
export async function rate(db:Database,key:string,max:number,window=60_000,now=Date.now()){
  const end=Math.floor(now/window)*window+window;
  const allowed=await one(db,'INSERT INTO rate_buckets (bucket,used,expires_at) VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET used=used+1 WHERE used<? RETURNING used',key+':'+end,end,max);
  if(!allowed) fail(429,'rate_limited','Too many actions. Try again in a moment.',Math.max(1,Math.ceil((end-now)/1000)));
}
export function enumOf<T extends string>(value:unknown,allowed:readonly T[],fallback?:T):T{
  if(typeof value==='string'&&(allowed as readonly string[]).includes(value))return value as T;
  if(value===undefined&&fallback!==undefined)return fallback;
  return fail(422,'validation','An option has an unsupported value.');
}
export function integer(v:unknown,field:string){
  if(typeof v!=='number'||!Number.isSafeInteger(v)||v<0) return fail(422,'validation',field+' must be a nonnegative integer.');
  return v;
}
export function key(c:C) {
  const value=c.req.header('Idempotency-Key')??'';
  if(!/^[A-Za-z0-9_-]{12,96}$/.test(value)) fail(400,'idempotency_required','Include a valid Idempotency-Key header.');
  return value;
}
export async function prior(db:Database,user:string,route:string,k:string,sig:string){
  const item=await one(db,'SELECT request_hash,result FROM idempotency WHERE user_id=? AND route=? AND key=? AND expires_at>?',user,route,k,Date.now());
  if(item&&item.request_hash!==sig)fail(409,'idempotency_conflict','This retry key was used for a different request.');
  return item?.result as string|undefined;
}
export const saveKey=(db:Database,user:string,route:string,k:string,sig:string,result:string,now:number)=>
  sql(db,'INSERT INTO idempotency VALUES(?,?,?,?,?,?)',user,route,k,sig,result,now+86_400_000);
export function cursor(raw:string|undefined):[number,string] {
  if(!raw)return [Number.MAX_SAFE_INTEGER,'~'];
  try{
    if(!/^[A-Za-z0-9_-]{1,220}$/.test(raw)) throw Error();
    const std=raw.replace(/-/g,'+').replace(/_/g,'/');
    const padded=std+'='.repeat((4-std.length%4)%4);
    const v=JSON.parse(atob(padded));
    if(!Array.isArray(v)||v.length!==2||!Number.isSafeInteger(v[0])||v[0]<0||typeof v[1]!=='string'||!/^[A-Za-z0-9_-]{1,96}$/.test(v[1])) throw Error();
    return [v[0],v[1]];
  }catch{return fail(400,'invalid_cursor','This page cursor is invalid. Refresh and try again.');}
}
export const encodeCursor=(n:number,id:string)=>btoa(JSON.stringify([n,id])).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
export function paged(c:C,rows:Row[],limit:number,project:(row:Row)=>unknown=(row)=>row,stamp='created_at',primary='id'){
  const page=rows.slice(0,limit), tail=page.at(-1);
  return jsonify(c,page.map(project),rows.length>limit&&tail?{nextCursor:encodeCursor(tail[stamp],tail[primary])}:undefined);
}
export async function withDuplicate(c:C,route:string,payload:unknown,perform:(result:string,k:string,sig:string)=>Promise<void>) {
  const user=session(c),k=key(c),db=c.env.DB,sig=await digest(JSON.stringify(payload));
  const existing=await prior(db,user.id,route,k,sig);
  if(existing) return {id:existing,replayed:true};
  await run(db,'DELETE FROM idempotency WHERE user_id=? AND route=? AND key=? AND expires_at<=?',user.id,route,k,Date.now());
  await rate(db,'write:'+user.id,28);
  const result=id();
  try{await perform(result,k,sig);}catch(err){
    const raced=await prior(db,user.id,route,k,sig);
    if(raced)return {id:raced,replayed:true};
    throw err;
  }
  const committed=await prior(db,user.id,route,k,sig);
  if(!committed)fail(409,'changed','The target changed before this action could be completed.');
  return {id:committed!,replayed:committed!==result};
}

