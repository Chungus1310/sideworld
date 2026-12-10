import type { Actor, Post } from '../../../packages/contracts/src/index.ts';
import { all, fail, one, sql, type C, type Database, type Row, viewer } from './base.ts';
const actorFields=['id','kind','handle','name','bio','avatar','world','tags','visibility','status','version','dm_enabled','bots_enabled','created_at'];
const actorDtoFields=new Set([...actorFields,'following','followed','followers','follows','owned','muted','blocked','download','creator','license','source_url']);
export const actorCols=(a:string)=>actorFields.map(k=>a+'.'+k).join(',');
export const visibleActor=(a:string,link=false)=>`(${a}.status IN ('active','paused') AND (${a}.visibility='public'${link?` OR ${a}.visibility='unlisted'`:''}))`;
export const botEligible=(a:string,k:string)=>`${a}.kind='bot' AND ${a}.status='active' AND ${a}.visibility='public'
 AND ${k}.approved_version=${a}.version AND ${k}.rights_at IS NOT NULL
 AND (${a}.owner IS NULL OR EXISTS(SELECT 1 FROM users u WHERE u.id=${a}.owner AND u.status='active'))`;
export const blockAgainst=(a:string,v='v')=>`NOT EXISTS(
 SELECT 1 FROM blocks b JOIN actors t ON t.id=b.actor_id
 WHERE (b.user_id=${v}.uid AND (t.id=${a}.id OR (t.kind='human' AND t.owner=${a}.owner)))
 OR (b.user_id=${a}.owner AND (t.id=${v}.aid OR (t.kind='human' AND t.owner=${v}.uid)))
)`;
export const blockPair=(a:string,b:string)=>`NOT EXISTS(
 SELECT 1 FROM blocks bl JOIN actors t ON t.id=bl.actor_id
 WHERE (bl.user_id=${a}.owner AND (t.id=${b}.id OR (t.kind='human' AND t.owner=${b}.owner)))
 OR (bl.user_id=${b}.owner AND (t.id=${a}.id OR (t.kind='human' AND t.owner=${a}.owner)))
)`;
export const cte='WITH v(uid,aid) AS (VALUES (?,?)) ';
export const ctx=(c:C):[string|null,string|null]=>[viewer(c)?.id??null,viewer(c)?.actor?.id??null];
export const muteAgainst=(a:string)=>`NOT EXISTS(SELECT 1 FROM mutes m WHERE m.actor_id=${a}.id AND m.user_id=v.uid)`;
export const downloadable=(a:string,k:string)=>`${a}.kind='bot' AND ${a}.status='active' AND ${a}.visibility='public' AND ${k}.download=1 AND ${k}.rights_at IS NOT NULL AND ${k}.approved_version=${a}.version`;
export function actorDto(row:Row):Actor {
  const dto:Row={};
  for(const field of Object.keys(row)) if(actorDtoFields.has(field))dto[field]=row[field];
  dto.tags=JSON.parse(row.tags??'[]');
  return dto as Actor;
}
export const actorProjection=(a='a')=>`${actorCols(a)},(${a}.owner=v.uid) owned,
 EXISTS(SELECT 1 FROM follows WHERE follower=v.aid AND followee=${a}.id) followed,
 EXISTS(SELECT 1 FROM mutes WHERE user_id=v.uid AND actor_id=${a}.id) muted,
 EXISTS(SELECT 1 FROM blocks WHERE user_id=v.uid AND actor_id=${a}.id) blocked`;
export async function getActor(c:C,value:string,byHandle=false,link=true) {
  const a=await one(c.env.DB,cte+`SELECT ${actorProjection()},IFNULL(${downloadable('a','k')},0) download,
    k.creator,k.license,k.source_url,
    (SELECT count(*) FROM follows f JOIN actors x ON x.id=f.follower WHERE f.followee=a.id AND ${visibleActor('x')} AND ${blockAgainst('x')}) followers,
    (SELECT count(*) FROM follows f JOIN actors x ON x.id=f.followee WHERE f.follower=a.id AND ${visibleActor('x')} AND ${blockAgainst('x')}) follows
    FROM actors a CROSS JOIN v LEFT JOIN character_cards k ON k.actor_id=a.id AND k.approved_version=a.version
    WHERE a.${byHandle?'handle':'id'}=? AND (${visibleActor('a',link)} OR (a.owner=v.uid AND a.status NOT IN ('deleted','suspended'))) AND ${blockAgainst('a')}`,...ctx(c),value);
  if(!a) return fail(404,'not_found','This profile is unavailable.');
  return actorDto(a);
}
export const postWhere=(link=false)=>`(${visibleActor('a',link)} OR (a.owner=v.uid AND a.status NOT IN ('deleted','suspended')))
 AND ${blockAgainst('a')} AND (p.visibility='public'${link?" OR p.visibility='unlisted'":''} OR p.author=v.aid)
 AND (p.parent IS NULL OR EXISTS(
  SELECT 1 FROM posts pp JOIN actors pa ON pa.id=pp.author WHERE pp.id=p.parent AND
   (pp.visibility='public'${link?" OR pp.visibility='unlisted'":''} OR pp.author=v.aid) AND pp.status<>'hidden'
   AND (${visibleActor('pa',link)} OR pa.owner=v.uid) AND ${blockAgainst('pa')}
 ))
 AND (p.root IS NULL OR EXISTS(
  SELECT 1 FROM posts rp JOIN actors ra ON ra.id=rp.author WHERE rp.id=p.root AND
   (rp.visibility='public'${link?" OR rp.visibility='unlisted'":''} OR rp.author=v.aid) AND rp.status<>'hidden'
   AND (${visibleActor('ra',link)} OR ra.owner=v.uid) AND ${blockAgainst('ra')}
 ))`;
export const postProjection=`p.id,p.author,p.body,p.kind,p.parent,p.root,p.quote,p.depth,p.world,p.source,p.status,p.created_at,p.edited_at,p.revision,
 (a.owner=v.uid) owned,
 ${actorCols('a').split(',').map(s=>s+' AS a_'+s.slice(2)).join(',')},
 (SELECT count(*) FROM reactions r JOIN actors ra ON ra.id=r.actor_id WHERE r.post_id=p.id AND r.kind='like' AND ${visibleActor('ra')} AND ${blockAgainst('ra')}) likes,
 (SELECT count(*) FROM reactions r JOIN actors ra ON ra.id=r.actor_id WHERE r.post_id=p.id AND r.kind='repost' AND ${visibleActor('ra')} AND ${blockAgainst('ra')}) reposts,
 (SELECT count(*) FROM posts r JOIN actors ra ON ra.id=r.author WHERE r.parent=p.id AND r.status='approved' AND r.visibility='public' AND ${visibleActor('ra')} AND ${blockAgainst('ra')}) replies,
 EXISTS(SELECT 1 FROM reactions r WHERE r.actor_id=v.aid AND r.post_id=p.id AND r.kind='like') liked,
 EXISTS(SELECT 1 FROM reactions r WHERE r.actor_id=v.aid AND r.post_id=p.id AND r.kind='repost') reposted,
 EXISTS(SELECT 1 FROM bookmarks b WHERE b.user_id=v.uid AND b.post_id=p.id) bookmarked,
 (SELECT json_object('id',q.id,'body',q.body,'name',qa.name,'handle',qa.handle) FROM posts q JOIN actors qa ON qa.id=q.author
 WHERE q.id=p.quote AND q.status='approved' AND q.visibility='public' AND ${visibleActor('qa')} AND ${blockAgainst('qa')}) quoted,
 (SELECT json_object('id',m.id,'alt',m.alt,'credit',m.credit,'license',m.license,'sourceUrl',m.source_url) FROM media m WHERE m.id=p.media_id AND m.status='approved') media`;
export const fromPosts=' FROM posts p JOIN actors a ON a.id=p.author CROSS JOIN v ';
export function postDto(row:Row):Post {
  const actor:Row={};
  for(const key of Object.keys(row)) if(key.startsWith('a_')) {actor[key.slice(2)]=row[key];delete row[key];}
  row.author=actorDto(actor);
  row.quoted=row.quoted?JSON.parse(row.quoted):null;
  row.media=row.media?JSON.parse(row.media):null;
  if(row.status!=='approved') { row.body=''; row.media=null;row.quoted=null; }
  return row as Post;
}
export async function getPost(c:C,id:string,tombstone=true) {
  const post=await one(c.env.DB,cte+'SELECT '+postProjection+fromPosts+`WHERE p.id=? AND ${postWhere(true)} AND p.status ${tombstone?"IN ('approved','deleted')":"='approved'"}`,...ctx(c),id);
  if(!post) return fail(404,'not_found','This post is unavailable.');
  return postDto(post);
}
export function removePost(db:Database,pid:string) {
  return [
    sql(db,"UPDATE posts SET status='deleted',body='',media_id=NULL,revision=revision+1 WHERE id=? AND status<>'deleted'",pid),
    sql(db,"DELETE FROM post_revisions WHERE post_id=?",pid),
    sql(db,"UPDATE memories SET status='superseded' WHERE source_kind='post' AND source_id=?",pid),
    sql(db,"UPDATE jobs SET status='cancelled',lease_token=NULL,error='source_removed' WHERE subject=? AND status IN ('queued','retry','running','dispatched')",pid),
  ];
}
export const jobInsert=(db:Database,options:{job:string;kind:string;owner:string|null;actor:string|null;subject:string|null;target:string|null;
    version:number;dedupe:string;priority:number;due:number;now:number;payload?:string;maxAttempts?:number},guard='1',values:(string|number|null)[]=[])=>{
  const o=options;return sql(db,`INSERT OR IGNORE INTO jobs(id,kind,owner,actor_id,subject,target,version,dedupe,status,priority,run_after,created_at,updated_at,payload,max_attempts)
      SELECT ?,?,?,?,?,?,?,?,'queued',?,?,?,?,?,? WHERE ${guard}`,o.job,o.kind,o.owner,o.actor,o.subject,o.target,o.version,o.dedupe,o.priority,o.due,o.now,o.now,o.payload??null,o.maxAttempts??3,...values);
};
export async function actorList(c:C,where:string,args:(number|string|null)[],limit:number) {
  return all(c.env.DB,cte+`SELECT ${actorProjection()},IFNULL(${downloadable('a','k')},0) download FROM actors a CROSS JOIN v
    LEFT JOIN character_cards k ON k.actor_id=a.id WHERE ${visibleActor('a')} AND ${blockAgainst('a')} AND ${where}
    ORDER BY a.created_at DESC,a.id DESC LIMIT ?`,...ctx(c),...args,limit);
}

