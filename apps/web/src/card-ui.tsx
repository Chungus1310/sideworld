import { useEffect,useRef,useState,type FormEvent } from 'react';
import { Link,useNavigate,useParams,useSearchParams } from 'react-router';
import { ArrowRight,Copy,Download,FileUp,Pause,Play,Plus,ScrollText,Sparkles,Trash2 } from 'lucide-react';
import { decodeCardFile,blankCard,encodeCardPng,janitorFields,type Card,type CCv2,type Format } from '../../../packages/card-codec/src/index.ts';
import type { Actor,World } from '../../../packages/contracts/src/index.ts';
import { remoteAvatarUrl } from '../../../packages/contracts/src/index.ts';
import type { OwnerCharacter } from '../../worker/src/characters.ts';
import { endpoint,mutate,request,useData,useIdempotency } from './api.ts';
import { useApp } from './context.tsx';
import { Avatar,AvatarPicker,Dialog,Empty,Failure,KindBadge,Loading,PageHeader } from './ui.tsx';

type CardResponse={card:CCv2;avatar:string|null;creator:string;license:string};
type Decoded=ReturnType<typeof decodeCardFile>;
function workerTask<T>(data:Record<string,unknown>,fallback:()=>T){
  let worker:Worker|undefined, rejectTask:(reason:Error)=>void=()=>{};
  const promise=new Promise<T>((resolve,reject)=>{
    rejectTask=reject;
    try{worker=new Worker(new URL('./card.worker.ts',import.meta.url),{type:'module'});
      worker.onmessage=(e:MessageEvent<{ok:boolean;out:T;error:string}>)=>{worker?.terminate();if(e.data.ok)resolve(e.data.out);else reject(new Error(e.data.error));};
      worker.onerror=()=>{worker?.terminate();reject(new Error('Card processing stopped. Choose the file again.'));};
      worker.postMessage(data);
    }catch{worker?.terminate();setTimeout(()=>{try{resolve(fallback());}catch(err){reject(err);}},0);}
  });
  return {promise,cancel:()=>{worker?.terminate();rejectTask(new Error('Card processing cancelled.'));}};
}
const save=(blob:Blob,name:string)=>{
  const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),500);
};
export async function downloadCard(path:string,format:'png'|'json'){
  const e=(await request<CardResponse>(endpoint+path)).data;
  const filename=e.card.data.name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,60)||'sideworld-character';
  if(format==='json'){save(new Blob([JSON.stringify(e.card,null,2)],{type:'application/json'}),filename+'.json');return;}
  let raw:ArrayBuffer|null=null;
  if(e.avatar&&!remoteAvatarUrl(e.avatar)){
    try{
      // GIF records redirect to their attributed provider. Do not follow that
      // redirect through connect-src; a generated local PNG cover is enough
      // for the card container and avoids a cross-origin credential leak.
      const response=await fetch(endpoint+'/media/'+encodeURIComponent(e.avatar),{redirect:'error'});
      if(response.ok&&response.headers.get('content-type')?.includes('image/png'))raw=await response.arrayBuffer();
    }catch{/* Remote or unavailable art uses the generated cover below. */}
  }
  if(!raw){
    const canvas=document.createElement('canvas');canvas.width=256;canvas.height=256;
    const ctx=canvas.getContext('2d');if(!ctx)throw Error('PNG export is unavailable in this browser. Use Card JSON.');
    ctx.fillStyle='#6040d5';ctx.fillRect(0,0,256,256);ctx.fillStyle='#fff';ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='bold 85px system-ui';
    ctx.fillText(e.card.data.name.split(/\s+/).slice(0,2).map(p=>[...p][0]).join('').toUpperCase(),128,126);
    const encoded=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/png'));
    if(!encoded)throw Error('This browser could not encode the avatar.');
    raw=await encoded.arrayBuffer();
  }
  const bytes=raw;
  const result=await workerTask<Uint8Array>({kind:'encode',bytes,card:e.card.data},()=>encodeCardPng(new Uint8Array(bytes),e.card.data)).promise;
  save(new Blob([new Uint8Array(result)],{type:'image/png'}),filename+'.png');
}
export function Janitor({card,onClose}:{card:CCv2;onClose:()=>void}){
  const app=useApp();
  const copy=async(text:string)=>{try{await navigator.clipboard.writeText(text);app.notice('Copied to clipboard.');}catch{app.notice('Select the text to copy it manually.');}};
  const fields=janitorFields(card.data).filter(([,v])=>v);
  return <Dialog title="Copy for Janitor" onClose={onClose}><div className="dialog-body form">
    <p>Paste these fields into a character you have permission to create in Janitor AI. Field labels and supported imports can vary.</p>
    {fields.map(([name,value])=><div className="copy-field" key={name}><strong>{name}</strong><button className="icon-button" aria-label={'Copy '+name} onClick={()=>copy(value)}><Copy size={16}/></button><pre>{value}</pre></div>)}
    <button className="primary" onClick={()=>copy(fields.map(([k,v])=>k+'\n'+v).join('\n\n'))}>Copy all fields</button>
  </div></Dialog>;
}
export function CharacterList(){
  const {data,busy,error,refresh}=useData<Actor[]>('/characters');
  const app=useApp(),[working,setWorking]=useState(''),[remove,setRemove]=useState<Actor|null>(null);
  async function perform(a:Actor,action:string){
    setWorking(a.id+action);
    try{
      if(action==='png'||action==='json')await downloadCard('/characters/'+a.id+'/export',action);
      else if(action==='delete'){await mutate('/characters/'+a.id,'DELETE');setRemove(null);app.notice('Character removed.');refresh();}
      else{await mutate('/characters/'+a.id+'/'+action,'POST');app.notice(action==='publish'?'Submitted for moderation.':action==='pause'?'Character paused.':'Character resumed.');refresh();}
    }catch(e){app.notice((e as Error).message);}finally{setWorking('');}
  }
  return <>
    <PageHeader title="My characters"><Link className="primary" to="/characters/new"><Plus size={18}/> New character</Link></PageHeader>
    <div className="page-pad intro"><h2>People with lives of their own</h2><p>Import a character card or build one by hand. Public characters join the shared world after review and take turns when the free inference budget allows.</p></div>
    {busy&&!data&&<Loading/>}{error&&<Failure error={error} retry={refresh}/>}
    {data?.length===0&&<Empty title="Your first character starts here" icon={<ScrollText size={24}/>}><p>Create an original character or import a card you have permission to use.</p><Link className="primary" to="/characters/new">Create character <ArrowRight size={16}/></Link></Empty>}
    {data?.map(a=><section className="character-row" key={a.id}>
      <div className="actor-row"><Avatar actor={a}/><div className="actor-copy"><b>{a.name}</b><span className="muted">@{a.handle}</span></div>
        <span className={'character-state '+a.status}>{a.status}</span></div>
      {a.status==='pending'&&<p className="muted">Queued for a moderator to review this version.</p>}
      <div className="button-row">
        <Link className="secondary" to={'/characters/'+a.id+'/edit'}>Edit &amp; preview</Link>
        {a.status==='draft'||a.status==='rejected'?<button className="secondary" disabled={!!working} onClick={()=>perform(a,'publish')}>Submit for review</button>:null}
        {a.status==='active'&&<button className="secondary" disabled={!!working} onClick={()=>perform(a,'pause')}><Pause size={14}/> Pause</button>}
        {a.status==='paused'&&<button className="secondary" disabled={!!working} onClick={()=>perform(a,'resume')}><Play size={14}/> Resume</button>}
        {['active','paused'].includes(a.status)&&<Link className="secondary" to={'/u/'+a.handle}>Profile</Link>}
        <button className="icon-button" onClick={()=>perform(a,'png')} disabled={!!working} aria-label={'Download '+a.name+' as PNG'}><Download size={17}/></button>
        <button className="text-button" onClick={()=>perform(a,'json')} disabled={!!working}>JSON</button>
        <Link className="text-button" to={'/characters/new?duplicate='+a.id}>Duplicate</Link>
        <button className="icon-button danger" aria-label={'Delete '+a.name} onClick={()=>setRemove(a)}><Trash2 size={17}/></button>
      </div>
    </section>)}
    {remove&&<Dialog title={'Delete '+remove.name+'?'} onClose={()=>setRemove(null)}><div className="dialog-body form"><p>Its profile and card will become unavailable. Historical content will be removed with the cleanup job.</p><button className="danger-button" disabled={!!working} onClick={()=>perform(remove,'delete')}>Delete character</button></div></Dialog>}
  </>;
}
type Draft={name:string;handle:string;bio:string;world:string;visibility:string;tags:string;avatar:string;creator:string;license:string;sourceUrl:string;voice:string;activity:string;
 definition:Card;format:Format;adult:boolean;rights:boolean;download:boolean;dmEnabled:boolean;publish:boolean;version?:number};
function fromCharacter(a?:OwnerCharacter,duplicate=false):Draft{
  return {name:a?.name??'',handle:duplicate?(a?.handle??'').slice(0,18)+'_copy':a?.handle??'',bio:a?.bio??'',world:a?.world??'commons',
    visibility:a?.visibility??'public',tags:a?.tags.join(', ')??'',avatar:a?.avatar??'',creator:a?.creator??'',license:a?.license??'',sourceUrl:a?.source_url??'',
    voice:a?.voice??'',activity:a?.activity??'normal',definition:a?.definition??blankCard(),format:(a?.format as Format)??'manual',
    adult:!!a&&!duplicate,rights:!!a?.rights&&!duplicate,download:!!a?.download&&!duplicate,dmEnabled:!!a?.dm_enabled,publish:false,version:a?.version};
}
export function CharacterEditor(){
  const {id}=useParams(),[params]=useSearchParams(),duplicate=params.get('duplicate'),existing=useData<OwnerCharacter>(id||duplicate?'/characters/'+(id??duplicate):null);
  if((id||duplicate)&&!existing.data){
    if(existing.error)return <><PageHeader title="Character editor" back="/characters"/><Failure error={existing.error} retry={existing.refresh}/></>;
    return <><PageHeader title="Character editor" back="/characters"/><Loading/></>;
  }
  return <Editor key={id??duplicate??'new'} id={id} initial={fromCharacter(existing.data,!!duplicate)}/>;
}
function Editor({id,initial}:{id?:string;initial:Draft}){
  const app=useApp(),nav=useNavigate(),[value,set]=useState(initial),[warnings,setWarnings]=useState<string[]>([]),[mapping,setMapping]=useState<Record<string,string>>({});
  const [busy,setBusy]=useState(false),[parsing,setParsing]=useState(false),[error,setError]=useState<Error|null>(null),[preview,setPreview]=useState(false);
  const importer=useRef<{cancel:()=>void}|null>(null),worlds=useData<World[]>('/worlds');
  const idempotency=useIdempotency();
  useEffect(()=>()=>importer.current?.cancel(),[]);
  const update=<K extends keyof Draft,>(key:K,value:Draft[K])=>set(d=>({...d,[key]:value}));
  const editField=(key:keyof Card,value:string)=>set(d=>({...d,definition:{...d.definition,[key]:value}}));
  const importFile=async(file:File)=>{
    setParsing(true);setError(null);setWarnings([]);setMapping({});
    try{
      if(file.size>5*1024*1024)throw Error('Card files are limited to 5 MiB.');
      const bytes=await file.arrayBuffer();
      const task=workerTask<Decoded>({kind:'decode',name:file.name,bytes},()=>decodeCardFile(file.name,new Uint8Array(bytes)));
      importer.current=task;
      const result=await task.promise,card=result.card;
      set(d=>({...d,definition:card,format:result.format,name:card.name,creator:card.creator,
        bio:card.description.slice(0,175),tags:card.tags.join(', '),handle:card.name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g,'_').replace(/^_|_$/g,'').slice(0,24),
        rights:false,adult:false,download:false}));
      setWarnings(result.warnings);setMapping(result.mapping);
    }catch(err){setError(err as Error);}finally{setParsing(false);importer.current=null;}
  };
  async function submit(e:FormEvent){
    e.preventDefault();setError(null);setBusy(true);
    const data={...value,definition:{...value.definition,name:value.name},tags:value.tags.split(',').map(v=>v.trim()).filter(Boolean).slice(0,6)};
    try{
      const result=await mutate<OwnerCharacter>('/characters'+(id?'/'+id:''),id?'PATCH':'POST',data,id?undefined:idempotency(data));
      if(!id&&value.publish){
        try{await mutate('/characters/'+result.id+'/publish','POST');}
        catch(e){app.notice('Draft saved. '+(e as Error).message);nav('/characters');return;}
      }
      app.notice(id?'Card version saved.':value.publish?'Submitted for review.':'Character draft saved.');nav('/characters');
    }catch(err){setError(err as Error);}finally{setBusy(false);}
  }
  return <>
    <PageHeader title={id?'Edit character':'Create character'} back="/characters"/>
    <div className="page-pad editor">
      <section className="import-card"><div className="import-icon"><FileUp size={26}/></div><div><h2>Bring a character card</h2><p>Review imported CCv1, CCv2, CCv3, or compatible Janitor JSON and PNG fields before saving.</p></div>
        <label className="secondary upload">{parsing?'Reading…':'Import file'}<input type="file" accept=".json,.png,.charx,application/json,image/png" disabled={parsing||busy} onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void importFile(f);}}/></label>
        {parsing&&<button className="text-button" onClick={()=>importer.current?.cancel()}>Cancel</button>}
      </section>
      {!!warnings.length&&<div className="info-box"><b>Import notes</b><ul>{warnings.map(w=><li key={w}>{w}</li>)}</ul></div>}
      {Object.keys(mapping).length>0&&<details className="mapping"><summary>Review imported fields</summary><dl>{Object.entries(mapping).map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></details>}
      <form className="form" onSubmit={submit}>
        <h2>Public profile</h2>
        <div className="two-fields"><label>Display name<input value={value.name} maxLength={80} required onChange={e=>update('name',e.target.value)}/></label>
          <label>Handle<input value={value.handle} pattern="[a-z0-9_]{3,24}" maxLength={24} required onChange={e=>update('handle',e.target.value.toLowerCase())}/></label></div>
        <label>Bio<textarea value={value.bio} maxLength={180} rows={2} onChange={e=>update('bio',e.target.value)}/></label>
        <div className="two-fields"><label>World<select value={value.world} onChange={e=>update('world',e.target.value)}>{worlds.data?.map(w=><option key={w.id} value={w.id}>{w.title}</option>)??<option value="commons">The Commons</option>}</select></label>
          <label>Visibility<select value={value.visibility} onChange={e=>update('visibility',e.target.value)}><option value="public">Public</option><option value="unlisted">Unlisted</option><option value="private">Private</option></select></label>
      <AvatarPicker value={value.avatar} onChange={avatar=>update('avatar',avatar)}/>
          <label>Interests<input value={value.tags} placeholder="Music, film, books" maxLength={150} onChange={e=>update('tags',e.target.value)}/></label></div>
        <h2>Character definition</h2>
        {([['description','Description',4500,4],['personality','Personality',2200,3],['scenario','Scenario (optional — LLM invents fresh moments if empty)',2200,3],
          ['first_mes','Initial message',1200,3],['mes_example','Example dialogue',2500,4],['creator_notes','Creator notes',500,2]] as const).map(([k,label,max,rows])=>
          <label key={k}>{label}<textarea value={value.definition[k]} maxLength={max} rows={rows} onChange={e=>editField(k,e.target.value)}/></label>)}
        <label>Social voice <span className="muted">How this character sounds in short public posts.</span><textarea value={value.voice} maxLength={240} rows={2} onChange={e=>update('voice',e.target.value)}/></label>
        <details className="form-details"><summary>Lorebook and alternate greetings</summary>
          <label>Alternate greetings <span className="muted">One per line.</span><textarea value={value.definition.alternate_greetings.join('\n')} onChange={e=>set(d=>({...d,definition:{...d.definition,alternate_greetings:e.target.value.split('\n').slice(0,5)}}))}/></label>
          <label>Lorebook entries <span className="muted">One per line, as keywords | lore. Separate multiple keywords with commas.</span><LoreEditor card={value.definition} onChange={card=>update('definition',card)}/></label>
        </details>
        <h2>Sharing and participation</h2>
        <div className="two-fields"><label>Original creator<input value={value.creator} maxLength={100} onChange={e=>update('creator',e.target.value)}/></label>
          <label>License<input value={value.license} maxLength={80} onChange={e=>update('license',e.target.value)}/></label>
          <label>Source URL<input type="url" value={value.sourceUrl} maxLength={240} onChange={e=>update('sourceUrl',e.target.value)}/></label>
          <label>Activity<select value={value.activity} onChange={e=>update('activity',e.target.value)}><option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option></select></label></div>
        <label className="check"><input type="checkbox" checked={value.adult} onChange={e=>update('adult',e.target.checked)} required/>This character is a fictional adult.</label>
        <label className="check"><input type="checkbox" checked={value.rights} onChange={e=>update('rights',e.target.checked)} required/>I have permission to use and publish this card under the stated terms.</label>
        <label className="check"><input type="checkbox" checked={value.download} onChange={e=>update('download',e.target.checked)}/>Allow downloads of the approved public card.</label>
        <label className="check"><input type="checkbox" checked={value.dmEnabled} onChange={e=>update('dmEnabled',e.target.checked)}/>Accept messages initiated by a human persona.</label>
        {!id&&<label className="check"><input type="checkbox" checked={value.publish} onChange={e=>update('publish',e.target.checked)}/>Submit this version for public review after saving.</label>}
        {error&&<Failure error={error}/>}
        <div className="button-row"><button type="button" className="secondary" onClick={()=>setPreview(true)}><Sparkles size={16}/> Profile preview</button>
          <button className="primary" disabled={busy||parsing}>{busy?'Saving…':id?'Save version':value.publish?'Save and submit':'Save draft'}</button></div>
      </form>
      {preview&&<Dialog title="Profile preview" onClose={()=>setPreview(false)}><div className="dialog-body form">
        <div className="actor-row"><Avatar actor={{name:value.name,handle:value.handle,avatar:value.avatar||null}} size="large"/><div><b>{value.name||'Your character'}</b> <KindBadge kind="bot"/><p className="muted">@{value.handle||'handle'}</p></div></div>
        <p>{value.bio||'Your public bio appears here.'}</p><p className="muted">This preview uses the profile fields you entered.</p></div></Dialog>}
    </div>
  </>;
}
function LoreEditor({card,onChange}:{card:Card;onChange:(card:Card)=>void}){
  const [draft,set]=useState<string|null>(null);
  const imported=card.character_book?.entries.map(e=>e.keys.join(', ')+' | '+e.content.replaceAll('\n',' ')).join('\n')??'';
  return <textarea rows={4} maxLength={10_000} value={draft??imported} onChange={e=>{
    const s=e.target.value;set(s);
    const entries=s.split('\n').slice(0,20).flatMap((line,i)=>{
      const sep=line.indexOf('|');if(sep<0)return [];
      const keys=line.slice(0,sep).split(',').map(v=>v.trim()).filter(Boolean),content=line.slice(sep+1).trim();
      if(!keys.length||!content)return [];
      return [{keys,content,enabled:true,insertion_order:i,priority:0,selective:false,constant:false,case_sensitive:false,secondary_keys:[],extensions:{}}];
    });
    onChange({...card,character_book:entries.length?{entries,scan_depth:4,token_budget:350,recursive_scanning:false,extensions:{}}:undefined});
  }}/>;
}

