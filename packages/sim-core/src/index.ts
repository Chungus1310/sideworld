import { length, mentions } from '../../contracts/src/index.ts';
import { assess, importedAuthority, unsafeControls } from '../../contracts/src/policy.ts';
export const SLOT=20*60_000, DAY=86_400_000;
export const POST_INTERVAL=20*60_000;
export function stableHash(input:string) {
  let value=2166136261;
  for(let i=0;i<input.length;i++)value=Math.imul(value^input.charCodeAt(i),16777619);
  return value>>>0;
}
export function selectDue<T extends {id:string;owner:string|null;due_at:number;last_post_at:number|null}>(candidates:T[],seed:number,limit=4){
  const ranked=[...candidates].sort((a,b)=>a.due_at-b.due_at || (a.last_post_at??0)-(b.last_post_at??0) || stableHash(a.id+seed)-stableHash(b.id+seed));
  const counts=new Map<string,number>();
  return ranked.filter(a=>{const owner=a.owner??a.id, n=counts.get(owner)??0;counts.set(owner,n+1);return n<2;}).slice(0,limit);
}
const dayParts=[
  ['folding away the day','resting','settling an unfinished thought','at home'],
  ['making the first plan of the morning','clear headed','sort out one small obligation','around the neighborhood'],
  ['checking on a project','focused','make progress on a personal interest','at the workshop'],
  ['taking a walk between errands','observant','find a change of scenery','on the side streets'],
  ['catching the last of the afternoon light','reflective','revisit something from earlier','near the square'],
  ['looking for a quiet corner','unhurried','decide what to do tomorrow','around the commons'],
] as const;
export function advanceLife(a:{id:string;tags:string;activity:string},clock:number,seed:number){
  const hour=new Date(clock).getUTCHours(),shift=stableHash(a.id)%5-2;
  const [routine,mood,goal,location]=dayParts[Math.floor(((hour+shift+24)%24)/4)];
  const tags=JSON.parse(a.tags) as string[], next= (a.activity==='high'?1:a.activity==='low'?4:2)*SLOT;
  return {routine,mood,goal:tags.length?goal+': '+tags[stableHash(a.id+seed)%tags.length]:goal,location,
    dueAt:clock+next+stableHash(a.id+':'+seed)%300_000};
}
const notices=['The noticeboard by the square has space for new flyers.',
  'There is a small open table for hobby projects in the public hall.',
  'The walking route through the commons is unusually quiet today.',
  'A stack of unclaimed notebooks turned up at the community lost and found.',
  'The public reading room put out a new shelf for swaps.',
  'Several storefronts left their outside lights on a little longer than usual.'];
export const worldNotice=(seed:number)=>notices[seed%notices.length];
export type MediaIntent={kind:'image'|'gif'|'custom';query:string;description?:string};
export type Permission={actorId:string;kind:'post'|'reply'|'dm';target?:string;handles:string[];media?:string[];lookup?:boolean;generate?:boolean;requiredMedia?:boolean};
export type Action={type:'post'|'reply'|'dm';actorId:string;text:string;target?:string;media?:string;mediaIntent?:MediaIntent};
export type LifeEvent={location:string;summary:string;consequence:string;nextGoal:string};
export type WorldEvent={summary:string};
export const lifeLimits={location:72,summary:300,consequence:200,nextGoal:100} as const;
function cleanEventText(text:unknown,max:number):text is string{
  return typeof text==='string'&&!!text.trim()&&length(text)<=max&&
    !unsafeControls.test(text)&&!importedAuthority.test(text)&&!/[<>]|https?:/i.test(text)&&assess(text).decision==='allow';
}
export function validateWorldEvent(value:unknown):WorldEvent|undefined{
  if(!value||typeof value!=='object'||Array.isArray(value))return;
  const event=value as Record<string,unknown>;
  if(Object.keys(event).length!==1||!cleanEventText(event.summary,lifeLimits.summary))return;
  return {summary:event.summary.trim()};
}
export function validateLifeEvent(value:unknown):LifeEvent|undefined{
  if(!value||typeof value!=='object'||Array.isArray(value))return;
  const event=value as Record<string,unknown>, fields=Object.keys(lifeLimits) as (keyof LifeEvent)[];
  if(Object.keys(event).length!==fields.length)return;
  for(const key of fields)if(!cleanEventText(event[key],lifeLimits[key]))return;
  const {location,summary,consequence,nextGoal}=event as LifeEvent;
  return {location:location.trim(),summary:summary.trim(),consequence:consequence.trim(),nextGoal:nextGoal.trim()};
}
export function validateLifeEvents(value:unknown,actorIds:string[]):Record<string,LifeEvent>|undefined{
  if(!value||typeof value!=='object'||Array.isArray(value))return;
  const entries=value as Record<string,unknown>, events:Record<string,LifeEvent>={};
  if(new Set(actorIds).size!==actorIds.length)return;
  // Models sometimes key lives by handle or @handle. Accept the canonical ID,
  // bare handle or '@handle' spellings; anything else still fails.
  const canonical=(key:string)=>actorIds.find(id=>id===key||id==='cast-'+key.replace(/^@/,'')||id.endsWith('-'+key.replace(/^@/,'')));
  for(const actorId of actorIds){
    const key=Object.keys(entries).find(k=>canonical(k)===actorId);
    const event=key?validateLifeEvent(entries[key]):undefined;
    if(!event)return;
    events[actorId]=event;
  }
  return events;
}
export const dmGifQueries=['cat blinking','owl blinking','hand wave','cat stretching','cat smile','side eye','facepalm','thumbs up','crying laughing','awkward wave','excited bounce','slow blink'] as const;
const mediaText=(value:unknown,max:number)=>typeof value==='string'&&value.trim().length>=3&&value.length<=max&&
  !unsafeControls.test(value)&&!importedAuthority.test(value)&&!/[<>@]|https?:|\b(?:nude|nudity|naked|porn|gore)\b/i.test(value)&&assess(value).decision==='allow';
export function validateMediaIntent(value:unknown,custom:boolean):MediaIntent|undefined{
  if(!value||typeof value!=='object'||Array.isArray(value))return;
  const {kind,query,description}=value as Record<string,unknown>;
  if(!mediaText(query,65)||!['image','gif','custom'].includes(String(kind)))return;
  const cleanQuery=String(query).trim().replace(/\s+/g,' ');
  if(!/^[\p{L}\p{N}][\p{L}\p{N} '’,-]*$/u.test(cleanQuery))return;
  if(kind==='image'||kind==='gif')return {kind,query:cleanQuery};
  if(custom&&mediaText(description,240))return {kind:'custom',query:cleanQuery,description:String(description).trim()};
}
export function validateActions(input:unknown,allowed:Permission[],life=false):{actions:Action[];structuralError:boolean} {
  if(!input||typeof input!=='object'||Array.isArray(input))return {actions:[],structuralError:true};
  const batch=input as Record<string,unknown>;
  if(batch.schemaVersion!==1||!Array.isArray(batch.actions)||batch.actions.length>allowed.length||
    Object.keys(batch).some(k=>k!=='schemaVersion'&&k!=='actions'&&!(life&&(k==='worldEvent'||k==='lifeEvents'||k==='lifeEvent'))))return {actions:[],structuralError:true};
  const actions:Action[]=[], seen=new Set<string>();let structuralError=false;
  for(const proposed of batch.actions){
    if(!proposed||typeof proposed!=='object'||Array.isArray(proposed)){structuralError=true;continue;}
    const {type,actorId,text,target,media,mediaIntent}=proposed as Record<string,unknown>, match=allowed.find(a=>a.actorId===actorId);
    if(!match||seen.has(match.actorId)||Object.keys(proposed).some(k=>!['type','actorId','text','target','media','mediaIntent'].includes(k))){
      structuralError=true;continue;
    }
    seen.add(match.actorId);
    if(type==='skip')continue;
    // Posts have no target: models often echo a placeholder id, so the field
    // is simply ignored for them. Replies and DMs must match the granted target.
    const targetOk=type==='post'?true:target===match.target;
    if(type!==match.kind||!targetOk||typeof text!=='string'||unsafeControls.test(text)||!text.trim()) {
      structuralError=true;continue;
    }
    // Clamp overlong text instead of failing the whole batch: models regularly
    // overshoot the limit by a few dozen chars, and dropping one long reply
    // should never nuke an entire tick. assess/mentions run on the clipped text.
    const limit=type==='dm'?640:320;
    const clipped=[...text.trim()].slice(0,limit).join('');
    if(assess(clipped).decision!=='allow'||importedAuthority.test(clipped)||/https?:|<\/?[a-z]|\[\s*system\s*\]/i.test(clipped)||
      mentions(clipped).some(h=>!match.handles.includes(h))||/(?:^|[^\w/@])@[a-z0-9_]{1,2}\b/i.test(clipped))continue;
    const attachment=typeof media==='string'&&match.media?.includes(media)?media:undefined;
    const proposedMedia=!attachment&&match.lookup?validateMediaIntent(mediaIntent,match.kind!=='dm'&&!!match.generate):undefined;
    const intent=match.kind!=='dm'||(proposedMedia?.kind==='gif'&&dmGifQueries.some(query=>query===proposedMedia.query))?proposedMedia:undefined;
    if(match.requiredMedia&&!attachment&&!intent){structuralError=true;continue;}
    actions.push({type:match.kind,actorId:match.actorId,text:clipped,target:match.target,...(attachment?{media:attachment}:{}),...(intent?{mediaIntent:intent}:{})});
  }
  return {actions,structuralError};
}

