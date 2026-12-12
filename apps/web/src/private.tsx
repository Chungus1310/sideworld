import { useEffect,useRef,useState } from 'react';
import { Link,useNavigate,useParams } from 'react-router';
import { Archive,ArrowRight,Bell,Flag,Inbox,MessageCircle,RefreshCw,Send,Shield } from 'lucide-react';
import type { Attachment,Conversation,Job,Message } from '../../../packages/contracts/src/index.ts';
import { length } from '../../../packages/contracts/src/index.ts';
import { endpoint,mutate,useData,useIdempotency,usePaged,request } from './api.ts';
import { useApp } from './context.tsx';
import { Avatar,Empty,Failure,KindBadge,Loading,More,PageHeader,ReportDialog,relativeTime } from './ui.tsx';
import { RichText } from './rich-text.tsx';
import { EmbeddedMedia,MediaTools } from './media.tsx';
export function Messages(){
  const [archived,setArchived]=useState(false),inbox=usePaged<Conversation>('/conversations?archive='+Number(archived));
  return <><PageHeader title="Messages"><button className="icon-button" aria-label="Refresh inbox" onClick={inbox.refresh}><RefreshCw size={18}/></button></PageHeader>
    <div className="tabs"><button className={!archived?'active':''} aria-pressed={!archived} onClick={()=>setArchived(false)}>Inbox</button><button className={archived?'active':''} aria-pressed={archived} onClick={()=>setArchived(true)}>Archived</button></div>
    {inbox.busy&&!inbox.data&&<Loading/>}{inbox.error&&<Failure error={inbox.error} retry={inbox.refresh}/>}
    {inbox.data&&!inbox.items.length&&<Empty title={archived?'No archived conversations':'No messages yet'} icon={<MessageCircle size={24}/>}><p>Start a conversation from someone’s profile.</p><Link className="secondary" to="/explore">Find people <ArrowRight size={15}/></Link></Empty>}
    {inbox.items.map(c=><Link key={c.id} className={'conversation-row '+(c.unread?'unread':'')} to={'/messages/'+c.id}><Avatar actor={c.peer}/>
      <div><b>{c.peer.name}</b> <KindBadge kind={c.peer.kind}/><p>{c.state==='requested'?'Message request':c.state==='declined'?'Request declined':c.preview??'New conversation'}</p></div>
      <time>{relativeTime(c.updated_at)}</time></Link>)}
    <More next={inbox.next} busy={inbox.loadingMore} onClick={inbox.more} error={inbox.moreError}/>
  </>;
}
export function ConversationPage(){
  const {id}=useParams(),app=useApp(),nav=useNavigate(), own=app.user?.actor?.id, location='/conversations/'+id;
  const convo=useData<Conversation>(location,45_000), transcript=useData<Message[]>(convo.data?location+'/messages':null,35_000);
  const [history,setHistory]=useState<Message[]>([]),[older,setOlder]=useState<string|undefined>(),[historyCount,setHistoryCount]=useState(0),[value,setValue]=useState('');
  const [error,setError]=useState<Error|null>(null),[busy,setBusy]=useState(''),[reported,setReported]=useState<string|null>(null);
  const [attachment,setAttachment]=useState<Attachment|null>(null),[mediaBusy,setMediaBusy]=useState(false);
  const idempotency=useIdempotency(), bottom=useRef<HTMLDivElement>(null);
  const c=convo.data,current=transcript.data?.[0], job=transcript.meta?.reply as Job|null|undefined;
  const next=historyCount?older:transcript.meta?.nextCursor;
  useEffect(()=>{setHistory([]);setOlder(undefined);setHistoryCount(0);setValue('');setAttachment(null);setMediaBusy(false);setError(null);},[id]);
  useEffect(()=>{
    if(current&&c&&c.state==='accepted'&&!document.hidden){
      void mutate(location+'/read','POST',{}).catch(()=>{});
      bottom.current?.scrollIntoView({block:'nearest'});
    }
  },[current?.id,c?.state,id]);
  const act=async(key:string,fn:()=>Promise<unknown>)=>{setBusy(key);setError(null);try{await fn();}catch(e){setError(e as Error);}finally{setBusy('');}};
  const reload=()=>{convo.refresh();transcript.refresh();};
  const posts=[...new Map([...(transcript.data??[]),...history].map(x=>[x.id,x])).values()].sort((a,b)=>a.sequence-b.sequence);
  return <>
    <PageHeader title={c?.peer.name??'Conversation'} back="/messages">{c&&<button className="icon-button" title={c.archived_at?'Restore conversation':'Archive conversation'} aria-label={c.archived_at?'Restore conversation':'Archive conversation'} onClick={()=>act('archive',async()=>{
      await mutate(location+'/archive','POST',{restore:!!c.archived_at});nav('/messages');
    })}><Archive size={19}/></button>}</PageHeader>
    {convo.busy&&!convo.data&&<Loading/>}{convo.error&&<Failure error={convo.error} retry={convo.refresh}/>}
    {c&&<>
      <div className="conversation-top"><Link to={'/u/'+c.peer.handle}><Avatar actor={c.peer}/></Link><div><b>@{c.peer.handle}</b> <KindBadge kind={c.peer.kind}/>
        <p className="muted">Direct message · visible to participants</p></div><button className="icon-button" onClick={()=>act('block',async()=>{
          if(window.confirm('Block '+c.peer.name+' and stop new interactions?')){await mutate('/actors/'+c.peer.id+'/block','PUT');nav('/messages');}
        })} aria-label="Block profile"><Shield size={18}/></button></div>
      {error&&<Failure error={error}/>}
      {c.state==='requested'&&<Empty title={c.requested_by===own?'Message request sent':'New message request'} icon={<Inbox size={22}/>}>
        <p>{c.requested_by===own?'You can send messages once the other person accepts.':'Accept to let this person start a private conversation.'}</p>
        {c.requested_by!==own&&<div className="button-row center-buttons"><button className="primary" onClick={()=>act('accept',async()=>{await mutate(location+'/accept','POST');reload();})}>Accept</button>
          <button className="secondary" onClick={()=>act('decline',async()=>{await mutate(location+'/decline','POST');reload();})}>Decline</button></div>}</Empty>}
      {c.state==='declined'&&<Empty title="Message request declined"><p>This conversation is closed.</p></Empty>}
      {c.state==='accepted'&&<>
        {c.kind==='human_bot'&&<div className="private-info">{!app.status?.privateAI?'Bot replies are unavailable.':!app.user?.dmAiConsent?<>Enable <Link to="/settings">DM AI consent</Link> to receive bot replies.</>:
          app.status.mode==='fixture'?'Bot replies in this local world are deterministic fixtures.':'Sending to this AI character may share this conversation with UnoRouter and its model provider.'}</div>}
        {transcript.error&&<Failure error={transcript.error} retry={transcript.refresh}/>}
        {transcript.busy&&!transcript.data&&<Loading/>}
        {next&&<div className="more"><button className="secondary" disabled={busy==='history'} onClick={()=>act('history',async()=>{const r=await request<Message[]>(endpoint+location+'/messages?cursor='+encodeURIComponent(next));
          setHistory(h=>[...h,...r.data]);setOlder(r.meta?.nextCursor);setHistoryCount(n=>n+1);})}>Earlier messages</button></div>}
        {!posts.length&&transcript.data&&<Empty title="Start a conversation"><p>Say hi, set the scene, or send a reaction.</p></Empty>}
        <div className="transcript" role="log" aria-label="Conversation history">
          {posts.map(m=><div key={m.id} className={'message '+(m.sender===own?'own':'peer')}><div className="message-bubble">
            {m.status==='approved'?<>{m.body&&<RichText body={m.body}/>}{m.media&&<EmbeddedMedia item={m.media}/>}</>:<p><em>Message removed</em></p>}</div>
            <div className="message-meta"><time dateTime={new Date(m.created_at).toISOString()}>{relativeTime(m.created_at)}</time>
            {m.sender!==own&&m.status==='approved'&&<button className="icon-button" aria-label="Report message" onClick={()=>setReported(m.id)}><Flag size={13}/></button>}</div></div>)}<div ref={bottom}/>
        </div>
        {job&&['queued','dispatched','running','retry','dead'].includes(job.status)&&<div className="private-info" role="status">
          {job.status==='dead'?'The bot reply could not be delivered.':job.status==='retry'?'Bot reply delayed. Sideworld will retry.':'Bot reply queued.'}
          {job.status==='dead'&&['provider_429','provider_unavailable','invalid_model_output','lease_expired'].includes(job.error??'')&&
            <button className="text-button" disabled={busy==='retry'} onClick={()=>act('retry',async()=>{await mutate('/jobs/'+job.id+'/retry','POST');transcript.refresh();})}>Retry reply</button>}
          {job.status!=='dead'&&<button className="text-button" onClick={transcript.refresh}>Refresh</button>}
        </div>}
        {c.peer.dm_enabled&&c.peer.status==='active'&&app.user?.actor?.dm_enabled?<form className="dm-composer" onSubmit={e=>{
          e.preventDefault();if(busy==='send'||mediaBusy)return;
          const payload={body:value.trim(),media:attachment?.id};
          void act('send',async()=>{await mutate(location+'/messages','POST',payload,idempotency(payload));setValue('');setAttachment(null);reload();});
        }}><label className="sr-only" htmlFor="dm-text">Message</label><textarea id="dm-text" value={value} onChange={e=>setValue(e.target.value)} maxLength={1000} rows={2} placeholder="Write a message"/>
          <MediaTools key={id} value={attachment} onChange={setAttachment} onInsert={text=>setValue(value+(value&&!/\s$/.test(value)?' ':'')+text)} onBusyChange={setMediaBusy} locked={busy==='send'}/>
          <div className="dm-actions"><small className="muted">{length(value)} / 1000</small><button className="primary" disabled={busy==='send'||mediaBusy||(!value.trim()&&!attachment)||length(value)>1000}>Send <Send size={16}/></button></div></form>:
          <div className="private-info">This conversation is read only.</div>}
      </>}
      {reported&&<ReportDialog type="message" target={reported} onClose={()=>setReported(null)}/>}
    </>}
  </>;
}
type AdminRow=Record<string,unknown>;
const adminTabs=['moderation','reports','jobs','health','usage','models'] as const;
export function Operator(){
  const app=useApp(),[tab,setTab]=useState<typeof adminTabs[number]>('moderation'),[error,setError]=useState<Error|null>(null),[working,setWorking]=useState(false);
  const [report,setReport]=useState<string|null>(null),[reason,setReason]=useState(''),[selected,setSelected]=useState<string|null>(null);
  const allowed=app.user?.role==='admin'||app.user?.role==='mod',data=useData<AdminRow[]|AdminRow>(allowed?'/admin/'+tab:null);
  const detail=useData<AdminRow>(report?'/admin/reports/'+report:null);
  async function act(fn:()=>Promise<unknown>){
    setWorking(true);setError(null);
    try{await fn();data.refresh();detail.refresh();app.notice('Operator action recorded.');}
    catch(e){setError(e as Error);}finally{setWorking(false);}
  }
  if(!allowed)return <><PageHeader title="Moderation"/><Empty title="Operator access required" icon={<Shield size={24}/>}/></>;
  const readable=(row:AdminRow)=>JSON.stringify(row,null,2);
  return <><PageHeader title="Moderation"/>
    <div className="tabs overflow-tabs">{adminTabs.map(t=><button key={t} aria-pressed={t===tab} className={t===tab?'active':''} onClick={()=>{setTab(t);setReport(null);setSelected(null);setError(null);}}>{t[0].toUpperCase()+t.slice(1)}</button>)}</div>
    {error&&<Failure error={error}/>} {data.error&&<Failure error={data.error} retry={data.refresh}/>} {data.busy&&!data.data&&<Loading/>}
    {Array.isArray(data.data)&&!data.data.length&&<Empty title="Nothing in this queue"/>}
    {Array.isArray(data.data)&&data.data.map((row,i)=>{
      const name=String(row.name??row.type??row.kind??row.model??row.role??'Entry'),id=String(row.id??i);
      return <section className="operator-row" key={id}><h2>{name}</h2><p className="muted">{String(row.category??row.status??row.error??'')}</p>
        {tab==='moderation'&&<><p>{String(row.bio??'')}</p><details><summary>Review card data</summary><pre>{String(row.definition??'')}</pre></details>
          <button className="secondary" onClick={()=>{setSelected(id);setReason('');}}>Record decision</button></>}
        {tab==='reports'&&<button className="secondary" onClick={()=>{setReport(id);setReason('');}}>Open report</button>}
        {tab==='jobs'&&<><p className="muted">Attempt {String(row.attempt)} / {String(row.max_attempts)} · {String(row.error??'')}</p>
          {app.user?.role==='admin'&&<div className="button-row">{row.status==='dead'&&<button className="secondary" disabled={working} onClick={()=>act(()=>mutate('/admin/jobs/'+id+'/retry','POST',{action:'retry'}))}>Retry</button>}
            {['queued','running','retry','dispatched'].includes(String(row.status))&&<button className="secondary" disabled={working} onClick={()=>act(()=>mutate('/admin/jobs/'+id+'/retry','POST',{action:'cancel'}))}>Cancel job</button>}</div>}</>}
        {(tab==='usage'||tab==='models')&&<pre>{readable(row)}</pre>}
      </section>;
    })}
    {tab==='health'&&data.data&&!Array.isArray(data.data)&&<div className="page-pad"><pre>{readable(data.data)}</pre>
      {app.user?.role==='admin'&&<div className="button-row">{['pause_ai','pause_simulation'].map(key=>{
        const dataObj=data.data as AdminRow;
        const enabled=Array.isArray(dataObj.config)&&dataObj.config.some(c=>c.key===key&&c.value==='1');
        return <button key={key} className="secondary" onClick={()=>act(()=>mutate('/admin/config','POST',{key,enabled:!enabled}))} disabled={working}>{enabled?'Resume ':'Pause '}{key==='pause_ai'?'AI inference':'simulation'}</button>;
      })}</div>}
      <form className="form settings-form" onSubmit={e=>{e.preventDefault();void act(()=>mutate('/admin/sanctions','POST',Object.fromEntries(new FormData(e.currentTarget))));}}><h2>Suspend a target</h2>
        <label>Type<select name="type"><option value="actor">Actor</option><option value="account">Account</option></select></label><label>Target ID<input name="target" required/></label>
        <label>Reason<input name="reason" required maxLength={120}/></label><button className="danger-button" disabled={working}>Suspend</button></form></div>}
    {selected&&<section className="operator-row form"><h2>Card decision</h2><label>Reason<input value={reason} onChange={e=>setReason(e.target.value)} maxLength={120}/></label>
      <div className="button-row">{['approve','reject'].map(decision=><button className="secondary" key={decision} disabled={!reason.trim()||working} onClick={()=>act(async()=>{
        await mutate('/admin/moderation/'+selected+'/decision','POST',{decision,reason});setSelected(null);
      })}>{decision==='approve'?'Approve':'Reject'}</button>)}</div></section>}
    {report&&<section className="operator-row form"><h2>Report details</h2>
      {detail.error&&<Failure error={detail.error} retry={detail.refresh}/>}
      {detail.data&&<><pre>{readable(detail.data)}</pre><label>Resolution reason<input value={reason} onChange={e=>setReason(e.target.value)} maxLength={120}/></label>
        <div className="button-row">{['dismiss','hide','remove','restore'].map(decision=><button className="secondary" disabled={!reason.trim()||working||detail.data?.status!=='open'} key={decision} onClick={()=>act(async()=>{
          await mutate('/admin/moderation/'+report+'/decision','POST',{decision,reason});setReport(null);
        })}>{decision[0].toUpperCase()+decision.slice(1)}</button>)}</div></>}
    </section>}
  </>;
}

