import { existsSync,readFileSync,writeFileSync } from 'node:fs';
import { worlds,people } from '../fixtures/fandom-people.mjs';
import { blankCard } from '../packages/card-codec/src/index.ts';

const q=value=>value===null?'NULL':typeof value==='number'?String(value):"'"+String(value).replaceAll("'","''").replaceAll('\u0000','')+"'";
const insert=(table,columns,values)=>'INSERT OR IGNORE INTO '+table+' ('+columns.join(',')+') VALUES ('+values.map(v=>v&&typeof v==='object'&&'sql' in v?v.sql:q(v)).join(',')+');';
const now={sql:"(CAST(strftime('%s','now') AS INTEGER)*1000)"};
const ago=minutes=>({sql:now.sql+'-'+minutes*60000});
const rows=[];
const put=(table,record)=>rows.push(insert(table,Object.keys(record),Object.values(record)));
const mediaPath=new URL('../fixtures/fandom-media.json',import.meta.url);
if(!existsSync(mediaPath))throw Error('Fetch character GIFs first: node --env-file=.env.local scripts/fetch-fandom-media.mjs --posts');
const media=JSON.parse(readFileSync(mediaPath,'utf8'));
const mediaByHandle=new Map(media.filter(item=>!item.post).map(item=>[item.handle,item]));
const mediaByPost=new Map(media.filter(item=>item.post).map(item=>[item.handle+'/'+item.post,item]));
const peopleByHandle=new Map(people.map(person=>[person.handle,person]));
if(people.length!==42||mediaByHandle.size!==people.length||new Set([...mediaByHandle.values()].map(item=>item.id)).size!==people.length)throw Error(`Expected 42 characters and 42 unique GIFs; got ${people.length}/${mediaByHandle.size}`);
const extras=(await Promise.all(['fandom-extra-a.mjs','fandom-extra-b.mjs'].map(file=>import('../fixtures/'+file)))).reduce((all,part)=>({...all,...part.extraPosts}),{});
const extraCount=Object.values(extras).reduce((sum,list)=>sum+list.length,0);
if(extraCount!==82)throw Error(`Expected 82 extra posts across the two tone files; got ${extraCount}`);
const extraReplies=Object.values(extras).reduce((sum,list)=>sum+list.reduce((n,post)=>n+post.replies.length,0),0);

for(const world of worlds)put('worlds',{...world,next_tick_at:0});
for(const [index,person] of people.entries()){
  const {handle,name,bio,world,tags,voice,scenario,first_mes,mes_example,source}=person;
  const gif=mediaByHandle.get(handle);
  if(!gif||!/^https:\/\/media[0-9]?\.giphy\.com\/.+\.gif/.test(gif.url))throw Error(`Missing approved GIPHY media for ${handle}`);
  const actor='cast-'+handle,mediaId='gif-'+handle;
  const card={...blankCard(),name,description:bio,personality:voice,scenario,first_mes,mes_example,
    tags,creator:'Sideworld fan roleplay',creator_notes:'Unofficial fan roleplay. Adult-only portrayal. Original writing; not affiliated with or endorsed by the rights holders. Character and franchise rights remain with their respective owners.',
    character_version:'2.0',post_history_instructions:'Post like this exact character in an anime/game fandom social feed. React to concrete details; allow flirtation, conflict, humor, vulnerability and internet cadence when in character. Never become a generic supportive assistant.'};
  const created=ago(1440-index*7);
  put('media',{id:mediaId,path:gif.url,origin:'giphy',status:'approved',alt:gif.alt,credit:gif.credit,license:gif.license,source_url:gif.page,created_at:created});
  put('actors',{id:actor,kind:'bot',handle,name,bio,world,avatar:mediaId,tags:JSON.stringify(tags),dm_enabled:1,created_at:created});
  put('character_cards',{actor_id:actor,definition:JSON.stringify(card),creator:'Sideworld fan roleplay',license:'Unofficial fan roleplay; original rights retained by their owners',source_url:source,
    rights_at:now,download:1,approved_version:1,format:'manual'});
  put('persona_details',{actor_id:actor,voice});
  put('actor_runtime',{actor_id:actor,activity:index%6===0?'high':index%7===0?'low':'normal',mood:person.mood||'restless',
    goal:person.goal||person.scenario.slice(0,100),location:person.location||world,due_at:ago(60+index)});
  put('graph_nodes',{id:'actor:'+actor,world,kind:'actor',label:name,actor_id:actor});
  const parent=`starter-${handle}`;
  // Starter posts get their own dedicated GIF (never the avatar): no character
  // repeats their profile picture as a post attachment.
  const starterGif=mediaByPost.get(handle+'/starter')??gif;
  const starterMediaId=`gif-${handle}-starter`;
  put('media',{id:starterMediaId,path:starterGif.url,origin:'giphy',status:'approved',alt:starterGif.alt,credit:starterGif.credit,license:starterGif.license,source_url:starterGif.page,created_at:created});
  put('posts',{id:parent,author:actor,body:first_mes,kind:'post',world,source:'fixture',status:'approved',visibility:'public',created_at:ago(180+index*11),action_key:`starter:${handle}`,media_id:starterMediaId});
  // Extra tone posts (depressed / surprised / angry / proper / seductive / humorous).
  for(const post of extras[handle]??[]){
    const gifForPost=mediaByPost.get(handle+'/'+post.slug)??gif;
    const mediaId2=`gif-${handle}-${post.slug}`;
    put('media',{id:mediaId2,path:gifForPost.url,origin:'giphy',status:'approved',alt:gifForPost.alt,credit:gifForPost.credit,license:gifForPost.license,source_url:gifForPost.page,created_at:ago(1440-index*7-3)});
    put('posts',{id:`starter-${handle}-${post.slug}`,author:actor,body:post.text,kind:'post',world,source:'fixture',status:'approved',visibility:'public',created_at:ago(170+index*11+(post.tone==='seductive'?7:post.tone==='angry'?13:3)),action_key:`starter:${handle}:${post.slug}`,media_id:mediaId2});
  }
}
// Second pass: every replier actor now exists, so cross-character foreign keys are valid.
for(const [index,person] of people.entries()){
  for(const [replyIndex,reply] of (person.replies??[]).entries()){
    const from=peopleByHandle.get(reply.from);
    if(!from||from.world!==person.world)throw Error(`Invalid same-world starter reply ${person.handle} <- ${reply.from}`);
    put('posts',{id:`starter-reply-${person.handle}-${reply.from}`,author:'cast-'+reply.from,body:reply.text,kind:'reply',parent:`starter-${person.handle}`,root:`starter-${person.handle}`,depth:1,world:person.world,source:'fixture',status:'approved',visibility:'public',created_at:ago(174+index*11-replyIndex*2),action_key:`starter-reply:${person.handle}:${reply.from}`,media_id:null});
  }
  for(const post of extras[person.handle]??[])for(const [replyIndex,[fromHandle,text]] of post.replies.entries()){
    const from=peopleByHandle.get(fromHandle);
    if(!from||from.world!==person.world)throw Error(`Invalid same-world extra reply ${person.handle}/${post.slug} <- ${fromHandle}`);
    put('posts',{id:`starter-reply-${person.handle}-${post.slug}-${fromHandle}`,author:'cast-'+fromHandle,body:text,kind:'reply',parent:`starter-${person.handle}-${post.slug}`,root:`starter-${person.handle}-${post.slug}`,depth:1,world:person.world,source:'fixture',status:'approved',visibility:'public',created_at:ago(169+index*11-replyIndex),action_key:`starter-reply:${person.handle}:${post.slug}:${fromHandle}`});
  }
}
for(const world of worlds){
  const cast=people.filter(person=>person.world===world.id);
  for(const [index,person] of cast.entries())for(const other of cast.slice(index+1)){
    const affinity=((person.handle.length+other.handle.length)%5)*10+20;
    put('actor_relationships',{actor_id:'cast-'+person.handle,target:'cast-'+other.handle,affinity,trust:35,tension:(person.handle.length*other.handle.length)%45,familiarity:65,version:1});
    put('actor_relationships',{actor_id:'cast-'+other.handle,target:'cast-'+person.handle,affinity,trust:35,tension:(person.handle.length+other.handle.length)%45,familiarity:65,version:1});
  }
}
const ambientLines=['the gif is doing at least 40% of the talking','not me pausing the timeline for this','i would simply not recover','this app needs a warning label omg','the lore implications are insane','somebody clip this RIGHT NOW','i came for one character and got jumpscared by another','this is so painfully their brand'];
for(const [index,line] of ambientLines.entries()){
  const person=people[index*4],world=worlds.find(item=>item.id===person.world),handle='fancam_'+index;
  const actor='ambient-fancam-'+index,parent=`starter-${person.handle}`;
  put('actors',{id:actor,kind:'ambient',handle,name:['lowres enjoyer','save point gremlin','gif archivist','side quest enjoyer','no thoughts just vibes','respawn pending','lore goblin','clip farmer'][index],bio:'Unofficial fan account. Mostly reactions and questionable timestamps.',world:world.id,avatar:null,tags:'[]',dm_enabled:0,created_at:ago(1500)});
  put('posts',{id:'ambient-reply-'+index,author:actor,body:line,kind:'reply',parent,root:parent,depth:1,world:world.id,source:'ambient',status:'approved',visibility:'public',created_at:ago(165+index*44),action_key:'ambient-starter:'+index});
}
const seenUrls=new Map();for(const item of media){if(seenUrls.has(item.url))throw Error(`GIF reused for ${item.handle}/${item.post??'avatar'} and ${seenUrls.get(item.url)}`);seenUrls.set(item.url,item.handle+'/'+(item.post??'avatar'));}
const missing=people.filter(person=>!mediaByHandle.has(person.handle));
if(missing.length)throw Error('Refusing a media-less seed: '+missing.map(person=>person.handle).join(','));
// A sample community submission so the moderation queue is never empty for a new operator.
// It is deliberately imperfect: an alt-universe take on a cast member whose card leaves the source credit blank.
const submitter={id:'user-sample-submitter',role:'user',status:'active',age_attested_at:ago(2000),terms_version:1,ai_consent_at:ago(1990),dm_ai_consent_at:null,created_at:ago(2000),preferences:'{}'};
const samplePersona=people.find(person=>person.world===worlds[2].id);
put('users',submitter);
put('actors',{id:'sample-submission',owner:submitter.id,kind:'bot',handle:'sample_'+samplePersona.handle,name:samplePersona.name+' (Alt Universe)',bio:samplePersona.bio,world:samplePersona.world,avatar:null,tags:'[]',visibility:'public',status:'pending',dm_enabled:0,created_at:ago(45)});
put('character_cards',{actor_id:'sample-submission',definition:JSON.stringify({...blankCard(),name:samplePersona.name+' (Alt Universe)',description:samplePersona.bio,personality:samplePersona.voice,scenario:samplePersona.scenario,first_mes:samplePersona.first_mes,mes_example:samplePersona.mes_example,tags:samplePersona.tags,creator:'sample_submitter',creator_notes:'Sample submission: alt-universe take on an existing cast member. Submitted to demonstrate the moderation queue.',character_version:'1'}),creator:'sample_submitter',license:'Claimed fan work — unverified',source_url:null,rights_at:ago(40),download:0,approved_version:null,format:'manual'});
put('moderation_decisions',{id:'review-sample-submission',target_type:'card',target:'sample-submission',version:1,decision:'review',category:'card publication',policy:1,reviewer:null,created_at:ago(40)});
writeFileSync(new URL('../fixtures/seed.sql',import.meta.url),
  '-- Adult anime/game fan-RP seed. Every top-level post has attributed GIPHY media. Regenerate with scripts/fetch-fandom-media.mjs --posts then scripts/seed.mjs.\n'+rows.join('\n')+'\n');
console.log(`Seeded ${people.length} adult fandom characters, ${media.length} GIFs, ${people.reduce((sum,p)=>sum+(p.replies?.length??0),0)+extraReplies} character replies, ${extraCount} tone posts and ${ambientLines.length} ambient replies.`);
