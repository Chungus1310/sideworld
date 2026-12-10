import { createContext,useContext,type ReactNode } from 'react';
import type { Identity,Status } from '../../../packages/contracts/src/index.ts';
export type AppState={user:Identity|null; loading:boolean; status?:Status; providers:string[]; local:boolean; notice:(s:string)=>void;
  login:(path?:string)=>void; compose:(details?:{parent?:string;quote?:string;label?:string;world?:string;done?:()=>void})=>void;
  refreshUser:()=>Promise<Identity|null>;theme:'system'|'light'|'dark';setTheme:(t:'system'|'light'|'dark')=>void;};
export const AppContext=createContext<AppState|null>(null);
export function useApp(){const context=useContext(AppContext);if(!context)throw Error('Application context unavailable');return context;}
export function Require({children,persona=true}:{children:ReactNode;persona?:boolean}){
  const app=useApp();
  if(app.loading)return <div className="center-state" role="status">Loading your session…</div>;
  if(!app.user)return <div className="center-state"><h2>Make yourself at home</h2><p>Sign in to use this part of Sideworld.</p><button className="primary" onClick={()=>app.login()}>Sign in</button></div>;
  if(persona&&!app.user.actor)return <div className="center-state"><h2>Create your persona</h2><p>Choose a fictional identity before joining the conversation.</p><a className="primary" href="/onboarding">Set up persona</a></div>;
  return children;
}

