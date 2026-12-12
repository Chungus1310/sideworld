import { Hono } from 'hono';
import { loreFor,voiceExcerpt,type Card } from '../../../packages/card-codec/src/index.ts';
import { searchTerms } from '../../../packages/contracts/src/index.ts';
import { SLOT,DAY,advanceLife,dmGifQueries,selectDue,stableHash,validateMediaIntent,type LifeEvent } from '../../../packages/sim-core/src/index.ts';
import { blockPair,botEligible,jobInsert,removePost } from './access.ts';
import { all,fail,id,isFixture,isLocalNode,jsonify,one,rate,run,session,sql,type Binding,type Database,type Env,type Row,type Statement } from './base.ts';
import { generate,InferenceError,inferenceReady,privateReady,type InferenceInput } from './inference.ts';
import { resolveBotMedia } from './bot-media.ts';
import { imageGenerationReady,webMediaReady } from './media.ts';
import { imageModel,unoImage } from './unorouter.ts';

const waiting="('queued','retry','dispatched','running')";
const worldEventIdForTick=(tick:string)=>'world-'+tick;
function fixtureGallery(env:Env,actor:string){
  // Copyright retirement: no static fandom gallery. Live mode never attaches a
  // canned asset; only generated media (via the media job) can be attached.
  return [];
}
const publicSource=`p.status='approved' AND p.visibility='public' AND a.visibility='public' AND a.status IN ('active','paused')
  AND (a.kind<>'human' OR (a.bots_enabled=1 AND EXISTS(SELECT 1 FROM users u WHERE u.id=a.owner AND u.ai_consent_at IS NOT NULL AND u.status='active')))`;
const leased="EXISTS(SELECT 1 FROM jobs WHERE id=? AND status='running' AND lease_token=? AND lease_until>?)";
const baseSpeaker=`a.id,a.name,a.handle,a.bio,a.world,a.version,a.tags,a.owner,k.definition,d.voice,r.activity,r.goal,r.mood,r.location,r.version runtime_version,r.last_reply_at`;
const botFrom=`FROM actors a JOIN character_cards k ON k.actor_id=a.id JOIN actor_runtime r ON r.actor_id=a.id
  LEFT JOIN persona_details d ON d.actor_id=a.id`;
const visibleThread=(reader:string)=>`NOT EXISTS(
  WITH RECURSIVE ancestors(id) AS (
    SELECT p.parent WHERE p.parent IS NOT NULL
    UNION ALL SELECT pp.parent FROM posts pp JOIN ancestors x ON x.id=pp.id WHERE pp.parent IS NOT NULL
  )
  SELECT 1 FROM ancestors x WHERE NOT EXISTS(
    SELECT 1 FROM posts p JOIN actors a ON a.id=p.author WHERE p.id=x.id AND ${publicSource} AND ${blockPair(reader,'a')}
  )
)`;
const settlement="('succeeded','skipped','cancelled','dead')";
const modeFlags=async (env:Env)=>{
  const flags=await all(env.DB,"SELECT key,value FROM app_config WHERE key IN ('pause_ai','pause_simulation')");
  return {ai:env.READ_ONLY!=='true'&&env.AI_ENABLED==='true'&&!flags.some(f=>f.key==='pause_ai'&&f.value==='1'),
    sim:env.READ_ONLY!=='true'&&env.SIM_ENABLED==='true'&&!flags.some(f=>f.key==='pause_simulation'&&f.value==='1')};
};
export async function planTick(env:Env,now:number){
  const flags=await modeFlags(env), db=env.DB;
  if(!flags.sim)return;
  const fixture=isFixture(env);
  // Global 3/hour cadence: one auto post per 20-minute slot, constant intervals.
  const slot=Math.floor(now/SLOT),tick='auto-'+slot,seed=stableHash(tick),ready=flags.ai&&inferenceReady(env,fixture);
  if(await one(db,'SELECT id FROM ticks WHERE id=?',tick))return;
  const eligible=await all<Row&{id:string;owner:string|null;due_at:number;last_post_at:number|null}>(db,`SELECT a.id,a.name,a.owner,a.tags,a.world,a.version card_version,
    r.due_at,r.last_post_at,r.activity,r.version,r.fictional_at,r.goal,r.location
    FROM actor_runtime r JOIN actors a ON a.id=r.actor_id JOIN character_cards k ON k.actor_id=a.id
    WHERE ${botEligible('a','k')}
      AND NOT EXISTS(SELECT 1 FROM actor_life_events l WHERE l.actor_id=a.id AND l.status='pending')
    ORDER BY r.due_at,r.actor_id LIMIT 200`,);
  // No smaller cap: pools are whole worlds (4-9 members), so every tick gets
  // a poster plus up to 3 repliers. Capping below the cast size starved small
  // worlds into thin ticks and made the scheduler slot-dependent.
  if(!eligible.length){
    await db.batch([
      sql(db,"INSERT OR IGNORE INTO ticks(id,world,slot,seed,status,selected,created_at,finished_at) VALUES(?,'commons',?,?, 'skipped','[]',?,?)",
        tick,slot,seed,now,now),
    ]);
    return;
  }
  const world=eligible[stableHash(tick)%eligible.length].world;
  const pool=eligible.filter(actor=>actor.world===world);
  // Pick every participant from one world so the event has a coherent local context.
  const picked=selectDue(pool,seed,4);
  const poster=picked[0], repliers=picked.slice(1,4).map(a=>a.id);
  const postId=id(), event=tick+':'+poster.id;
  const clock=Math.max(poster.fictional_at+1,now), actorSeed=stableHash(poster.id+':'+clock);
  const patch=advanceLife({id:poster.id,tags:poster.tags,activity:poster.activity},clock,actorSeed);
  // Live ticks stay neutral until the model reports: no scripted episodes, no
  // pre-seeded moments. The placeholder row only patches routine/goal.
  const location=fixture?patch.location:poster.location;
  const summary=fixture
    ?poster.name+' spent some time '+patch.routine+' '+location+'.'
    :poster.name+' pushed "'+patch.goal+'" at '+location+' after '+patch.routine+'.';
  const goal=fixture?patch.goal:poster.goal;
  const live=ready, outcome=live?'pending':'recorded';
  const statements:Statement[]=[
    sql(db,"INSERT OR IGNORE INTO ticks(id,world,slot,seed,status,selected,created_at,finished_at) VALUES(?,?,?,?,?,?,?,?)",
      tick,poster.world,slot,seed,picked.length&&ready?'active':'skipped',JSON.stringify(picked.map(a=>a.id)),now,picked.length&&ready?null:now),
    sql(db,`UPDATE actor_runtime SET mood=CASE WHEN ? THEN mood ELSE ? END,
      goal=CASE WHEN ? THEN goal ELSE ? END,location=CASE WHEN ? THEN location ELSE ? END,due_at=?,fictional_at=?,version=version+1
      WHERE actor_id=? AND version=? AND EXISTS(SELECT 1 FROM ticks WHERE id=? AND created_at=?)
      AND NOT EXISTS(SELECT 1 FROM actor_life_events WHERE actor_id=? AND status='pending')`,
      Number(!fixture),patch.mood,Number(!fixture),goal,Number(!fixture),location,patch.dueAt,clock,poster.id,poster.version,tick,now,poster.id),
    sql(db,`INSERT OR IGNORE INTO actor_life_events(id,actor_id,tick_id,location,summary,caption,created_at,status,origin,consequence,next_goal,fictional_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`,event,poster.id,tick,location,summary,'',now,outcome,
      fixture?'fixture':'fallback',patch.goal,goal,clock),
  ];
  for(const participant of picked.slice(1)){
    const participantClock=Math.max(participant.fictional_at+1,clock);
    const participantPatch=advanceLife({id:participant.id,tags:participant.tags,activity:participant.activity},participantClock,stableHash(participant.id+':'+participantClock));
    statements.push(sql(db,`INSERT OR IGNORE INTO actor_life_events(id,actor_id,tick_id,location,summary,caption,created_at,status,origin,consequence,next_goal,fictional_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`,event+':'+participant.id,participant.id,tick,participant.location,participant.name+' was present for the same shared moment.','',now,outcome,
      fixture?'fixture':'fallback',participant.goal,participant.goal,participantClock));
  }
  if(ready)statements.push(jobInsert(db,{job:id(),kind:'world',owner:null,actor:poster.id,subject:tick,target:poster.world,version:poster.card_version,
    dedupe:'tick:'+event,priority:30,due:now+(isFixture(env)?0:1000+actorSeed%30_000),now,
    payload:JSON.stringify({repliers,postId}),maxAttempts:9},
    '1'));
  // The world job owns settlement; keep this tick active until it commits.
  await db.batch(statements);
}
export async function recall(db:Database,actor:string,context:string,conv:string|null,now:number,counterpart:string|null=null,beforeSequence=Number.MAX_SAFE_INTEGER) {
  if(conv)return await all(db,`SELECT m.id,m.summary,m.source_id,m.confidence FROM knowledge k
    JOIN memories m ON m.id=k.memory_id JOIN messages x ON x.id=m.source_id
    JOIN conversations c ON c.id=x.conversation_id JOIN actors bot ON bot.id=k.actor_id
    JOIN actors h ON h.id=CASE WHEN c.first_actor=bot.id THEN c.second_actor ELSE c.first_actor END
    JOIN users u ON u.id=h.owner
    WHERE c.id=? AND k.actor_id=? AND m.owner=k.actor_id AND m.source_kind='message' AND m.scope='conversation' AND m.scope_id=c.id
    AND m.status='active' AND m.expires_at>? AND x.status='approved' AND x.sequence<? AND c.kind='human_bot' AND c.state='accepted'
    AND bot.id IN (c.first_actor,c.second_actor) AND x.sender IN (bot.id,h.id)
    AND bot.kind='bot' AND bot.status='active' AND h.status='active' AND u.status='active' AND u.dm_ai_consent_at IS NOT NULL
    AND bot.dm_enabled=1 AND h.dm_enabled=1 AND ${blockPair('bot','h')}
    ORDER BY k.learned_at DESC LIMIT 12`,conv,actor,now,beforeSequence);
  const words=searchTerms(context).slice(0,6);
  const phrase=words.map(word=>'"'+word+'"*').join(' OR ')||'"commons"';
  return await all(db,`WITH recent AS
    (SELECT memory_id,learned_at FROM knowledge WHERE actor_id=? ORDER BY learned_at DESC LIMIT 80),
    lexical AS (SELECT rowid FROM memory_fts WHERE memory_fts MATCH ? LIMIT 120),
    graph AS (SELECT g.evidence FROM graph_edges g JOIN graph_nodes self ON self.id=g.from_node
      WHERE self.actor_id=? AND g.scope='public' AND g.expires_at>? LIMIT 30)
    SELECT m.id,m.summary,m.source_id,m.confidence,a.name speaker FROM recent k JOIN memories m ON m.id=k.memory_id
    JOIN posts p ON p.id=m.source_id AND p.revision=m.source_revision JOIN actors a ON a.id=p.author
    JOIN actors witness ON witness.id=?
    WHERE m.owner=witness.id AND m.scope='public' AND m.status='active' AND m.expires_at>? AND m.source_kind='post'
    AND a.id<>witness.id AND m.observed_actor=a.id AND (? IS NULL OR a.id=?)
    AND ${publicSource} AND ${blockPair('witness','a')} AND ${visibleThread('witness')}
    ORDER BY (CASE WHEN ? IS NULL THEN k.learned_at END) DESC,(m.rowid IN (SELECT rowid FROM lexical)) DESC,
      (m.id IN (SELECT evidence FROM graph)) DESC,m.salience DESC,k.learned_at DESC LIMIT 8`,
    actor,phrase,actor,now,actor,now,counterpart,counterpart,counterpart);
}
export function observe(db:Database,s:{actor:string;source:string;revision:number;summary:string;world:string;target:string;scope:'public'|'conversation';scopeId:string;now:number;guard:string;params:(string|number|null)[]}){
  return sql(db,`INSERT OR IGNORE INTO memories(id,world,owner,source_kind,source_id,source_revision,summary,scope,scope_id,confidence,salience,expires_at,created_at,observed_actor)
    SELECT ?,?,?,?,?,?,?,?,?,1,2,?,?,? WHERE ${s.guard}`,id(),s.world,s.actor,s.scope==='public'?'post':'message',s.source,s.revision,
    s.summary.slice(0,280),s.scope,s.scopeId,s.now+21*DAY,s.now,s.target,...s.params);
}
const replyTarget=(db:Database,job:Row)=>one(db,`SELECT p.id,p.author actor,p.depth,p.revision,p.body,p.world,p.parent,p.root,a.owner,a.name,a.handle,a.bio,a.kind
  FROM posts p JOIN actors a ON a.id=p.author WHERE p.id=? AND p.revision=? AND p.depth<4 AND ${publicSource}`,job.subject,job.version);
const replyAccess=`${publicSource} AND ${blockPair('speaker','a')} AND ${visibleThread('speaker')}`;
async function queueWave(env:Env,job:Row,now:number){
  const db=env.DB,target=await replyTarget(db,job);
  if(!target){await finish(env,job,'cancelled','stale',null,now);return;}
  const second=job.payload==='second';
  const speakers=await all(db,`SELECT speaker.id FROM actors speaker
    JOIN character_cards k ON k.actor_id=speaker.id JOIN actor_runtime r ON r.actor_id=speaker.id
    JOIN posts p ON p.id=? JOIN actors a ON a.id=p.author
    LEFT JOIN actor_relationships ar ON ar.actor_id=speaker.id AND ar.target=a.id
    WHERE speaker.id<>a.id AND ${botEligible('speaker','k')} AND ${replyAccess}
    AND (r.last_reply_at IS NULL OR r.last_reply_at<?)
    -- Who may answer: friends from anywhere, up to 2 voices from the thread's
    -- own world (so one franchise can't fill the reply section), and — on the
    -- second wave only — any cross-world guest, so threads always get variety.
    AND (ar.familiarity>0
      OR EXISTS(SELECT 1 FROM follows f WHERE f.follower=speaker.id AND f.followee=a.id)
      OR (speaker.world=? AND (SELECT count(*) FROM posts prior JOIN actors pa ON pa.id=prior.author WHERE prior.parent=? AND pa.world=? AND prior.status='approved')<2)
      OR (?=1 AND speaker.world<>?))
    AND NOT EXISTS(SELECT 1 FROM posts prior WHERE prior.parent=p.id AND prior.author=speaker.id AND prior.status='approved')
    AND NOT EXISTS(SELECT 1 FROM jobs j WHERE j.kind='wave' AND j.subject=p.id AND j.version=p.revision AND j.actor_id=speaker.id)
    ORDER BY (speaker.world=?) DESC,(EXISTS(SELECT 1 FROM follows f WHERE f.follower=speaker.id AND f.followee=a.id)) DESC,
      coalesce(ar.familiarity,0) DESC,(r.last_reply_at IS NULL) DESC,r.last_reply_at,speaker.id LIMIT ?`,
    target.id,now-8*60_000,target.world,target.id,target.world,second?1:0,target.world,target.world,second?1+stableHash(target.id)%2:2);
  const statements=speakers.map(s=>jobInsert(db,{job:id(),kind:'wave',owner:null,actor:s.id,subject:target.id,target:target.actor,
    version:target.revision,dedupe:'reply:'+target.id+':'+target.revision+':'+s.id,priority:job.priority,due:now,now,payload:second?'second':'first'},
    leased,[job.id,job.lease_token,now]));
  if(!second)statements.push(jobInsert(db,{job:id(),kind:'wave',owner:null,actor:null,subject:target.id,target:target.actor,
    version:target.revision,dedupe:'wave:second:'+target.id,priority:19,
    due:now+(isFixture(env)?10_000:70_000+stableHash(target.id)%70_000),now,payload:'second'},leased,[job.id,job.lease_token,now]));
  statements.push(sql(db,`UPDATE jobs SET status=?,updated_at=?,lease_token=NULL,lease_until=NULL
    WHERE id=? AND status='running' AND lease_token=? AND lease_until>?`,speakers.length?'succeeded':'skipped',now,job.id,job.lease_token,now));
  await db.batch(statements);
}
export async function contextFor(env:Env,job:Row,now:number){
  const db=env.DB;
  let candidate:Row|null, target:Row|null=null, tail:Row[]=[], life:Row|null=null, context:Record<string,unknown>={};
  // Combined auto post: one LLM call returns post + 3 replies. postId pre-generated in planTick payload.
  let combinedRepliers:Row[]=[]; let combinedPostId:string|null=null;
  if(job.kind==='world'){
    let payload:{repliers?:string[];postId?:string}={};
    try{payload=JSON.parse(job.payload??'{}');}catch{payload={};}
    combinedPostId=typeof payload.postId==='string'&&/^[0-9a-f-]{36}$/i.test(payload.postId)?payload.postId:id();
    const replierIds=Array.isArray(payload.repliers)?payload.repliers.filter((x):x is string=>typeof x==='string').slice(0,3):[];
    life=await one(db,`SELECT l.* FROM actor_life_events l JOIN ticks t ON t.id=l.tick_id
      WHERE l.actor_id=? AND t.id=? AND t.status='active'`,job.actor_id,job.subject);
    if(!life)return null;
    candidate=await one(db,`SELECT ${baseSpeaker} ${botFrom}
      WHERE a.id=? AND a.world=? AND a.version=? AND r.fictional_at=? AND ${botEligible('a','k')}`,job.actor_id,job.target,job.version,life.fictional_at);
    if(!candidate)return null;
     // Fetch the selected participants whose pending life rows belong to this tick.
    if(replierIds.length){
      const placeholders=replierIds.map(()=>'?').join(',');
      combinedRepliers=await all(db,`SELECT ${baseSpeaker},ar.familiarity,ar.affinity,ar.trust,ar.tension ${botFrom}
        LEFT JOIN actor_relationships ar ON ar.actor_id=a.id AND ar.target=?
        WHERE a.id IN (${placeholders}) AND a.id<>? AND ${botEligible('a','k')}
         AND EXISTS(SELECT 1 FROM actor_life_events l WHERE l.actor_id=a.id AND l.tick_id=? AND l.status='pending')`,candidate.id,...replierIds,candidate.id,job.subject);
    }
    context={fictionalTime:new Date(life.fictional_at).toISOString(),postId:combinedPostId};
  }else if(job.kind==='dm'){
    if(!privateReady(env,isFixture(env)))return null;
    target=await one(db,`SELECT x.id,x.sequence,x.last_message_id,h.id actor,h.name,h.handle,h.bio,h.world,h.visibility
      FROM conversations x JOIN actors h ON h.id=? JOIN users u ON u.id=h.owner JOIN actors b ON b.id=?
      WHERE x.id=? AND x.kind='human_bot' AND x.state='accepted' AND h.id IN (x.first_actor,x.second_actor)
        AND b.id IN (x.first_actor,x.second_actor) AND h.status='active' AND b.status='active' AND h.dm_enabled=1 AND b.dm_enabled=1
        AND u.dm_ai_consent_at IS NOT NULL AND u.age_attested_at IS NOT NULL AND u.status='active' AND ${blockPair('h','b')}`,job.target,job.actor_id,job.subject);
    if(!target)return null;
    candidate=await one(db,`SELECT ${baseSpeaker} ${botFrom} WHERE a.id=? AND a.dm_enabled=1 AND a.version=? AND ${botEligible('a','k')}`,job.actor_id,job.version);
    tail=(await all(db,"SELECT id,sender,body,sequence FROM messages WHERE conversation_id=? AND status='approved' ORDER BY sequence DESC LIMIT 20",job.subject)).reverse();
    if(tail.at(-1)?.sender!==target.actor)return null;
    context={counterpart:{name:target.name,handle:target.handle,bio:target.bio},tail:tail.map(m=>({sender:m.sender===target?.actor?'counterpart':'speaker',body:m.body.slice(0,500)}))};
  }else{
    target=await replyTarget(db,job);
    if(!target)return null;
    candidate=await one(db,`SELECT ${baseSpeaker},ar.familiarity,ar.affinity,ar.trust,ar.tension ${botFrom}
      JOIN actors speaker ON speaker.id=a.id JOIN posts p ON p.id=?
      LEFT JOIN actor_relationships ar ON ar.actor_id=speaker.id AND ar.target=p.author
      WHERE a.id=? AND ${botEligible('a','k')}
      AND EXISTS(SELECT 1 FROM actors a WHERE a.id=p.author AND ${replyAccess})
      AND NOT EXISTS(SELECT 1 FROM posts prior WHERE prior.parent=p.id AND prior.author=speaker.id AND prior.status='approved')`,target.id,job.actor_id);
    if(!candidate)return null;
    const ancestors=target.parent?await all(db,`WITH RECURSIVE chain(id,hops) AS (
      SELECT ?,1
      UNION ALL SELECT p.parent,chain.hops+1 FROM chain JOIN posts p ON p.id=chain.id
        WHERE p.parent IS NOT NULL AND chain.hops<4
    )
    SELECT substr(p.body,1,320) body,a.name,a.handle FROM chain JOIN posts p ON p.id=chain.id
      JOIN actors a ON a.id=p.author JOIN actors speaker ON speaker.id=?
    WHERE ${publicSource} AND ${blockPair('speaker','a')} ORDER BY chain.hops DESC`,target.parent,candidate.id):[];
    const thread=job.payload==='second'?await all(db,`SELECT substr(p.body,1,180) body,a.name FROM posts p
      JOIN actors a ON a.id=p.author JOIN actors speaker ON speaker.id=?
      WHERE p.parent=? AND a.kind='bot' AND ${replyAccess} ORDER BY p.created_at DESC LIMIT 2`,candidate.id,target.id):[];
    context={text:target.body,author:{name:target.name,handle:target.handle,bio:target.bio},ancestors,thread};
  }
  if(!candidate)return null;
  // Combined world post: build multi-actor allowed/speakers (1 post + up to 3 replies in one tool call).
  if(job.kind==='world'){
    const a=candidate, card=JSON.parse(a.definition) as Card;
    const postId=combinedPostId??id();
    const reference=String(a.goal??'');
    const [memory,history,home]=await Promise.all([
      recall(db,a.id,reference,null,now,null),
      all<{summary:string;consequence:string;location:string;fictional_at:number}>(db,`SELECT substr(summary,1,280) summary,
        substr(consequence,1,180) consequence,location,fictional_at FROM actor_life_events
        WHERE actor_id=? AND status='recorded' AND origin<>'fallback' AND fictional_at<? ORDER BY fictional_at DESC,id DESC LIMIT 5`,
        a.id,life?.fictional_at??Number.MAX_SAFE_INTEGER),
      one(db,'SELECT title,lore FROM worlds WHERE id=?',a.world)
    ]);
    const fixtureHistory=life&&isFixture(env)?[life as typeof history[number],...history].slice(0,5):history;
    const voice=voiceExcerpt([a.voice,
      card.personality.slice(0,400),card.description.slice(0,300)].filter(Boolean).join('\n'),a.name);
    const fixtureCaption=isFixture(env)?(life?.caption||String(card.first_mes??'').trim()||undefined):undefined;
    const allowed:InferenceInput['allowed']=[{actorId:a.id,kind:'post',handles:[],media:isFixture(env)?[`gif-${a.handle}`]:[],requiredMedia:true,
      lookup:webMediaReady(env),generate:env.DEPLOYMENT_MODE==='guarded_demo'&&imageGenerationReady(env)}];
    const speakers:InferenceInput['speakers']=[{id:a.id,name:a.name,handle:a.handle,voice,publicBio:a.bio,routine:[a.location,a.mood].join(', '),
      recentLife:fixtureHistory.map(({summary,consequence,location,fictional_at})=>({summary,consequence,location,fictional_at})),
      fixtureCaption,goal:String(a.goal).slice(0,140),
      memory:memory.map(m=>({channel:'public conversation',speaker:m.speaker,summary:m.summary})),
      relationship:undefined,
      lore:loreFor(card,reference).slice(0,4).map(l=>l.slice(0,200))}];
    // Add repliers: each gets reply permission targeting the pre-generated postId.
    for(const r of combinedRepliers){
      // Repliers get their own recent life so the model can ground each reply
      // in that character's actual situation, not just the poster's hook.
      const rcard=JSON.parse(r.definition) as Card;
      const rmem=(await recall(db,r.id,reference,null,now,a.id)).slice(0,3);
      const rhistory=await all<{summary:string;consequence:string;location:string;fictional_at:number}>(db,`SELECT substr(summary,1,200) summary,
        substr(consequence,1,140) consequence,location,fictional_at FROM actor_life_events
        WHERE actor_id=? AND status='recorded' AND origin<>'fallback' AND fictional_at<? ORDER BY fictional_at DESC,id DESC LIMIT 2`,
        r.id,life?.fictional_at??Number.MAX_SAFE_INTEGER);
      const rvoice=voiceExcerpt([r.voice,
        rcard.personality.slice(0,200),rcard.description.slice(0,140)].filter(Boolean).join('\n'),r.name,a.name);
      allowed.push({actorId:r.id,kind:'reply',target:postId,handles:[a.handle as string],media:isFixture(env)&&stableHash(r.id+postId)%2===0?[`gif-${r.handle}`]:[],requiredMedia:false,
        lookup:webMediaReady(env),generate:false});
      speakers.push({id:r.id,name:r.name,handle:r.handle,voice:rvoice,publicBio:r.bio,routine:[r.location,r.mood].join(', '),
        recentLife:rhistory,goal:String(r.goal).slice(0,140),
        memory:rmem.map(m=>({channel:'public conversation',speaker:m.speaker,summary:m.summary})),
        relationship:{familiarity:(r as Row).familiarity??0,tension:(r as Row).tension??0,affinity:(r as Row).affinity??0,trust:(r as Row).trust??0},
        lore:loreFor(rcard,reference).slice(0,1).map(l=>l.slice(0,200))});
    }
    const scenarioText=String(card.scenario??'').trim();
    const input:InferenceInput={kind:job.kind,allowed,context:{
      ...context,home:{name:home?.title??a.world,description:String(home?.lore??'').slice(0,400)},
      postId,poster:{id:a.id,handle:a.handle,name:a.name},
      ...(scenarioText?{background:scenarioText.slice(0,400)}:{background:'No fixed scenario — invent a fresh in-world moment that fits the voice, lore and recent life. Keep it anime/games/fantasy and internet-native.'})
    },speakers};
    return {input,candidate:a,target:null,tail,life,postId,repliers:combinedRepliers.map(r=>r.id)};
  }
  const a=candidate, card=JSON.parse(a.definition) as Card;
  const kind=job.kind==='world'?'post':job.kind==='dm'?'dm':'reply';
  const reference=String(target?.body??tail.at(-1)?.body??a.goal??'');
  const [memory,history,home]=await Promise.all([
    recall(db,a.id,reference,kind==='dm'?job.subject:null,now,target?.actor??null,tail[0]?.sequence),
    all<{summary:string;consequence:string;location:string;fictional_at:number}>(db,`SELECT substr(summary,1,280) summary,
      substr(consequence,1,180) consequence,location,fictional_at FROM actor_life_events
      WHERE actor_id=? AND status='recorded' AND origin<>'fallback' AND fictional_at<? ORDER BY fictional_at DESC,id DESC LIMIT ?`,
      a.id,life?.fictional_at??Number.MAX_SAFE_INTEGER,kind==='post'?5:kind==='dm'?3:2),
    one(db,'SELECT title,lore FROM worlds WHERE id=?',a.world)
  ]);
  const fixtureHistory=life&&isFixture(env)?[life as typeof history[number],...history].slice(0,5):history;
  const voice=voiceExcerpt([a.voice,
    card.personality.slice(0,400),card.description.slice(0,300)].filter(Boolean).join('\n'),a.name,target?.name);
  const fixtureCaption=kind==='post'&&isFixture(env)?life?.caption:undefined;
  const allowed:InferenceInput['allowed']=[{actorId:a.id,kind,target:target?.id,handles:target?[target.handle as string]:[],media:isFixture(env)&&kind==='post'?[`gif-${a.handle}`]:[],requiredMedia:kind==='post',
    lookup:webMediaReady(env),generate:(env.DEPLOYMENT_MODE==='guarded_demo'?kind==='post':kind!=='dm')&&imageGenerationReady(env)}];
  const scenarioText=String(card.scenario??'').trim();
  const input:InferenceInput={kind:job.kind,allowed,context:{
    ...context,home:{name:home?.title??a.world,description:String(home?.lore??'').slice(0,400)},
    ...(kind==='post'&&scenarioText?{background:scenarioText.slice(0,400)}:{}),
    ...(kind==='post'&&!scenarioText?{background:'No fixed scenario — invent a fresh in-world moment that fits the voice, lore and recent life. Keep it anime/games/fantasy and internet-native.'}:{})
  },speakers:[{id:a.id,name:a.name,handle:a.handle,voice,publicBio:a.bio,routine:[a.location,a.mood].join(', '),
    recentLife:fixtureHistory.map(({summary,consequence,location,fictional_at})=>({summary,consequence,location,fictional_at})),
    fixtureCaption,goal:String(a.goal).slice(0,140),
    memory:memory.map(m=>({
      channel:kind==='dm'?'this DM':'public conversation',speaker:m.speaker,summary:m.summary
    })),
    relationship:target&&kind!=='dm'?{familiarity:a.familiarity??0,tension:a.tension??0,affinity:a.affinity??0,trust:a.trust??0}:undefined,
    lore:loreFor(card,reference).slice(0,4).map(l=>l.slice(0,200))}]};
  return {input,candidate:a,target,tail,life};
}
async function finish(env:Env,job:Row,status:string,error:string|null,delay:number|null,now:number){
  const db=env.DB, due=delay===null?now:now+delay;
  const statements=[
    sql(db,"UPDATE jobs SET status=?,error=?,lease_token=NULL,lease_until=NULL,run_after=?,updated_at=? WHERE id=? AND status='running' AND lease_token=?",
      status,error,due,now,job.id,job.lease_token)
  ];
  if(job.kind==='world'&&status!=='retry')statements.push(...settleWorld(db,now,job.subject,job.actor_id));
  await db.batch(statements);
}
function settleWorld(db:Database,now:number,tick:string|null=null,actor:string|null=null){
  const matching=`l.status='pending' AND (? IS NULL OR l.tick_id=?) AND (? IS NULL OR l.actor_id=?)
    AND EXISTS(SELECT 1 FROM jobs j WHERE j.subject=l.tick_id AND j.kind='world' AND j.status IN ${settlement})`;
  const eligible=`EXISTS(SELECT 1 FROM actors a JOIN character_cards k ON k.actor_id=a.id WHERE a.id=l.actor_id AND ${botEligible('a','k')})`;
  return [
    sql(db,`UPDATE actor_runtime AS r SET goal=COALESCE((SELECT l.next_goal FROM actor_life_events l
      WHERE l.actor_id=r.actor_id AND l.fictional_at=r.fictional_at AND l.status='pending'),goal),
      location=COALESCE((SELECT l.location FROM actor_life_events l
      WHERE l.actor_id=r.actor_id AND l.fictional_at=r.fictional_at AND l.status='pending'),location)
      WHERE r.actor_id IN (SELECT l.actor_id FROM actor_life_events l WHERE ${matching} AND ${eligible} LIMIT 24)`,tick,tick,actor,actor),
    sql(db,`UPDATE actor_life_events AS l SET status=CASE WHEN ${eligible} THEN 'recorded' ELSE 'discarded' END
      WHERE l.id IN (SELECT l.id FROM actor_life_events l WHERE ${matching} LIMIT 24)`,tick,tick,actor,actor),
    sql(db,`UPDATE ticks SET finished_at=?,status=CASE WHEN EXISTS(
      SELECT 1 FROM jobs WHERE subject=ticks.id AND kind='world' AND status='succeeded') OR EXISTS(
      SELECT 1 FROM actor_life_events l WHERE l.tick_id=ticks.id AND l.origin='authored') THEN 'complete' ELSE 'skipped' END
      WHERE id IN (SELECT t.id FROM ticks t WHERE t.status='active' AND (? IS NULL OR t.id=?)
        AND NOT EXISTS(SELECT 1 FROM jobs WHERE subject=t.id AND kind='world' AND status NOT IN ${settlement})
        LIMIT 24)`,now,tick,tick)
  ];
}
async function attachBotMedia(env:Env,job:Row,now:number){
  const db=env.DB,dm=job.kind==='media_dm',uno=env.DEPLOYMENT_MODE==='guarded_demo';
  const intent=validateMediaIntent(JSON.parse(job.payload??'null'),!dm&&imageGenerationReady(env));
  if(!intent||now-job.created_at>20*60_000||(dm&&!(intent.kind==='gif'&&dmGifQueries.some(query=>query===intent.query)))){
    await finish(env,job,'cancelled','media_expired',null,now);return;
  }
  const publicTarget=`SELECT 1 FROM posts item JOIN actors speaker ON speaker.id=item.author
    JOIN character_cards k ON k.actor_id=speaker.id WHERE item.id=? AND item.author=? AND item.revision=?
    AND item.status='approved' AND item.visibility='public' AND item.media_id IS NULL AND ${botEligible('speaker','k')}
    AND ${leased} AND NOT EXISTS(SELECT 1 FROM app_config WHERE key='pause_ai' AND value='1')
    AND (item.parent IS NULL OR EXISTS(SELECT 1 FROM posts p JOIN actors a ON a.id=p.author
      WHERE p.id=item.parent AND ${publicSource} AND ${blockPair('speaker','a')}))
    AND (item.root IS NULL OR item.root=item.parent OR EXISTS(SELECT 1 FROM posts p JOIN actors a ON a.id=p.author
      WHERE p.id=item.root AND ${publicSource} AND ${blockPair('speaker','a')}))`;
  const privateTarget=`SELECT 1 FROM messages item JOIN conversations x ON x.id=item.conversation_id
    JOIN actors speaker ON speaker.id=item.sender
    JOIN actors peer ON peer.id=CASE WHEN x.first_actor=speaker.id THEN x.second_actor ELSE x.first_actor END
    JOIN users u ON u.id=peer.owner JOIN character_cards k ON k.actor_id=speaker.id
    WHERE item.id=? AND item.sender=? AND item.sequence=? AND item.media_id IS NULL AND item.status='approved'
    AND x.kind='human_bot' AND x.state='accepted' AND x.last_message_id=item.id
    AND (x.first_actor=speaker.id OR x.second_actor=speaker.id) AND ${botEligible('speaker','k')}
    AND speaker.dm_enabled=1 AND peer.dm_enabled=1 AND peer.status='active' AND u.status='active' AND u.dm_ai_consent_at IS NOT NULL AND ${blockPair('speaker','peer')}
    AND ${leased} AND NOT EXISTS(SELECT 1 FROM app_config WHERE key='pause_ai' AND value='1')`;
  const target=dm?privateTarget:publicTarget;
  const args=[job.subject,job.actor_id,job.version,job.id,job.lease_token];
  if(!await one(db,target,...args,now)){await finish(env,job,'cancelled','stale',null,now);return;}
  if(uno&&intent.kind==='custom'&&!await one(db,"SELECT 1 FROM posts WHERE id=? AND author=? AND kind='post' AND action_key LIKE 'world:%'",job.subject,job.actor_id)){
    await finish(env,job,'skipped','image_context',null,now);return;
  }
  const mediaEnv:Env=uno?{...env,IMAGE_AI:{run:(_model,input)=>{
    const prompt=(input as {prompt?:unknown}|null)?.prompt;
    return unoImage(env,typeof prompt==='string'?prompt:'');
  }}}:env;
  let attachment:string|null;
  try{attachment=await resolveBotMedia(mediaEnv,intent,job.actor_id,now);}
  catch{await finish(env,job,'skipped','media_unavailable',null,Date.now());return;}
  if(!attachment){await finish(env,job,'skipped','no_media_match',null,Date.now());return;}
  const completed=Date.now();
  await db.batch([
    sql(db,`UPDATE ${dm?'messages':'posts'} SET media_id=? WHERE id=? AND EXISTS(${target})
      AND EXISTS(SELECT 1 FROM media WHERE id=? AND status='approved')`,attachment,job.subject,...args,completed,attachment),
    sql(db,`UPDATE jobs SET status=CASE WHEN changes()=1 THEN 'succeeded' ELSE 'cancelled' END,
      error=CASE WHEN changes()=1 THEN NULL ELSE 'stale' END,result=CASE WHEN changes()=1 THEN ? END,
      updated_at=?,lease_token=NULL,lease_until=NULL WHERE id=? AND status='running' AND lease_token=?`,
      attachment,completed,job.id,job.lease_token),
    ...(uno&&intent.kind==='custom'?[sql(db,"UPDATE media SET credit=? WHERE id=? AND origin='generated'",'UnoRouter · '+imageModel,attachment)]:[])
  ]);
}
async function commit(env:Env,job:Row,ctx:NonNullable<Awaited<ReturnType<typeof contextFor>>>,result:Awaited<ReturnType<typeof generate>>,now:number){
  const db=env.DB,jid=job.id,lease=job.lease_token,fixture=isFixture(env),{target,life,candidate:a}=ctx;
  const actions=[] as typeof result.actions;
  for(const action of result.actions){
    if(action.mediaIntent){
      const attachment=await resolveBotMedia(env,action.mediaIntent,action.actorId,now);
      if(!attachment&&action.type==='post')throw new InferenceError('media_unavailable',60_000);
      // Reply media is a bonus, never a reason to discard an otherwise good in-character reply.
      actions.push({...action,media:attachment??undefined,mediaIntent:undefined});
    }else actions.push(action);
  }
  const kill="NOT EXISTS(SELECT 1 FROM app_config WHERE key='pause_ai' AND value='1')";
  const sim="NOT EXISTS(SELECT 1 FROM app_config WHERE key='pause_simulation' AND value='1')";
  // Combined auto post: single LLM call produced post + replies. Insert atomically, add 2 ambient, skip wave.
  if(job.kind==='world'&&(ctx as Row).postId){
    const postId=(ctx as Row).postId as string;
    const statements:Statement[]=[];
    const base=`EXISTS(SELECT 1 ${botFrom} WHERE a.id=? AND a.version=? AND r.version=?
      AND ${botEligible('a','k')}) AND ${leased} AND ${kill}`;
    const guardParams=[a.id,a.version,(a as Row).runtime_version,jid,lease,now];
    let worldEventId:string|null=null;
    if(result.event&&life){
      const event=result.event;
      // One neutral shared moment per tick, then per-participant interpretations.
      worldEventId=worldEventIdForTick(job.subject);
      statements.push(sql(db,`INSERT OR IGNORE INTO world_events(id,world,tick_id,summary,fictional_at,created_at,status)
        SELECT ?,?,?,?,?,?,? WHERE ${base} AND ${sim}`,worldEventId,a.world,job.subject,event.worldEvent.summary,life.fictional_at,now,'active',...guardParams));
       // Record each participant's private interpretation against the same event.
       for(const [actorId,lifeEvent] of Object.entries(event.lifeEvents)){
         const lifeId=actorId===a.id ? life.id : job.subject+':'+a.id+':'+actorId;
         statements.push(sql(db,`UPDATE actor_life_events SET summary=?,location=?,consequence=?,next_goal=?,status='recorded',origin='model',world_event_id=? WHERE id=? AND actor_id=? AND status='pending' AND ${sim}`,lifeEvent.summary,lifeEvent.location,lifeEvent.consequence,lifeEvent.nextGoal,worldEventId,lifeId,actorId));
         statements.push(sql(db,`UPDATE actor_runtime SET goal=?,location=? WHERE actor_id=? AND fictional_at<?`,lifeEvent.nextGoal,lifeEvent.location,actorId,life.fictional_at));
       }
    }
    const postAction=actions.find(x=>x.type==='post'&&x.actorId===a.id);
    if(postAction){
      statements.push(sql(db,`INSERT OR IGNORE INTO posts(id,author,body,kind,parent,root,depth,world,source,created_at,action_key,media_id,world_event_id)
        SELECT ?,?,?,?,?,?,?,?,?,?,?,(SELECT id FROM media WHERE id=? AND origin IN ('seed','gallery','commons','giphy','generated','link') AND status='approved'),? WHERE ${base} AND ${sim}
        AND EXISTS(SELECT 1 FROM actor_life_events WHERE id=? AND actor_id=? AND status='recorded')`,
         postId,a.id,postAction.text,'post',null,null,0,a.world,fixture?'fixture':'simulation',now,job.kind+':'+jid+':'+a.id,postAction.media??null,worldEventId,
         ...guardParams,life?.id??null,a.id));
      statements.push(sql(db,`UPDATE actor_runtime SET last_post_at=? WHERE actor_id=? AND EXISTS(SELECT 1 FROM posts WHERE id=?)`,now,a.id,postId));
      if(postAction.mediaIntent)statements.push(jobInsert(db,{job:id(),kind:'media',owner:null,actor:a.id,subject:postId,target:null,version:1,
        dedupe:'media:'+postId,priority:15,due:now,now,payload:JSON.stringify(postAction.mediaIntent)},'EXISTS(SELECT 1 FROM posts WHERE id=?)',[postId]));
    }
    for(const action of actions.filter(x=>x.type==='reply')){
      const rid=id();
      const replyKey='wave:'+postId+':'+action.actorId;
      statements.push(sql(db,`INSERT OR IGNORE INTO posts(id,author,body,kind,parent,root,depth,world,source,created_at,action_key,media_id,world_event_id)
         SELECT ?,?,?,?,?,?,?,?,?,?,?,(SELECT id FROM media WHERE id=? AND origin IN ('seed','gallery','commons','giphy','generated','link') AND status='approved'),?
        WHERE EXISTS(SELECT 1 FROM actors a JOIN character_cards k ON k.actor_id=a.id WHERE a.id=? AND ${botEligible('a','k')})
        AND ${leased} AND ${kill}
        AND EXISTS(SELECT 1 FROM posts p WHERE p.id=? AND p.revision=1 AND p.status='approved')
        AND NOT EXISTS(SELECT 1 FROM posts prior WHERE prior.parent=? AND prior.author=? AND prior.status='approved')`,
         rid,action.actorId,action.text,'reply',postId,postId,1,a.world,fixture?'fixture':'simulation',now,replyKey,action.media??null,worldEventId,
         action.actorId,jid,lease,now,postId,postId,action.actorId));
      statements.push(sql(db,`UPDATE actor_runtime SET last_reply_at=? WHERE actor_id=? AND EXISTS(SELECT 1 FROM posts WHERE id=?)`,now,action.actorId,rid));
      if(action.mediaIntent)statements.push(jobInsert(db,{job:id(),kind:'media',owner:null,actor:action.actorId,subject:rid,target:null,version:1,
        dedupe:'media:'+rid,priority:15,due:now,now,payload:JSON.stringify(action.mediaIntent)},'EXISTS(SELECT 1 FROM posts WHERE id=?)',[rid]));
      statements.push(observe(db,{actor:action.actorId,source:postId,revision:1,summary:a.name+': '+postAction?.text?.slice(0,120),
        world:a.world,target:a.id,scope:'public',scopeId:a.world,now,guard:'EXISTS(SELECT 1 FROM posts WHERE id=?)',params:[rid]}));
       if(worldEventId)statements.push(sql(db,"UPDATE memories SET world_event_id=? WHERE source_id=? AND owner=? AND scope='public'",worldEventId,postId,action.actorId));
    }
    const committed=life?`EXISTS(SELECT 1 FROM actor_life_events WHERE id=? AND actor_id=? AND status='recorded')`:`EXISTS(SELECT 1 FROM posts WHERE id=?)`;
    const resultKeys=life?[life.id,a.id]:[postId];
    statements.push(sql(db,`UPDATE inference_runs SET status=CASE WHEN ${committed} THEN 'succeeded' ELSE 'skipped' END WHERE id=? AND ${leased} AND ${kill}`,
      ...resultKeys,result.runId,jid,lease,now));
    statements.push(sql(db,`UPDATE jobs SET status=CASE WHEN ${committed} THEN 'succeeded' ELSE 'cancelled' END,
      updated_at=?,error=NULL,result=?,lease_token=NULL,lease_until=NULL WHERE id=? AND status='running' AND lease_token=? AND lease_until>? AND ${kill}`,
      ...resultKeys,now,result.runId,jid,lease,now));
    if(life)statements.push(...settleWorld(db,now,job.subject,a.id));
    await db.batch(statements);
    return;
  }
  const statements:Statement[]=[];
  const written:string[]=[];
  const base=`EXISTS(SELECT 1 ${botFrom} WHERE a.id=? AND a.version=? ${life?'AND r.version=?':''}
    AND ${botEligible('a','k')}) AND ${leased} AND ${kill}`;
  const guardParams=[a.id,a.version,...(life?[a.runtime_version]:[]),jid,lease,now];
  if(result.event&&life){
    const event=result.event;
    const ownLife=event.lifeEvents[a.id];
    if(ownLife)statements.push(sql(db,`UPDATE actor_life_events SET summary=?,location=?,consequence=?,next_goal=?,status='recorded',origin='model'
      WHERE id=? AND actor_id=? AND status='pending' AND ${base} AND ${sim}`,ownLife.summary,ownLife.location,ownLife.consequence,ownLife.nextGoal,
      life.id,a.id,...guardParams),
    sql(db,`UPDATE actor_runtime SET goal=?,location=? WHERE actor_id=? AND fictional_at=? AND changes()=1`,
      ownLife.nextGoal,ownLife.location,a.id,life.fictional_at));
  }
  for(const action of actions){
    const pid=id();
    written.push(pid);
    if(action.type==='dm'&&target){
      const live=`FROM conversations x JOIN actors h ON h.id=? JOIN users u ON u.id=h.owner JOIN actors b ON b.id=?
        WHERE x.id=? AND x.sequence=? AND x.kind='human_bot' AND x.state='accepted' AND h.status='active' AND h.dm_enabled=1 AND b.dm_enabled=1
        AND u.status='active' AND u.dm_ai_consent_at IS NOT NULL AND x.last_message_id=? AND ${blockPair('h','b')}`;
      statements.push(sql(db,`INSERT OR IGNORE INTO messages(id,conversation_id,sender,body,source,created_at,sequence,action_key,media_id)
        SELECT ?,x.id,?,?,?,?,x.sequence+1,?,(SELECT id FROM media WHERE id=? AND origin IN ('seed','gallery','commons','giphy','generated','link') AND status='approved') ${live} AND ${base}`,
        pid,a.id,action.text,fixture?'fixture':'simulation',now,'dm:'+jid,action.media??null,
        target.actor,a.id,target.id,target.sequence,target.last_message_id,...guardParams));
      statements.push(sql(db,'UPDATE conversations SET sequence=sequence+1,last_message_id=?,updated_at=? WHERE id=? AND EXISTS(SELECT 1 FROM messages WHERE id=?)',pid,now,target.id,pid),
        sql(db,'UPDATE conversation_members SET updated_at=?,archived_at=NULL WHERE conversation_id=? AND EXISTS(SELECT 1 FROM messages WHERE id=?)',now,target.id,pid));
      // Notify the human recipient of a bot DM reply (respects replyNotifications; DMs never trigger for opted-out users).
      statements.push(sql(db,`INSERT OR IGNORE INTO notifications(id,recipient,type,actor_id,object_id,dedupe,created_at)
        SELECT ?,u.id,'dm',?,?,?,? FROM users u JOIN actors h ON h.owner=u.id
        WHERE h.id=? AND u.status='active' AND coalesce(json_extract(u.preferences,'$.replyNotifications'),1)=1 AND EXISTS(SELECT 1 FROM messages WHERE id=?)`,
        id(),a.id,target.id,'dm:'+pid,now,target.actor,pid));
      if(action.mediaIntent)statements.push(jobInsert(db,{job:id(),kind:'media_dm',owner:null,actor:a.id,subject:pid,target:target.id,version:target.sequence+1,
        dedupe:'media:'+pid,priority:42,due:now,now,payload:JSON.stringify(action.mediaIntent)},'EXISTS(SELECT 1 FROM messages WHERE id=?)',[pid]));
      const last=ctx.tail.at(-1);
      if(last)statements.push(observe(db,{actor:a.id,source:last.id,revision:1,summary:last.body,world:a.world,target:target.actor,scope:'conversation',
        scopeId:target.id,now,guard:'EXISTS(SELECT 1 FROM messages WHERE id=?)',params:[pid]}));
      continue;
    }
    const parent=action.type==='reply'&&target?target:null;
    const extra=parent?`AND EXISTS(SELECT 1 FROM posts p JOIN actors a ON a.id=p.author JOIN actors speaker ON speaker.id=?
      WHERE p.id=? AND p.revision=? AND ${replyAccess})
      AND NOT EXISTS(SELECT 1 FROM posts prior WHERE prior.parent=? AND prior.author=? AND prior.status='approved')`:
      `AND ${sim} AND EXISTS(SELECT 1 FROM actor_life_events WHERE id=? AND actor_id=? AND status='recorded')`;
    const params=parent?[a.id,parent.id,parent.revision,parent.id,a.id]:[life?.id??null,a.id];
    statements.push(sql(db,`INSERT OR IGNORE INTO posts(id,author,body,kind,parent,root,depth,world,source,created_at,action_key,media_id,world_event_id)
        SELECT ?,?,?,?,?,?,?,?,?,?,?,(SELECT id FROM media WHERE id=? AND origin IN ('seed','gallery','commons','giphy','generated','link') AND status='approved'),NULL WHERE ${base} ${extra}`,pid,a.id,action.text,action.type,parent?.id??null,parent?(parent.root??parent.id):null,
       parent?parent.depth+1:0,parent?.world??a.world,fixture?'fixture':'simulation',now,job.kind+':'+jid+':'+a.id,action.media??null,...guardParams,...params));
    statements.push(sql(db,`UPDATE actor_runtime SET ${parent?'last_reply_at':'last_post_at'}=? WHERE actor_id=? AND EXISTS(SELECT 1 FROM posts WHERE id=?)`,now,a.id,pid));
    const found='EXISTS(SELECT 1 FROM posts WHERE id=?)';
    if(action.mediaIntent)statements.push(jobInsert(db,{job:id(),kind:'media',owner:null,actor:a.id,subject:pid,target:null,version:1,
      dedupe:'media:'+pid,priority:15,due:now,now,payload:JSON.stringify(action.mediaIntent)},found,[pid]));
    if(parent){
      statements.push(observe(db,{actor:a.id,source:parent.id,revision:parent.revision,summary:parent.name+': '+parent.body,
        world:parent.world,target:parent.actor,scope:'public',scopeId:parent.world,now,guard:found,params:[pid]}));
      if(parent.kind==='bot'){
        statements.push(observe(db,{actor:parent.actor,source:pid,revision:1,summary:a.name+': '+action.text,world:parent.world,target:a.id,
          scope:'public',scopeId:parent.world,now,guard:found,params:[pid]}));
      }
      if(parent.owner)statements.push(sql(db,`INSERT OR IGNORE INTO notifications SELECT ?,u.id,'reply',?,?,?,?,NULL FROM users u
        WHERE u.id=? AND u.status='active' AND coalesce(json_extract(u.preferences,'$.replyNotifications'),1)=1 AND ${found}`,
        id(),a.id,pid,'simulation-reply:'+pid,now,parent.owner,pid));
      // A react reply that landed on a human post opens the thread to the
      // room: seed the wave fan-out so 2-4 more characters pile in over the
      // next minutes (arriving as each finishes), instead of leaving one reply.
      if(parent.kind==='human'&&job.kind==='react')statements.push(jobInsert(db,{job:id(),kind:'wave',owner:null,actor:null,subject:parent.id,target:parent.actor,
        version:parent.revision,dedupe:'wave:'+parent.id,priority:20,due:now+(fixture?1000:70_000+stableHash(parent.id)%70_000),now},
        `EXISTS(SELECT 1 FROM actors au JOIN posts p ON p.author=au.id WHERE au.id=? AND au.kind='human' AND ${found})`,[parent.actor,pid]));
    }else{
      statements.push(jobInsert(db,{job:id(),kind:'wave',owner:null,actor:null,subject:pid,target:a.id,version:1,
        dedupe:'wave:'+pid,priority:20,due:now+(fixture?1000:90_000+stableHash(pid)%100_000),now},found,[pid]));
    }
  }
  const committed=life?`EXISTS(SELECT 1 FROM actor_life_events WHERE id=? AND actor_id=? AND status='recorded')`:
    written.length?`EXISTS(SELECT 1 FROM ${job.kind==='dm'?'messages':'posts'} WHERE id=?)`:'0';
  const resultKeys=life?[life.id,a.id]:written;
  statements.push(sql(db,`UPDATE inference_runs SET status=CASE WHEN ${committed} THEN 'succeeded' ELSE 'skipped' END WHERE id=? AND ${leased} AND ${kill}`,
    ...resultKeys,result.runId,jid,lease,now));
  statements.push(sql(db,`UPDATE jobs SET status=CASE WHEN ?=0 OR ${committed} THEN 'succeeded' ELSE 'cancelled' END,
    updated_at=?,error=NULL,result=?,lease_token=NULL,lease_until=NULL WHERE id=? AND status='running' AND lease_token=? AND lease_until>? AND ${kill}`,
    life?1:written.length,...resultKeys,now,result.runId,jid,lease,now));
  if(life)statements.push(...settleWorld(db,now,job.subject,a.id));
  await db.batch(statements);
}
async function purge(db:Database,job:Row,now:number){
  const actor=job.kind==='purge_actor';
  const ids=actor?[{id:job.subject}]:await all(db,'SELECT id FROM actors WHERE owner=? LIMIT 25',job.subject);
  const statements:Statement[]=[];
  let continuation=false;
  for(const a of ids){
    const posts=await all(db,"SELECT id FROM posts WHERE author=? AND status<>'deleted' LIMIT 12",a.id);
    continuation ||= posts.length===12;
    statements.push(...posts.flatMap(p=>removePost(db,p.id)));
    statements.push(sql(db,"DELETE FROM character_cards WHERE actor_id=?",a.id),sql(db,"DELETE FROM persona_details WHERE actor_id=?",a.id),
      sql(db,"DELETE FROM memories WHERE id IN (SELECT id FROM memories WHERE owner=? LIMIT 20)",a.id),
      sql(db,"DELETE FROM follows WHERE follower=? OR followee=?",a.id,a.id),
      sql(db,"UPDATE messages SET status='deleted',body='',media_id=NULL WHERE id IN (SELECT id FROM messages WHERE sender=? AND status<>'deleted' LIMIT 30)",a.id));
    const remaining=await one(db,"SELECT count(*) n FROM (SELECT id FROM messages WHERE sender=? AND status<>'deleted' LIMIT 31)",a.id);
    continuation ||= (remaining?.n??0)>30;
  }
  if(!actor)statements.push(sql(db,'DELETE FROM auth_identities WHERE user_id=?',job.subject),
    sql(db,'DELETE FROM bookmarks WHERE user_id=?',job.subject),sql(db,'DELETE FROM notifications WHERE recipient=?',job.subject));
  statements.push(sql(db,'UPDATE jobs SET status=?,attempt=CASE WHEN ? THEN 0 ELSE attempt END,lease_token=NULL,lease_until=NULL,run_after=?,updated_at=? WHERE id=? AND lease_token=?',continuation?'retry':'succeeded',Number(continuation),now+60_000,now,job.id,job.lease_token));
  await db.batch(statements);
}
export async function processJob(env:Env,jid:string,now=Date.now()){
  const db=env.DB,lease=id();
  const job=await one(db,`UPDATE jobs SET status='running',lease_token=?,lease_until=?,attempt=attempt+1,updated_at=?
    WHERE id=? AND (status IN ${waiting} OR status='running') AND run_after<=? AND (lease_until IS NULL OR lease_until<=?) AND attempt<max_attempts RETURNING *`,
    lease,now+125_000,now,jid,now,now);
  if(!job)return;
  try{
    if(job.kind==='purge'||job.kind==='purge_actor'){await purge(db,job,now);return;}
    if(now-job.created_at>(job.kind==='world'?12*60_000:DAY)){await finish(env,job,'cancelled','expired',null,now);return;}
    const flags=await modeFlags(env);
    if(!flags.ai||(!flags.sim&&['world','wave'].includes(job.kind))){await finish(env,job,'cancelled','paused',null,now);return;}
    if(job.kind==='media'||job.kind==='media_dm'){await attachBotMedia(env,job,now);return;}
    if(job.kind==='wave'&&!job.actor_id){await queueWave(env,job,now);return;}
    const context=await contextFor(env,job,now);
    if(!context){await finish(env,job,'cancelled','stale',null,now);return;}
    const output=await generate(env,job,context.input,isFixture(env),now);
    await commit(env,job,context,output,Date.now());
    if(job.kind==='react'&&!isFixture(env))console.info({event:'reply_processed',job:jid,run:output.runId,actions:output.actions.length});
  }catch(error){
    const e=error instanceof InferenceError?error:new InferenceError('storage_unavailable',60_000);
    if(!(error instanceof InferenceError))console.error(JSON.stringify({job:jid,kind:job.kind,code:e.code}));
    else if(job.kind==='react'&&job.error!==e.code)console.warn({event:'reply_attempt_failed',job:jid,code:e.code,attempt:job.attempt});
    const deferred=e.code==='budget_or_cooldown'||e.code.startsWith('catalog_');
    if(deferred&&now-job.created_at<DAY){
      await run(db,"UPDATE jobs SET status='retry',attempt=attempt-1,run_after=?,updated_at=?,error=?,lease_token=NULL,lease_until=NULL WHERE id=? AND lease_token=?",
        now+(e.delay??70_000),now,e.code,job.id,job.lease_token);return;
    }
    const retry=e.delay!==null&&job.attempt<job.max_attempts;
    // A missing post is a fixable model slip: retry promptly without burning a
    // backoff multiplier, and the retry prompt explicitly demands the post first.
    const delay=e.code==='missing_post'?Math.min(e.delay??45_000,45_000):retry?Math.max(e.delay!,30_000*job.attempt):null;
    await finish(env,job,retry?'retry':'dead',e.code,delay,now);
  }
}
export async function scheduled(env:Env,now=Date.now()){
  const db=env.DB;
  await run(db,"UPDATE jobs SET status='dead',error='lease_expired',updated_at=? WHERE id IN(SELECT id FROM jobs WHERE status='running' AND lease_until<=? AND attempt>=max_attempts LIMIT 20)",now,now);
  await db.batch(settleWorld(db,now));
  if(now%300_000<60_000||isFixture(env))await db.batch([
    sql(db,'DELETE FROM auth_oauth_states WHERE state_hash IN(SELECT state_hash FROM auth_oauth_states WHERE expires_at<? LIMIT 50)',now),
    sql(db,'DELETE FROM auth_sessions WHERE token_hash IN(SELECT token_hash FROM auth_sessions WHERE expires_at<? LIMIT 50)',now),
    sql(db,'DELETE FROM idempotency WHERE rowid IN(SELECT rowid FROM idempotency WHERE expires_at<? LIMIT 50)',now),
    sql(db,'DELETE FROM rate_buckets WHERE bucket IN(SELECT bucket FROM rate_buckets WHERE expires_at<? LIMIT 50)',now),
    sql(db,'DELETE FROM memories WHERE id IN(SELECT id FROM memories WHERE expires_at<? LIMIT 25)',now)
  ]);
  if(now%3_600_000<60_000)await db.batch([
    sql(db,'DELETE FROM media_lookup_cache WHERE key IN (SELECT key FROM media_lookup_cache WHERE expires_at<=? LIMIT 30)',now),
    sql(db,`DELETE FROM media_blobs WHERE media_id IN (SELECT id FROM media m WHERE m.created_at<?
      AND NOT EXISTS(SELECT 1 FROM posts WHERE media_id=m.id)
      AND NOT EXISTS(SELECT 1 FROM messages WHERE media_id=m.id) LIMIT 24)`,now-DAY),
    sql(db,`DELETE FROM media WHERE id IN (SELECT id FROM media m WHERE m.created_at<?
      AND NOT EXISTS(SELECT 1 FROM media_blobs WHERE media_id=m.id)
      AND NOT EXISTS(SELECT 1 FROM posts WHERE media_id=m.id)
      AND NOT EXISTS(SELECT 1 FROM messages WHERE media_id=m.id) LIMIT 24)`,now-DAY)
  ]);
  await planTick(env,now);
  const jobs=await all(db,`SELECT id FROM jobs WHERE status IN ('queued','retry','running') AND run_after<=?
    AND attempt<max_attempts AND (lease_until IS NULL OR lease_until<=?) ORDER BY priority DESC,run_after LIMIT 8`,now,now);
  if(!env.JOBS_QUEUE){
    if(isFixture(env)||isLocalNode(env))for(const job of jobs)await processJob(env,job.id,isLocalNode(env)?Date.now():now);
    return;
  }
  const queue=env.JOBS_QUEUE;
  const overdue=await all(db,`SELECT id FROM jobs WHERE status='dispatched' AND updated_at<=? AND run_after<=?
    AND attempt<max_attempts ORDER BY priority DESC,run_after LIMIT 2`,now-60_000,now);
  for(const job of jobs){
    const dispatched=await one(db,"UPDATE jobs SET status='dispatched',lease_until=NULL,lease_token=NULL,run_after=?,updated_at=? WHERE id=? AND status IN ('queued','retry','running') AND (lease_until IS NULL OR lease_until<=?) RETURNING id",
      now-1,now,job.id,now);
    if(dispatched)await queue.send({id:job.id}).catch(()=>{});
  }
  // D1 is authoritative. A missed queue delivery can be recovered under the same job lease.
  await Promise.all(overdue.map(job=>processJob(env,job.id,Date.now())));
}
export const jobRoutes=new Hono<Binding>();
jobRoutes.get('/:id',async c=>{
  const u=session(c),job=await one(c.env.DB,"SELECT id,status,error,run_after FROM jobs WHERE id=? AND owner=? AND kind IN ('dm','react')",c.req.param('id'),u.id);
  if(!job)return fail(404,'not_found','This job is unavailable.');
  return jsonify(c,job);
});
jobRoutes.post('/:id/retry',async c=>{
  const u=session(c),db=c.env.DB,now=Date.now();
  await rate(db,'retry:'+u.id,5,86_400_000);
  const result=await one(db,`UPDATE jobs SET status='retry',max_attempts=4,run_after=?,updated_at=?,error='manual_retry',lease_token=NULL,lease_until=NULL
    WHERE id=? AND owner=? AND kind IN ('dm','react') AND status='dead' AND max_attempts<4 AND created_at>?
      AND error IN ('provider_429','provider_unavailable','provider_timeout','invalid_model_output','missing_post','lease_expired') RETURNING id,status,error,run_after`,now,now,c.req.param('id'),u.id,now-DAY);
  if(!result)return fail(409,'job_state','This job is not eligible for another retry.');
  return jsonify(c,result);
});

