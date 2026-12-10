import {bounded,fail,type Env} from './base.ts';

type ClerkKey=JsonWebKey & {kid?:string};
type Claims={iss?:unknown;azp?:unknown;sub?:unknown;sid?:unknown;iat?:unknown;nbf?:unknown;exp?:unknown;sts?:unknown};
const cache=new Map<string,{at:number;keys:ClerkKey[]}>();
const algorithm={name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'};
const keyMaxAge=5*60_000;

export function clerkConfig(env:Env) {
  const host=env.CLERK_FRONTEND_HOST;
  if(!host||!env.APP_ORIGIN||!/^[a-z0-9]+(?:[.-][a-z0-9]+)+$/.test(host))return null;
  const pk=env.CLERK_PUBLISHABLE_KEY??(host.endsWith('.clerk.accounts.dev')?'pk_test_'+btoa(host+'$'):'');
  if(!/^pk_(test|live)_[A-Za-z0-9+/=]+$/.test(pk))return null;
  try {
    const payload=pk.replace(/^pk_(test|live)_/,'');
    if(atob(payload)!==host+'$')return null;
  }catch{return null;}
  return {issuer:'https://'+host,publishableKey:pk};
}
function bytes(encoded:string){
  if(!/^[A-Za-z0-9_-]+$/.test(encoded))throw Error('Invalid token encoding');
  const std=encoded.replace(/-/g,'+').replace(/_/g,'/');
  const padded=std+'='.repeat((4-std.length%4)%4);
  return Uint8Array.from(atob(padded),c=>c.charCodeAt(0));
}
async function clerkKeys(issuer:string,now:number):Promise<ClerkKey[]>{
  const saved=cache.get(issuer);
  if(saved&&now-saved.at<keyMaxAge)return saved.keys;
  const response=await fetch(issuer+'/.well-known/jwks.json',{redirect:'error',signal:AbortSignal.timeout(5_000)});
  if(!response.ok)throw Error('Clerk keys unavailable');
  const document=JSON.parse(await bounded(response,24_000));
  if(!Array.isArray(document.keys)||!document.keys.length||document.keys.length>20)throw Error('Invalid Clerk keys');
  const keys:ClerkKey[]=document.keys.filter((key:ClerkKey)=>key?.kty==='RSA'&&typeof key.kid==='string'&&typeof key.n==='string'&&typeof key.e==='string'&&(!key.alg||key.alg==='RS256')&&(!key.use||key.use==='sig'));
  if(!keys.length)throw Error('No Clerk signing keys');
  cache.set(issuer,{at:now,keys});
  return keys;
}
export async function clerkSubject(env:Env,token:unknown,now=Date.now()){
  const config=clerkConfig(env);
  if(!config)return fail(503,'clerk_unavailable','Clerk sign-in is temporarily unavailable.');
  if(typeof token!=='string'||token.length>8192)return fail(401,'clerk_invalid','Your Clerk session could not be verified.');
  try {
    const [head,payload,signature,...extra]=token.split('.');
    if(!head||!payload||!signature||extra.length)throw Error('Malformed token');
    const decoder=new TextDecoder('utf-8',{fatal:true});
    const header=JSON.parse(decoder.decode(bytes(head)));
    const claims:Claims=JSON.parse(decoder.decode(bytes(payload)));
    const seconds=Math.floor(now/1000);
    if(header.alg!=='RS256'||typeof header.kid!=='string'||header.kid.length>160||
      claims.iss!==config.issuer||claims.azp!==env.APP_ORIGIN||claims.sts==='pending'||
      typeof claims.sub!=='string'||!/^user_[A-Za-z0-9]{10,90}$/.test(claims.sub)||
      typeof claims.sid!=='string'||!/^sess_[A-Za-z0-9]{10,90}$/.test(claims.sid)||
      typeof claims.exp!=='number'||claims.exp<=seconds||claims.exp>seconds+300||
      typeof claims.nbf!=='number'||claims.nbf>seconds+5||
      typeof claims.iat!=='number'||claims.iat>seconds+5||claims.iat<seconds-300)throw Error('Invalid token claims');
    const keys=await clerkKeys(config.issuer,now);
    const jwk=keys.find(key=>key.kid===header.kid);
    if(!jwk)throw Error('Unknown signing key');
    const key=await crypto.subtle.importKey('jwk',jwk,algorithm,false,['verify']);
    if(!await crypto.subtle.verify(algorithm,key,bytes(signature),new TextEncoder().encode(head+'.'+payload)))throw Error('Invalid signature');
    return claims.sub;
  }catch{
    return fail(401,'clerk_invalid','Your Clerk session could not be verified. Sign in again.');
  }
}
