import { Hono } from 'hono';
import type { Conversation,Message } from '../../../packages/contracts/src/index.ts';
import { actorCols,actorDto,blockPair,getActor,jobInsert,visibleActor } from './access.ts';
import { all,body,content,cursor,fail,id,isFixture,jsonify,member,one,paged,rate,run,saveKey,sql,withDuplicate,type Binding,type C,type Row } from './base.ts';
import { inferenceReady,privateReady } from './inference.ts';
import { notification } from './social.ts';
import { checkAttachment,mediaProjection } from './media.ts';
export const messages=new Hono<Binding>();
const selection=`x.id,x.kind,x.requested_by,x.state,x.updated_at,cm.archived_at,
 (SELECT body FROM messages m WHERE m.id=x.last_message_id AND m.status='approved') preview,
 EXISTS(SELECT 1 FROM messages m WHERE m.id=x.last_message_id AND m.created_at>cm.last_read AND m.sender<>self.id AND m.status='approved') unread,
 ${actorCols('peer').split(',').map(x=>x+' AS peer_'+x.slice(5)).join(',')}`;
const from=`FROM conversation_members cm JOIN conversations x ON x.id=cm.conversation_id
 JOIN actors self ON self.id=cm.actor_id JOIN actors peer ON peer.id=CASE WHEN x.first_actor=self.id THEN x.second_actor ELSE x.first_actor END`;
const eligible=`cm.actor_id=? AND self.status='active' AND peer.status IN ('active','paused') AND ${blockPair('self','peer')}`;
const messageCols=`id,sender,CASE WHEN status='approved' THEN body ELSE '' END body,source,status,created_at,sequence,
 CASE WHEN status='approved' THEN ${mediaProjection('messages.media_id')} END media`;
const messageDto=(row:Row):Message=>({...row,media:row.media?JSON.parse(row.media):null}) as Message;
function projection(row:Row):Conversation & {sequence?:number}{
  const peer:Row={};
  for(const key of Object.keys(row))if(key.startsWith('peer_')){peer[key.slice(5)]=row[key];delete row[key];}
  return {...row,peer:actorDto(peer)} as Conversation & {sequence?:number};
}
async function conversation(c:C,cid:string){
  const {actor}=member(c);
  const row=await one(c.env.DB,`SELECT ${selection},x.sequence ${from} WHERE ${eligible} AND x.id=?`,actor.id,cid);
  if(!row)return fail(404,'not_found','This conversation is unavailable.');
  return projection(row);
}
messages.get('/',async c=>{
  const {actor}=member(c),[when,k]=cursor(c.req.query('cursor')),archived=c.req.query('archive')==='1';
  const rows=await all(c.env.DB,`SELECT ${selection} ${from} WHERE ${eligible} AND cm.archived_at IS ${archived?'NOT ':''}NULL
    AND (cm.updated_at,cm.conversation_id)<(?,?) ORDER BY cm.updated_at DESC,cm.conversation_id DESC LIMIT 21`,actor.id,when,k);
  return paged(c,rows,20,projection,'updated_at');
});
messages.post('/',async c=>{
  const {actor,user}=member(c),d=await body(c),peer=await getActor(c,String(d.actorId??'')),db=c.env.DB,now=Date.now();
  if(peer.id===actor.id||peer.kind==='ambient'||!peer.dm_enabled||peer.status!=='active')fail(403,'dm_unavailable','This profile currently does not accept messages.');
  await rate(db,'conversations:'+user.id,12,86_400_000);
  const [first,second]=[actor.id,peer.id].sort(),pair=first+':'+second,cid=id(),kind=peer.kind==='bot'?'human_bot':'human_human';
  await db.batch([
    sql(db,`INSERT OR IGNORE INTO conversations(id,pair_key,kind,first_actor,second_actor,requested_by,state,updated_at)
      SELECT ?,?,?,?,?,?,?,? FROM actors a JOIN actors b ON b.id=? WHERE a.id=? AND b.dm_enabled=1
      AND b.status='active' AND a.status='active' AND ${blockPair('a','b')}`,cid,pair,kind,first,second,actor.id,kind==='human_bot'?'accepted':'requested',now,peer.id,actor.id),
    sql(db,'INSERT OR IGNORE INTO conversation_members(conversation_id,actor_id,updated_at) SELECT id,first_actor,updated_at FROM conversations WHERE pair_key=?',pair),
    sql(db,'INSERT OR IGNORE INTO conversation_members(conversation_id,actor_id,updated_at) SELECT id,second_actor,updated_at FROM conversations WHERE pair_key=?',pair),
    ...(kind==='human_human'?[sql(db,`INSERT OR IGNORE INTO notifications SELECT ?,b.owner,'dm_request',?,?,?,?,NULL
       FROM conversations x JOIN actors b ON b.id=? WHERE x.id=? AND x.requested_by=? AND x.state='requested'`,
      id(),actor.id,cid,'dm-request:'+cid,now,peer.id,cid,actor.id)]:[])
  ]);
  const x=await one(db,'SELECT id FROM conversations WHERE pair_key=?',pair);
  if(!x)return fail(409,'dm_unavailable','This profile no longer accepts messages.');
  return jsonify(c,await conversation(c,x.id));
});
messages.get('/:id',async c=>jsonify(c,await conversation(c,c.req.param('id'))));
for(const action of ['accept','decline'] as const)messages.post('/:id/'+action,async c=>{
  const {actor}=member(c),x=await conversation(c,c.req.param('id')??'');
  if(x.requested_by===actor.id||x.kind!=='human_human')fail(403,'forbidden','Only the recipient can respond to this request.');
  const next=action==='accept'?'accepted':'declined';
  if(x.state===next)return jsonify(c,x);
  const changed=await run(c.env.DB,"UPDATE conversations SET state=? WHERE id=? AND state='requested'",next,x.id);
  if(!changed.meta.changes)fail(409,'conversation_state','This request was already resolved.');
  return jsonify(c,await conversation(c,x.id));
});
messages.get('/:id/messages',async c=>{
  const x=await conversation(c,c.req.param('id')), [seq]=cursor(c.req.query('cursor'));
  const rows=await all(c.env.DB,`SELECT ${messageCols}
    FROM messages WHERE conversation_id=? AND sequence<? AND status<>'hidden' ORDER BY sequence DESC LIMIT 21`,x.id,seq);
  const reply=x.kind==='human_bot'?await one(c.env.DB,"SELECT id,status,error,run_after FROM jobs WHERE subject=? AND kind='dm' ORDER BY created_at DESC LIMIT 1",x.id):null;
  const page=paged(c,rows,20,messageDto,'sequence');
  const p=await page.json() as {data:unknown;meta?:Record<string,unknown>};
  return jsonify(c,p.data,{...p.meta,reply});
});
messages.post('/:id/messages',async c=>{
  const {actor,user}=member(c),db=c.env.DB,x=await conversation(c,c.req.param('id')),d=await body(c);
  const media=await checkAttachment(c,d.media,user.id),value=media&&(d.body==null||d.body==='')?'':content(d.body,1000,'Message');
  if(x.state!=='accepted'||!x.peer.dm_enabled||x.peer.status!=='active'||!actor.dm_enabled)fail(409,'conversation_state','This conversation cannot accept new messages right now.');
  const route='message:'+x.id;
  const result=await withDuplicate(c,route,{value,...(media?{media}:{})},async (mid,k,sig)=>{
    const now=Date.now();
    const fixture=isFixture(c.env);
    const schedule=!!value&&x.kind==='human_bot'&&user.dmAiConsent&&inferenceReady(c.env,fixture)&&privateReady(c.env,fixture);
    const lookup=`SELECT x.sequence FROM conversations x JOIN actors a ON a.id=? JOIN actors b ON b.id=? JOIN users u ON u.id=a.owner
      WHERE x.id=? AND x.state='accepted' AND a.status='active' AND b.status='active' AND a.dm_enabled=1 AND b.dm_enabled=1
      AND u.status='active' AND ${blockPair('a','b')}`;
    await db.batch([
      saveKey(db,user.id,route,k,sig,mid,now),
      sql(db,`INSERT INTO messages(id,conversation_id,sender,body,source,created_at,sequence,media_id)
        VALUES(?,?,?,?,'human',?,(${lookup})+1,?)`,mid,x.id,actor.id,value,now,actor.id,x.peer.id,x.id,media),
      sql(db,'UPDATE conversations SET sequence=sequence+1,last_message_id=?,updated_at=? WHERE id=?',mid,now,x.id),
      sql(db,'UPDATE conversation_members SET updated_at=?,archived_at=NULL,last_read=CASE WHEN actor_id=? THEN ? ELSE last_read END WHERE conversation_id=?',now,actor.id,now,x.id),
      // Notify the other participant of a new DM (human-human and human-bot human messages).
      sql(db,`INSERT OR IGNORE INTO notifications(id,recipient,type,actor_id,object_id,dedupe,created_at)
        SELECT ?,u.id,'dm',?,?,?,? FROM users u JOIN actors h ON h.owner=u.id
        WHERE h.id=? AND u.id<>? AND u.status='active' AND coalesce(json_extract(u.preferences,'$.replyNotifications'),1)=1`,
        id(),actor.id,x.id,'dm:'+mid,now,x.peer.id,user.id),
      ...(schedule?[
        sql(db,`UPDATE jobs SET status='cancelled',error='coalesced',lease_token=NULL WHERE kind='dm' AND subject=?
          AND status IN ('queued','retry','running','dispatched')`,x.id),
        jobInsert(db,{job:id(),kind:'dm',owner:user.id,actor:x.peer.id,subject:x.id,target:actor.id,version:x.peer.version,
          dedupe:'dm:'+mid,priority:85,due:now+3_000,now})
      ]:[])
    ]);
  });
  const message=await one(db,`SELECT ${messageCols} FROM messages WHERE id=? AND conversation_id=?`,result.id,x.id);
  return c.json({data:message?messageDto(message):null},result.replayed?200:201);
});
messages.post('/:id/read',async c=>{
  const {actor}=member(c),x=await conversation(c,c.req.param('id'));
  await run(c.env.DB,'UPDATE conversation_members SET last_read=? WHERE conversation_id=? AND actor_id=?',x.updated_at,x.id,actor.id);
  return c.body(null,204);
});
messages.post('/:id/archive',async c=>{
  const {actor}=member(c),x=await conversation(c,c.req.param('id')),data=await body(c);
  await run(c.env.DB,'UPDATE conversation_members SET archived_at=? WHERE conversation_id=? AND actor_id=?',data.restore===true?null:Date.now(),x.id,actor.id);
  return c.body(null,204);
});

