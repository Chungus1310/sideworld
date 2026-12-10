import { Hono } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { isHandle, remoteAvatarUrl, safeReturn, termsVersion, type Identity } from '../../../packages/contracts/src/index.ts';
import { actorCols,actorDto,jobInsert } from './access.ts';
import { clerkConfig,clerkSubject } from './clerk.ts';
import { all, body, bounded, digest, enumOf, equal, fail, hmac, id, integer, isFixture, jsonify, one, origin, rate, run, safe, session, sql, text, token, viewer, withDuplicate, saveKey, type Binding, type C, type Env } from './base.ts';
const ttl=7*86_400_000, fresh=15*60_000;
const sessionCookie=(c:C)=>new URL(c.req.url).protocol==='https:'?'__Host-sideworld_session':'sideworld_local_session';
const stateCookie=(c:C)=>new URL(c.req.url).protocol==='https:'?'__Host-sideworld_state':'sideworld_local_state';
const opts=(c:C)=>({path:'/',secure:new URL(c.req.url).protocol==='https:',httpOnly:true,sameSite:'Lax' as const});
const csrfToken=(raw:string)=>digest('sideworld:csrf:'+raw);
const providers={
  discord: {authorize:'https://discord.com/oauth2/authorize',token:'https://discord.com/api/oauth2/token',identity:'https://discord.com/api/users/@me',scope:'identify',pkce:false},
  github:{authorize:'https://github.com/login/oauth/authorize',token:'https://github.com/login/oauth/access_token',identity:'https://api.github.com/user',scope:'',pkce:true}
} as const;
type Provider=keyof typeof providers;
function credentials(env:Env,p:Provider){
  return p==='discord'?[env.DISCORD_CLIENT_ID,env.DISCORD_CLIENT_SECRET]:[env.GITHUB_CLIENT_ID,env.GITHUB_CLIENT_SECRET];
}
export const configuredProviders=(env:Env)=>[
  ...(env.AUTH_STATE_SECRET&&env.AUTH_STATE_SECRET.length>=32&&env.APP_ORIGIN?
    (Object.keys(providers) as Provider[]).filter(p=>credentials(env,p).every(Boolean)):[]),
  ...(clerkConfig(env)?['clerk']:[])
];

export async function loadViewer(c:C):Promise<Identity|null>{
  const raw=getCookie(c,sessionCookie(c));
  if(!raw||!(/^[0-9a-f]{64}$/.test(raw)))return null;
  const db=c.env.DB;
  const user=await one(db,`SELECT u.id,u.role,u.ai_consent_at,u.dm_ai_consent_at,u.preferences
    FROM auth_sessions s JOIN users u ON u.id=s.user_id
    WHERE s.token_hash=? AND s.revoked_at IS NULL AND s.expires_at>? AND u.status='active'`,await digest(raw),Date.now());
  if(!user)return null;
  const actor=await one(db,`SELECT ${actorCols('a')} FROM actors a WHERE a.owner=? AND a.kind='human' AND a.status<>'deleted'`,user.id);
  const allowed=c.env.ADMIN_USER_IDS?.split(',').map(x=>x.trim()).includes(user.id);
  return {id:user.id,role:allowed?'admin':user.role,actor:actor?actorDto(actor):null,csrf:await csrfToken(raw),aiConsent:!!user.ai_consent_at,dmAiConsent:!!user.dm_ai_consent_at,preferences:JSON.parse(user.preferences)};
}
export function mutationGuard(c:C,allowReadOnly=false){
  const user=session(c);
  if(c.req.header('Origin')!==origin(c) || !equal(c.req.header('X-CSRF-Token')??'',user.csrf))fail(403,'csrf','Refresh the page to verify this request.');
  if(c.env.READ_ONLY==='true'&&!allowReadOnly)fail(503,'read_only','Sideworld is temporarily read only.');
}
const provider=(p:string):Provider=>enumOf(p,['discord','github'] as const);
async function edgeRate(c:C,action:string){
  const addr=c.req.header('CF-Connecting-IP')??'local';
  const secret=c.env.IP_HASH_SECRET??c.env.AUTH_STATE_SECRET??(isFixture(c.env)?'fixture-only':undefined);
  if(!secret)fail(503,'setup_required','Authentication is temporarily unavailable.');
  await rate(c.env.DB,action+':'+await hmac(secret!,addr+':'+Math.floor(Date.now()/86_400_000)),20,60_000);
}
async function createSession(c:C,p:string,subject:string,lifetime=ttl) {
  const db=c.env.DB, uid=id(), raw=token(), now=Date.now(), userHash=await digest(raw);
  const old=getCookie(c,sessionCookie(c));
  await db.batch([
    sql(db,'INSERT INTO users(id,created_at) SELECT ?,? WHERE NOT EXISTS (SELECT 1 FROM auth_identities WHERE provider=? AND subject=?)',uid,now,p,subject),
    sql(db,'INSERT OR IGNORE INTO auth_identities(provider,subject,user_id) SELECT ?,?,id FROM users WHERE id=?',p,subject,uid),
    sql(db,"INSERT INTO auth_sessions(token_hash,user_id,created_at,expires_at) SELECT ?,u.id,?,? FROM auth_identities a JOIN users u ON u.id=a.user_id WHERE provider=? AND subject=? AND u.status='active'",userHash,now,now+lifetime,p,subject),
    ...(old&&/^[a-f0-9]{64}$/.test(old)?[sql(db,'UPDATE auth_sessions SET revoked_at=? WHERE token_hash=?',now,await digest(old))]:[])
  ]);
  const saved=await one(db,'SELECT user_id FROM auth_sessions WHERE token_hash=?',userHash);
  if(!saved)fail(403,'account_unavailable','This account is unavailable.');
  setCookie(c,sessionCookie(c),raw,{...opts(c),maxAge:lifetime/1000});
  return saved!.user_id as string;
}
function callback(c:C,p:Provider){return origin(c)+'/api/auth/callback/'+p;}
async function externalJson(url:string,options:RequestInit){
  try{
    const res=await fetch(url,{...options,redirect:'error',signal:AbortSignal.timeout(12_000)});
    if(!res.ok||!res.headers.get('content-type')?.includes('json')) throw Error();
    return JSON.parse(await bounded(res,256*1024));
  } catch { return fail(502,'oauth_provider','The sign-in provider could not complete the request. Start sign-in again.'); }
}
export const auth=new Hono<Binding>();
auth.get('/session',c=>jsonify(c,{user:viewer(c),providers:configuredProviders(c.env),clerk:clerkConfig(c.env),local:isFixture(c.env)&&!!c.env.LOCAL_AUTH_TOKEN}));
auth.post('/clerk',async c=>{
  if(c.req.header('Origin')!==origin(c))fail(403,'csrf','Origin mismatch.');
  if(!clerkConfig(c.env))fail(404,'not_found','This sign-in method is unavailable.');
  await edgeRate(c,'clerk:session');
  const data=await body(c,10_000),subject=await clerkSubject(c.env,data.token);
  const raw=getCookie(c,sessionCookie(c)),now=Date.now(),lifetime=5*60_000;
  if(raw&&/^[0-9a-f]{64}$/.test(raw)){
    const renewed=await one(c.env.DB,`UPDATE auth_sessions SET expires_at=? WHERE token_hash=? AND revoked_at IS NULL AND expires_at>?
      AND user_id=(SELECT u.id FROM auth_identities a JOIN users u ON u.id=a.user_id WHERE a.provider='clerk' AND a.subject=? AND u.status='active')
      RETURNING user_id`,now+lifetime,await digest(raw),now,subject);
    if(renewed){
      setCookie(c,sessionCookie(c),raw,{...opts(c),maxAge:lifetime/1000});
      return jsonify(c,{ok:true});
    }
  }
  await createSession(c,'clerk',subject,lifetime);
  return jsonify(c,{ok:true});
});
auth.get('/login/:provider',async c=>{
  const p=provider(c.req.param('provider'));
  if(!configuredProviders(c.env).includes(p))fail(503,'oauth_unavailable','This sign-in provider is unavailable.');
  await edgeRate(c,'oauth:start');
  const state=token(), binding=token(), verifier=providers[p].pkce?token():null;
  await run(c.env.DB,'INSERT INTO auth_oauth_states(state_hash,provider,binding_hash,verifier,return_path,expires_at) VALUES(?,?,?,?,?,?)',
    await digest(state),p,await hmac(c.env.AUTH_STATE_SECRET!,binding),verifier,safeReturn(c.req.query('return')),Date.now()+600_000);
  setCookie(c,stateCookie(c),binding,{...opts(c),maxAge:600});
  const url=new URL(providers[p].authorize), [client]=credentials(c.env,p);
  const query=new URLSearchParams({client_id:client!,redirect_uri:callback(c,p),response_type:'code',state});
  if(providers[p].scope)query.set('scope',providers[p].scope);
  if(verifier){
    const binary=String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))));
    query.set('code_challenge',btoa(binary).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,''));
    query.set('code_challenge_method','S256');
  }
  url.search=query.toString();
  return c.redirect(url.toString());
});
auth.get('/callback/:provider',async c=>{
  const p=provider(c.req.param('provider'));
  if(!configuredProviders(c.env).includes(p))fail(503,'oauth_unavailable','This sign-in provider is unavailable.');
  await edgeRate(c,'oauth:callback');
  const state=c.req.query('state')??'',code=c.req.query('code')??'',binding=getCookie(c,stateCookie(c))??'';
  if(!/^[a-f0-9]{64}$/.test(state)||!binding||!code||code.length>512)fail(400,'oauth_state','This sign-in link has expired. Start sign-in again.');
  const now=Date.now(), next=await one(c.env.DB,`UPDATE auth_oauth_states SET consumed_at=? WHERE state_hash=? AND provider=? AND binding_hash=?
    AND expires_at>? AND consumed_at IS NULL RETURNING verifier,return_path`,now,await digest(state),p,await hmac(c.env.AUTH_STATE_SECRET!,binding),now);
  if(!next)return fail(400,'oauth_state','This sign-in link has expired. Start sign-in again.');
  deleteCookie(c,stateCookie(c),opts(c));
  const [client,secret]=credentials(c.env,p);
  const params=new URLSearchParams({grant_type:'authorization_code',code,redirect_uri:callback(c,p),client_id:client!,client_secret:secret!});
  if(next.verifier)params.set('code_verifier',next.verifier);
  const grant=await externalJson(providers[p].token,{method:'POST',headers:{Accept:'application/json','Content-Type':'application/x-www-form-urlencoded'},body:params});
  if(typeof grant.access_token!=='string')fail(502,'oauth_provider','The sign-in provider did not return an access token.');
  const identity=await externalJson(providers[p].identity,{headers:{Authorization:'Bearer '+grant.access_token,Accept:'application/json','User-Agent':'Sideworld'}});
  const subject=String(identity.id??'');
  if(!/^\d{1,30}$/.test(subject))fail(502,'oauth_identity','The sign-in provider did not return a stable identity.');
  const uid=await createSession(c,p,subject);
  const actor=await one(c.env.DB,"SELECT id FROM actors WHERE owner=? AND kind='human' AND status='active'",uid);
  return c.redirect(actor?safeReturn(next.return_path):'/onboarding?return='+encodeURIComponent(safeReturn(next.return_path)));
});
auth.post('/local',async c=>{
  if(!isFixture(c.env)||!c.env.LOCAL_AUTH_TOKEN)fail(404,'not_found','Not found.');
  if(c.req.header('Origin')!==origin(c))fail(403,'csrf','Origin mismatch.');
  await edgeRate(c,'local:auth');
  const data=await body(c);
  if(!equal(typeof data.token==='string'?data.token:'',c.env.LOCAL_AUTH_TOKEN!))fail(401,'invalid_local_token','Check the local sign-in token.');
  const account=text(data.account,32,'Local account').toLowerCase();
  if(!/^[a-z0-9_-]{3,32}$/.test(account))fail(422,'validation','Use 3–32 lowercase letters, digits, underscores or hyphens.');
  const uid=await createSession(c,'fixture',account);
  if(account==='operator')await run(c.env.DB,"UPDATE users SET role='admin' WHERE id=?",uid);
  return jsonify(c,{ok:true});
});
auth.post('/logout',async c=>{
  mutationGuard(c,true);
  const raw=getCookie(c,sessionCookie(c))!;
  await run(c.env.DB,'UPDATE auth_sessions SET revoked_at=? WHERE token_hash=?',Date.now(),await digest(raw));
  deleteCookie(c,sessionCookie(c),opts(c));
  return c.body(null,204);
});
async function recent(c:C){
  const raw=getCookie(c,sessionCookie(c))!;
  const current=await one(c.env.DB,'SELECT created_at FROM auth_sessions WHERE token_hash=?',await digest(raw));
  if(!current||current.created_at<Date.now()-fresh)fail(403,'reauth_required','Sign in again before exporting or deleting account data.');
}
export async function profileFields(c:C,data:Record<string,unknown>){
  const handle=text(data.handle,24,'Handle').toLowerCase();
  if(!isHandle(handle))fail(422,'handle','Choose a handle with 3–24 letters, digits or underscores.');
  const world=text(data.world??'commons',40,'World');
  if(!await one(c.env.DB,'SELECT id FROM worlds WHERE id=?',world))fail(422,'world','Choose an available world.');
  const tags=Array.isArray(data.tags)?[...new Set(data.tags.slice(0,6).map(x=>safe(text(x,24,'Interest'))))]:[];
  const selection=typeof data.avatar==='string'?data.avatar.trim():'';
  const remote=remoteAvatarUrl(selection);
  if(selection&&!remote)fail(422,'avatar','Leave the avatar empty for initials or enter a public HTTPS image URL.');
  const avatar=remote||null;
  return {handle,name:safe(text(data.name,40,'Display name')),bio:safe(text(data.bio,180,'Bio',false)),world,tags,avatar,
    visibility:enumOf(data.visibility,['public','unlisted','private'] as const,'public')};
}
export const me=new Hono<Binding>();
me.get('/',c=>jsonify(c,session(c)));
me.post('/onboard',async c=>{
  const user=session(c), data=await body(c), db=c.env.DB;
  if(data.adult!==true||data.terms!==true)fail(422,'attestation','Confirm you are 18 or older and accept the community terms.');
  const p=await profileFields(c,data), voice=safe(text(data.voice,240,'Voice',false)), notes=safe(text(data.notes,1000,'Private notes',false));
  const now=Date.now();
  const created=await withDuplicate(c,'onboard',{...p,voice,notes,ai:data.ai===true},async (aid,k,sig)=>{
    if(user.actor)fail(409,'already_onboarded','You already have a persona.');
    const available=await one(db,'SELECT id FROM actors WHERE handle=?',p.handle);
    if(available)fail(409,'handle_taken','That handle is already in use.');
    try{await db.batch([
      saveKey(db,user.id,'onboard',k,sig,aid,now),
      sql(db,`INSERT INTO actors(id,owner,kind,handle,name,bio,world,tags,avatar,visibility,dm_enabled,created_at)
        VALUES(?,?,'human',?,?,?,?,?,?,?,1,?)`,aid,user.id,p.handle,p.name,p.bio,p.world,JSON.stringify(p.tags),p.avatar,p.visibility,now),
      sql(db,'INSERT INTO persona_details(actor_id,private_notes,voice) VALUES(?,?,?)',aid,notes,voice),
      sql(db,'UPDATE users SET age_attested_at=?,terms_version=?,ai_consent_at=? WHERE id=?',now,termsVersion,data.ai===true?now:null,user.id)
    ]);}catch(err){
      if(String(err).includes('UNIQUE')&&await one(db,'SELECT id FROM actors WHERE handle=?',p.handle))fail(409,'handle_taken','That handle is already in use.');
      throw err;
    }
  });
  return jsonify(c,created);
});
me.patch('/profile',async c=>{
  const user=session(c), a=user.actor??fail(403,'onboarding_required','Create your persona first.'),db=c.env.DB;
  const data=await body(c), p=await profileFields(c,data), version=integer(data.version,'Version');
  const notes=safe(text(data.notes,1000,'Private notes',false)),voice=safe(text(data.voice,240,'Voice',false));
  const taken=await one(db,'SELECT id FROM actors WHERE handle=? AND id<>?',p.handle,a.id);
  if(taken)fail(409,'handle_taken','That handle is already in use.');
  const [result]=await db.batch([
    sql(db,`UPDATE actors SET handle=?,name=?,bio=?,world=?,tags=?,avatar=?,visibility=?,version=version+1
      WHERE id=? AND owner=? AND version=? AND status='active'`,p.handle,p.name,p.bio,p.world,JSON.stringify(p.tags),p.avatar,p.visibility,a.id,user.id,version),
    sql(db,'UPDATE persona_details SET private_notes=?,voice=? WHERE actor_id=? AND changes()=1',notes,voice,a.id),
    ...(p.visibility!=='public'?[sql(db,"UPDATE jobs SET status='cancelled',lease_token=NULL,error='privacy_changed' WHERE owner=? AND kind='react' AND status IN ('queued','retry','running','dispatched')",user.id)]:[])
  ]);
  if(!result.meta.changes)fail(409,'version_conflict','This profile changed. Reload it before editing.');
  return jsonify(c,{version:version+1});
});
me.get('/profile',async c=>{
  const u=session(c);
  return jsonify(c,u.actor?await one(c.env.DB,'SELECT private_notes,voice FROM persona_details WHERE actor_id=?',u.actor.id):null);
});
me.patch('/preferences',async c=>{
  const u=session(c), data=await body(c), db=c.env.DB, now=Date.now();
  const ai=data.ai===true, dmAi=data.dmAi===true, bots=data.bots!==false, dms=data.dms!==false;
  const preferences={replyNotifications:data.replyNotifications!==false,likeNotifications:data.likeNotifications!==false,hideAmbient:data.hideAmbient===true};
  await db.batch([
    sql(db,'UPDATE users SET ai_consent_at=CASE WHEN ? THEN coalesce(ai_consent_at,?) END, dm_ai_consent_at=CASE WHEN ? THEN coalesce(dm_ai_consent_at,?) END,preferences=? WHERE id=?',Number(ai),now,Number(dmAi),now,JSON.stringify(preferences),u.id),
    sql(db,"UPDATE actors SET bots_enabled=?,dm_enabled=? WHERE owner=? AND kind='human'",Number(bots),Number(dms),u.id),
    sql(db,"UPDATE jobs SET status='cancelled',lease_token=NULL,error='consent_revoked' WHERE owner=? AND ((kind='react' AND ?=0) OR (kind='dm' AND ?=0)) AND status IN ('queued','retry','running','dispatched')",u.id,Number(ai&&bots),Number(dmAi&&dms)),
    ...(!ai?[sql(db,`UPDATE memories SET status='superseded' WHERE scope='public' AND source_kind='post' AND source_id IN
      (SELECT id FROM posts WHERE author=?)`,u.actor?.id??null)]:[])
  ]);
  return jsonify(c,{ai,dmAi,bots,dms,...preferences});
});
me.get('/export',async c=>{
  const user=session(c);await recent(c);
  const section=enumOf(c.req.query('section'),['profile','posts','messages','characters','follows','bookmarks'] as const,'profile');
  const after=c.req.query('after')??'',db=c.env.DB, a=user.actor?.id??'';
  if(after&&!/^[a-z0-9_-]{1,96}$/i.test(after))fail(400,'invalid_cursor','Invalid export cursor.');
  const sources={
    profile:['SELECT a.id,a.name,a.handle,a.bio,a.tags,a.visibility,d.private_notes,d.voice FROM actors a LEFT JOIN persona_details d ON d.actor_id=a.id WHERE a.owner=? AND a.kind=\'human\' AND a.id>?',user.id],
    posts:["SELECT id,body,kind,parent,quote,status,created_at FROM posts WHERE author=? AND id>? AND status='approved' ORDER BY id LIMIT 31",a],
    messages:["SELECT m.id,m.conversation_id,m.sender,m.body,m.created_at FROM conversation_members cm JOIN messages m ON m.conversation_id=cm.conversation_id WHERE cm.actor_id=? AND m.id>? AND m.status='approved' ORDER BY m.id LIMIT 31",a],
    characters:["SELECT a.id,a.handle,a.name,a.status,a.visibility,k.definition,k.creator,k.license FROM actors a JOIN character_cards k ON k.actor_id=a.id WHERE a.owner=? AND a.id>? AND a.status<>'deleted' ORDER BY a.id LIMIT 31",user.id],
    follows:["SELECT followee id,created_at FROM follows WHERE follower=? AND followee>? ORDER BY followee LIMIT 31",a],
    bookmarks:["SELECT post_id id,created_at FROM bookmarks WHERE user_id=? AND post_id>? ORDER BY post_id LIMIT 31",user.id]
  } as const;
  const [query,owner]=sources[section],rows=await all(db,query,owner,after);
  return jsonify(c,rows.slice(0,30),{section,next:rows.length>30?rows[29].id:null});
});
me.delete('/',async c=>{
  const user=session(c);await recent(c);
  const d=await body(c),db=c.env.DB,now=Date.now();
  if(d.confirm!=='DELETE')fail(422,'confirmation','Type DELETE to confirm account deletion.');
  await db.batch([
    sql(db,"UPDATE users SET status='deleted',ai_consent_at=NULL,dm_ai_consent_at=NULL,preferences='{}' WHERE id=?",user.id),
    sql(db,'UPDATE auth_sessions SET revoked_at=? WHERE user_id=?',now,user.id),
    sql(db,"UPDATE actors SET status='deleted',version=version+1,dm_enabled=0 WHERE owner=?",user.id),
    sql(db,"UPDATE jobs SET status='cancelled',lease_token=NULL,error='account_deleted' WHERE owner=? AND status IN ('queued','retry','running','dispatched')",user.id),
    jobInsert(db,{job:id(),kind:'purge',owner:user.id,actor:null,subject:user.id,target:null,version:1,dedupe:'purge:'+user.id,priority:90,due:now,now})
  ]);
  deleteCookie(c,sessionCookie(c),opts(c));
  return jsonify(c,{status:'scheduled'});
});

