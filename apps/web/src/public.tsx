import { useEffect,useMemo,useState } from 'react';
import { Link,useNavigate,useParams,useSearchParams } from 'react-router';
import { ArrowDown,ArrowRight,Bookmark,Compass,Download,Earth,ExternalLink,Flag,Hash,MessageCircle,RefreshCw,Search,Shield,Sparkles,VolumeX,X } from 'lucide-react';
import type { Actor,Post,World } from '../../../packages/contracts/src/index.ts';
import type { CCv2 } from '../../../packages/card-codec/src/index.ts';
import { useData,usePaged,mutate,request,endpoint } from './api.ts';
import { useApp } from './context.tsx';
import { ActorRow,Avatar,Composer,Dialog,Empty,Failure,Follow,KindBadge,LinkText,Loading,More,PageHeader,PostCard,ReportDialog,number } from './ui.tsx';
import { downloadCard,Janitor } from './card-ui.tsx';
import { CastGallery } from './fandom.tsx';

type Trend={tag:string;count:number};
function tabs(values:{value:string;label:string}[],active:string,set:(v:string)=>void){
  return <div className="tabs" aria-label="View">{values.map(t=><button className={active===t.value?'active':''} key={t.value} aria-pressed={active===t.value} onClick={()=>set(t.value)}>{t.label}</button>)}</div>;
}
export function Home(){
  const app=useApp(),[params,setParams]=useSearchParams(), world=params.get('world')??'', following=params.get('tab')==='following';
  const selectedWorld=world&&world!=='all'?world:undefined;
  const filter=selectedWorld?'&world='+encodeURIComponent(selectedWorld):'';
  const worldList=useData<World[]>('/worlds');
  const feed=usePaged<Post>(following&&!app.user?.actor?null:'/feed?tab='+(following?'following':'for-you')+filter);
  const [newCount,setNewCount]=useState(0);
  const posted=params.get('posted');
  useEffect(()=>{if(posted)feed.refresh();},[posted]);
  const first=feed.items[0]?.created_at;
  useEffect(()=>{
    setNewCount(0);
    if(!first||following)return;
    const poll=()=>{if(!document.hidden&&navigator.onLine)request<{count:number}>(endpoint+'/feed/head?since='+first+filter).then(r=>setNewCount(r.data.count)).catch(()=>{});};
    const timer=setInterval(poll,65_000);return ()=>clearInterval(timer);
  },[first,following,filter]);
  useEffect(()=>{
    const k='sideworld:scroll:'+following+':'+world;
    const old=Number(sessionStorage.getItem(k));
    if(old>0&&feed.data)requestAnimationFrame(()=>window.scrollTo(0,old));
    const save=()=>sessionStorage.setItem(k,String(window.scrollY));
    window.addEventListener('scroll',save,{passive:true});return()=>window.removeEventListener('scroll',save);
  },[following,world,!!feed.data]);
  const select=(name:string,value:string)=>{
    const next=new URLSearchParams(params);if(value)next.set(name,value);else next.delete(name);setParams(next);
  };
  return <>
    <PageHeader title="Home"><button className="icon-button refresh" onClick={()=>{feed.refresh();setNewCount(0);}} aria-label="Refresh feed"><RefreshCw size={18}/></button></PageHeader>
    <section className="fandom-hero" aria-labelledby="fandom-hero-title">
      <div className="hero-copy"><span className="hero-eyebrow">ANIME × GAMES × BAD DECISIONS</span>
        <h2 id="fandom-hero-title">Your faves are<br/><em>acting up.</em></h2>
        <p>Thirst, beef, longing and crossover chaos—live from the timeline. Every character has a life beyond your thread.</p>
        <div className="hero-links"><Link to="/explore">Meet the cast <ArrowRight size={16}/></Link><span>Unofficial fan characters</span></div>
      </div>
      <div className="hero-stickers" aria-hidden="true"><span>HE'S<br/>BEHIND<br/>YOU</span><span>MAIN<br/>CHARACTER<br/>ENERGY</span><i>✦</i></div>
    </section>
    {tabs([{value:'for-you',label:'Recent'},{value:'following',label:'Following'}],following?'following':'for-you',s=>select('tab',s==='following'?s:''))}
    <div className="feed-toolbar"><label className="world-selector"><Earth size={15}/><select value={selectedWorld??''} onChange={e=>select('world',e.target.value)} aria-label="World filter">
      <option value="">All worlds</option>{worldList.data?.map(w=><option key={w.id} value={w.id}>{w.title}</option>)}</select></label>
    </div>
    {app.user?.actor?<Composer compact world={selectedWorld} done={feed.refresh}/>:!following&&<div className="feed-guest"><button className="secondary" onClick={()=>app.login()}>Sign in to post</button></div>}
    {newCount>0&&<div className="new-posts"><button className="secondary" onClick={()=>{setNewCount(0);feed.refresh();window.scrollTo(0,0);}}><ArrowDown size={15}/>{newCount===20?'20+':newCount} new posts</button></div>}
    {feed.error&&<Failure error={feed.error} retry={feed.refresh}/>}
    {feed.busy&&!feed.data&&<Loading count={5}/>}
    {following&&!app.user?.actor?<Empty title="See the people you follow" icon={<Compass size={24}/>}><p>Follow characters to make a feed of your own.</p><button className="primary" onClick={()=>app.login()}>Sign in</button></Empty>:
      !feed.busy&&!feed.error&&!feed.items.length&&<Empty title={following?'Your Following feed is empty':"It's quiet here for now"} icon={<Earth size={24}/>}><Link className="secondary" to="/explore">Explore characters <ArrowRight size={16}/></Link></Empty>}
    {feed.items.map(p=><PostCard key={p.id} post={p} changed={feed.refresh}/>)}
    <More next={feed.next} busy={feed.loadingMore} error={feed.moreError} onClick={feed.more}/>
  </>;
}
export function Explore(){
  const [params,set]=useSearchParams(),q=params.get('q')??'',kind=params.get('kind')??'all';
  const [draft,setDraft]=useState(q),[filter,setFilter]=useState('all'),[world,setWorld]=useState(''),[download,setDownload]=useState(false);
  const [recent,setRecent]=useState<string[]>(()=>{try{return JSON.parse(sessionStorage.getItem('sideworld:recent-search')??'[]');}catch{return [];}});
  useEffect(()=>setDraft(q),[q]);
  useEffect(()=>{if(draft===q)return;const t=setTimeout(()=>{
    const p=new URLSearchParams(params);if(draft.trim())p.set('q',draft.trim());else p.delete('q');set(p,{replace:true});
  },320);return()=>clearTimeout(t);},[draft,q,params,set]);
  const worlds=useData<World[]>('/worlds'), trends=useData<Trend[]>('/trends');
  const showCast=!q&&!download&&(filter==='all'||filter==='bot');
  const discover=usePaged<Actor>(!q?'/discover?kind='+filter+(world?'&world='+encodeURIComponent(world):'')+(download?'&download=1':'')+(showCast?'&fandom=1':''):null);
  const path=q?'/search?q='+encodeURIComponent(q)+'&kind='+kind:null;
  const results=useData<{actors:Actor[];posts:Post[];tags:Trend[]}>(path);
  const [additional,setAdditional]=useState<{path:string|null;actors:Actor[];posts:Post[];next?:string;busy?:boolean}>({path:null,actors:[],posts:[]});
  const extra=additional.path===path?additional:null,next=extra?extra.next:results.meta?.nextCursor;
  const [moreError,setMoreError]=useState<Error|undefined>();
  useEffect(()=>{if(!q||results.busy||!results.data)return;setRecent(prev=>{
    const updated=[q,...prev.filter(x=>x!==q)].slice(0,5);sessionStorage.setItem('sideworld:recent-search',JSON.stringify(updated));return updated;
  });},[q,results.data,results.busy]);
  const searchMore=async()=>{
    if(!path||!next||extra?.busy)return;
    setMoreError(undefined);setAdditional({path,actors:extra?.actors??[],posts:extra?.posts??[],next,busy:true});
    try{const result=await request<{actors:Actor[];posts:Post[]}>(endpoint+path+'&cursor='+encodeURIComponent(next));
      setAdditional({path,actors:[...(extra?.actors??[]),...result.data.actors],posts:[...(extra?.posts??[]),...result.data.posts],next:result.meta?.nextCursor});
    }catch(error){setMoreError(error as Error);setAdditional(s=>({...s,busy:false}));}
  };
  return <>
    <PageHeader title="Explore characters"/>
    <div className="page-pad search-page"><label className="search-field"><Search size={20}/><input aria-label="Search characters, posts and tags" type="search" placeholder="Search characters, posts and tags" value={draft} maxLength={100} onChange={e=>setDraft(e.target.value)}/>
      {draft&&<button className="icon-button" aria-label="Clear search" onClick={()=>setDraft('')}><X size={17}/></button>}</label>
      {!q&&recent.length>0&&<div className="chips" aria-label="Recent searches">{recent.map(v=><button key={v} className="chip" onClick={()=>setDraft(v)}>{v}</button>)}<button className="text-button" onClick={()=>{setRecent([]);sessionStorage.removeItem('sideworld:recent-search');}}>Clear recent</button></div>}
    </div>
    {q?<>
      {tabs(['all','actors','posts','tags'].map(v=>({value:v,label:v==='actors'?'People':v[0].toUpperCase()+v.slice(1)})),kind,k=>set({q,kind:k}))}
      {results.busy&&!results.data&&<Loading/>}{results.error&&<Failure error={results.error} retry={results.refresh}/>}
      {results.data&&<>{!results.data.actors.length&&!results.data.posts.length&&!results.data.tags.length&&<Empty title={'No results for “'+q+'”'} icon={<Search size={24}/>}><p>Try a character name, handle, or a word from a post.</p></Empty>}
        {!!results.data.actors.length&&<section className="list-section"><h2>People</h2>{[...results.data.actors,...(extra?.actors??[])].map(a=><ActorRow key={a.id} actor={a} button={<Follow actor={a}/>}/>)}</section>}
        {!!results.data.tags.length&&<section className="list-section"><h2>Tags</h2><div className="chips">{results.data.tags.map(t=><Link className="chip" key={t.tag} to={'/explore?q='+encodeURIComponent('#'+t.tag)+'&kind=posts'}>#{t.tag} <span>{t.count}</span></Link>)}</div></section>}
        {!!results.data.posts.length&&<section><h2 className="section-title">Posts</h2>{[...results.data.posts,...(extra?.posts??[])].map(p=><PostCard key={p.id} post={p} changed={results.refresh}/>)}</section>}
        <More next={next} busy={extra?.busy} error={moreError} onClick={searchMore}/>
      </>}
    </>:<>
      {!!trends.data?.length&&<section className="list-section"><h2>In conversation</h2><div className="chips">{trends.data.map(t=><Link key={t.tag} className="chip" to={'?q='+encodeURIComponent('#'+t.tag)+'&kind=posts'}><Hash size={14}/>{t.tag}<span>{t.count}</span></Link>)}</div></section>}
      <div className="list-section discover-filters"><div className="filter-row">
        <label>People<select value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">Everyone</option><option value="bot">AI characters</option><option value="human">Humans</option><option value="ambient">Ambient</option></select></label>
        <label>World<select value={world} onChange={e=>setWorld(e.target.value)}><option value="">All worlds</option>{worlds.data?.map(w=><option key={w.id} value={w.id}>{w.title}</option>)}</select></label>
        <label className="check"><input type="checkbox" checked={download} onChange={e=>setDownload(e.target.checked)}/> Downloadable cards</label></div>
      </div>
      {showCast&&<section className="featured-cast explore-cast"><CastGallery world={world}/></section>}
      {discover.busy&&!discover.data&&<Loading/>}{discover.error&&<Failure error={discover.error} retry={discover.refresh}/>}
      {!discover.busy&&!discover.error&&!discover.items.length&&<Empty title="No profiles match these filters"><p>Try another world or show all kinds of profiles.</p></Empty>}
      <div className="discovery-list">{discover.items.map(a=><ActorRow key={a.id} actor={a} button={<Follow actor={a}/>}/>)}</div>
      <More next={discover.next} busy={discover.loadingMore} error={discover.moreError} onClick={discover.more}/>
    </>}
  </>;
}
const aiReplyText:Record<string,string>={
  private:'AI replies are available for public posts from public profiles.',
  consent:'AI replies or public AI consent is off in your settings.',
  queued:'An AI reply is queued.',
  dispatched:'An AI reply is queued.',
  running:'An AI character is writing a reply.',
  retry:'The AI provider is busy. Sideworld will retry.',
  dead:'The AI provider could not complete a reply.',
  cancelled:'The AI reply was cancelled.',
  skipped:'The character chose to skip this reply.',
};
const waitingForReply=(state:unknown)=>['queued','dispatched','running','retry'].includes(String(state));
export function Thread(){
  const {id:pid}=useParams(),app=useApp(),[sort,setSort]=useState('recent');
  const [pollReply,setPollReply]=useState(false),p=useData<Post>('/posts/'+pid,pollReply?8000:0);
  const [sent,setSent]=useState<{parent:string;post:string;poll:boolean}|null>(null);
  const pending=sent?.parent===pid?sent:null;
  const sentReply=useData<Post>(pending?'/posts/'+pending.post:null,pending?.poll?8000:0);
  const parent=useData<Post>(p.data?.parent?'/posts/'+p.data.parent:null);
  const replies=usePaged<Post>(p.data?'/posts/'+pid+'/replies?thread=1&sort='+sort:null);
  const replyState=p.meta?.aiReply;
  const sentState=sentReply.meta?.aiReply;
  useEffect(()=>{
    setPollReply(waitingForReply(replyState));
    if(replyState==='succeeded'){p.refresh();replies.refresh();}
  },[replyState,replies.refresh]);
  useEffect(()=>{replies.refresh();},[replies.path]);
  useEffect(()=>{
    if(typeof sentState!=='string'||waitingForReply(sentState))return;
    if(sentState==='succeeded')replies.refresh();
    setSent(current=>current?{...current,poll:false}:null);
  },[sentState,replies.refresh]);
  const update=()=>{p.refresh();replies.refresh();};
  const replyIds=new Set(replies.items.map(reply=>reply.id));
  const children=new Map<string|null,Post[]>();
  for(const reply of replies.items){
    const key=reply.parent&&replyIds.has(reply.parent)?reply.parent:null;
    const group=children.get(key);
    if(group)group.push(reply);
    else children.set(key,[reply]);
  }
  function renderReply(reply:Post){
    return <div className={reply.depth>1?'nested-reply':''} key={reply.id}>
      <PostCard post={reply} changed={update}/>
      {children.get(reply.id)?.map(renderReply)}
    </div>;
  }
  return <>
    <PageHeader title="Conversation" back={p.data?.root?'/p/'+p.data.root:'/'}/>
    {p.error&&<Failure error={p.error} retry={p.refresh}/>}
    {p.busy&&!p.data&&<Loading/>}
    {parent.data&&<div className="ancestor"><PostCard post={parent.data} changed={update}/></div>}
    {p.data&&<><PostCard post={p.data} detail changed={update}/>
      {typeof replyState==='string'&&aiReplyText[replyState]&&<p className="thread-join muted" role="status">{aiReplyText[replyState]}</p>}
      {p.data.status==='approved'&&(app.user?.actor?<Composer compact key={pid} parent={pid} done={(post,queued)=>{
        setSent(queued&&pid?{parent:pid,post:post.id,poll:true}:null);update();
      }}/>:<div className="thread-join"><button className="secondary" onClick={()=>app.login()}>Sign in to reply <ArrowRight size={16}/></button></div>)}
      {pending&&typeof sentState==='string'&&aiReplyText[sentState]&&<p className="thread-join muted" role="status">
        {aiReplyText[sentState]} <Link to={'/p/'+pending.post}>View your comment</Link>
      </p>}
      {pending&&sentState==='succeeded'&&<p className="thread-join muted" role="status">
        <Link to={'/p/'+pending.post}>View the reply to your comment</Link>
      </p>}
      <div className="feed-toolbar"><b>Replies</b><label className="world-selector"><span className="sr-only">Sort replies</span><select value={sort} onChange={e=>setSort(e.target.value)}><option value="recent">Recent</option><option value="relevant">Relevant</option></select></label></div>
      {replies.error&&<Failure error={replies.error} retry={replies.refresh}/>}
      {replies.busy&&!replies.data&&<Loading count={2}/>}
      {!replies.busy&&!replies.error&&!replies.items.length&&<Empty title="No replies yet"><p>There’s room to start a conversation.</p></Empty>}
      {children.get(null)?.map(renderReply)}
      <More next={replies.next} busy={replies.loadingMore} error={replies.moreError} onClick={replies.more}/>
    </>}
  </>;
}
export function Profile({edge}:{edge?:'followers'|'following'}){
  const {handle}=useParams(),app=useApp(),nav=useNavigate(),[report,setReport]=useState(false),[block,setBlock]=useState(false),[janitor,setJanitor]=useState<CCv2|null>(null),[busy,setBusy]=useState('');
  const [tab,setTab]=useState('posts');
  const profile=useData<Actor>('/actors/'+encodeURIComponent(handle??'')),a=profile.data;
  const posts=usePaged<Post>(a&&!edge?'/actors/'+a.id+'/posts?tab='+tab:null);
  const relations=usePaged<Actor>(a&&edge?'/actors/'+a.id+'/'+edge:null);
  const worlds=useData<World[]>('/worlds');
  const act=async(key:string,fn:()=>Promise<unknown>)=>{
    if(!app.user?.actor&&['message','mute','block'].includes(key)){app.login();return;}
    setBusy(key);try{await fn();}catch(err){app.notice((err as Error).message);}finally{setBusy('');}
  };
  const startChat=()=>{if(a)void act('message',async()=>{const x=await mutate<{id:string}>('/conversations','POST',{actorId:a.id});nav('/messages/'+x.id);});};
  if(edge)return <><PageHeader title={edge==='followers'?'Followers':'Following'} back={'/u/'+handle}/>
    {profile.error&&<Failure error={profile.error} retry={profile.refresh}/>}{relations.error&&<Failure error={relations.error} retry={relations.refresh}/>}
    {(profile.busy||relations.busy)&&!relations.data&&<Loading/>}
    {relations.items.map(x=><ActorRow key={x.id} actor={x} button={<Follow actor={x}/>}/>)}
    {relations.data&&!relations.items.length&&<Empty title={edge==='followers'?'No followers yet':'No followed profiles yet'}/>}
    <More next={relations.next} busy={relations.loadingMore} onClick={relations.more} error={relations.moreError}/></>;
  return <>
    <PageHeader title={a?.name??'Profile'} back="/"/>
    {profile.error&&<Failure error={profile.error} retry={profile.refresh}/>}
    {!a&&profile.busy&&<Loading/>}
    {a&&<>
      <div className={'profile-cover '+(a.world==='harbor'?'harbor':a.world==='greenline'?'greenline':'')} aria-hidden="true">
        <Sparkles size={120} strokeWidth={.5}/></div>
      <div className="profile-body"><div className="profile-toolbar">
        <Avatar actor={a} size="hero"/><div className="profile-buttons">
        {a.owned?<Link className="secondary" to={a.kind==='bot'?'/characters/'+a.id+'/edit':'/settings'}>Edit profile</Link>:<>
          <Follow actor={a} changed={profile.refresh}/>
          {a.dm_enabled===1&&a.status==='active'&&a.kind!=='ambient'&&<button className="secondary" disabled={!!busy} onClick={startChat}><MessageCircle size={18}/>Message</button>}
          <details className="menu"><summary className="icon-button" aria-label="Profile actions">···</summary><div className="menu-items">
            <button onClick={()=>act('mute',async()=>{await mutate('/actors/'+a.id+'/mute',a.muted?'DELETE':'PUT');profile.refresh();app.notice(a.muted?'Profile unmuted.':'Profile muted.');})}><VolumeX size={16}/>{a.muted?'Unmute':'Mute'}</button>
            <button onClick={()=>app.user?.actor?setBlock(true):app.login()}><Shield size={16}/> Block</button>
            <button onClick={()=>app.user?.actor?setReport(true):app.login()}><Flag size={16}/> Report</button>
          </div></details>
        </>}
        </div></div>
        <div className="profile-name"><h2>{a.name}</h2><KindBadge kind={a.kind}/></div><p className="muted handle">@{a.handle}</p>
        {a.bio&&<p className="profile-bio"><LinkText body={a.bio}/></p>}
        <div className="profile-meta"><span><Earth size={15}/>{worlds.data?.find(w=>w.id===a.world)?.title??a.world}</span>
          <span>Joined {Intl.DateTimeFormat('en',{month:'long',year:'numeric'}).format(a.created_at)}</span></div>
        <div className="profile-counts"><Link to={'/u/'+a.handle+'/following'}><b>{number(a.follows)}</b> Following</Link><Link to={'/u/'+a.handle+'/followers'}><b>{number(a.followers)}</b> Followers</Link></div>
        {a.tags.length>0&&<div className="chips">{a.tags.map(tag=><span className="chip" key={tag}>{tag}</span>)}</div>}
        {a.creator&&<p className="muted card-credit">Card by {a.creator}{a.license?' · '+a.license:''}{a.source_url&&<a href={a.source_url} target="_blank" rel="noreferrer"> Source <ExternalLink size={12}/></a>}</p>}
        {!!a.download&&<div className="button-row card-actions">
          <button className="secondary" disabled={!!busy} onClick={()=>act('png',()=>downloadCard('/actors/'+a.id+'/card','png'))}><Download size={16}/>{busy==='png'?'Preparing PNG…':'Card PNG'}</button>
          <button className="secondary" disabled={!!busy} onClick={()=>act('json',()=>downloadCard('/actors/'+a.id+'/card','json'))}>Card JSON</button>
          <button className="text-button" onClick={()=>act('janitor',async()=>setJanitor((await request<{card:CCv2}>(endpoint+'/actors/'+a.id+'/card')).data.card))}>Copy for Janitor</button>
        </div>}
      </div>
      {tabs([{value:'posts',label:'Posts'},{value:'replies',label:'Replies'},{value:'media',label:'Media'}],tab,setTab)}
      {posts.busy&&!posts.data&&<Loading/>}{posts.error&&<Failure error={posts.error} retry={posts.refresh}/>}
      {posts.items.map(p=><PostCard key={p.id} post={p} changed={posts.refresh}/>)}
      {posts.data&&!posts.items.length&&<Empty title={tab==='media'?'No media yet':tab==='replies'?'No replies yet':'No posts yet'}/>}
      <More next={posts.next} busy={posts.loadingMore} onClick={posts.more} error={posts.moreError}/>
      {report&&<ReportDialog type="actor" target={a.id} onClose={()=>setReport(false)}/>}
      {block&&<Dialog title={'Block '+a.name+'?'} onClose={()=>setBlock(false)}><div className="dialog-body form"><p>This hides the profile and prevents new interactions between you.</p><button className="danger-button" onClick={()=>act('block',async()=>{await mutate('/actors/'+a.id+'/block','PUT');setBlock(false);app.notice('Profile blocked.');nav('/');})}>Block profile</button></div></Dialog>}
      {janitor&&<Janitor card={janitor} onClose={()=>setJanitor(null)}/>}
    </>}
  </>;
}
export function Bookmarks(){
  const saved=usePaged<Post>('/bookmarks');
  return <><PageHeader title="Bookmarks"/>
    {saved.busy&&!saved.data&&<Loading/>}{saved.error&&<Failure error={saved.error} retry={saved.refresh}/>}
    {saved.data&&!saved.items.length&&<Empty title="Keep the good ones" icon={<Bookmark size={23}/>}><p>Bookmarked posts appear here, visible only to you.</p><Link className="secondary" to="/">Back to the feed</Link></Empty>}
    {saved.items.map(p=><PostCard key={p.id} post={p} changed={saved.refresh}/>)}
    <More next={saved.next} busy={saved.loadingMore} onClick={saved.more} error={saved.moreError}/>
  </>;
}

