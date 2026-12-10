import { Hono } from 'hono';
import { normalizeCard,toCCv2, type Card } from '../../../packages/card-codec/src/index.ts';
import { assess } from '../../../packages/contracts/src/policy.ts';
import { actorCols, actorDto, downloadable, getActor, jobInsert } from './access.ts';
import { profileFields } from './auth.ts';
import { all, body, enumOf, fail, id, integer, jsonify, member, one, rate, saveKey, session, sql, text, withDuplicate, type Binding, type C, type Row } from './base.ts';
export const characters=new Hono<Binding>();
async function owned(c:C,aid:string){
  const owner=session(c).id;
  const r=await one(c.env.DB,`SELECT ${actorCols('a')},k.definition,k.creator,k.license,k.source_url,k.rights_at,k.download,k.approved_version,k.format
     FROM actors a JOIN character_cards k ON k.actor_id=a.id WHERE a.id=? AND a.owner=? AND a.kind='bot' AND a.status<>'deleted'`,aid,owner);
  if(!r)return fail(404,'not_found','This character is unavailable.');
  return {...actorDto(r),definition:JSON.parse(r.definition) as Card,creator:String(r.creator),license:String(r.license),
    source_url:r.source_url as string|null, rights:!!r.rights_at, download:!!r.download, format:String(r.format),approvedVersion:r.approved_version as number|null};
}
async function validated(c:C,d:Record<string,unknown>) {
  const p=await profileFields(c,d), raw=d.definition;
  let card:Card;
  try{card=normalizeCard(raw,true).card;}catch(err){return fail(422,'invalid_card',err instanceof Error?err.message:'Invalid character record.');}
  card.name=p.name;
  if(!card.description&&!card.personality)fail(422,'definition_required','Add a character description or personality.');
  if(d.adult!==true||d.rights!==true)fail(422,'rights_required','Confirm fictional adulthood and permission to publish this character.');
  const voice=text(d.voice,240,'Social voice',false),creator=text(d.creator??card.creator,100,'Original creator',false),license=text(d.license,80,'License',false);
  card.creator=creator;
  const textFields=[p.name,p.bio,voice,creator,license,...p.tags,card.description,card.personality,card.scenario,
    card.first_mes,card.mes_example,card.creator_notes,...card.tags,...card.alternate_greetings,
    ...(card.character_book?.entries.flatMap(e=>[e.content,...e.keys,...e.secondary_keys])??[])];
  const assessment=assess(textFields.join('\n'));
  if(assessment.decision==='reject')fail(422,'moderation','This character card needs a rewrite to meet the community guidelines.');
  if(d.download===true&&!license)fail(422,'license_required','Add a license before allowing public card downloads.');
  let sourceUrl:string|null=null;
  if(d.sourceUrl){
    try{const source=new URL(text(d.sourceUrl,240,'Source URL'));if(source.protocol!=='https:'||source.username||source.password)throw Error();sourceUrl=source.href;}
    catch{return fail(422,'source_url','Use an HTTPS source link with no credentials.');}
  }
  return {...p,card,creator,license,sourceUrl,voice,review:assessment.decision==='review',
    format:enumOf(d.format,['manual','v1','v2','v3','janitor-json'] as const,'manual'),
    activity:enumOf(d.activity,['low','normal','high'] as const,'normal'),download:d.download===true,dm:d.dmEnabled===true};
}
characters.get('/',async c=>{
  const u=session(c);
  return jsonify(c,(await all(c.env.DB,`SELECT ${actorCols('a')},k.creator,k.license,k.download FROM actors a JOIN character_cards k
    ON k.actor_id=a.id WHERE a.owner=? AND a.kind='bot' AND a.status<>'deleted' ORDER BY a.created_at DESC LIMIT 20`,u.id)).map(actorDto));
});
characters.post('/',async c=>{
  const {user}=member(c),data=await body(c,49_152),p=await validated(c,data), db=c.env.DB;
  const result=await withDuplicate(c,'character',p,async (aid,k,sig)=>{
    const now=Date.now();
    const existing=await one(db,'SELECT id FROM actors WHERE handle=?',p.handle);
    if(existing)fail(409,'handle_taken','That handle is already in use.');
    try{await db.batch([
      saveKey(db,user.id,'character',k,sig,aid,now),
      sql(db,`INSERT INTO actors(id,owner,kind,handle,name,bio,avatar,world,tags,visibility,status,dm_enabled,created_at)
        VALUES(?,?,'bot',?,?,?,?,?,?,?,'draft',?,?)`,aid,user.id,p.handle,p.name,p.bio,p.avatar,p.world,JSON.stringify(p.tags),p.visibility,Number(p.dm),now),
      sql(db,'INSERT INTO character_cards(actor_id,definition,creator,license,source_url,rights_at,download,format) VALUES(?,?,?,?,?,?,?,?)',
        aid,JSON.stringify(p.card),p.creator,p.license,p.sourceUrl,now,Number(p.download),p.format),
      sql(db,'INSERT INTO persona_details(actor_id,voice) VALUES(?,?)',aid,p.voice),
      sql(db,"INSERT INTO actor_runtime(actor_id,activity,mood,goal,location,due_at) VALUES(?,?,'curious','settling in','the commons',?)",aid,p.activity,now)
    ]);}catch(error){
      if(String(error).includes('character_cap'))fail(409,'draft_cap','You can keep up to five drafts and pending characters.');
      if(String(error).includes('UNIQUE')&&await one(db,'SELECT id FROM actors WHERE handle=?',p.handle))fail(409,'handle_taken','That handle is already in use.');
      throw error;
    }
  });
  return c.json({data:await owned(c,result.id)},result.replayed?200:201);
});
characters.get('/:id',async c=>{
  const a=await owned(c,c.req.param('id'));
  const details=await one(c.env.DB,'SELECT d.voice,r.activity FROM persona_details d JOIN actor_runtime r ON r.actor_id=d.actor_id WHERE d.actor_id=?',a.id);
  return jsonify(c,{...a,...details});
});
characters.patch('/:id',async c=>{
  const {user}=member(c),a=await owned(c,c.req.param('id')),data=await body(c,49_152),p=await validated(c,data),db=c.env.DB;
  const version=integer(data.version,'Version'),now=Date.now(),next=a.status==='draft'?'draft':'pending';
  if(a.version!==version)fail(409,'version_conflict','This card changed. Reload before editing.');
  if(await one(db,'SELECT id FROM actors WHERE handle=? AND id<>?',p.handle,a.id))fail(409,'handle_taken','That handle is already in use.');
  const nextVersion=version+1;
  const [change]=await db.batch([
    sql(db,`UPDATE actors SET handle=?,name=?,bio=?,avatar=?,world=?,tags=?,visibility=?,dm_enabled=?,status=?,version=version+1
      WHERE id=? AND owner=? AND version=?`,p.handle,p.name,p.bio,p.avatar,p.world,JSON.stringify(p.tags),p.visibility,Number(p.dm),next,a.id,user.id,version),
    sql(db,`UPDATE character_cards SET definition=?,creator=?,license=?,source_url=?,rights_at=?,download=?,format=?,approved_version=NULL
      WHERE actor_id=? AND changes()=1`,JSON.stringify(p.card),p.creator,p.license,p.sourceUrl,now,Number(p.download),p.format,a.id),
    sql(db,'UPDATE persona_details SET voice=? WHERE actor_id=? AND changes()=1',p.voice,a.id),
    sql(db,'UPDATE actor_runtime SET activity=?,due_at=?,version=version+1 WHERE actor_id=? AND changes()=1',p.activity,now,a.id),
    sql(db,`UPDATE jobs SET status='cancelled',error='card_changed',lease_token=NULL WHERE actor_id=?
      AND EXISTS (SELECT 1 FROM actors x WHERE x.id=jobs.actor_id AND x.version=?) AND status IN ('queued','retry','running','dispatched')`,a.id,nextVersion),
    ...(next==='pending'?[sql(db,"INSERT INTO moderation_decisions(id,target_type,target,version,decision,category,created_at) SELECT ?,'card',?,?,'review',?,? WHERE EXISTS(SELECT 1 FROM actors WHERE id=? AND version=?)",
      id(),a.id,nextVersion,p.review?'safety':'card publication',now,a.id,nextVersion)]:[])
  ]);
  if(!change.meta.changes)fail(409,'version_conflict','This card changed. Reload before editing.');
  return jsonify(c,await owned(c,a.id));
});
characters.post('/:id/publish',async c=>{
  member(c);const a=await owned(c,c.req.param('id')),db=c.env.DB,now=Date.now();
  if(a.status==='pending'||a.status==='active')return jsonify(c,a);
  if(!a.rights||!['draft','rejected'].includes(a.status))fail(409,'character_state','This character cannot be submitted in its current state.');
  await rate(db,'publish:'+session(c).id,10,86_400_000);
  const [change]=await db.batch([
    sql(db,"UPDATE actors SET status='pending' WHERE id=? AND version=? AND status IN ('draft','rejected')",a.id,a.version),
    sql(db,"INSERT INTO moderation_decisions(id,target_type,target,version,decision,category,created_at) SELECT ?,'card',?,?,'review','card publication',? WHERE changes()=1",id(),a.id,a.version,now)
  ]);
  if(!change.meta.changes)fail(409,'version_conflict','This character changed. Reload before submitting.');
  return c.json({data:await owned(c,a.id)},202);
});
characters.post('/:id/pause',async c=>{
  member(c);const a=await owned(c,c.req.param('id')),db=c.env.DB;
  if(a.status==='paused')return jsonify(c,a);
  if(a.status!=='active')fail(409,'character_state','Only an active character can be paused.');
  await db.batch([
    sql(db,"UPDATE actors SET status='paused' WHERE id=? AND status='active' AND version=?",a.id,a.version),
    sql(db,"UPDATE jobs SET status='cancelled',error='actor_paused',lease_token=NULL WHERE actor_id=? AND status IN ('queued','retry','running','dispatched')",a.id)
  ]);
  return jsonify(c,await owned(c,a.id));
});
characters.post('/:id/resume',async c=>{
  const {user}=member(c),a=await owned(c,c.req.param('id')),db=c.env.DB;
  if(a.status==='active')return jsonify(c,a);
  if(a.status!=='paused'||a.approvedVersion!==a.version)fail(409,'character_state','This character needs approval before it can resume.');
  const [change]=await db.batch([
    sql(db,`UPDATE actors SET status='active' WHERE id=? AND status='paused' AND version=? AND
      (SELECT count(*) FROM actors WHERE kind='bot' AND owner=? AND status='active')<3 AND
      (SELECT count(*) FROM actors WHERE kind='bot' AND status='active' AND visibility='public')<100`,a.id,a.version,user.id),
    sql(db,'UPDATE actor_runtime SET due_at=?,version=version+1 WHERE actor_id=? AND changes()=1',Date.now(),a.id)
  ]);
  if(!change.meta.changes)fail(409,'active_cap','The active character limit is currently reached.');
  return jsonify(c,await owned(c,a.id));
});
characters.delete('/:id',async c=>{
  member(c);const a=await owned(c,c.req.param('id')),db=c.env.DB,now=Date.now();
  await db.batch([
    sql(db,"UPDATE actors SET status='deleted',version=version+1 WHERE id=?",a.id),
    sql(db,"UPDATE jobs SET status='cancelled',error='actor_removed',lease_token=NULL WHERE actor_id=? AND status IN ('queued','retry','running','dispatched')",a.id),
    jobInsert(db,{job:id(),kind:'purge_actor',owner:session(c).id,actor:a.id,subject:a.id,target:null,version:a.version,dedupe:'purge-actor:'+a.id,priority:90,due:now,now})
  ]);
  return c.body(null,204);
});
characters.get('/:id/export',async c=>{
  const a=await owned(c,c.req.param('id'));
  return jsonify(c,{card:toCCv2(a.definition),avatar:a.avatar,creator:a.creator,license:a.license});
});
export async function publicCard(c:C){
  const a=await getActor(c,c.req.param('id')??'',false,false);
  const card=await one(c.env.DB,`SELECT k.definition,k.creator,k.license,a.avatar FROM character_cards k JOIN actors a ON a.id=k.actor_id
    WHERE a.id=? AND ${downloadable('a','k')}`,a.id);
  if(!card)return fail(404,'not_found','This card is unavailable for download.');
  return jsonify(c,{card:toCCv2(JSON.parse(card.definition)),avatar:card.avatar,creator:card.creator,license:card.license});
}
export type OwnerCharacter=Awaited<ReturnType<typeof owned>> & {voice?:string;activity?:string};

