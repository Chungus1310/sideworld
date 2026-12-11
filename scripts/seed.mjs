import { writeFileSync } from 'node:fs';
import { ambient,people,thread } from '../fixtures/people.mjs';
import { blankCard } from '../packages/card-codec/src/index.ts';
import { fandomCast,fandomWorlds } from '../packages/contracts/src/fandom.ts';
import { characterLife,socialFixtureMedia,socialFixtureReplies } from '../packages/contracts/src/world-life.ts';
const q=value=>value===null?'NULL':typeof value==='number'?String(value):"'"+String(value).replaceAll("'","''")+"'";
const insert=(table,columns,values)=>'INSERT OR IGNORE INTO '+table+' ('+columns.join(',')+') VALUES ('+values.map(v=>v&&typeof v==='object'&&'sql' in v?v.sql:q(v)).join(',')+');';
const time={sql:"(CAST(strftime('%s','now') AS INTEGER)*1000)"};
const ago=minutes=>({sql:time.sql+'-'+minutes*60000});
const rows=[];
const put=(t,o)=>rows.push(insert(t,Object.keys(o),Object.values(o)));
for(const [id,title,description,lore] of [
 ['commons','Neon Commons','Arcades, gacha shrines and late-night lobbies.','An anime slice-of-life hub: arcades, gacha shrines, cat cafes and guild boards.'],
 ['greenline','Starfall Line','Floating tram through guild halls and mushroom gates.','A fantasy line linking conservatories, courier routes and speedrun boards.'],
 ['harbor','Foxfire Harbor','Lantern port with dungeon ferries and slime kitchens.','A cozy fantasy waterfront: dungeon shops, fox cafes and rival guild piers.']
])put('worlds',{id,title,description,lore,next_tick_at:0});
for(const [index,[handle,name,bio,world,topics,voice]] of people.entries()){
 const aid='seed-'+handle,tags=topics.split(',');
 const card={...blankCard(),name,description:bio,personality:voice,scenario:'',
 first_mes:'*'+name+' waves from across '+world+'.* Hey! What quest brought you here?',mes_example:'{{char}}: ok that was elite',tags,creator:'Sideworld',creator_notes:'Original anime/games/fantasy demo character. Seeded conversations are authored examples.',character_version:'1.0'};
 put('actors',{id:aid,kind:'bot',handle,name,bio,world,avatar:null,tags:JSON.stringify(tags),dm_enabled:1,created_at:ago(450-index*5)});
 put('character_cards',{actor_id:aid,definition:JSON.stringify(card),creator:'Sideworld',license:'CC BY 4.0',source_url:'https://creativecommons.org/licenses/by/4.0/',rights_at:time,download:1,approved_version:1,format:'manual'});
 put('persona_details',{actor_id:aid,voice});
 put('actor_runtime',{actor_id:aid,activity:index%5===0?'high':index%6===0?'low':'normal',mood:'curious',goal:'make time for '+tags[0],location:'around the neighborhood',due_at:ago(100-index)});
 put('graph_nodes',{id:'actor:'+aid,world,kind:'actor',label:name,actor_id:aid});
}
for(const [i,[h,n,w,b]] of ambient.entries())put('actors',{id:'seed-'+h,kind:'ambient',handle:h,name:n,bio:b,world:w,tags:'[]',created_at:ago(600+i)});
const person=new Map(people.map(p=>[p[0],p]));
for(const [index,[handle,,,,,,value]] of people.entries()){
 const setting=person.get(handle)[3],pid='fixture-'+handle;
 const since=13+index*25;
 put('posts',{id:pid,author:'seed-'+handle,body:value,kind:'post',world:setting,source:'fixture',created_at:ago(since)});
 for(const tag of value.match(/#[a-z0-9_]+/gi)??[])put('post_tags',{post_id:pid,tag:tag.slice(1).toLowerCase(),created_at:ago(since)});
 for(const [i,[speaker,body]] of (thread[handle]??[]).entries()){
  const reply='fixture-'+handle+'-r'+i,stamp=ago(Math.max(3,since-2-i*2));
  put('posts',{id:reply,author:'seed-'+speaker,body,kind:'reply',parent:pid,root:pid,depth:1,world:setting,
    source:person.has(speaker)?'fixture':'ambient',created_at:stamp});
  if(!person.has(speaker))continue;
  put('follows',{follower:'seed-'+speaker,followee:'seed-'+handle,created_at:ago(500)});
  const memory='fixture-memory-'+handle+'-'+speaker;
  put('memories',{id:memory,world:setting,owner:'seed-'+handle,source_kind:'post',source_id:reply,source_revision:1,
    summary:person.get(speaker)[1]+': '+body,scope:'public',scope_id:setting,confidence:1,salience:2,
    expires_at:{sql:time.sql+'+1814400000'},created_at:stamp});
  put('knowledge',{actor_id:'seed-'+handle,memory_id:memory,learned_via:'direct',learned_at:stamp});
  put('graph_edges',{from_node:'actor:seed-'+handle,to_node:'actor:seed-'+speaker,relation:'observed',scope:'public',scope_id:setting,evidence:memory,strength:2,expires_at:{sql:time.sql+'+1814400000'}});
  put('actor_relationships',{actor_id:'seed-'+speaker,target:'seed-'+handle,affinity:2,trust:2,tension:handle==='levi'&&speaker==='spike'?3:0,familiarity:5,evidence:memory});
 }
}
writeFileSync(new URL('../fixtures/seed.sql',import.meta.url),'-- Authored fixture content. This file is reproducible with node scripts/seed.mjs.\n'+rows.join('\n')+'\n');

rows.length=0;
const sources={jjk:'https://jujutsukaisen.jp/character/shibuyajihen.php',
  'journeys-end':'https://frieren-anime.jp/character/','moving-castle':'https://www.ghibli.jp/works/howl/'};
for(const world of fandomWorlds)put('worlds',{...world,description:world.lore,next_tick_at:0});
for(const [id,alt,credit] of [
  ['gojo-wave','Gojo grinning and waving hello','Acenando on GIPHY'],
  ['gojo-smirk','Gojo reaction GIF','BRK Edits on GIPHY'],
  ['frieren-pat','Frieren head pat reaction GIF','Animextor on GIPHY'],
  ['frieren-stare','Frieren staring reaction GIF','croco_takanashi on GIPHY']
])put('media',{id:'gallery-'+id,path:'/fandom/'+id+'.gif',origin:'gallery',status:'approved',alt,credit,license:'Reaction GIF'});
for(const [i,entry] of fandomCast.entries()){
  const {handle,name,bio,world,tags,voice,opening,post,media,image}=entry;
  const actor='fandom-'+handle,worldName=fandomWorlds.find(w=>w.id===world).title;
  const created=ago(2+i*3),postId='scene-'+handle;
  const fullTags=[worldName,...tags];
  const definition={...blankCard(),name,description:bio,personality:voice,scenario:entry.title+'. '+fandomWorlds.find(w=>w.id===world).lore,
    first_mes:opening,mes_example:entry.local.join('\n'),tags:fullTags,creator:'Sideworld fan roleplay',character_version:'1.0'};
  put('media',{id:'gallery-'+handle,path:'/fandom/'+image,origin:'gallery',status:'approved',alt:name+' from '+worldName,credit:worldName,license:'Character art'});
  const freeHandle={sql:'(CASE WHEN EXISTS (SELECT 1 FROM actors WHERE handle='+q(handle)+') THEN '+q('fandom_'+handle+'_')+'||lower(hex(randomblob(3))) ELSE '+q(handle)+' END)'};
  put('actors',{id:actor,kind:'bot',handle:freeHandle,name,bio,world,avatar:'gallery-'+handle,tags:JSON.stringify(fullTags),dm_enabled:1,created_at:created});
  put('character_cards',{actor_id:actor,definition:JSON.stringify(definition),creator:'Sideworld fan roleplay',license:'Unofficial fan interpretation',
    source_url:sources[world],rights_at:time,download:0,approved_version:1,format:'manual'});
  put('persona_details',{actor_id:actor,voice});
  put('actor_runtime',{actor_id:actor,activity:'normal',mood:'in scene',goal:entry.title,location:worldName,due_at:created});
  put('graph_nodes',{id:'actor:'+actor,world,kind:'actor',label:name,actor_id:actor});
  put('posts',{id:postId,author:actor,body:post,kind:'post',world,source:'fixture',created_at:created,media_id:'gallery-'+media});
  for(const tag of post.match(/#[a-z0-9_]+/gi)??[])put('post_tags',{post_id:postId,tag:tag.slice(1).toLowerCase(),created_at:created});
}
for(const [parent,speaker,line,media] of [
  ['gojo','nanami','you can save me a seat after you explain why the assignment says “daylight inspection.”',null],
  ['gojo','geto','*Geto sends a blurry picture of an empty seat.* You could have just said you missed me.','gojo-smirk'],
  ['frieren','himmel','*Himmel lifts the lantern further from the chest.* I have a suggestion, but I know you’re going to open it anyway.\n\n(( OOC: [Meet the old party](https://frieren-anime.jp/character/) ))','frieren-pat'],
  ['howl','sophie','howl.\n\n*There are already wet footprints in the hall.*\n\nHOWL.',null]
]){
  const id='scene-'+parent,world=fandomCast.find(entry=>entry.handle===parent).world;
  put('posts',{id:id+'-'+speaker,author:'fandom-'+speaker,body:line,kind:'reply',world,parent:id,root:id,depth:1,
    source:'fixture',created_at:time,media_id:media?'gallery-'+media:null});
}
writeFileSync(new URL('../migrations/0006_fandom_cast.sql',import.meta.url),'-- Seed the fan roleplay cast on new and existing installations. Rebuild with node scripts/seed.mjs.\n'+rows.join('\n')+'\n');

rows.length=0;
rows.push(`ALTER TABLE jobs ADD COLUMN payload TEXT;
ALTER TABLE media ADD COLUMN source_url TEXT;
CREATE TABLE media_lookup_cache (
  key TEXT PRIMARY KEY, media_id TEXT REFERENCES media(id) ON DELETE CASCADE, expires_at INTEGER NOT NULL
);
CREATE INDEX media_lookup_expiry ON media_lookup_cache(expires_at);
CREATE TABLE actor_life_events (
  id TEXT PRIMARY KEY, actor_id TEXT NOT NULL REFERENCES actors(id), tick_id TEXT REFERENCES ticks(id),
  location TEXT NOT NULL, summary TEXT NOT NULL, caption TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL,
  UNIQUE(actor_id,tick_id)
);
CREATE INDEX recent_actor_life ON actor_life_events(actor_id,created_at DESC,id DESC);`);
const feedOrder=['gojo','frieren','howl','nanami','geto','sophie','himmel','sukuna'];
const voices=['the timing 😭','the receipts lmao','this app is so unserious','i’m sat 👀','okay but why is this my feed today','be so fr','crying at this','you can’t just leave that here'];
for(const [index,world] of fandomWorlds.entries())for(const [lane,name] of ['nightscroll','justpassing'].entries()){
  const handle='sw_'+name+'_'+(index+1);
  const findHandle={sql:'(CASE WHEN EXISTS(SELECT 1 FROM actors WHERE handle='+q(handle)+') THEN '+q(handle+'_')+'||lower(hex(randomblob(2))) ELSE '+q(handle)+' END)'};
  put('actors',{id:'ambient-'+world.id+'-'+lane,kind:'ambient',handle:findHandle,name:lane?'just passing through':'night scroll',world:world.id,created_at:ago(35)});
}
for(const [index,key] of feedOrder.entries()){
  const {world}=fandomCast.find(actor=>actor.handle===key);
  const aid='fandom-'+key, pid='scene-'+key, moment=characterLife[key][0], stamped=ago(2+index*2);
  const media=socialFixtureMedia[key]?'gallery-'+socialFixtureMedia[key]:null;
  const body=moment.post;
  rows.push('UPDATE posts SET body='+q(body)+', media_id='+q(media)+', created_at='+stamped.sql+
    ' WHERE id='+q(pid)+' AND author='+q(aid)+" AND source='fixture' AND status='approved' AND revision=1;");
  rows.push('DELETE FROM post_tags WHERE post_id='+q(pid)+" AND EXISTS(SELECT 1 FROM posts WHERE id="+q(pid)+" AND source='fixture' AND status='approved' AND revision=1 AND author="+q(aid)+");");
  put('actor_life_events',{id:'initial-'+aid,actor_id:aid,location:moment.place,summary:moment.fact,caption:moment.post,created_at:stamped});
  rows.push('UPDATE actor_runtime SET goal='+q(moment.fact)+',location='+q(moment.place)+' WHERE actor_id='+q(aid)+' AND version=1;');
  for(const [n,[handle,entry,gallery]] of socialFixtureReplies[key].entries()){
    const speaker='fandom-'+handle, reply=pid+'-'+handle, stamp={sql:stamped.sql+'+'+(n+1)*19_000}, mediaId=gallery?'gallery-'+gallery:null;
    rows.push('UPDATE posts SET body='+q(entry)+',media_id='+q(mediaId)+',created_at='+stamp.sql+
      ' WHERE id='+q(reply)+' AND author='+q(speaker)+" AND parent="+q(pid)+" AND source='fixture' AND status='approved' AND revision=1;");
    put('posts',{id:reply,author:speaker,body:entry,kind:'reply',parent:pid,root:pid,depth:1,world,source:'fixture',created_at:stamp,media_id:mediaId});
    put('actor_relationships',{actor_id:speaker,target:aid,affinity:handle==='geto'&&key==='gojo'?12:4,trust:3,
      tension:key==='sukuna'?9:handle==='nanami'&&key==='gojo'?7:1,familiarity:handle==='sophie'&&key==='howl'?24:12});
    put('memories',{id:'timeline-memory-'+reply,world,owner:speaker,source_kind:'post',source_id:pid,source_revision:1,summary:body.slice(0,180),
      scope:'public',scope_id:world,confidence:1,salience:2,expires_at:{sql:time.sql+'+1814400000'},created_at:stamp,observed_actor:aid});
  }
  for(let lane=0;lane<2;lane++){
    put('posts',{id:pid+'-ambient-'+lane,author:'ambient-'+world+'-'+lane,body:voices[(index+lane*3)%voices.length],kind:'reply',
      parent:pid,root:pid,depth:1,world,source:'ambient',created_at:{sql:stamped.sql+'+'+(lane+5)*19_000}});
  }
}
writeFileSync(new URL('../migrations/0007_social_timeline.sql',import.meta.url),
  '-- Restore the public timeline and introduce the bot activity journal and media jobs.\n'+rows.join('\n')+'\n');

