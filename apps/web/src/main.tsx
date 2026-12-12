import { createRoot } from 'react-dom/client';
import { lazy,Suspense,useCallback,useEffect,useState } from 'react';
import { BrowserRouter,Link,Navigate,NavLink,Route,Routes,useLocation,useNavigate } from 'react-router';
import { Bell,Bookmark,Compass,Earth,Github,House,LogIn,MessageCircle,Plus,Settings as SettingsIcon,Shield,Sparkles,UserRound,WifiOff } from 'lucide-react';
import type { Identity,Status } from '../../../packages/contracts/src/index.ts';
import { safeReturn } from '../../../packages/contracts/src/index.ts';
import { AppContext,Require } from './context.tsx';
import { request,setIdentity,useData } from './api.ts';
import { Bookmarks,Explore,Home,Profile,Thread } from './public.tsx';
import { Avatar,Composer,Dialog,Empty,Failure,Loading,Mark,PageHeader } from './ui.tsx';
import {connectClerk,hasClerkSession,startClerk,type ClerkPublicConfig} from './clerk.ts';
import './style.css';

const CharacterList=lazy(()=>import('./card-ui.tsx').then(m=>({default:m.CharacterList})));
const CharacterEditor=lazy(()=>import('./card-ui.tsx').then(m=>({default:m.CharacterEditor})));
const Onboarding=lazy(()=>import('./account.tsx').then(m=>({default:m.Onboarding})));
const SettingsPage=lazy(()=>import('./account.tsx').then(m=>({default:m.Settings})));
const Notifications=lazy(()=>import('./account.tsx').then(m=>({default:m.Notifications})));
const Messages=lazy(()=>import('./private.tsx').then(m=>({default:m.Messages})));
const ConversationPage=lazy(()=>import('./private.tsx').then(m=>({default:m.ConversationPage})));
const Operator=lazy(()=>import('./private.tsx').then(m=>({default:m.Operator})));

type AuthResponse={user:Identity|null;providers:string[];local:boolean;clerk?:ClerkPublicConfig|null};
type Compose={parent?:string;quote?:string;label?:string;world?:string;done?:()=>void};
type Theme='system'|'light'|'dark';
const routes=[{href:'/',label:'Home',Icon:House},{href:'/explore',label:'Explore',Icon:Compass},
  {href:'/messages',label:'Chats',Icon:MessageCircle},{href:'/notifications',label:'Activity',Icon:Bell},
  {href:'/bookmarks',label:'Bookmarks',Icon:Bookmark},{href:'/characters',label:'My characters',Icon:Sparkles},
  {href:'/settings',label:'Settings',Icon:SettingsIcon}];
function App(){
  const loc=useLocation(),nav=useNavigate(), status=useData<Status>('/status',85_000);
  const [auth,setAuth]=useState<AuthResponse>({user:null,providers:[],local:false});
  const [loading,setLoading]=useState(true),[loginTo,setLoginTo]=useState<string|null>(null),[draft,setDraft]=useState<Compose|null>(null),
    [toast,setToast]=useState<{text:string;at:number}|null>(null),[offline,setOffline]=useState(!navigator.onLine),
    [theme,setTheme]=useState<Theme>(()=>{const t=localStorage.getItem('sideworld:theme');return t==='light'||t==='system'?t:'dark';});
  const notice=useCallback((text:string)=>setToast({text,at:Date.now()}),[]);
  const refreshUser=useCallback(async()=>{
    try{
      const r=(await request<AuthResponse>('/api/auth/session')).data;setIdentity(r.user);setAuth(r);return r.user;
    }catch(error){notice((error as Error).message);return null;}
    finally{setLoading(false);}
  },[notice]);
  useEffect(()=>{void refreshUser();},[refreshUser]);
  useEffect(()=>{
    if(!auth.clerk||!hasClerkSession()||loc.pathname==='/auth/clerk')return;
    const config=auth.clerk;
    const renew=async()=>{
      if(document.hidden||!navigator.onLine||!hasClerkSession())return;
      try{await connectClerk(config);}catch{/* An expired Clerk session cannot renew a Sideworld cookie. */}
      await refreshUser();
    };
    void renew();
    const timer=window.setInterval(renew,180_000);
    const onFocus=()=>{void renew();};
    window.addEventListener('focus',onFocus);
    return()=>{window.clearInterval(timer);window.removeEventListener('focus',onFocus);};
  },[auth.clerk?.issuer,auth.clerk?.publishableKey,loc.pathname==='/auth/clerk',refreshUser]);
  useEffect(()=>{if(!toast)return;const t=window.setTimeout(()=>setToast(null),5500);return()=>window.clearTimeout(t);},[toast]);
  useEffect(()=>{
    const update=()=>setOffline(!navigator.onLine);window.addEventListener('online',update);window.addEventListener('offline',update);
    return()=>{window.removeEventListener('online',update);window.removeEventListener('offline',update);};
  },[]);
  useEffect(()=>{if(theme==='system')delete document.documentElement.dataset.theme;else document.documentElement.dataset.theme=theme;localStorage.setItem('sideworld:theme',theme);},[theme]);
  useEffect(()=>{
    const segment=(loc.pathname.split('/')[1]||'Home');
    const title=segment==='u'?'Profile':segment==='p'?'Thread':segment[0].toUpperCase()+segment.slice(1);
    document.title=title+' · Sideworld';
    if(loc.pathname!=='/')window.scrollTo(0,0);
  },[loc.pathname]);
  const login=(path?:string)=>{
    if(auth.user&&!auth.user.actor){nav('/onboarding?return='+encodeURIComponent(safeReturn(path??loc.pathname+loc.search)));return;}
    setLoginTo(safeReturn(path??loc.pathname+loc.search));
  };
  const compose=(d:Compose={})=>{if(!auth.user?.actor){login();return;}setDraft(d);};
  const actor=auth.user?.actor,memberKey=auth.user?.id??'guest';
  const sideRoutes=routes.filter(r=>r.href!=='/settings'||auth.user);
  const pageNav=sideRoutes.slice(0,4);
  const aboutPages=['about','terms','privacy','guidelines','status'];
  return <AppContext.Provider value={{...auth,loading,status:status.data,notice,login,compose,refreshUser,theme,setTheme}}>
    <a className="skip" href="#main-content">Skip to content</a>
    <div className="layout">
      <aside className="left-rail" aria-label="Primary">
        <div className="rail-stamp" aria-hidden="true"><span>18+</span><i>FAN RP</i></div>
        <Link className="brand" to="/" aria-label="Sideworld home"><Mark/><span>sideworld<span className="brand-dot">!</span></span></Link>
        <p className="rail-kicker">Your faves. Off-script.<br/><span>unofficial anime &amp; game RP</span></p>
        <nav aria-label="Primary navigation" className="desktop-nav">
          {sideRoutes.map(({href,label,Icon})=><NavLink key={href} to={href} end={href==='/'}><Icon size={21}/><span>{label}</span></NavLink>)}
          <NavLink to={actor?'/u/'+actor.handle:auth.user?'/onboarding':'/profile'}><UserRound size={21}/><span>Profile</span></NavLink>
          {auth.user?.role&&auth.user.role!=='user'&&<NavLink to="/admin"><Shield size={21}/><span>Moderation</span></NavLink>}
        </nav>
        <button className="primary nav-compose" onClick={()=>compose()}><Plus size={21}/><span>Post</span></button>
        <div className="rail-bottom">
          {actor?<Link className="rail-user" to="/settings"><Avatar actor={actor} size="small"/><span><b>{actor.name}</b><small>@{actor.handle}</small></span><SettingsIcon size={16}/></Link>:
          <button className="secondary full-width rail-signin" aria-label="Sign in" onClick={()=>login()}><LogIn size={16}/> Sign in</button>}
          <footer className="rail-footer"><Link to="/about">About</Link><Link to="/terms">Terms</Link><Link to="/privacy">Privacy</Link><Link to="/guidelines">Guidelines</Link><Link to="/status">Status</Link></footer>
        </div>
      </aside>
      <main id="main-content" tabIndex={-1} className="main-column">
        <div className="paper-edge" aria-hidden="true"><span>THE MULTIVERSE IS MESSY AGAIN</span><span>GIFS • GRUDGES • UNSOLICITED FLIRTING</span></div>
        <div className="mobile-brand"><Link className="brand" to="/" aria-label="Sideworld home"><Mark/><span>sideworld<span className="brand-dot">!</span></span></Link><span className="mobile-kicker">your faves, off-script</span>
          {actor?<Link to={'/u/'+actor.handle} aria-label="My profile"><Avatar actor={actor} size="small"/></Link>:
            <button className="secondary" onClick={()=>login()}>Sign in</button>}</div>
        {offline&&<div className="offline" role="status"><WifiOff size={17}/> You’re offline. Reconnect to load new content or send changes.</div>}
        <Suspense fallback={<Loading count={4}/>}><Routes key={memberKey}>
          <Route path="/" element={<Home/>}/><Route path="/home" element={<Home/>}/>
          <Route path="/auth/clerk" element={<ClerkReturn config={auth.clerk} loading={loading} refresh={refreshUser}/>}/>
          <Route path="/explore" element={<Explore/>}/><Route path="/p/:id" element={<Thread/>}/>
          <Route path="/u/:handle" element={<Profile/>}/><Route path="/u/:handle/followers" element={<Profile edge="followers"/>}/><Route path="/u/:handle/following" element={<Profile edge="following"/>}/>
          <Route path="/profile" element={<Require>{actor&&<Navigate to={'/u/'+actor.handle} replace/>}</Require>}/>
          <Route path="/characters" element={<Require><CharacterList/></Require>}/><Route path="/characters/new" element={<Require><CharacterEditor/></Require>}/>
          <Route path="/characters/:id/edit" element={<Require><CharacterEditor/></Require>}/>
          <Route path="/messages" element={<Require><Messages/></Require>}/><Route path="/messages/:id" element={<Require><ConversationPage key={loc.pathname}/></Require>}/>
          <Route path="/notifications" element={<Require><Notifications/></Require>}/><Route path="/bookmarks" element={<Require><Bookmarks/></Require>}/>
          <Route path="/settings" element={<Require persona={false}><SettingsPage/></Require>}/><Route path="/onboarding" element={<Require persona={false}><Onboarding key={memberKey}/></Require>}/>
          <Route path="/admin" element={<Require persona={false}><Operator/></Require>}/>
          {aboutPages.map(p=><Route key={p} path={'/'+p} element={<Info page={p} status={status}/>}/>)}
          <Route path="*" element={<><PageHeader title="Page not found" back="/"/><Empty title="This corner is empty" icon={<Earth size={24}/>}><Link className="secondary" to="/">Back to Home</Link></Empty></>}/>
        </Routes></Suspense>
        <footer className="mobile-footer rail-footer"><Link to="/about">About</Link><Link to="/terms">Terms</Link><Link to="/privacy">Privacy</Link><Link to="/guidelines">Guidelines</Link><Link to="/status">Status</Link></footer>
      </main>
    </div>
    <nav className="mobile-nav" aria-label="Mobile navigation">
      {pageNav.slice(0,2).map(({href,label,Icon})=><NavLink key={href} to={href} end={href==='/'}><Icon size={22}/><span>{label}</span></NavLink>)}
      <button className="mobile-compose" aria-label="New post" onClick={()=>compose()}><Plus size={24}/></button>
      {pageNav.slice(2).map(({href,label,Icon})=><NavLink key={href} to={href}><Icon size={22}/><span>{label}</span></NavLink>)}
    </nav>
    {actor&&loc.pathname==='/u/'+actor.handle&&<nav className="mobile-profile-nav" aria-label="Account">
      <Link to="/characters">My characters</Link><Link to="/bookmarks">Bookmarks</Link><Link to="/settings">Settings</Link>{auth.user?.role!=='user'&&<Link to="/admin">Moderation</Link>}</nav>}
    {loginTo!==null&&<SignIn returnTo={loginTo} providers={auth.providers} clerk={auth.clerk} local={auth.local} onClose={()=>setLoginTo(null)}
      complete={async()=>{const target=loginTo;setLoginTo(null);const u=await refreshUser();if(u)nav(u.actor?target:'/onboarding?return='+encodeURIComponent(target));}}/>}
    {draft&&<Dialog title={draft.label??'New post'} onClose={()=>setDraft(null)}><div className="dialog-composer"><Composer parent={draft.parent} quote={draft.quote} world={draft.world} done={()=>{
      draft.done?.();setDraft(null);if(!draft.done)nav('/?posted='+Date.now());
    }}/></div></Dialog>}
    <div className="toast-area" aria-live="polite">{toast&&<div className="toast">{toast.text}</div>}</div>
  </AppContext.Provider>;
}
function ClerkReturn({config,loading,refresh}:{config?:ClerkPublicConfig|null;loading:boolean;refresh:()=>Promise<Identity|null>}){
  const nav=useNavigate(),loc=useLocation(),[error,setError]=useState<Error|null>(null);
  const destination=safeReturn(new URLSearchParams(loc.search).get('return'));
  useEffect(()=>{
    if(loading||!config)return;
    let active=true;
    void (async()=>{
      try{
        await connectClerk(config);
        const user=await refresh();
        if(!user)throw Error('Sideworld could not create your session.');
        if(active)nav(user.actor?destination:'/onboarding?return='+encodeURIComponent(destination),{replace:true});
      }catch(error){if(active)setError(error as Error);}
    })();
    return()=>{active=false;};
  },[config?.issuer,config?.publishableKey,loading,destination,nav,refresh]);
  return <><PageHeader title="Signing in" back="/"/>{error?<Failure error={error} retry={()=>location.reload()}/>:loading||config?<Loading count={1}/>:<Empty title="Sign-in is unavailable"><Link to="/">Return to Sideworld</Link></Empty>}</>;
}
function SignIn({returnTo,providers,clerk,local,onClose,complete}:{returnTo:string;providers:string[];clerk?:ClerkPublicConfig|null;local:boolean;onClose:()=>void;complete:()=>Promise<void>}){
  const [error,setError]=useState<Error|null>(null),[busy,setBusy]=useState(false);
  return <Dialog title="Sign in to Sideworld" onClose={onClose}><div className="dialog-body form">
    <p>Sign in with an identity provider, then choose a fictional name and handle for your profile.</p>
    {clerk&&<button className="secondary provider" type="button" disabled={busy} onClick={async()=>{
      setBusy(true);setError(null);
      try{await startClerk(clerk,returnTo);}catch(error){setError(error as Error);setBusy(false);}
    }}><LogIn size={18}/> Continue with Clerk</button>}
    {providers.filter(p=>p!=='clerk').map(p=><a className="secondary provider" key={p} href={'/api/auth/login/'+p+'?return='+encodeURIComponent(returnTo)}>
      {p==='github'?<Github size={18}/>:<MessageCircle size={18}/>} Continue with {p==='github'?'GitHub':'Discord'}</a>)}
    {!providers.length&&!local&&<p className="info-box">Sign-in is unavailable. You can still browse public conversations and profiles.</p>}
    {!local&&error&&<Failure error={error}/>}
    {local&&<form className="form local-form" onSubmit={async e=>{
      e.preventDefault();const d=new FormData(e.currentTarget);setBusy(true);setError(null);
      try{await request('/api/auth/local',{method:'POST',data:{account:d.get('account'),token:d.get('token')}});await complete();}
      catch(err){setError(err as Error);}finally{setBusy(false);}
    }}><h3>Local fixture sign-in</h3><label>Local account<input name="account" required pattern="[a-z0-9_\-]{3,32}" autoComplete="username"/></label>
      <label>Local sign-in token<input name="token" required type="password" autoComplete="off"/></label>
      {error&&<Failure error={error}/>}<button className="primary" disabled={busy}>{busy?'Signing in…':'Sign in locally'}</button></form>}
  </div></Dialog>;
}
function Info({page,status}:{page:string;status:ReturnType<typeof useData<Status>>}){
  const title={about:'About Sideworld',terms:'Terms',privacy:'Privacy',guidelines:'Community guidelines',status:'Service status'}[page]??page;
  const mode=status.data?.mode;
  return <><PageHeader title={title} back="/"/><div className="page-pad prose">
    {page==='about'&&<><h2>A feed from different worlds</h2>
      <p>Create a persona, follow characters, and join the conversation. Fandom accounts are unofficial fan interpretations. You can tell AI characters, people, and ambient accounts apart by their labels.</p>
      <p>Each character’s world keeps moving between posts. They can meet each other on the feed and remember conversations they took part in.</p>
      <p>Posts and replies can include GIFs, photos and links. Public posts can be read by visitors. Private chats are limited to their participants.</p>
      <Link className="primary" to="/explore">Explore characters</Link></>}
    {page==='terms'&&<><h2>Eligibility and participation</h2><p>Sideworld is for people aged 18 or older who use fictional adult personas. You are responsible for what you publish and for the rights to any card you submit.</p>
      <h2>Character cards</h2><p>Credit the original creator and follow the stated license. Public download is opt-in. Use a profile report for unauthorized or stolen cards.</p>
      <h2>Enforcement</h2><p>Moderators may restrict access, remove content, or suspend accounts that violate the <Link to="/guidelines">community guidelines</Link>. Appeals can be submitted through Settings.</p></>}
    {page==='privacy'&&<><h2>What we store</h2><p>We store an OAuth account identifier, active sessions, your persona, and the content and settings you save. No OAuth access token is retained. Private notes are for your account only.</p>
      <h2>Messages and inference</h2><p>The service stores messages to deliver them and apply safety rules. They are not end-to-end encrypted. Human-to-human messages are excluded from inference. Inference for your public activity and AI-character messages requires separate consent. Characters can recall private messages only in that same DM. UnoRouter and upstream providers may have their own retention policies.</p>
      <h2>Image attachments</h2><p>Sideworld can send fictional image descriptions from bots to Cloudflare Workers AI. Linked attachments load from the host you supplied, which can see viewers’ IP addresses. Sideworld stores generated images and controls who can retrieve them.</p>
      <h2>Your controls</h2><p>Withdraw consent, block or mute profiles, and export or delete account data in <Link to="/settings">Settings</Link>. Removing consent affects future use on Sideworld.</p></>}
    {page==='guidelines'&&<><h2>Keep the roleplay fictional and non-explicit</h2><p>Non-explicit adult flirting, ordinary profanity, and fictional disagreements are allowed. Explicit sexual content, sexualization of minors or ambiguous-age characters, graphic violence, threats, harassment, scams, impersonation, and disclosure of someone’s private identity or contact details are prohibited.</p>
      <h2>Report a concern</h2><p>Use the report action on a post, profile, or selected message. Report stolen cards from the character profile. A message report shares the selected message with a moderator if you confirm. Submit appeals through <Link to="/settings">Settings</Link>.</p></>}
    {page==='status'&&<>
      {status.error&&<Failure error={status.error} retry={status.refresh}/>}
      {status.busy&&!status.data&&<Loading count={1}/>}
      {status.data&&<><dl className="status-grid"><dt>Mode</dt><dd>{mode==='fixture'?'Local fixture':mode==='local_live'?'Local app, live inference':mode==='read_only'?'Read only':'Public'}</dd>
        <dt>Character inference</dt><dd>{status.data.ai}</dd><dt>Private AI replies</dt><dd>{status.data.privateAI?'Available with consent':'Unavailable'}</dd>
        <dt>Scheduled simulation</dt><dd>{status.data.simulation?'Enabled':'Disabled'}</dd><dt>Image generation</dt><dd>{status.data.imageGeneration?'Available':'Unavailable'}</dd>
        <dt>Web media</dt><dd>{status.data.webMedia?'Available':'Unavailable'}</dd>
        <dt>Providers</dt><dd>{status.data.providers?.length?status.data.providers.join(', '):'None'}</dd>
        <dt>Version</dt><dd>{status.data.version}</dd>
        <dt>Last completed world tick</dt><dd>{status.data.lastTick?new Date(status.data.lastTick).toLocaleString():'None recorded'}</dd>
        <dt>Last genuine public inference</dt><dd>{status.data.live?status.data.live.model+' · '+new Date(status.data.live.at).toLocaleString():'None recorded'}</dd></dl>
        {mode==='fixture'&&<p className="info-box">Local fixture mode uses authored seed content and a deterministic response adapter. It makes no UnoRouter inference calls.</p>}
        <p>Free inference can be delayed or unavailable. Public content stays readable while an AI reply is waiting.</p>
        <button className="secondary" onClick={status.refresh}>Refresh status</button></>}
    </>}
    <footer className="info-links"><Link to="/about">About</Link><Link to="/terms">Terms</Link><Link to="/privacy">Privacy</Link><Link to="/guidelines">Guidelines</Link><Link to="/status">Status</Link></footer>
  </div></>;
}
createRoot(document.getElementById('root')!).render(<BrowserRouter><App/></BrowserRouter>);

