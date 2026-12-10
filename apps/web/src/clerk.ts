import {request} from './api.ts';
import {safeReturn} from '../../../packages/contracts/src/index.ts';

export type ClerkPublicConfig={issuer:string;publishableKey:string};
type ClerkBrowser={
  load:(options?:{allowedRedirectOrigins?:string[]})=>Promise<void>;
  session?:{getToken:(options?:{skipCache?:boolean})=>Promise<string|null>}|null;
  redirectToSignIn:(options:{signInForceRedirectUrl:string;signUpForceRedirectUrl:string})=>Promise<void>;
  signOut:()=>Promise<void>;
};
const browser=window as Window&{Clerk?:ClerkBrowser};
let boot:Promise<ClerkBrowser>|undefined;
let exchange:Promise<void>|undefined;
const sessionMarker='sideworld:clerk-session';

export const hasClerkSession=()=>localStorage.getItem(sessionMarker)==='1';
export function loadClerk(config:ClerkPublicConfig) {
  if(boot)return boot;
  boot=(async()=>{
    const url=new URL(config.issuer);
    if(url.protocol!=='https:'||!/^pk_(test|live)_[A-Za-z0-9+/=]+$/.test(config.publishableKey))throw Error('Clerk configuration is invalid.');
    if(!browser.Clerk)await new Promise<void>((resolve,reject)=>{
      const script=document.createElement('script'),timer=setTimeout(()=>{
        script.remove();reject(Error('Clerk took too long to load.'));
      },9_000);
      script.crossOrigin='anonymous';
      script.dataset.clerkPublishableKey=config.publishableKey;
      script.src=url.origin+'/npm/@clerk/clerk-js@6/dist/clerk.browser.js';
      script.onload=()=>{clearTimeout(timer);resolve();};
      script.onerror=()=>{clearTimeout(timer);script.remove();reject(Error('Clerk sign-in could not load.'));};
      document.head.append(script);
    });
    const clerk=browser.Clerk;
    if(!clerk)throw Error('Clerk sign-in could not start.');
    await clerk.load({allowedRedirectOrigins:[location.origin]});
    return clerk;
  })().catch(error=>{boot=undefined;throw error;});
  return boot;
}
export async function startClerk(config:ClerkPublicConfig,returnTo:string){
  const clerk=await loadClerk(config);
  const returnUrl=new URL('/auth/clerk?return='+encodeURIComponent(safeReturn(returnTo)),location.origin).href;
  if(clerk.session){
    location.assign(returnUrl);
    return;
  }
  await clerk.redirectToSignIn({signInForceRedirectUrl:returnUrl,signUpForceRedirectUrl:returnUrl});
}
export function connectClerk(config:ClerkPublicConfig){
  if(exchange)return exchange;
  exchange=(async()=>{
    const clerk=await loadClerk(config);
    const token=await clerk.session?.getToken({skipCache:true});
    if(!token)throw Error('Sign in to Clerk to continue.');
    await request('/api/auth/clerk',{method:'POST',data:{token}});
    localStorage.setItem(sessionMarker,'1');
  })().finally(()=>{exchange=undefined;});
  return exchange;
}
export async function endClerkSession(){
  if(!hasClerkSession())return;
  localStorage.removeItem(sessionMarker);
  const clerk=await boot?.catch(()=>null);
  if(clerk?.session)await clerk.signOut();
}
