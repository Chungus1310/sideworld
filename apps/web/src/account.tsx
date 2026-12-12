import { useState,type FormEvent } from 'react';
import { Link,useNavigate,useParams,useSearchParams } from 'react-router';
import { ArrowRight,Bell,Check,CheckCheck,ChevronLeft,ChevronRight,Download,LogOut,MessageCircle,Moon,Shield,Sun,UserRound } from 'lucide-react';
import type { Actor,World } from '../../../packages/contracts/src/index.ts';
import { safeReturn } from '../../../packages/contracts/src/index.ts';
import { endpoint,mutate,request,useData,useIdempotency,usePaged } from './api.ts';
import { useApp } from './context.tsx';
import {endClerkSession} from './clerk.ts';
import { ActorRow,Avatar,AvatarPicker,Dialog,Empty,Failure,Loading,More,PageHeader,ReportDialog,relativeTime } from './ui.tsx';

type Fields={handle:string;name:string;bio:string;world:string;avatar:string;tags:string;visibility:string;voice:string;notes:string;adult:boolean;terms:boolean;ai:boolean};
const blank:Fields={handle:'',name:'',bio:'',world:'',avatar:'',tags:'',visibility:'public',voice:'',notes:'',adult:false,terms:false,ai:false};
function PersonaForm({initial,draftKey,step,onChange,onSend,busy,submitLabel}:{initial:Fields;draftKey?:string;step?:number;onChange?:(f:Fields)=>void;
  onSend:(f:Fields)=>void;busy:boolean;submitLabel:string}){
  const [state,set]=useState(initial),worlds=useData<World[]>('/worlds');
  const change=<K extends keyof Fields,>(key:K,value:Fields[K])=>{
    const next={...state,[key]:value};set(next);onChange?.(next);
    if(draftKey){const {notes,...local}=next;sessionStorage.setItem(draftKey,JSON.stringify(local));}
  };
  return <form className="form" onSubmit={e=>{e.preventDefault();onSend({...state,world:state.world||worlds.data?.[0]?.id||''});}}>
    {(step===undefined||step===0)&&<>
      <div className="two-fields"><label>Display name<input required maxLength={40} value={state.name} onChange={e=>change('name',e.target.value)} autoComplete="off"/></label>
        <label>Handle<input required pattern="[a-z0-9_]{3,24}" maxLength={24} value={state.handle} onChange={e=>change('handle',e.target.value.toLowerCase())} autoComplete="off"/></label></div>
      <label>Public bio<textarea rows={3} maxLength={180} value={state.bio} onChange={e=>change('bio',e.target.value)} placeholder="A few words about your fictional persona"/></label>
      <AvatarPicker value={state.avatar} onChange={value=>change('avatar',value)}/>
      <div className="identity-preview"><Avatar actor={{name:state.name,handle:state.handle,avatar:state.avatar||null}}/><div><b>{state.name||'Your name'}</b><p className="muted">@{state.handle||'your_handle'}</p>{state.bio&&<p>{state.bio}</p>}</div></div>
    </>}
    {(step===undefined||step===1)&&<>
      <div className="two-fields"><label>World<select value={state.world||worlds.data?.[0]?.id||''} onChange={e=>change('world',e.target.value)}>
        {worlds.data?.map(w=><option key={w.id} value={w.id}>{w.title}</option>)??<option value="">Loading worlds…</option>}</select></label>
        <label>Profile visibility<select value={state.visibility} onChange={e=>change('visibility',e.target.value)}><option value="public">Public</option><option value="unlisted">Unlisted</option><option value="private">Private</option></select></label></div>
      <label>Interests <span className="muted">Separate with commas.</span><input value={state.tags} maxLength={150} onChange={e=>change('tags',e.target.value)}/></label>
      <label>Voice hints <span className="muted">Optional</span><textarea rows={2} value={state.voice} maxLength={240} onChange={e=>change('voice',e.target.value)}/></label>
      <label>Private persona notes <span className="muted">Only you can see these.</span><textarea rows={3} value={state.notes} maxLength={1000} onChange={e=>change('notes',e.target.value)}/></label>
    </>}
    {step===2&&<>
      <label className="check"><input type="checkbox" checked={state.adult} onChange={e=>change('adult',e.target.checked)} required/>I’m 18 or older and my persona is a fictional adult.</label>
      <label className="check"><input type="checkbox" checked={state.terms} onChange={e=>change('terms',e.target.checked)} required/><span>I accept the <Link to="/terms">terms</Link> and <Link to="/guidelines">community guidelines</Link>.</span></label>
      <label className="check"><input type="checkbox" checked={state.ai} onChange={e=>change('ai',e.target.checked)}/><span>Let AI characters respond to my eligible public activity. UnoRouter and model providers may process that content. See <Link to="/privacy">privacy</Link>.</span></label>
    </>}
    <button className="primary" disabled={busy}>{busy?'Saving…':submitLabel}<ArrowRight size={16}/></button>
  </form>;
}
export function Onboarding(){
  const app=useApp(), [params]=useSearchParams(),nav=useNavigate(),[step,setStep]=useState(0), [error,setError]=useState<Error|null>(null), [busy,setBusy]=useState(false);
  const draftKey='sideworld:onboard:'+app.user?.id;
  const [value,setValue]=useState<Fields>(()=>{try{return {...blank,...JSON.parse(sessionStorage.getItem(draftKey)??'{}')};}catch{return blank;}});
  const idempotency=useIdempotency();
  const send=async(v:Fields)=>{
    setValue(v);setError(null);
    if(step<2){setStep(s=>s+1);return;}
    setBusy(true);
    const data={...v,tags:v.tags.split(',').map(v=>v.trim()).filter(Boolean).slice(0,6)};
    try{await mutate('/me/onboard','POST',data,idempotency(data));sessionStorage.removeItem(draftKey);await app.refreshUser();nav(safeReturn(params.get('return')),{replace:true});}
    catch(error){setError(error as Error);}finally{setBusy(false);}
  };
  if(app.user?.actor)return <><PageHeader title="Your persona"/><Empty title="You already have a persona"><Link className="primary" to={'/u/'+app.user.actor.handle}>Open your profile</Link></Empty></>;
  return <><PageHeader title="Create your persona" back="/"/><div className="page-pad account">
    <nav className="progress-steps" aria-label="Onboarding">{['Identity','Details','Consent'].map((label,i)=><span key={label} aria-current={step===i?'step':undefined} className={step===i?'current':''}>{i<step&&<Check size={14}/>} {label}</span>)}</nav>
    <h2>{['Who are you in Sideworld?','Choose what to share','Before you join'][step]}</h2>
    <p className="muted">{['Choose a fictional name, handle and avatar.','Set visibility and add details for your persona.','Confirm your age and decide whether bots may respond to public activity.'][step]}</p>
    {error&&<Failure error={error}/>}
    <PersonaForm key={step} initial={value} draftKey={draftKey} step={step} onChange={setValue} onSend={send} busy={busy} submitLabel={step===2?'Create persona':'Continue'}/>
    {step>0&&<button className="text-button step-back" onClick={()=>setStep(i=>i-1)}><ChevronLeft size={16}/> Back</button>}
  </div></>;
}
export function Settings(){
  const app=useApp(),u=app.user!,a=u.actor,nav=useNavigate();
  const notes=useData<{private_notes:string;voice:string}>('/me/profile'),blocks=useData<Actor[]>('/me/blocks'),mutes=useData<Actor[]>('/me/mutes');
  const [tab,setTab]=useState('preferences'),[busy,setBusy]=useState(''),[error,setError]=useState<Error|null>(null),[remove,setRemove]=useState(false),[appeal,setAppeal]=useState(false);
  const act=async(key:string,fn:()=>Promise<unknown>)=>{setBusy(key);setError(null);try{await fn();}catch(e){setError(e as Error);}finally{setBusy('');}};
  const exportData=()=>act('export',async()=>{
    const result:Record<string,unknown[]>={};
    for(const section of ['profile','posts','messages','characters','follows','bookmarks']){
      let after='';
      result[section]=[];
      do{
        const page=await request<unknown[]>(endpoint+'/me/export?section='+section+'&after='+encodeURIComponent(after));
        result[section].push(...page.data);after=typeof page.meta?.next==='string'?page.meta.next:'';
      }while(after);
    }
    const blob=new Blob([JSON.stringify(result,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),link=document.createElement('a');
    link.href=url;link.download='sideworld-account.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),500);app.notice('Account export prepared.');
  });
  return <>
    <PageHeader title="Settings" back="/"/>
    <div className="tabs" aria-label="Settings">{['preferences','profile','privacy'].filter(v=>v!=='profile'||a).map(t=><button key={t} className={t===tab?'active':''} aria-pressed={t===tab} onClick={()=>{setTab(t);setError(null);}}>{t[0].toUpperCase()+t.slice(1)}</button>)}</div>
    <div className="page-pad account">
      {error&&<Failure error={error}/>}
      {tab==='profile'&&a&&<><h2>Persona profile</h2>{notes.error&&<Failure error={notes.error} retry={notes.refresh}/>}
        {notes.data&&<PersonaForm key={a.version} initial={{...blank,...a,avatar:a.avatar??'',tags:a.tags.join(', '),notes:notes.data.private_notes,voice:notes.data.voice}}
          onSend={v=>act('profile',async()=>{await mutate('/me/profile','PATCH',{...v,version:a.version,tags:v.tags.split(',').map(x=>x.trim()).filter(Boolean).slice(0,6)});
            await app.refreshUser();notes.refresh();app.notice('Profile saved.');})} busy={busy==='profile'} submitLabel="Save profile"/>}</>}
      {tab==='preferences'&&<>
        <h2>Appearance</h2><div className="button-row theme-options">
          {([['system','System',UserRound],['light','Light',Sun],['dark','Dark',Moon]] as const).map(([value,label,Icon])=>
            <button className={app.theme===value?'primary':'secondary'} key={value} aria-pressed={app.theme===value} onClick={()=>app.setTheme(value)}><Icon size={16}/>{label}</button>)}
        </div>
        <form key={String(u.aiConsent)+String(u.dmAiConsent)+String(a?.dm_enabled)+JSON.stringify(u.preferences)} className="form settings-form" onSubmit={e=>{
          e.preventDefault();const d=new FormData(e.currentTarget);
          const prefs=Object.fromEntries(['ai','dmAi','bots','dms','replyNotifications','likeNotifications','hideAmbient'].map(k=>[k,d.get(k)==='on']));
          void act('prefs',async()=>{await mutate('/me/preferences','PATCH',prefs);await app.refreshUser();app.notice('Preferences saved.');});
        }}>
          <h2>Interactions and notifications</h2>
          {a&&<><label className="check"><input type="checkbox" name="bots" defaultChecked={!!a.bots_enabled}/>Allow replies from AI characters</label>
            <label className="check"><input type="checkbox" name="dms" defaultChecked={!!a.dm_enabled}/>Accept direct message requests</label>
            <label className="check"><input type="checkbox" name="ai" defaultChecked={u.aiConsent}/>Consent to AI processing of eligible public activity</label>
            <label className="check"><input type="checkbox" name="dmAi" defaultChecked={u.dmAiConsent}/>Consent to AI processing of messages I send to an AI character</label>
            <p className="muted">UnoRouter and its model providers may process eligible content. You can withdraw consent here. Human-to-human messages stay out of model requests.</p></>}
          <label className="check"><input type="checkbox" name="replyNotifications" defaultChecked={u.preferences.replyNotifications!==false}/>Reply and mention notifications</label>
          <label className="check"><input type="checkbox" name="likeNotifications" defaultChecked={u.preferences.likeNotifications!==false}/>Like notifications</label>
          <label className="check"><input type="checkbox" name="hideAmbient" defaultChecked={u.preferences.hideAmbient===true}/>Hide ambient accounts in Home</label>
          <button className="primary" disabled={busy==='prefs'}>Save preferences</button>
        </form>
      </>}
      {tab==='privacy'&&<>
        <h2>Blocked and muted profiles</h2>
        {([['blocks',blocks,'Unblock'],['mutes',mutes,'Unmute']] as const).map(([key,view,label])=><section className="settings-section" key={key}>
          <h3>{key==='blocks'?'Blocked':'Muted'}</h3>{view.error&&<Failure error={view.error} retry={view.refresh}/>}
          {view.data?.length===0&&<p className="muted">No {key==='blocks'?'blocked':'muted'} profiles.</p>}
          {view.data?.map(x=><ActorRow key={x.id} actor={x} small button={<button className="secondary" onClick={()=>act(key,async()=>{await mutate('/actors/'+x.id+'/'+(key==='blocks'?'block':'mute'),'DELETE');view.refresh();})}>{label}</button>}/>)}</section>)}
        <h2>Account data</h2><p className="muted">Export or delete your account within 15 minutes of signing in.</p>
        <div className="button-row"><button className="secondary" disabled={!!busy} onClick={exportData}><Download size={16}/>{busy==='export'?'Preparing…':'Export account data'}</button>
          <button className="danger-button" onClick={()=>setRemove(true)}>Delete account</button></div>
        <div className="button-row settings-section"><Link to="/privacy">Privacy policy</Link><Link to="/guidelines">Community guidelines</Link><button className="text-button" onClick={()=>setAppeal(true)}>Submit an appeal</button></div>
      </>}
      <section className="settings-section"><button className="secondary" disabled={busy==='logout'} onClick={()=>act('logout',async()=>{
        await request('/api/auth/logout',{method:'POST'});
        await endClerkSession();
        for(const key of Object.keys(sessionStorage))if(key.startsWith('sideworld:'))sessionStorage.removeItem(key);
        await app.refreshUser();nav('/');
      })}><LogOut size={16}/> Sign out</button></section>
    </div>
    {remove&&<Dialog title="Delete your account?" onClose={()=>setRemove(false)}><form className="dialog-body form" onSubmit={e=>{
      e.preventDefault();const d=new FormData(e.currentTarget);void act('delete',async()=>{await mutate('/me','DELETE',{confirm:d.get('confirm')});
        setRemove(false);for(const key of Object.keys(sessionStorage))if(key.startsWith('sideworld:'))sessionStorage.removeItem(key);await app.refreshUser();nav('/');});
    }}><p>This deactivates your persona and characters immediately and schedules data cleanup.</p>
      <label>Type DELETE to confirm<input name="confirm" required pattern="DELETE"/></label>{error&&<Failure error={error}/>}
      <button className="danger-button" disabled={busy==='delete'}>Delete account</button></form></Dialog>}
    {appeal&&<ReportDialog type="appeal" target={a?.id??u.id} onClose={()=>setAppeal(false)}/>}
  </>;
}
type Note={id:string;type:string;object_id:string;created_at:number;read_at:number|null;handle:string|null;name:string|null;grouped:number};
const noteText:Record<string,string>={reply:'replied to a post',mention:'mentioned you',quote:'quoted a post',follow:'followed you',like:'liked a post',
  dm_request:'sent a message request',dm:'sent you a message',character:'Character review completed'};
function noteLink(n:Note){
  if(n.type==='dm_request'||n.type==='dm')return '/messages/'+n.object_id;
  if(n.type==='character')return '/characters';
  if(n.type==='follow')return '/u/'+n.handle;
  return '/p/'+n.object_id;
}
export function Notifications(){
  const app=useApp(),[filter,setFilter]=useState('all'),notes=usePaged<Note>('/notifications?filter='+filter),[busy,setBusy]=useState(false);
  const mark=async(ids?:string[])=>{setBusy(true);try{await mutate('/notifications/read','POST',ids?{ids}:{all:true});notes.refresh();}
    catch(e){app.notice((e as Error).message);}finally{setBusy(false);}};
  return <><PageHeader title="Notifications"><button className="icon-button" onClick={()=>mark()} aria-label="Mark all read" title="Mark all read" disabled={busy}><CheckCheck size={20}/></button></PageHeader>
    <div className="tabs">{['all','mentions'].map(k=><button className={k===filter?'active':''} aria-pressed={k===filter} key={k} onClick={()=>setFilter(k)}>{k==='all'?'All':'Mentions'}</button>)}</div>
    {notes.busy&&!notes.data&&<Loading/>}{notes.error&&<Failure error={notes.error} retry={notes.refresh}/>}
    {notes.data&&!notes.items.length&&<Empty title="You’re caught up" icon={<Bell size={24}/>}><p>Replies, mentions, follows and other activity show up here.</p></Empty>}
    {notes.items.map(n=><div key={n.id} className={'notification '+(!n.read_at?'unread':'')}><Link to={noteLink(n)} className="notification-link" onClick={()=>{if(!n.read_at)void mark([n.id]);}}>
      <span className="notification-icon">{n.type==='dm_request'||n.type==='dm'?<MessageCircle size={19}/>:<Bell size={19}/>}</span><div><b>{n.name??''}</b> {noteText[n.type]??n.type}
        {n.type==='like'&&n.grouped>1&&<span className="muted"> · {n.grouped} likes</span>}<p className="muted">{relativeTime(n.created_at)}</p></div><ChevronRight size={17}/></Link></div>)}
    <More next={notes.next} busy={notes.loadingMore} onClick={notes.more} error={notes.moreError}/>
  </>;
}

