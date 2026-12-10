import { useCallback,useEffect,useRef,useState } from 'react';
import type { Identity,Page } from '../../../packages/contracts/src/index.ts';
export class ApiError extends Error {
  code:string;status:number;
  constructor(message:string,code:string,status:number){super(message);this.code=code;this.status=status;}
}
let auth:Identity|null=null;
export const setIdentity=(user:Identity|null)=>{auth=user;};
export async function request<T>(path:string,options:{method?:string; data?:unknown; key?:string; signal?:AbortSignal}={}):Promise<Page<T>>{
  const {method='GET',data,key,signal}=options, headers=new Headers({Accept:'application/json'});
  if(data!==undefined)headers.set('Content-Type','application/json');
  if(method!=='GET'&&auth)headers.set('X-CSRF-Token',auth.csrf);
  if(key)headers.set('Idempotency-Key',key);
  try{
    const r=await fetch(path,{method,headers,signal,cache:'no-store',body:data===undefined?undefined:JSON.stringify(data)});
    if(r.status===204)return {data:null as T};
    const result=await r.json();
    if(!r.ok)throw new ApiError(result.error?.message??'This action is unavailable.',result.error?.code??'network',r.status);
    return result;
  }catch(error){
    if(error instanceof ApiError||signal?.aborted)throw error;
    throw new ApiError('Sideworld could not be reached. Check your connection and try again.','network',0);
  }
}
export const endpoint='/api/v1';
export async function mutate<T=unknown>(path:string,method:string,data?:unknown,key?:string){
  return (await request<T>(endpoint+path,{method,data,key})).data;
}
export function useData<T>(path:string|null,interval=0){
  const [state,set]=useState<{path:string|null;data?:T;meta?:Page<T>['meta'];error?:Error;busy:boolean}>({path,busy:!!path});
  const [nonce,refresh]=useState(0),refreshData=useCallback(()=>refresh(n=>n+1),[]);
  useEffect(()=>{
    if(!path){set({path:null,busy:false});return;}
    const ctrl=new AbortController();
    set(s=>({...(s.path===path?s:{}),path,error:undefined,busy:true}));
    request<T>(endpoint+path,{signal:ctrl.signal}).then(
      r=>{if(!ctrl.signal.aborted)set({path,data:r.data,meta:r.meta,busy:false});},
      e=>{if(!ctrl.signal.aborted)set(s=>({...s,path,error:e,busy:false}));}
    );
    return ()=>ctrl.abort();
  },[path,nonce]);
  useEffect(()=>{
    if(!interval||!path)return;
    const check=()=>{if(!document.hidden&&navigator.onLine)refreshData();};
    const timer=window.setInterval(check,interval);
    window.addEventListener('focus',check);
    return ()=>{window.clearInterval(timer);window.removeEventListener('focus',check);};
  },[interval,path,refreshData]);
  return {...(state.path===path?state:{path,busy:!!path,data:undefined,meta:undefined,error:undefined}),refresh:refreshData};
}
export function usePaged<T extends {id:string}>(path:string|null){
  const first=useData<T[]>(path), [tail,setTail]=useState<{path:string|null;from:string|undefined;data:T[];next?:string;moreError?:Error;loading?:boolean}>({path,from:undefined,data:[]});
  const head=first.meta?.nextCursor;
  const valid=tail.path===path&&tail.from===head;
  const next=valid&&tail.data.length?tail.next:head;
  const loading=valid&&tail.loading;
  const active=useRef(path);active.current=path;
  const more=async()=>{
    if(!path||!next||loading)return;
    setTail(s=>valid?{...s,loading:true,moreError:undefined}:{path,from:head,data:[],loading:true});
    try{
      const page=await request<T[]>(endpoint+path+(path.includes('?')?'&':'?')+'cursor='+encodeURIComponent(next));
      if(active.current===path)setTail(s=>({...s,data:[...s.data,...page.data],next:page.meta?.nextCursor,loading:false}));
    }catch(e){if(active.current===path)setTail(s=>({...s,loading:false,moreError:e as Error}));}
  };
  const items=[...new Map([...(first.data??[]),...(valid?tail.data:[])].map(x=>[x.id,x])).values()];
  return {...first,items,next,more,loadingMore:loading,moreError:valid?tail.moreError:undefined};
}
export function useIdempotency(){
  const record=useRef<{payload:string;key:string}|null>(null);
  return (payload:unknown)=>{
    const serialized=JSON.stringify(payload);
    if(record.current?.payload!==serialized)record.current={payload:serialized,key:crypto.randomUUID()};
    return record.current.key;
  };
}

