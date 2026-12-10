import { Hono } from 'hono';
import { all,body,enumOf,fail,id,jsonify,moderator,one,rate,run,sql,text,type Binding,type C } from './base.ts';
import { removePost,jobInsert } from './access.ts';
export const admin=new Hono<Binding>();
function audit(c:C,action:string,target:string,reason:string,reviewer:string){
  return sql(c.env.DB,'INSERT INTO audit_log VALUES(?,?,?,?,?,?,?)',id(),reviewer,action,target,reason,c.get('requestId'),Date.now());
}
admin.use('*',async(c,next)=>{moderator(c);await next();});
admin.get('/reports',async c=>jsonify(c,await all(c.env.DB,
  'SELECT id,type,target,category,note,status,created_at FROM reports ORDER BY created_at DESC LIMIT 50')));
admin.get('/reports/:id',async c=>{
  const u=moderator(c),db=c.env.DB,report=await one(db,'SELECT id,type,target,category,note,evidence,status,created_at FROM reports WHERE id=?',c.req.param('id'));
  if(!report)return fail(404,'not_found','Report unavailable.');
  await db.batch([audit(c,'report_opened',report.id,report.category,u.id)]);
  return jsonify(c,report);
});
admin.get('/moderation',async c=>jsonify(c,await all(c.env.DB,`SELECT m.id,m.target,m.target_type,m.version,m.category,m.created_at,
 a.handle,a.name,a.bio,k.definition,k.creator,k.license FROM moderation_decisions m JOIN actors a ON a.id=m.target AND a.version=m.version
 JOIN character_cards k ON k.actor_id=a.id WHERE m.decision='review' AND a.status='pending' ORDER BY m.created_at LIMIT 30`)));
admin.get('/jobs',async c=>jsonify(c,await all(c.env.DB,`SELECT id,kind,status,attempt,max_attempts,created_at,run_after,error
  FROM jobs ORDER BY created_at DESC LIMIT 50`)));
admin.get('/health',async c=>{
  const db=c.env.DB;
  const results=await Promise.all([all(db,'SELECT status,count(*) count FROM jobs GROUP BY status'),all(db,'SELECT key,value FROM app_config ORDER BY key'),
    all(db,'SELECT action,target,reason,created_at FROM audit_log ORDER BY created_at DESC LIMIT 25'),one(db,"SELECT count(*) count FROM posts WHERE source='fixture'")]);
  return jsonify(c,{jobs:results[0],config:results[1],audit:results[2],authoredPosts:results[3]?.count??0});
});
admin.get('/usage',async c=>jsonify(c,await all(c.env.DB,`SELECT day,role,count(*) calls,sum(tokens) reservedTokens,
 sum(coalesce(actual_tokens,0)) actualTokens FROM inference_runs WHERE day>=? GROUP BY day,role ORDER BY day DESC,role LIMIT 40`,Math.floor(Date.now()/86_400_000)-7)));
admin.get('/models',async c=>jsonify(c,await all(c.env.DB,'SELECT model,verified_at,cooldown_until,enabled,error FROM model_health ORDER BY model LIMIT 20')));
admin.post('/moderation/:id/decision',async c=>{
  const u=moderator(c),db=c.env.DB,mid=c.req.param('id'),d=await body(c),now=Date.now();
  const decision=enumOf(d.decision,['approve','reject','hide','remove','dismiss','restore'] as const);
  const reason=text(d.reason,120,'Reason');
  await rate(db,'mod:'+u.id,35);
  const pending=await one(db,"SELECT target,version FROM moderation_decisions WHERE id=? AND decision='review' AND target_type='card'",mid);
  if(pending){
    if(decision!=='approve'&&decision!=='reject')fail(422,'validation','Approve or reject this card version.');
    const approved=decision==='approve';
    const [changed]=await db.batch([
      sql(db,`UPDATE actors SET status=? WHERE id=? AND version=? AND status='pending' AND
       (?=0 OR ((SELECT count(*) FROM actors x WHERE x.kind='bot' AND x.status='active' AND x.owner=actors.owner)<3
        AND (SELECT count(*) FROM actors WHERE kind='bot' AND status='active' AND visibility='public')<100))`,
        approved?'active':'rejected',pending.target,pending.version,Number(approved)),
      sql(db,"UPDATE moderation_decisions SET decision=?,reviewer=? WHERE id=? AND changes()=1",decision,u.id,mid),
      sql(db,"UPDATE character_cards SET approved_version=? WHERE actor_id=? AND changes()=1",approved?pending.version:null,pending.target),
      sql(db,`INSERT OR IGNORE INTO notifications SELECT ?,a.owner,'character',NULL,a.id,?, ?,NULL FROM actors a
       WHERE a.id=? AND a.owner IS NOT NULL AND changes()=1`,id(),'card:'+mid+':'+decision,now,pending.target),
      audit(c,decision,pending.target,reason,u.id)
    ]);
    if(!changed.meta.changes)fail(409,'review_conflict','The card changed or the active character cap has been reached.');
    return jsonify(c,{status:decision});
  }
  const report=await one(db,"SELECT id,type,target,status FROM reports WHERE id=? AND status='open'",mid);
  if(!report)return fail(404,'not_found','This review is unavailable.');
  if(decision==='approve'||decision==='reject')fail(422,'validation','Choose a report resolution.');
  if(decision==='restore'&&report.type!=='post'&&report.type!=='appeal')fail(422,'validation','This report cannot restore that target.');
  const actions=report.type==='post'
    ?decision==='remove'?removePost(db,report.target):decision==='hide'?[
      sql(db,"UPDATE posts SET status='hidden' WHERE id=? AND status='approved'",report.target),
      sql(db,"UPDATE jobs SET status='cancelled',error='source_hidden',lease_token=NULL WHERE subject=? AND status IN ('queued','retry','running','dispatched')",report.target)
    ]:decision==='restore'?[sql(db,"UPDATE posts SET status='approved' WHERE id=? AND status='hidden'",report.target)]:[]
    : report.type==='actor'&&['remove','hide'].includes(decision)?[
      sql(db,"UPDATE actors SET status='suspended' WHERE id=? AND status IN ('active','paused')",report.target),
      sql(db,"UPDATE jobs SET status='cancelled',error='actor_suspended',lease_token=NULL WHERE actor_id=? AND status IN ('queued','retry','running','dispatched')",report.target)
    ]:report.type==='message'&&['remove','hide'].includes(decision)?[
      sql(db,"UPDATE messages SET status='hidden' WHERE id=?",report.target)
    ]:report.type==='appeal'&&decision==='restore'?[
      sql(db,"UPDATE actors SET status=CASE WHEN kind='bot' THEN 'paused' ELSE 'active' END WHERE id=? AND status='suspended'",report.target),
      sql(db,"UPDATE users SET status='active' WHERE id=? AND status='suspended'",report.target)
    ]:[];
  await db.batch([...actions,sql(db,'UPDATE reports SET status=?,evidence=NULL WHERE id=?',decision,mid),audit(c,decision,report.target,reason,u.id)]);
  return jsonify(c,{status:decision});
});
admin.post('/sanctions',async c=>{
  const u=moderator(c),d=await body(c),target=text(d.target,96,'Target ID'),type=enumOf(d.type,['account','actor'] as const),
    reason=text(d.reason,120,'Reason'),db=c.env.DB,now=Date.now();
  const table=type==='account'?'users':'actors';
  if(!await one(db,'SELECT id FROM '+table+' WHERE id=? AND status<>\'deleted\'',target))fail(404,'not_found','The target is unavailable.');
  if(type==='account'&&target===u.id)fail(422,'validation','An operator cannot suspend their own account.');
  const account=type==='account'?[
    sql(db,"UPDATE actors SET status='suspended' WHERE owner=? AND status IN ('active','paused')",target),
    sql(db,'UPDATE auth_sessions SET revoked_at=? WHERE user_id=?',now,target),
    sql(db,"UPDATE jobs SET status='cancelled',lease_token=NULL,error='account_suspended' WHERE owner=? AND status IN ('queued','retry','running','dispatched')",target)
  ]: [sql(db,"UPDATE jobs SET status='cancelled',lease_token=NULL,error='actor_suspended' WHERE actor_id=? AND status IN ('queued','retry','running','dispatched')",target)];
  await db.batch([
    sql(db,'UPDATE '+table+" SET status='suspended' WHERE id=? AND status<>'deleted'",target),
    ...account,sql(db,'INSERT INTO sanctions(id,type,target,reason,reviewer,created_at) VALUES(?,?,?,?,?,?)',id(),type,target,reason,u.id,now),
    audit(c,'suspend_'+type,target,reason,u.id)
  ]);
  return jsonify(c,{status:'suspended'});
});
admin.post('/jobs/:id/retry',async c=>{
  const u=moderator(c,true),db=c.env.DB,jid=c.req.param('id'),data=await body(c),now=Date.now();
  const action=enumOf(data.action,['retry','cancel'] as const,'retry');
  const statement=action==='retry'?
    sql(db,"UPDATE jobs SET status='retry',error='manual_retry',lease_token=NULL,run_after=?,updated_at=? WHERE id=? AND status='dead' AND attempt<max_attempts+1 AND error<>'manual_retry' AND max_attempts<4 AND created_at>?",now,now,jid,now-86_400_000):
    sql(db,"UPDATE jobs SET status='cancelled',error='operator_cancelled',lease_token=NULL,updated_at=? WHERE id=? AND status IN ('queued','retry','running','dispatched')",now,jid);
  if(action==='retry'){
    const result=await db.batch([statement,sql(db,"UPDATE jobs SET max_attempts=4 WHERE id=? AND changes()=1",jid),audit(c,action,jid,'operator action',u.id)]);
    if(!result[0].meta.changes)fail(409,'job_state','This job is not eligible for retry.');
  }else{
    const [result]=await db.batch([statement,audit(c,action,jid,'operator action',u.id)]);
    if(!result.meta.changes)fail(409,'job_state','This job cannot be cancelled.');
  }
  return jsonify(c,{status:action});
});
admin.post('/config',async c=>{
  const u=moderator(c,true),d=await body(c),db=c.env.DB;
  const kind=enumOf(d.key,['pause_ai','pause_simulation'] as const);
  if(typeof d.enabled!=='boolean')fail(422,'validation','Choose whether to pause this service.');
  const value=d.enabled?'1':'0';
  await db.batch([sql(db,'INSERT INTO app_config VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',kind,value),audit(c,'configuration',kind,value,u.id)]);
  return jsonify(c,{key:kind,enabled:d.enabled});
});

