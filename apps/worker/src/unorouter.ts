import { bounded,type Env } from './base.ts';

export const unoOrigin='https://api.unorouter.com';
export const imageModel='gpt-image-2.5-flare';
export const paidMaxInput=0.05, paidMaxOutput=0.25, paidMaxImage=0.02;
type Offer={
  model_name?:string; type?:string; online?:boolean; is_fixed_price?:boolean; fixed_price?:number;
  model_ratio?:number; completion_ratio?:number; original_fixed_price?:number;
  enable_groups?:string[]; auto_chain?:string[]; group_ratio?:Record<string,number>;
};
type Route={group:string;input:number;output:number;fixed:number};
const positive=(x:unknown):x is number=>typeof x==='number'&&Number.isFinite(x)&&x>0;
const nonnegative=(x:unknown):x is number=>typeof x==='number'&&Number.isFinite(x)&&x>=0;

export function cappedRoute(offer:Offer,model:string):Route|undefined{
  if(offer.model_name!==model||offer.online!==true||!Array.isArray(offer.enable_groups)||!Array.isArray(offer.auto_chain))return;
  const fixed=model===imageModel;
  const base=offer.model_ratio, completion=offer.completion_ratio, flat=offer.original_fixed_price;
  for(const group of offer.auto_chain.slice(0,64)){
    if(typeof group!=='string'||!/^[a-zA-Z0-9_.:-]{1,160}$/.test(group)||!offer.enable_groups.includes(group))continue;
    const ratio=offer.group_ratio?.[group];
    if(!positive(ratio))continue;
    if(fixed){
      if(offer.type==='image'&&offer.is_fixed_price===true&&positive(flat)&&flat*ratio<=paidMaxImage)
        return {group,input:0,output:0,fixed:flat*ratio};
      continue;
    }
    if(offer.type!=='text'||offer.is_fixed_price===true||offer.fixed_price!==0||!positive(base)||!nonnegative(completion))continue;
    const input=base*2*ratio, output=input*completion;
    if(input<=paidMaxInput&&output<=paidMaxOutput)return {group,input,output,fixed:0};
  }
}

export async function unoImage(env:Env,prompt:string){
  if(!env.UNOROUTER_API_KEY||!prompt.trim()||prompt.length>800)throw Error('Image provider unavailable');
  const catalog=await fetch(unoOrigin+'/api/pricing/catalog/model?model='+imageModel,{
    redirect:'error',signal:AbortSignal.timeout(8_000),headers:{Accept:'application/json'}
  });
  if(!catalog.ok||!catalog.headers.get('content-type')?.includes('json'))throw Error('Image price unavailable');
  const route=cappedRoute(JSON.parse(await bounded(catalog,64_000)),imageModel);
  if(!route)throw Error('No eligible image provider');
  const image=await fetch(unoOrigin+'/v1/images/generations',{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(80_000),
    headers:{Authorization:'Bearer '+env.UNOROUTER_API_KEY,'Content-Type':'application/json',Accept:'application/json','X-Group':route.group},
    body:JSON.stringify({model:imageModel,prompt,n:1,size:'1024x1024',quality:'low',output_format:'png'})
  });
  if(!image.ok||!image.headers.get('content-type')?.includes('json'))throw Error('Image generation unavailable');
  const result=JSON.parse(await bounded(image,1_950_000)), bytes=result.data?.[0]?.b64_json;
  if(result.data?.length!==1||typeof bytes!=='string'||bytes.length>1_900_000||!bytes.startsWith('iVBORw0KGgo'))
    throw Error('Image provider returned an unsupported image');
  return {image:bytes};
}
