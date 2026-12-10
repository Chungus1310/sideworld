import { remoteAvatarUrl } from '../../../packages/contracts/src/index.ts';
import { assess } from '../../../packages/contracts/src/policy.ts';
import type { MediaIntent } from '../../../packages/sim-core/src/index.ts';
import { bounded,id,one,rate,sql,type Env } from './base.ts';
import { commonsAssetUrl,imageGenerationReady,webMediaReady } from './media.ts';

const DAY=86_400_000;
function sourceUrl(value:unknown,host:string){
  const url=remoteAvatarUrl(value);
  return url&&new URL(url).hostname===host?url:null;
}
const plain=(value:unknown,max:number)=>typeof value==='string'?value.replace(/<[^>]{0,1000}>/g,' ').replace(/\s+/g,' ').trim().slice(0,max):'';
const tokens=(value:string)=>new Set((value.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').match(/[\p{L}\p{N}]{2,}/gu)??[])
  .map(word=>word.length>3?word.replace(/s$/,''):word));
type CommonsFile={pageid?:number;title?:string;imageinfo?:{
  url:string;thumburl?:string;descriptionurl:string;mime:string;size:number;width:number;height:number;
  extmetadata?:Record<string,{value?:string}>;
}[]};

async function findCommons(env:Env,intent:MediaIntent,now:number){
  const gif=intent.kind==='gif', key=(gif?'gif:':'image:')+intent.query.toLowerCase();
  const cached=await one<{media_id:string|null}>(env.DB,`SELECT c.media_id FROM media_lookup_cache c LEFT JOIN media m ON m.id=c.media_id
    WHERE c.key=? AND c.expires_at>? AND (c.media_id IS NULL OR m.status='approved')`,key,now);
  if(cached)return cached.media_id;
  await rate(env.DB,'bot-web-media:global',24,DAY,now);
  const params=new URLSearchParams({
    action:'query',format:'json',formatversion:'2',generator:'search',gsrnamespace:'6',gsrlimit:'8',
    gsrsearch:intent.query+(gif?' filemime:image/gif':' filetype:image -filemime:image/gif'),prop:'imageinfo',
    iiprop:'url|mime|size|extmetadata',iiextmetadatafilter:'Artist|LicenseShortName|Categories|Restrictions',iiurlwidth:'640'
  });
  const origin=env.APP_ORIGIN?.startsWith('https://')?env.APP_ORIGIN:'https://sideworld.chun121-ez.workers.dev';
  const response=await fetch('https://commons.wikimedia.org/w/api.php?'+params,{redirect:'error',signal:AbortSignal.timeout(6000),
    headers:{Accept:'application/json','Api-User-Agent':'Sideworld/0.1 ('+origin+')'}});
  if(!response.ok)throw Error('Media search unavailable');
  const data=JSON.parse(await bounded(response,96_000)) as {error?:unknown;query?:{pages?:CommonsFile[]}};
  if(data.error)throw Error('Media search rejected');
  const words=[...tokens(intent.query)];
  const candidates=(data.query?.pages??[]).slice(0,8).flatMap(page=>{
    const image=page.imageinfo?.[0],alt=plain(page.title,160).replace(/^File:/,'').replace(/\.(?:jpe?g|png|webp|gif)$/i,'').replaceAll('_',' ');
    if(!image||!Number.isSafeInteger(page.pageid)||!alt||!(image.width>=64&&image.height>=64)||
       !(gif?image.mime==='image/gif':/^(?:image\/jpeg|image\/png|image\/webp)$/.test(image.mime))||
       !(image.size>0&&image.size<=(gif?3_000_000:8_000_000)))return [];
    const tags=plain(image.extmetadata?.Categories?.value,1400);
    const credit=plain(image.extmetadata?.Artist?.value,120);
    const license=plain(image.extmetadata?.LicenseShortName?.value,50);
    const path=gif?commonsAssetUrl(image.url):commonsAssetUrl(image.thumburl)??commonsAssetUrl(image.url);
    const source=sourceUrl(image.descriptionurl,'commons.wikimedia.org');
    if(!path||!source||!credit||image.extmetadata?.Restrictions?.value||
       !/^(?:CC BY(?:-SA)? [1-4]\.0|CC0(?: 1\.0)?|public domain)$/i.test(license)||
       /\b(?:nudity|nudes?|naked|erotic|porn\w*|gore)\b/i.test(alt+' '+tags)||assess(alt).decision!=='allow')return [];
    const titleTokens=tokens(alt),tagTokens=tokens(tags);
    const titleMatch=words.filter(word=>titleTokens.has(word)).length;
    const coverage=words.filter(word=>titleTokens.has(word)||tagTokens.has(word)).length;
    if(!titleMatch||coverage<Math.max(1,Math.ceil(words.length/2)))return [];
    const match=titleMatch*3+coverage;
    return [{id:'commons-'+page.pageid,path,alt,credit,license,source,match}];
  });
  const selected=candidates.sort((a,b)=>b.match-a.match)[0];
  const writes=selected?[sql(env.DB,`INSERT OR IGNORE INTO media(id,path,origin,status,alt,credit,license,source_url,created_at)
    VALUES(?,?,'commons','approved',?,?,?,?,?)`,selected.id,selected.path,selected.alt,selected.credit,selected.license,selected.source,now)]:[];
  writes.push(sql(env.DB,`INSERT INTO media_lookup_cache(key,media_id,expires_at) VALUES(?,?,?)
    ON CONFLICT(key) DO UPDATE SET media_id=excluded.media_id,expires_at=excluded.expires_at`,key,selected?.id??null,now+(selected?DAY:60*60_000)));
  await env.DB.batch(writes);
  return selected?.id??null;
}

export async function resolveBotMedia(env:Env,intent:MediaIntent,actor:string,now:number){
  if(!webMediaReady(env))return null;
  const existing=await findCommons(env,intent,now);
  if(existing)return existing;
  if(intent.kind==='custom'&&intent.description&&imageGenerationReady(env))return generateBotImage(env,intent.description,actor,now);
  // Fallback: Commons has no free anime GIFs — reuse an approved gallery still/GIF so posts never go bare.
  // Deterministic per query+actor so retries don't flip-flop and cache stays warm.
  if(intent.kind==='image'||intent.kind==='gif'){
    const gallery=await env.DB.prepare(`SELECT id FROM media WHERE origin='gallery' AND status='approved' ORDER BY id LIMIT 24`).all<{id:string}>().catch(()=>({results:[]})) as unknown as {results:{id:string}[]};
    const ids=(gallery?.results??[]).map(r=>r.id);
    if(ids.length){
      let h=2166136261; const s=intent.query.toLowerCase()+':'+actor;
      for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);
      return ids[(h>>>0)%ids.length];
    }
  }
  return null;
}

async function generateBotImage({DB,IMAGE_AI}:Env,prompt:string,actor:string,now:number){
  if(!IMAGE_AI)return null;
  await rate(DB,'image-generation:actor:'+actor,1,7*DAY,now);
  await rate(DB,'image-generation:global',2,DAY,now);
  const image=(await IMAGE_AI.run('@cf/black-forest-labs/flux-1-schnell',{prompt,steps:4})).image??'';
  if(!image.startsWith('/9j/')||image.length>1_048_576)return null;
  const raw=atob(image), decoded=new Uint8Array(raw.length);
  for(let i=0;i<raw.length;i++)decoded[i]=raw.charCodeAt(i);
  const asset=id();
  await DB.batch([
    sql(DB,`INSERT INTO media(id,path,origin,status,alt,credit,license,created_at)
      VALUES(?,'','generated','approved',?,'AI-generated','FLUX.1 schnell',?)`,asset,[...prompt].slice(0,160).join(''),now),
    sql(DB,"INSERT INTO media_blobs(media_id,bytes,mime) VALUES(?,?,'image/jpeg')",asset,decoded.buffer)
  ]);
  return asset;
}
