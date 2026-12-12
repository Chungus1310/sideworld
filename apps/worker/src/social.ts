import { Hono } from 'hono';
import { checkAttachment } from './media.ts';
import { hashtags, mentions, reportCategories, searchTerms, LIMITS } from '../../../packages/contracts/src/index.ts';
import { actorCols,actorDto,actorList,actorProjection,blockAgainst,blockPair,botEligible,cte,ctx,downloadable,fromPosts,getActor,getPost,jobInsert,muteAgainst,postDto,postProjection,postWhere,removePost,visibleActor } from './access.ts';
import { all,body,content,cursor,encodeCursor,enumOf,fail,id,integer,isFixture,jsonify,member,one,paged,rate,run,saveKey,session,sql,text,viewer,withDuplicate,type Binding,type Database,type Row } from './base.ts';
import { publicReplyReady } from './inference.ts';
import { observe } from './jobs.ts';
export const social=new Hono<Binding>();
const postRows=(where:string,order='p.created_at DESC,p.id DESC')=>cte+'SELECT '+postProjection+fromPosts+'WHERE '+where+' ORDER BY '+order+' LIMIT ?';
const pageLimit=20;
const notification=(db:Database,n:{recipient:string|null;type:string;actor:string;object:string;now:number;dedupe:string})=>
  sql(db,`INSERT OR IGNORE INTO notifications(id,recipient,type,actor_id,object_id,dedupe,created_at) SELECT ?,u.id,?,?,?,?,?
   FROM users u WHERE u.id=? AND u.status='active' AND u.id<>coalesce((SELECT owner FROM actors WHERE id=?),'')
   AND coalesce(json_extract(u.preferences,CASE WHEN ?='like' THEN '$.likeNotifications' ELSE '$.replyNotifications' END),1)=1`,
    id(),n.type,n.actor,n.object,n.dedupe,n.now,n.recipient,n.actor,n.type);
export {notification};

social.get('/worlds',async c=>jsonify(c,await all(c.env.DB,'SELECT id,title,description,lore FROM worlds ORDER BY id=\'commons\' DESC,id')));
social.get('/feed/head',async c=>{
  const since=Number(c.req.query('since')??0);
  if(!Number.isSafeInteger(since)||since<0)fail(400,'validation','Invalid timestamp.');
  const world=c.req.query('world');
  const filter=world?'AND p.world=?':c.req.query('fandom')==='1'?"AND a.id NOT LIKE 'seed-%'":'';
  const row=await one(c.env.DB,cte+'SELECT count(*) n FROM (SELECT p.id'+fromPosts+`WHERE p.parent IS NULL AND p.status='approved' AND p.created_at>?
    AND p.visibility='public' AND ${postWhere()} AND ${muteAgainst('a')} ${filter} ORDER BY p.created_at DESC,p.id DESC LIMIT 20)`,
    ...ctx(c),since,...(world?[text(world,40,'World')]:[]));
  return jsonify(c,{count:row?.n??0});
});
social.get('/feed',async c=>{
  const [when,key]=cursor(c.req.query('cursor')),tab=enumOf(c.req.query('tab'),['for-you','following'] as const,'for-you'),world=c.req.query('world');
  if(tab==='following')member(c);
  const filters=[`p.parent IS NULL AND p.status='approved' AND p.visibility='public' AND ${postWhere()} AND ${muteAgainst('a')}`,
    '(p.created_at,p.id)<(?,?)'];
  const params:(number|string|null)[]=[...ctx(c),when,key];
  if(world){filters.push('p.world=?');params.push(text(world,40,'World'));}
  else if(c.req.query('fandom')==='1'&&tab==='for-you')filters.push("a.id NOT LIKE 'seed-%'");
  if(tab==='following')filters.push(`(EXISTS(SELECT 1 FROM follows WHERE follower=v.aid AND followee=p.author) OR EXISTS(
    SELECT 1 FROM reactions r JOIN follows f ON f.followee=r.actor_id AND f.follower=v.aid JOIN actors ra ON ra.id=r.actor_id
    WHERE r.post_id=p.id AND r.kind='repost' AND ${visibleActor('ra')} AND ${blockAgainst('ra')}
  ))`);
  if(viewer(c)?.preferences.hideAmbient)filters.push("a.kind<>'ambient'");
  const rows=await all(c.env.DB,postRows(filters.join(' AND ')),...params,7);
  return paged(c,rows,6,postDto);
});
social.get('/posts/:id',async c=>{
  const post=await getPost(c,c.req.param('id')),user=viewer(c);
  if(!post.owned||!user||post.status!=='approved'||post.source!=='human')return jsonify(c,post);
  const status=await one(c.env.DB,`SELECT p.visibility,j.status,ir.status inference_status
    FROM posts p LEFT JOIN jobs j ON j.dedupe='react:'||p.id AND j.owner=?
    LEFT JOIN inference_runs ir ON ir.id=j.result WHERE p.id=?`,user.id,post.id);
  const aiReply=status?.visibility!=='public'||post.author.visibility!=='public'?'private':
    !user.aiConsent||!post.author.bots_enabled?'consent':
    status?.inference_status==='skipped'?'skipped':status?.status??null;
  return jsonify(c,post,{aiReply});
});
social.get('/posts/:id/replies',async c=>{
  const p=await getPost(c,c.req.param('id')), [when,k]=cursor(c.req.query('cursor'));
  const thread=c.req.query('thread')==='1'&&p.root===null;
  const sort=enumOf(c.req.query('sort'),['recent','relevant'] as const,'recent');
  const query=postRows(`p.${thread?'root':'parent'}=? AND p.status IN ('approved','deleted') AND ${postWhere(true)} AND (p.created_at,p.id)<(?,?)`);
  const rows=await all(c.env.DB,query,...ctx(c),p.id,when,k,pageLimit+1);
  const response=paged(c,rows,pageLimit,postDto);
  if(sort==='recent')return response;
  const result=await response.json() as {data:ReturnType<typeof postDto>[];meta?:Record<string,unknown>};
  result.data.sort((a,b)=>b.likes+b.replies-a.likes-a.replies||a.created_at-b.created_at);
  return jsonify(c,result.data,result.meta);
});
social.post('/posts',async c=>{
  const {user,actor}=member(c),db=c.env.DB,data=await body(c);
  const parent=typeof data.parent==='string'&&data.parent?data.parent:null, quote=typeof data.quote==='string'&&data.quote?data.quote:null;
  const media=await checkAttachment(c,data.media,user.id);
  const value=media&&(data.body==null||data.body==='')?'':content(data.body,LIMITS.post,'Post');
  if(parent&&quote)fail(422,'post_kind','Choose a reply or a quote.');
  const source=parent||quote, kind=parent?'reply':quote?'quote':'post';
  if(!parent&&!media)fail(422,'media_required','Add a GIF or image to your post. Replies can be text-only.');
  const world=typeof data.world==='string'&&data.world?text(data.world,40,'World'):actor.world;
  const wanted=enumOf(data.visibility,['public','unlisted','private'] as const,actor.visibility);
  const result=await withDuplicate(c,'post',{value,parent,quote,world,wanted,...(media?{media}:{})},async (pid,k,sig)=>{
    const target=source?await getPost(c,source,false):null;
    const p=target?await one(db,'SELECT visibility FROM posts WHERE id=?',target.id):null;
    const visibility=p?.visibility==='private'||target?.author.visibility==='private'||wanted==='private'?'private':
      p?.visibility==='unlisted'||target?.author.visibility==='unlisted'||wanted==='unlisted'?'unlisted':'public';
    if(target&&quote&&(p?.visibility!=='public'||target.author.visibility!=='public'))fail(403,'quote_unavailable','This post cannot be quoted.');
    if(parent&&(target?.depth??0)>=4)fail(422,'thread_depth','This thread has reached its reply depth limit.');
    const setting=target?.world??world;
    if(!await one(db,'SELECT id FROM worlds WHERE id=?',setting))fail(422,'world','Choose an available world.');
    const now=Date.now(), tags=hashtags(value), handles=mentions(value);
    const audience=handles.length?await all(db,cte+`SELECT a.id,a.owner,a.kind,a.status,a.dm_enabled FROM actors a CROSS JOIN v
       WHERE a.handle IN (${handles.map(()=>'?').join(',')}) AND ${visibleActor('a')} AND ${blockAgainst('a')}`,...ctx(c),...handles):[];
    const directedBot=target?.author.kind==='bot'?target.author.id:audience.find(x=>x.kind==='bot'&&x.status==='active')?.id??null;
    const canReact=!!value&&visibility==='public'&&actor.visibility==='public'&&actor.bots_enabled&&user.aiConsent&&
      publicReplyReady(c.env,isFixture(c.env),actor.id,user.role)&&(kind==='post'||directedBot);
    const targetBot=canReact?await one(db,`SELECT a.id
      FROM actors a JOIN character_cards k ON k.actor_id=a.id JOIN actor_runtime r ON r.actor_id=a.id
      JOIN actors author ON author.id=?
      WHERE ${botEligible('a','k')} AND ${blockPair('a','author')}
        AND NOT EXISTS(SELECT 1 FROM mutes WHERE user_id=author.owner AND actor_id=a.id)
        AND (a.id=? OR (?='post' AND a.world=?))
      ORDER BY (a.id IS ?) DESC,
        EXISTS(SELECT 1 FROM follows WHERE follower=author.id AND followee=a.id) DESC,
        (SELECT count(*) FROM json_each(a.tags) t WHERE t.value IN (SELECT value FROM json_each(?))) DESC,
        coalesce(r.last_reply_at,0),a.id LIMIT 1`,actor.id,directedBot,kind,setting,directedBot,JSON.stringify([...tags,...actor.tags])):null;
    const notifyUsers=new Map<string,string>();
    if(visibility==='public')for(const item of audience)if(item.owner&&item.kind==='human')notifyUsers.set(item.owner,'mention');
    if(target&&visibility==='public'){
      const other=await one(db,'SELECT owner FROM actors WHERE id=?',target.author.id);
      if(other?.owner)notifyUsers.set(other.owner,parent?'reply':'quote');
    }
    await db.batch([
      saveKey(db,user.id,'post',k,sig,pid,now),
      sql(db,`INSERT INTO posts(id,author,body,kind,parent,root,quote,depth,world,source,visibility,created_at,media_id)
       VALUES(?,(SELECT a.id FROM actors a WHERE a.id=? AND a.status='active' AND (? IS NULL OR EXISTS(
         SELECT 1 FROM posts sp JOIN actors sa ON sa.id=sp.author WHERE sp.id=? AND sp.status='approved' AND sp.revision=? AND ${blockPair('a','sa')}
       ))),?,?,?,?,?,?,?,'human',?,?,?)`,pid,actor.id,source,source,target?.revision??0,value,kind,parent,parent?(target?.root??parent):null,quote,parent?(target?.depth??0)+1:0,setting,visibility,now,media),
      ...tags.map(tag=>sql(db,'INSERT INTO post_tags VALUES(?,?,?)',pid,tag,now)),
      ...audience.map(item=>sql(db,'INSERT INTO post_mentions VALUES(?,?)',pid,item.id)),
      ...[...notifyUsers].map(([recipient,type])=>notification(db,{recipient,type,actor:actor.id,object:pid,now,dedupe:type+':'+pid+':'+recipient})),
      ...(directedBot&&targetBot?.id===directedBot?[observe(db,{actor:directedBot,source:pid,revision:1,summary:value,
        world:setting,target:actor.id,scope:'public',scopeId:setting,now,
        guard:`EXISTS(SELECT 1 FROM posts p JOIN actors a ON a.id=p.author JOIN users u ON u.id=a.owner
          WHERE p.id=? AND p.visibility='public' AND a.visibility='public' AND a.bots_enabled=1
          AND u.ai_consent_at IS NOT NULL AND u.status='active')`,params:[pid]})]:[]),
      ...(targetBot?[jobInsert(db,{job:id(),kind:'react',owner:user.id,actor:targetBot.id,subject:pid,target:actor.id,version:1,
        dedupe:'react:'+pid,priority:directedBot?75:65,due:now,now},
        `EXISTS(SELECT 1 FROM actors a JOIN users u ON u.id=a.owner WHERE a.id=? AND a.visibility='public'
          AND a.bots_enabled=1 AND u.ai_consent_at IS NOT NULL AND u.status='active')
          AND NOT EXISTS(SELECT 1 FROM app_config WHERE key='pause_ai' AND value='1')
          AND (SELECT count(*) FROM jobs WHERE owner=? AND kind='react' AND created_at>=?)<8`,
        [actor.id,user.id,now-86_400_000])]:[])
    ]);
  });
  const reply=await one(db,"SELECT id,status FROM jobs WHERE dedupe=? AND owner=?",'react:'+result.id,user.id);
  if(reply&&!result.replayed&&c.env.JOBS_QUEUE)await c.env.JOBS_QUEUE.send({id:reply.id}).catch(()=>{});
  return c.json({data:await getPost(c,result.id,false),meta:{replayed:result.replayed,aiReplyQueued:!!reply}},result.replayed?200:201);
});
social.patch('/posts/:id',async c=>{
  const {actor}=member(c),p=await getPost(c,c.req.param('id'),false),db=c.env.DB,d=await body(c),now=Date.now();
  if(p.author.id!==actor.id||p.source!=='human')fail(403,'forbidden','Only the author can edit this post.');
  if(now-p.created_at>900_000)fail(409,'edit_window','The fifteen-minute edit window has closed.');
  const rev=integer(d.revision,'Revision'),value=content(d.body,LIMITS.post,'Post');
  if(rev!==p.revision)fail(409,'version_conflict','This post changed. Reload to continue.');
  const handles=mentions(value);
  const [change]=await db.batch([
    sql(db,"UPDATE posts SET body=?,revision=revision+1,edited_at=? WHERE id=? AND author=? AND revision=? AND status='approved'",value,now,p.id,actor.id,rev),
    sql(db,'INSERT INTO post_revisions SELECT ?,?,?,? WHERE changes()=1',p.id,rev,p.body,now),
    sql(db,'DELETE FROM post_tags WHERE post_id=? AND EXISTS(SELECT 1 FROM posts WHERE id=? AND edited_at=?)',p.id,p.id,now),
    ...hashtags(value).map(tag=>sql(db,'INSERT OR IGNORE INTO post_tags SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM posts WHERE id=? AND edited_at=?)',p.id,tag,now,p.id,now)),
    sql(db,'DELETE FROM post_mentions WHERE post_id=? AND EXISTS(SELECT 1 FROM posts WHERE id=? AND edited_at=?)',p.id,p.id,now),
    ...handles.map(h=>sql(db,`INSERT OR IGNORE INTO post_mentions SELECT ?,a.id FROM actors a JOIN actors src ON src.id=?
      WHERE a.handle=? AND ${visibleActor('a')} AND ${blockPair('src','a')} AND EXISTS(SELECT 1 FROM posts WHERE id=? AND edited_at=?)`,p.id,actor.id,h,p.id,now)),
    sql(db,"UPDATE memories SET status='superseded' WHERE source_kind='post' AND source_id=? AND source_revision=?",p.id,rev),
    sql(db,"UPDATE jobs SET status='cancelled',lease_token=NULL,error='source_edited' WHERE subject=? AND version=? AND status IN ('queued','retry','running','dispatched')",p.id,rev)
  ]);
  if(!change.meta.changes)fail(409,'version_conflict','This post changed. Reload to continue.');
  return jsonify(c,await getPost(c,p.id));
});
social.delete('/posts/:id',async c=>{
  member(c);const p=await getPost(c,c.req.param('id'));
  if(!p.owned)fail(403,'forbidden','Only the owner can remove this post.');
  await c.env.DB.batch(removePost(c.env.DB,p.id));
  return c.body(null,204);
});
for(const reaction of ['like','repost','bookmark'] as const)for(const method of ['put','delete'] as const){
  social[method]('/posts/:id/'+reaction,async c=>{
    const {actor,user}=member(c), p=await getPost(c,c.req.param('id')??'',false),db=c.env.DB,now=Date.now();
    await rate(db,'reaction:'+user.id,45);
    if(method==='delete'){
      await (reaction==='bookmark'?run(db,'DELETE FROM bookmarks WHERE user_id=? AND post_id=?',user.id,p.id):
        run(db,'DELETE FROM reactions WHERE actor_id=? AND post_id=? AND kind=?',actor.id,p.id,reaction));
    }else{
      const eligible=`SELECT 1 FROM posts pp JOIN actors a ON a.id=pp.author JOIN actors w ON w.id=? WHERE pp.id=? AND pp.status='approved' AND ${blockPair('w','a')}
         AND (pp.visibility='public' OR pp.author=w.id)`;
      if(reaction==='bookmark')await run(db,'INSERT OR IGNORE INTO bookmarks SELECT ?,?,? WHERE EXISTS('+eligible+')',user.id,p.id,now,actor.id,p.id);
      else await db.batch([
        sql(db,'INSERT OR IGNORE INTO reactions SELECT ?,?,?,? WHERE EXISTS('+eligible+')',actor.id,p.id,reaction,now,actor.id,p.id),
        ...(reaction==='like'?[sql(db,`INSERT OR IGNORE INTO notifications SELECT ?,a.owner,'like',?,?,?, ?,NULL
          FROM actors a JOIN users u ON u.id=a.owner WHERE a.id=? AND a.owner<>? AND changes()=1 AND coalesce(json_extract(u.preferences,'$.likeNotifications'),1)=1`,
          id(),actor.id,p.id,'like:'+p.id+':'+actor.id,now,p.author.id,user.id)]:[])
      ]);
    }
    return jsonify(c,await getPost(c,p.id,false));
  });
}
social.get('/bookmarks',async c=>{
  const u=session(c),[when,k]=cursor(c.req.query('cursor'));
  const q=cte+`SELECT ${postProjection},b.created_at bookmarked_at FROM bookmarks b JOIN posts p ON p.id=b.post_id JOIN actors a ON a.id=p.author CROSS JOIN v
    WHERE b.user_id=? AND (b.created_at,b.post_id)<(?,?) AND p.status='approved' AND ${postWhere(true)}
    ORDER BY b.created_at DESC,b.post_id DESC LIMIT ?`;
  return paged(c,await all(c.env.DB,q,...ctx(c),u.id,when,k,pageLimit+1),pageLimit,row=>{delete row.bookmarked_at;return postDto(row);},'bookmarked_at');
});
social.get('/actors/:handle',async c=>jsonify(c,await getActor(c,c.req.param('handle').toLowerCase(),true)));
social.get('/actors/:id/posts',async c=>{
  const a=await getActor(c,c.req.param('id')),tab=enumOf(c.req.query('tab'),['posts','replies','media'] as const,'posts');
  const [when,k]=cursor(c.req.query('cursor'));
  const extra=tab==='replies'?'p.parent IS NOT NULL':tab==='media'?'p.media_id IS NOT NULL':'p.parent IS NULL';
  const query=postRows(`p.author=? AND p.status='approved' AND (p.created_at,p.id)<(?,?) AND ${extra} AND ${postWhere(true)}`);
  return paged(c,await all(c.env.DB,query,...ctx(c),a.id,when,k,pageLimit+1),pageLimit,postDto);
});
for(const dir of ['followers','following'] as const)social.get('/actors/:id/'+dir,async c=>{
  const a=await getActor(c,c.req.param('id')??''), [when,k]=cursor(c.req.query('cursor'));
  const isFollowers=dir==='followers';
  const rows=await all(c.env.DB,cte+`SELECT ${actorProjection()},f.created_at edge_time
    FROM follows f JOIN actors a ON a.id=f.${isFollowers?'follower':'followee'} CROSS JOIN v
    WHERE f.${isFollowers?'followee':'follower'}=? AND (f.created_at,a.id)<(?,?) AND ${visibleActor('a')} AND ${blockAgainst('a')}
    ORDER BY f.created_at DESC,a.id DESC LIMIT ?`,...ctx(c),a.id,when,k,pageLimit+1);
  return paged(c,rows,pageLimit,actorDto,'edge_time');
});
for(const action of ['follow','mute','block'] as const) for(const method of ['put','delete'] as const){
  social[method]('/actors/:id/'+action,async c=>{
    const {actor,user}=member(c),db=c.env.DB,target=c.req.param('id')??'',now=Date.now();
    if(target===actor.id)fail(422,'self_action','You cannot perform this action on your own persona.');
    await rate(db,'social:'+user.id,40);
    if(method==='delete'){
      await (action==='follow'?run(db,'DELETE FROM follows WHERE follower=? AND followee=?',actor.id,target):
        run(db,'DELETE FROM '+(action==='block'?'blocks':'mutes')+' WHERE user_id=? AND actor_id=?',user.id,target));
    }else{
      const other=await getActor(c,target);
      if(action==='follow'){
        if(other.kind==='ambient' || other.visibility!=='public')fail(403,'follow_unavailable','This profile cannot be followed.');
        await db.batch([
          sql(db,`INSERT OR IGNORE INTO follows SELECT a.id,b.id,? FROM actors a JOIN actors b ON b.id=? WHERE a.id=? AND ${visibleActor('b')} AND ${blockPair('a','b')}`,now,target,actor.id),
          sql(db,`INSERT OR IGNORE INTO notifications SELECT ?,b.owner,'follow',?,?,?,?,NULL FROM actors b WHERE b.id=? AND b.owner IS NOT NULL AND b.owner<>? AND changes()=1`,
            id(),actor.id,actor.id,'follow:'+actor.id+':'+target,now,target,user.id)
        ]);
      }else if(action==='mute')await run(db,'INSERT OR IGNORE INTO mutes VALUES(?,?,?)',user.id,target,now);
      else await db.batch([
        sql(db,'INSERT OR IGNORE INTO blocks VALUES(?,?,?)',user.id,target,now),
        sql(db,'DELETE FROM follows WHERE (follower=? AND followee=?) OR (followee=? AND follower=?)',actor.id,target,actor.id,target),
        sql(db,`UPDATE jobs SET status='cancelled',lease_token=NULL,error='blocked' WHERE status IN ('queued','retry','running','dispatched') AND
          ((owner=? AND actor_id IN(SELECT id FROM actors WHERE id=? OR owner=(SELECT owner FROM actors WHERE id=? AND kind='human')))
          OR (target=? AND actor_id=?))`,user.id,target,target,target,actor.id)
      ]);
    }
    return jsonify(c,{enabled:method==='put'});
  });
}
for(const type of ['blocks','mutes'] as const)social.get('/me/'+type,async c=>{
  const u=session(c);
  return jsonify(c,(await all(c.env.DB,`SELECT ${actorCols('a')} FROM ${type} t JOIN actors a ON a.id=t.actor_id
     WHERE t.user_id=? ORDER BY t.created_at DESC LIMIT 100`,u.id)).map(actorDto));
});
social.get('/discover',async c=>{
  const [when,k]=cursor(c.req.query('cursor')),world=c.req.query('world'),filter=enumOf(c.req.query('kind'),['all','bot','human','ambient'] as const,'all');
  const selected=c.req.query('download')==='1';
  const params:(string|number|null)[]=[when,k],filters=['(a.created_at,a.id)<(?,?)'];
  if(world){filters.push('a.world=?');params.push(text(world,40,'World'));}
  if(filter!=='all'){filters.push('a.kind=?');params.push(filter);}
  if(c.req.query('fandom')==='1')filters.push("a.id NOT LIKE 'seed-%'");
  if(c.req.query('cast')==='1')filters.push("a.id LIKE 'cast-%'");
  if(selected)filters.push(downloadable('a','k'));
  return paged(c,await actorList(c,filters.join(' AND '),params,pageLimit+1),pageLimit,actorDto);
});
social.get('/trends',async c=>jsonify(c,await all(c.env.DB,cte+`SELECT t.tag,count(*) count FROM
  (SELECT tag,post_id FROM post_tags WHERE created_at>? ORDER BY created_at DESC LIMIT 250) t
  JOIN posts p ON p.id=t.post_id JOIN actors a ON a.id=p.author CROSS JOIN v
  WHERE p.status='approved' AND p.visibility='public' AND ${postWhere()} GROUP BY t.tag ORDER BY count DESC,t.tag LIMIT 8`,...ctx(c),Date.now()-7*86_400_000)));
social.get('/search',async c=>{
  const raw=text(c.req.query('q'),100,'Search',false), terms=searchTerms(raw), [when,k]=cursor(c.req.query('cursor'));
  const kind=enumOf(c.req.query('kind'),['all','actors','posts','tags'] as const,'all');
  if(!terms.length)return jsonify(c,{actors:[],posts:[],tags:[]});
  const query=terms.map(term=>'"'+term+'"*').join(' AND '), prefix=terms.join(' ').toLowerCase(),tag=terms[0].toLowerCase();
  const [actors,posts,tags]=await Promise.all([
    kind==='all'||kind==='actors'?actorList(c,`(a.created_at,a.id)<(?,?) AND (a.handle LIKE ? OR lower(a.name) LIKE ?)`,[when,k,prefix+'%',prefix+'%'],21):[],
    kind==='all'||kind==='posts'?all(c.env.DB,postRows(`p.id IN (SELECT id FROM posts_fts WHERE posts_fts MATCH ? LIMIT 200)
       AND (p.created_at,p.id)<(?,?) AND p.status='approved' AND ${postWhere()}`),...ctx(c),query,when,k,21):[],
    kind==='all'||kind==='tags'?all(c.env.DB,cte+`SELECT t.tag,count(*) count FROM (SELECT post_id,tag FROM post_tags WHERE tag>=? AND tag<? LIMIT 250)t
       JOIN posts p ON p.id=t.post_id JOIN actors a ON a.id=p.author CROSS JOIN v WHERE p.status='approved' AND p.visibility='public' AND ${postWhere()}
       GROUP BY t.tag ORDER BY count DESC,t.tag LIMIT 20`,...ctx(c),tag,tag+'\uffff'):[]
  ]);
  const selected=kind==='actors'?actors:posts, last=selected[19];
  const nextCursor=kind!=='all'&&selected.length>20&&last?encodeCursor(last.created_at,last.id):undefined;
  return jsonify(c,{actors:actors.slice(0,20).map(actorDto),posts:posts.slice(0,20).map(postDto),tags},{nextCursor});
});
social.get('/notifications',async c=>{
  const u=session(c),[when,k]=cursor(c.req.query('cursor')),filter=enumOf(c.req.query('filter'),['all','mentions'] as const,'all');
  const rows=await all(c.env.DB,cte+`SELECT n.id,n.type,n.object_id,n.created_at,n.read_at,a.handle,a.name,a.kind,
    (SELECT count(*) FROM notifications nn WHERE nn.recipient=n.recipient AND nn.type='like' AND nn.object_id=n.object_id AND nn.created_at BETWEEN n.created_at-3600000 AND n.created_at) grouped
    FROM notifications n LEFT JOIN actors a ON a.id=n.actor_id CROSS JOIN v WHERE n.recipient=? AND (n.created_at,n.id)<(?,?)
    AND (n.actor_id IS NULL OR (${visibleActor('a',true)} AND ${blockAgainst('a')}))
    AND (n.type NOT IN ('reply','quote','mention','like') OR EXISTS(SELECT 1 FROM posts p JOIN actors pa ON pa.id=p.author WHERE p.id=n.object_id AND p.status='approved' AND p.visibility='public' AND ${visibleActor('pa')} AND ${blockAgainst('pa')}))
    AND (?='all' OR n.type IN ('reply','mention','quote'))
    AND (n.type<>'like' OR NOT EXISTS(SELECT 1 FROM notifications nn WHERE nn.recipient=n.recipient AND nn.type='like' AND nn.object_id=n.object_id AND nn.created_at>n.created_at AND nn.created_at<n.created_at+3600000))
    ORDER BY n.created_at DESC,n.id DESC LIMIT ?`,...ctx(c),u.id,when,k,filter,pageLimit+1);
  return paged(c,rows,pageLimit);
});
social.post('/notifications/read',async c=>{
  const u=session(c),data=await body(c),db=c.env.DB,now=Date.now();
  if(data.all===true)await run(db,'UPDATE notifications SET read_at=? WHERE id IN (SELECT id FROM notifications WHERE recipient=? AND read_at IS NULL ORDER BY created_at DESC LIMIT 250)',now,u.id);
  else {
    const keys=Array.isArray(data.ids)?data.ids.slice(0,30).map(x=>text(x,96,'Notification ID')):[];
    if(keys.length)await run(db,'UPDATE notifications SET read_at=? WHERE recipient=? AND id IN ('+keys.map(()=>'?').join(',')+')',now,u.id,...keys);
  }
  return c.body(null,204);
});
social.post('/reports',async c=>{
  const u=session(c),d=await body(c),db=c.env.DB,now=Date.now();
  const type=enumOf(d.type,['post','actor','message','appeal'] as const),target=text(d.target,96,'Report target');
  const category=enumOf(d.category,reportCategories),note=text(d.note,300,'Details',false);
  let evidence:string|null=null;
  if(type==='post')await getPost(c,target,false);
  if(type==='actor')await getActor(c,target);
  if(type==='appeal'&&target!==u.id && !await one(db,'SELECT id FROM actors WHERE id=? AND owner=?',target,u.id))fail(404,'not_found','This appeal target is unavailable.');
  if(type==='message'){
    const m=await one(db,`SELECT m.body FROM messages m JOIN conversation_members cm ON cm.conversation_id=m.conversation_id
      WHERE m.id=? AND cm.actor_id=? AND m.status='approved'`,target,u.actor?.id??null);
    if(!m||d.shareEvidence!==true)return fail(404,'not_found','Select an accessible message and confirm sharing it with moderation.');
    evidence=m.body;
  }
  await rate(db,'report:'+u.id,8,86_400_000);
  await db.batch([
    sql(db,"INSERT OR IGNORE INTO reports(id,reporter,type,target,category,note,evidence,created_at) VALUES(?,?,?,?,?,?,?,?)",id(),u.id,type,target,category,note,evidence,now),
    ...(type==='post'&&category==='child safety'?[sql(db,"UPDATE posts SET status='hidden' WHERE id=? AND status='approved' AND changes()=1",target),
      sql(db,"UPDATE jobs SET status='cancelled',lease_token=NULL,error='source_hidden' WHERE subject=? AND status IN ('queued','retry','dispatched','running')",target)]:[])
  ]);
  return jsonify(c,{status:'received'});
});

