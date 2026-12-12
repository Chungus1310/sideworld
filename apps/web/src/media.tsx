import { useState } from 'react';
import { Film,ImagePlus,Link2,Search,Smile,X } from 'lucide-react';
import type { Attachment } from '../../../packages/contracts/src/index.ts';
import { endpoint,mutate,request,useData } from './api.ts';
import { useApp } from './context.tsx';

const mediaUrl=(item:Attachment)=>'/api/v1/media/'+encodeURIComponent(item.id);
const reactions=['😭','💀','👀','🫠','✨','🖤','💜','🔥','🫶','🗡️','🪄','🌙','💬','☔','🍵','🪶'];

export function EmbeddedMedia({item,onRemove}:{item:Attachment;onRemove?:()=>void}){
  const [failed,setFailed]=useState(false);
  return <figure className={'embedded-media'+(onRemove?' attachment-draft':'')}>
    {failed?<figcaption role="status">Couldn’t load {item.alt}.</figcaption>:
      <img src={mediaUrl(item)} alt={item.alt} loading={onRemove?'eager':'lazy'} referrerPolicy="no-referrer" onError={()=>setFailed(true)}/>}
    {!failed&&<figcaption>{item.sourceUrl?<a href={item.sourceUrl} target="_blank" rel="noreferrer">{item.credit}</a>:item.credit} · {item.license}</figcaption>}
    {onRemove&&<button type="button" className="icon-button remove-attachment" aria-label="Remove attachment" onClick={onRemove}><X size={17}/></button>}
  </figure>;
}

export function MediaTools({value,onChange,onInsert,onBusyChange,locked=false}:{value:Attachment|null;onChange:(item:Attachment|null)=>void;onInsert:(text:string)=>void;onBusyChange:(busy:boolean)=>void;locked?:boolean}){
  const {status}=useApp();
  const [panel,setPanel]=useState<'emoji'|'gif'|'image'|'link'|null>(null);
  const [query,setQuery]=useState(''),[url,setUrl]=useState(''),[alt,setAlt]=useState('');
  const [error,setError]=useState(''),[busy,setBusy]=useState(false);
  const [live,setLive]=useState<{gifId:string;title:string;preview:string;page:string}[]|null>(null);
  const [searching,setSearching]=useState(false);
  const gallery=useData<Attachment[]>(panel==='gif'||panel==='image'?'/media/gallery':null);
  const choices=(gallery.data??[]).filter(item=>(panel==='gif')===(item.license==='Reaction GIF'||item.license.includes('GIPHY'))&&
    (item.alt+' '+item.credit).toLowerCase().includes(query.trim().toLowerCase()));
  const open=(next:typeof panel)=>{setError('');setQuery('');setLive(null);setPanel(panel===next?null:next);};
  const attach=(item:Attachment)=>{onChange(item);setPanel(null);setQuery('');setLive(null);};
  const searchLive=async()=>{
    const q=query.trim();
    if(q.length<2||searching||locked)return;
    setSearching(true);setError('');
    try{
      const page=await request<{gifId:string;title:string;preview:string;page:string}[]>(endpoint+'/media/giphy/search?q='+encodeURIComponent(q));
      setLive(page.data);
    }catch(e){setError((e as Error).message);}finally{setSearching(false);}
  };
  const importLive=async(item:{gifId:string;title:string})=>{
    if(busy||locked)return;
    setBusy(true);onBusyChange(true);setError('');
    try{attach(await mutate<Attachment>('/media/giphy','POST',{gifId:item.gifId}));}
    catch(e){setError((e as Error).message);}finally{setBusy(false);onBusyChange(false);}
  };
  const save=async()=>{
    if(busy||locked)return;
    setBusy(true);onBusyChange(true);setError('');
    try{
      attach(await mutate<Attachment>('/media/link','POST',{url,alt}));
      setUrl('');setAlt('');
    }catch(e){setError((e as Error).message);}finally{setBusy(false);onBusyChange(false);}
  };
  return <div className="media-tools">
    {value&&<EmbeddedMedia key={value.id} item={value} onRemove={locked||busy?undefined:()=>onChange(null)}/>}
    <div className="media-buttons" aria-label="Message media">
      <button type="button" className="media-button" aria-pressed={panel==='emoji'} onClick={()=>open('emoji')} disabled={locked||busy}><Smile size={17}/> <span>Emoji</span></button>
      <button type="button" className="media-button" aria-pressed={panel==='gif'} onClick={()=>open('gif')} disabled={locked||busy}><Film size={17}/> <span>GIF</span></button>
      <button type="button" className="media-button" aria-pressed={panel==='image'} onClick={()=>open('image')} disabled={locked||busy}><ImagePlus size={17}/> <span>Image</span></button>
      {!!status?.webMedia&&<button type="button" className="media-button" aria-pressed={panel==='link'} onClick={()=>open('link')} disabled={locked||busy}><Link2 size={17}/> <span>Link</span></button>}
    </div>
    {panel==='emoji'&&<div className="media-picker emoji-picker" aria-label="Pick an emoji">{reactions.map(emoji=><button type="button" key={emoji} disabled={locked} onClick={()=>{onInsert(emoji);setPanel(null);}}>{emoji}</button>)}</div>}
    {(panel==='gif'||panel==='image')&&<div className="media-picker">
      <input type="search" aria-label={panel==='gif'?'Search GIFs':'Search images'} placeholder={panel==='gif'?'Find a reaction GIF':'Find a character image'} value={query} onChange={e=>setQuery(e.target.value)} />
      {gallery.busy&&<p role="status">Loading images…</p>}{gallery.error&&<p role="alert">{gallery.error.message}</p>}
      {gallery.data&&!choices.length&&panel==='image'&&<p>No matches in this collection.</p>}
      {gallery.data&&!choices.length&&panel==='gif'&&query.trim().length>=2&&<button type="button" className="secondary" onClick={searchLive} disabled={searching||locked}>
        <Search size={16}/> {searching?'Searching GIPHY…':`No collection match — search GIPHY for “${query.trim().slice(0,40)}”`}</button>}
      {gallery.data&&!choices.length&&panel==='gif'&&query.trim().length<2&&<p>No matches in this collection. Type to search the collection or GIPHY.</p>}
      <div className="media-grid">{choices.map(item=><button type="button" key={item.id} disabled={locked} onClick={()=>attach(item)} title={item.alt}><img src={mediaUrl(item)} alt={item.alt} loading="lazy"/></button>)}</div>
      {panel==='gif'&&live&&<>
        <p className="muted">GIPHY results — tap to attach (attributed, PG-13 and below).</p>
        {!live.length&&<p>No GIPHY matches. Try fewer words.</p>}
        <div className="media-grid">{live.map(item=><button type="button" key={item.gifId} disabled={locked||busy} onClick={()=>importLive(item)} title={item.title}><img src={item.preview} alt={item.title} loading="lazy" referrerPolicy="no-referrer"/></button>)}</div>
      </>}
      {panel==='image'&&status?.webMedia&&<button type="button" className="text-button" onClick={()=>open('link')} disabled={locked}><Link2 size={16}/> Use an image URL</button>}
    </div>}
    {panel==='link'&&<div className="media-picker media-fields">
      <label>Link<input inputMode="url" value={url} onChange={e=>setUrl(e.target.value)} maxLength={2048} placeholder="https://…"/></label>
      <div className="button-row">
        <button type="button" className="secondary" onClick={()=>{onInsert(url.trim());setPanel(null);setUrl('');}} disabled={busy||locked||!/^https?:\/\/\S+$/i.test(url.trim())}>Insert as link</button>
        <button type="button" className="primary" onClick={save} disabled={busy||locked||!url.trim()||!alt.trim()}>Attach image or GIF</button>
      </div>
      <label>Image description<input value={alt} onChange={e=>setAlt(e.target.value)} maxLength={160} placeholder="Describe the image to attach it"/></label>
    </div>}
    {error&&<p role="alert" className="danger">{error}</p>}
  </div>;
}
