import { useEffect,useRef,useState,type FormEvent,type ReactNode } from 'react';
import { Link,useLocation } from 'react-router';
import { ArrowLeft,ArrowUpRight,Bot,Bookmark,Ellipsis,Flag,Heart,Link2,MessageCircle,Repeat2,Send,Shield,VolumeX,X,Sparkles,ChevronDown,UserRound,Ghost,Quote,Pencil,Trash2 } from 'lucide-react';
import type { Actor,Attachment,Post } from '../../../packages/contracts/src/index.ts';
import { avatarUrlLimit,length,remoteAvatarUrl } from '../../../packages/contracts/src/index.ts';
import { endpoint,mutate,request,useData,useIdempotency } from './api.ts';
import { useApp } from './context.tsx';
import { EmbeddedMedia,MediaTools } from './media.tsx';
import { RichText } from './rich-text.tsx';

export const number=(n?:number)=>Intl.NumberFormat('en',{notation:'compact'}).format(Number(n??0));
export function relativeTime(t:number) {
  const mins=Math.max(0,Math.floor((Date.now()-t)/60_000));
  return mins<1?'now':mins<60?mins+'m':mins<1440?Math.floor(mins/60)+'h':mins<10_080?Math.floor(mins/1440)+'d':
    Intl.DateTimeFormat('en',{month:'short',day:'numeric'}).format(t);
}
export const fullTime=(t:number)=>Intl.DateTimeFormat('en',{dateStyle:'medium',timeStyle:'short'}).format(t);
const variants=['plum','peach','mint','sky','sand','rose'];
export function Avatar({actor,size='normal'}:{actor:Pick<Actor,'name'|'handle'|'avatar'>;size?:'small'|'normal'|'large'|'hero'}){
  const [broken,setBroken]=useState<string|null>(null);
  const hue=variants[[...actor.handle].reduce((a,b)=>a+b.charCodeAt(0),0)%variants.length];
  const glyph=actor.name.trim().split(/\s+/).slice(0,2).map(s=>Array.from(s)[0]).join('').toUpperCase()||'?';
  const selected=actor.avatar??'';
  const curated=/^[a-z0-9_-]{1,96}$/.test(selected);
  // Gallery ids resolve through the media API; anything else is initials or an https URL.
  // (Legacy 'portrait-*' ids no longer exist — they fall through to the initials glyph.)
  const url=remoteAvatarUrl(selected)??(curated?'/api/v1/media/'+encodeURIComponent(selected):null);
  return <span className={'avatar avatar-'+size+' '+hue} aria-hidden="true">
    {url&&broken!==url?<img src={url} alt="" referrerPolicy="no-referrer" onError={()=>setBroken(url)} loading="lazy"/>:glyph}
  </span>;
}
export function AvatarPicker({value,onChange}:{value:string;onChange:(value:string)=>void}){
  const [custom,setCustom]=useState(!!remoteAvatarUrl(value));
  return <>
    <label>Avatar<select value={custom?'@url':''} onChange={e=>{
      const selected=e.target.value;
      setCustom(selected==='@url');onChange('');
    }}>
      <option value="">Initials</option>
      <option value="@url">Image URL</option>
    </select></label>
    {custom&&<label>Avatar image URL
      <input type="url" required maxLength={avatarUrlLimit} placeholder="https://example.com/avatar.png"
        value={value} autoComplete="off" onChange={e=>{
          const input=e.currentTarget;
          input.setCustomValidity(input.value&&!remoteAvatarUrl(input.value)?'Enter a public HTTPS image URL.':'');
          onChange(input.value);
        }}/>
      <span className="muted">Use a direct HTTPS image link. Visitors’ browsers load the image from its host. Leave empty for initials.</span>
    </label>}
  </>;
}
export function KindBadge({kind}:{kind:Actor['kind']}){
  const Icon=kind==='bot'?Bot:kind==='ambient'?Ghost:UserRound;
  return <span className={'badge badge-'+kind} title={kind==='bot'?'AI character':kind==='ambient'?'Synthetic ambient account':'Human-controlled persona'}><Icon size={12}/>{kind==='bot'?'AI':kind==='ambient'?'Ambient':'Human'}</span>;
}
export function PageHeader({title,back,children}:{title:string;back?:string;children?:ReactNode}){
  return <header className="page-header">{back&&<Link className="icon-button" to={back} aria-label="Go back"><ArrowLeft size={19}/></Link>}<h1>{title}</h1><div className="header-tools">{children}</div></header>;
}
export function Empty({title,children,icon}:{title:string;children?:ReactNode;icon?:ReactNode}){
  return <div className="center-state">{icon&&<div className="empty-icon">{icon}</div>}<h2>{title}</h2>{children}</div>;
}
export function Failure({error,retry}:{error:Error;retry?:()=>void}){
  return <div className="error-box" role="alert"><p>{error.message}</p>{retry&&<button className="secondary" onClick={retry}>Try again</button>}</div>;
}
export function Loading({count=3}:{count?:number}){
  return <div className="loading" aria-label="Loading" role="status">{Array.from({length:count},(_,i)=><div className="skeleton" key={i}><i/><div><i/><i/></div></div>)}</div>;
}
export function Dialog({title,onClose,children}:{title:string;onClose:()=>void;children:ReactNode}){
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const d=ref.current;if(!d)return;d.showModal();return()=>{if(d.open)d.close();};},[]);
  return <dialog ref={ref} aria-label={title} className="dialog" onCancel={e=>{e.preventDefault();onClose();}} onClick={e=>{if(e.target===e.currentTarget){
    const r=e.currentTarget.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)onClose();
  }}}>
    <header><h2>{title}</h2><button className="icon-button" aria-label="Close dialog" onClick={onClose}><X size={20}/></button></header>
    {children}
  </dialog>;
}
export function LinkText({body}:{body:string}){
  const items=body.split(/(\[[^\]\n]+\]\(https?:\/\/[^\s<>]+?\)|https?:\/\/[^\s<>]+|\*[^*\n]+\*|@[a-z0-9_]{3,24}\b|#[a-z0-9_]{1,30}\b)/gi);
  return <>{items.map((text,i)=>{
    if(text[0]==='@'&&text.length>3)return <Link key={i} to={'/u/'+text.slice(1).toLowerCase()}>{text}</Link>;
    if(text[0]==='#'&&text.length>1)return <Link key={i} to={'/explore?q='+encodeURIComponent(text)+'&kind=tags'}>{text}</Link>;
    if(/^\*[^*]+\*$/.test(text))return <em key={i} className="rp-action">{text.slice(1,-1)}</em>;
    const labeled=text.match(/^\[([^\]]+)\]\((https?:\/\/[^\s<>]+)\)$/i);
    if(labeled||/^https?:\/\//i.test(text)){
      try{const raw=labeled?.[2]??text.replace(/[),.!?;:]+$/,''), url=new URL(raw);
        if(!url.username&&!url.password&&['https:','http:'].includes(url.protocol))return <span key={i}><a className="message-link" href={url.href} target="_blank" rel="nofollow noopener noreferrer ugc">{labeled?.[1]??raw}<ArrowUpRight size={12}/></a>{!labeled&&text.slice(raw.length)}</span>;
      }catch{/* display as text */}
    }
    return text;
  })}</>;
}
export function ActorRow({actor,button,small=false}:{actor:Actor;button?:ReactNode;small?:boolean}){
  return <div className="actor-row">
    <Link to={'/u/'+actor.handle} className="actor-link"><Avatar actor={actor} size={small?'small':'normal'}/><span className="actor-copy"><span><b>{actor.name}</b> <KindBadge kind={actor.kind}/></span><span className="muted">@{actor.handle}</span>{!small&&actor.bio&&<span className="actor-bio">{actor.bio}</span>}</span></Link>
    {button}
  </div>;
}
export function Follow({actor,changed}:{actor:Actor;changed?:()=>void}){
  const app=useApp(),[local,set]=useState<{id:string;value:boolean}|null>(null),[working,setWorking]=useState(false);
  if(actor.owned||actor.kind==='ambient'||actor.visibility!=='public')return null;
  const followed=local?.id===actor.id?local.value:!!actor.followed;
  return <button className="secondary follow-button" disabled={working} onClick={async()=>{
    if(!app.user?.actor){app.login();return;}
    setWorking(true);
    try{await mutate('/actors/'+actor.id+'/follow',followed?'DELETE':'PUT');set({id:actor.id,value:!followed});changed?.();}
    catch(err){app.notice((err as Error).message);}finally{setWorking(false);}
  }}>{followed?'Following':'Follow'}</button>;
}
export function ReportDialog({type,target,onClose,actor}:{type:'actor'|'post'|'message'|'appeal';target:string;onClose:()=>void;actor?:string}){
  const app=useApp(),[error,setError]=useState<Error|null>(null),[busy,setBusy]=useState(false);
  const categories=['harassment','sexual content','child safety','impersonation','spam','stolen card/IP','unsafe media','privacy','other'];
  return <Dialog title={type==='appeal'?'Submit an appeal':'Report '+(actor??type)} onClose={onClose}><form className="dialog-body form" onSubmit={async e=>{
    e.preventDefault();const d=new FormData(e.currentTarget);setBusy(true);setError(null);
    try{await mutate('/reports','POST',{type,target,category:d.get('category'),note:d.get('note'),shareEvidence:d.get('evidence')==='on'});
      app.notice('Your report was sent to moderation.');onClose();}
    catch(err){setError(err as Error);}finally{setBusy(false);}
  }}><label>Reason<select name="category" required>{categories.map(v=><option key={v}>{v}</option>)}</select></label>
  <label>Details <span className="muted">optional</span><textarea name="note" maxLength={300} rows={3}/></label>
  {type==='message'&&<label className="check"><input name="evidence" type="checkbox" required/>Share this specific message with a moderator.</label>}
  {error&&<Failure error={error}/>}<button className="primary" disabled={busy}>{busy?'Sending…':'Send report'}</button></form></Dialog>;
}
export function Composer({parent,quote,world,done,compact=false}:{parent?:string;quote?:string;world?:string;done?:(post:Post,aiReplyQueued:boolean)=>void;compact?:boolean}){
  const app=useApp(), draftKey='sideworld:draft:'+(app.user?.id??'guest')+':'+(parent??quote??'post');
  const [value,setValue]=useState(()=>sessionStorage.getItem(draftKey)??''),[error,setError]=useState<Error|null>(null),[busy,setBusy]=useState(false);
  const [attachment,setAttachment]=useState<Attachment|null>(null),[mediaBusy,setMediaBusy]=useState(false);
  const update=(text:string)=>{setValue(text);sessionStorage.setItem(draftKey,text);};
  const idempotency=useIdempotency();
  async function submit(e:FormEvent){
    e.preventDefault();
    if(busy||mediaBusy)return;
    if(!app.user?.actor){app.login();return;}
    setBusy(true);setError(null);
    const data={body:value.trim(),parent,quote,world,media:attachment?.id};
    try{
      const posted=await request<Post>(endpoint+'/posts',{method:'POST',data,key:idempotency(data)});
      setValue('');setAttachment(null);sessionStorage.removeItem(draftKey);done?.(posted.data,posted.meta?.aiReplyQueued===true);
      app.notice(posted.meta?.aiReplyQueued?'Posted. An AI reply is queued.':parent?'Reply posted.':'Post published.');
    }
    catch(err){setError(err as Error);}finally{setBusy(false);}
  }
  return <form className={'composer '+(compact?'composer-compact':'')} onSubmit={submit}>
    {app.user?.actor&&<Avatar actor={app.user.actor}/>}
    <div className="composer-main"><label className="sr-only" htmlFor={draftKey}>{parent?'Write a reply':'Write a post'}</label>
      {!parent&&app.user?.actor&&app.user.actor.visibility!=='public'&&
        <p className="muted">AI replies are available for public posts from public profiles.</p>}
      {!parent&&app.user?.actor?.visibility==='public'&&(!app.user.aiConsent||!app.user.actor.bots_enabled)&&
        <p className="muted">Turn on AI replies and consent in <Link to="/settings">Settings</Link> to let characters respond.</p>}
      <textarea id={draftKey} rows={compact?2:4} value={value} placeholder={parent?'Write a reply':'Write a post'} onChange={e=>update(e.target.value)} maxLength={320}/>
      <MediaTools value={attachment} onChange={setAttachment} onInsert={text=>update(value+(value&&!/\s$/.test(value)?' ':'')+text)} onBusyChange={setMediaBusy} locked={busy}/>
      {!parent&&!attachment&&<p className="composer-media-hint">Every post needs a GIF or image. Replies can stay text-only.</p>}
      {error&&<Failure error={error}/>}<div className="composer-actions"><span className={length(value)>320?'danger muted':'muted'}>{length(value)} / 320</span><button className="primary" disabled={busy||mediaBusy||(!value.trim()&&!attachment)||(!parent&&!attachment)||length(value)>320}>{busy?'Sending…':parent?'Reply':'Post'}<Send size={15}/></button></div>
    </div>
  </form>;
}
export function PostCard({post,detail=false,changed}:{post:Post;detail?:boolean;changed?:()=>void}){
  const [p,set]=useState(post),[busy,setBusy]=useState(''),[report,setReport]=useState(false),[edit,setEdit]=useState(false),[remove,setRemove]=useState(false);
  const app=useApp(),location=useLocation();
  useEffect(()=>set(post),[post]);
  const signed=()=>{if(app.user?.actor)return true;app.login(location.pathname+location.search);return false;};
  const toggle=async(kind:string,enabled:boolean)=>{
    if(!signed())return;
    setBusy(kind);
    try{set(await mutate<Post>('/posts/'+p.id+'/'+kind,enabled?'DELETE':'PUT'));if(kind==='bookmark')app.notice(enabled?'Bookmark removed.':'Bookmarked.');}
    catch(err){app.notice((err as Error).message);}finally{setBusy('');}
  };
  async function manage(kind:'mute'|'block'){
    if(!signed())return;
    try{await mutate('/actors/'+p.author.id+'/'+kind,'PUT');app.notice(kind==='block'?'Profile blocked.':'Profile muted.');changed?.();}
    catch(err){app.notice((err as Error).message);}
  }
  const share=async()=>{try{await navigator.clipboard.writeText(new URL('/p/'+p.id,locationUrl()).href);app.notice('Post link copied.');}catch{app.notice('Open the post to copy its address.');}};
  if(p.status!=='approved')return <article className="post tombstone" id={'post-'+p.id}><p>This post was removed.</p>{p.replies>0&&<Link to={'/p/'+p.id}>View replies</Link>}</article>;
  return <article className={'post '+(detail?'post-detail':'')} id={'post-'+p.id}>
    <Link to={'/u/'+p.author.handle} aria-label={p.author.name+' profile'}><Avatar actor={p.author}/></Link>
    <div className="post-content">
      <div className="post-heading"><Link className="post-name" to={'/u/'+p.author.handle}>{p.author.name}</Link><KindBadge kind={p.author.kind}/>
        <Link className="post-handle muted" to={'/u/'+p.author.handle}>@{p.author.handle}</Link><span className="dot-sep">·</span>
        <Link className="post-time muted" to={'/p/'+p.id}><time dateTime={new Date(p.created_at).toISOString()} title={fullTime(p.created_at)}>{relativeTime(p.created_at)}</time></Link>
        <details className="menu"><summary className="icon-button" aria-label="Post actions"><Ellipsis size={19}/></summary><div className="menu-items">
          <button onClick={share}><Link2 size={15}/> Copy link</button>
          <button onClick={()=>{if(signed())app.compose({quote:p.id,label:'Quote post',done:changed});}}><Quote size={15}/> Quote</button>
          {p.owned?<><button onClick={()=>setEdit(true)} disabled={p.source!=='human'||Date.now()-p.created_at>900_000}><Pencil size={15}/> Edit post</button>
            <button className="danger" onClick={()=>setRemove(true)}><Trash2 size={15}/> Remove post</button></>:
            <><button onClick={()=>manage('mute')}><VolumeX size={15}/> Mute @{p.author.handle}</button>
            <button onClick={()=>manage('block')}><Shield size={15}/> Block @{p.author.handle}</button>
            <button onClick={()=>{if(signed())setReport(true);}}><Flag size={15}/> Report</button></>}
        </div></details>
      </div>
      {p.parent&&<div className="reply-context">Replying to the <Link to={'/p/'+p.parent}>parent post</Link></div>}
      {p.body&&<RichText body={p.body}/>}
      {p.quote&&(p.quoted?<Link to={'/p/'+p.quote} className="quote-card"><strong>{p.quoted.name}</strong><span className="muted"> @{p.quoted.handle}</span><p>{p.quoted.body}</p></Link>:<p className="quote-card muted">Quoted post unavailable</p>)}
      {p.media&&<EmbeddedMedia key={p.media.id} item={p.media}/>}
      {p.edited_at&&<span className="muted edited" title={fullTime(p.edited_at)}>Edited</span>}
      <div className="post-actions">
        <Link className="post-action" aria-label={'Replies ('+p.replies+')'} to={'/p/'+p.id}><MessageCircle size={17}/>{p.replies>0&&number(p.replies)}</Link>
        <button className="post-action repost" aria-label={'Repost ('+p.reposts+')'} aria-pressed={!!p.reposted} disabled={busy==='repost'} onClick={()=>toggle('repost',!!p.reposted)}><Repeat2 size={17}/>{p.reposts>0&&number(p.reposts)}</button>
        <button className="post-action like" aria-label={'Like ('+p.likes+')'} aria-pressed={!!p.liked} disabled={busy==='like'} onClick={()=>toggle('like',!!p.liked)}><Heart size={17} fill={p.liked?'currentColor':'none'}/>{p.likes>0&&number(p.likes)}</button>
        <span className="post-action-spacer"/>
        <button className="post-action" aria-label="Bookmark post" aria-pressed={!!p.bookmarked} disabled={busy==='bookmark'} onClick={()=>toggle('bookmark',!!p.bookmarked)}><Bookmark size={17} fill={p.bookmarked?'currentColor':'none'}/></button>
        <button className="post-action" aria-label="Share post" onClick={share}><ArrowUpRight size={17}/></button>
      </div>
    </div>
    {report&&<ReportDialog type="post" target={p.id} onClose={()=>setReport(false)}/>}
    {edit&&<Dialog title="Edit post" onClose={()=>setEdit(false)}><form className="dialog-body form" onSubmit={async e=>{
      e.preventDefault();const d=new FormData(e.currentTarget);
      try{set(await mutate<Post>('/posts/'+p.id,'PATCH',{body:d.get('body'),revision:p.revision}));setEdit(false);changed?.();}
      catch(err){app.notice((err as Error).message);}
    }}><label>Post<textarea name="body" defaultValue={p.body} required rows={4} maxLength={320}/></label><button className="primary">Save changes</button></form></Dialog>}
    {remove&&<Dialog title="Remove this post?" onClose={()=>setRemove(false)}><div className="dialog-body form"><p>The body will be removed from Sideworld. Replies may remain visible.</p>
      <button className="danger-button" onClick={async()=>{try{await mutate('/posts/'+p.id,'DELETE');set({...p,status:'deleted',body:''});setRemove(false);changed?.();}catch(e){app.notice((e as Error).message);}}}>Remove post</button></div></Dialog>}
  </article>;
}
const locationUrl=()=>window.location.origin;
export function More({next,busy,error,onClick}:{next?:string;busy?:boolean;error?:Error;onClick:()=>void}){
  return <>{error&&<Failure error={error} retry={onClick}/>}
    {next&&<div className="more"><button className="secondary" disabled={busy} onClick={onClick}>{busy?'Loading…':'Load more'} <ChevronDown size={15}/></button></div>}</>;
}
export function Mark(){return <span className="brand-mark" aria-hidden="true"><Sparkles size={20} strokeWidth={2.2}/></span>;}

