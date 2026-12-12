import { existsSync,mkdirSync,readFileSync,writeFileSync } from 'node:fs';
import { people } from '../fixtures/fandom-people.mjs';

// Fetches one attributed GIPHY GIF per cast member (avatar + starter post) and,
// with --posts, one per extra seed post (fixtures/fandom-extra-*.mjs).
// Usage: node --env-file=.env.local scripts/fetch-fandom-media.mjs [--merge] [--posts] [--refresh] [handle...]
// Sources: official GIPHY Search API (GIPHY_API_KEY) and, when the key is missing
// or rate limited, the public search page (data-giphy-id anchors + og:title).
const key=process.env.GIPHY_API_KEY;
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const mediaHost=/^https:\/\/media[0-9]?\.giphy\.com\/media\/(?:[^/]+\/)?([A-Za-z0-9]+)\/[^?"']+\.gif(?:\?[^"']*)?$/;
const clean=value=>String(value??'').replaceAll('\\/','/').replaceAll('&amp;','&').replaceAll('\\u0026','&');
const agent={'user-agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36'};
let keyCooling=false;

async function apiSearch(query){
  const url=new URL('https://api.giphy.com/v1/gifs/search');
  url.searchParams.set('api_key',key);url.searchParams.set('q',query);url.searchParams.set('limit','30');
  url.searchParams.set('rating','pg-13');url.searchParams.set('lang','en');
  url.searchParams.set('fields','id,title,url,images.original,images.downsized_medium,images.fixed_height');
  const response=await fetch(url,{signal:AbortSignal.timeout(20_000)});
  if(response.status===429){keyCooling=true;throw Error('GIPHY API 429');}
  if(!response.ok)throw Error(`GIPHY API ${response.status}`);
  const result=await response.json();
  return (result.data??[]).map(item=>({
    id:item.id,title:clean(item.title),page:clean(item.url||`https://giphy.com/gifs/${item.id}`),
    url:clean(item.images?.downsized_medium?.url||item.images?.fixed_height?.url||item.images?.original?.url),
  })).filter(item=>mediaHost.test(item.url));
}

// Public search page scraper: the results grid carries
// <a href="https://giphy.com/gifs/<slug>-<id>" data-giphy-id="<id>"> anchors.
async function webSearch(query){
  const response=await fetch('https://giphy.com/search/'+encodeURIComponent(query),{headers:agent,signal:AbortSignal.timeout(25_000),redirect:'follow'});
  if(!response.ok)throw Error(`GIPHY search ${response.status}`);
  const html=clean(await response.text());
  const seen=new Set(),items=[];
  for(const match of html.matchAll(/<a href="https:\/\/giphy\.com\/gifs\/([A-Za-z0-9-]+?)-([A-Za-z0-9]{8,})"[^>]*?data-giphy-id="([A-Za-z0-9]+)"/g)){
    const id=match[3]??match[2];if(seen.has(id))continue;seen.add(id);
    items.push({id,title:'',slug:match[1].replaceAll('-',' '),page:'https://giphy.com/gifs/'+match[1]+'-'+id,url:`https://media.giphy.com/media/${id}/giphy.gif`});
  }
  return items;
}

// Slug words are unreliable, so web results get their real title from og:title.
async function pageTitle(item){
  if(item.title)return item.title;
  try{
    const response=await fetch(item.page,{headers:agent,signal:AbortSignal.timeout(15_000)});
    const found=(await response.text()).match(/property="og:title" content="([^"]+)"/);
    if(found)item.title=clean(found[1]).replace(/\s*-\s*Find & Share on GIPHY/i,'').trim();
  }catch{/* untitled items fail the relevance filter */}
  return item.title;
}

async function search(query){
  let choices=[],error;
  for(let attempt=0;attempt<3&&!choices.length;attempt++){
    try{if(key&&!keyCooling)choices=await apiSearch(query);}
    catch(cause){error=cause;await delay(750*(attempt+1));}
    // The public page is a full substitute for the API and is not rate limited per key.
    if(!choices.length){try{choices=await webSearch(query);}catch(cause){error=cause;}}
  }
  if(!choices.length)throw Error(`No GIPHY result for "${query}"${error?`: ${error.message}`:''}`);
  await Promise.all(choices.slice(0,24).map(pageTitle));
  return choices;
}

// ---- relevance -----------------------------------------------------------------
const specific={'2b':['2b','yorha'],a2:['a2'],bayonetta:['bayonetta'],dante:['dante'],jill:['jill'],ada:['ada'],leon:['leon'],tifa:['tifa'],aerith:['aerith'],cloud:['cloud'],panam:['panam'],judy:['judy'],lucy:['lucy'],nami:['nami'],robin:['robin'],boa:['boa','hancock'],naruto:['naruto'],gojo:['gojo'],nanami:['nanami'],kakashi:['kakashi'],tsunade:['tsunade'],yoruichi:['yoruichi'],rangiku:['rangiku'],yor:['yor'],makima:['makima'],frieren:['frieren'],himmel:['himmel'],ranni:['ranni'],ciri:['ciri'],yennefer:['yennefer'],triss:['triss']};
const franchise={'2b':'nier|automata|yorha',a2:'nier|automata|yorha',bayonetta:'bayonetta',dante:'devil may cry|devilmaycry|dmc',jill:'resident evil',ada:'resident evil',leon:'resident evil',tifa:'final fantasy',aerith:'final fantasy',cloud:'final fantasy',panam:'cyberpunk',judy:'cyberpunk',lucy:'cyberpunk|edgerunners',nami:'one piece',robin:'one piece',boa:'one piece',naruto:'naruto',gojo:'jujutsu|jjk',nanami:'jujutsu|jjk',kakashi:'naruto',tsunade:'naruto',yoruichi:'bleach',rangiku:'bleach',yor:'spy|x family|forger',makima:'chainsaw',frieren:'frieren',himmel:'frieren',ranni:'elden',ciri:'witcher',yennefer:'witcher',triss:'witcher'};
// Titles/slugs naming a DIFFERENT cast-adjacent character are wrong for this post.
const otherCharacter={'nanami':'chiaki|danganronpa|despair','yennefer':'triss|ciri','triss':'yennefer|ciri','ciri':'yennefer|triss','cloud':'sephiroth','aerith':'sephiroth','tifa':'sephiroth','jill':'chris|claire','leon':'chris|claire','ada':'chris|claire','naruto':'boruto|himawari|minato|kurama|luffy','gojo':'geto|toji|yuta|yuji|megumi|sukuna','kakashi':'obito|guy|gai','tsunade':'jiraiya|shizune','yoruichi':'soi fon|byakuya|ichigo','rangiku':'gin|toshiro|hitsugaya','yor':'loid|anya','makima':'denji|power|aki|reze','frieren':'fern|stark|uber|heiter','himmel':'fern|stark|heiter','ranni':'melina|radahn|malenia','boa':'luffy|sandersonia|marigold','nami':'luffy|zoro|sanji|robin|usopp','robin':'luffy|zoro|nami|franky|sanji','lucy':'david|rebecca','judy':'v |mitch|panam','panam':'v |mitch|judy','a2':'2b|9s','2b':'a2|9s|luffy'};
const knownShows='yuri on ice|demon slayer|kimetsu|one piece|naruto|cyberpunk|nier|resident evil|final fantasy|jujutsu|jjk|bleach|spy x family|chainsaw man|frieren|elden ring|witcher|devil may cry|bayonetta|danganronpa|overwatch';
const emotionWords=new Set(['sad','angry','happy','crying','laughing','laugh','tired','surprised','smirk','walking','night','drinking','eating','shock','shocked','blush','blushing','drunk','map','moon','netrunner','mad','cry','smile','smiling','wink','dance','dancing','eat','drink','book','reading','sleepy','cat','sword','fight','yell','scream','worried','upset','smug','annoyed','flustered','cook','cooking','fire','flowers','rain','stars','cat']);
const escapeRe=value=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const wordMatch=(list,text)=>list.some(alias=>new RegExp('(^|[^a-z0-9])'+escapeRe(alias.trim())+'([^a-z0-9]|$)','i').test(text));
// og:title reflects uploader tags and can name a different show ("Happy Yuri On
// Ice" for a jjk Nanami GIF): trust the slug alone when that happens.
const haystack=item=>{
  const t=(item.title??'').toLowerCase(),s=(item.slug??'').toLowerCase();
  const slugShows=s.match(new RegExp(knownShows,'gi'))??[],titleShows=t.match(new RegExp(knownShows,'gi'))??[];
  return titleShows.some(x=>!slugShows.includes(x))||!t.trim()?s:t+' '+s;
};
// Tier 1: names this exact character. Tier 2: names the franchise AND an emotion
// word from the query. Anything naming another character is rejected outright.
const relevant=(choices,handle,query)=>{
  const avoid=otherCharacter[handle];
  const pool=avoid?choices.filter(item=>!new RegExp('(^|[^a-z0-9])('+avoid+')([^a-z0-9]|$)','i').test(haystack(item))):choices;
  const tier1=pool.filter(item=>wordMatch(specific[handle]??[],haystack(item)));
  if(tier1.length)return tier1;
  const wanted=String(query).toLowerCase().split(/\s+/).filter(w=>emotionWords.has(w));
  return pool.filter(item=>wordMatch([franchise[handle]??''],haystack(item))&&wanted.some(w=>haystack(item).includes(w)));
};
const rank=(pool,handle,query)=>{
  const nameTokens=(specific[handle]??[]).flatMap(a=>a.split(/\s+/)).filter(t=>t.length>1);
  const wanted=String(query).toLowerCase().split(/\s+/).filter(w=>w.length>2);
  return pool.map((item,index)=>{
    const h=haystack(item),words=h.split(/[^a-z0-9]+/);
    const score=(nameTokens.every(t=>h.includes(t))?30:0)+(words.includes(handle)?12:0)
      +wanted.filter(w=>emotionWords.has(w)&&h.includes(w)).length*6
      +wanted.filter(w=>!emotionWords.has(w)&&!nameTokens.includes(w)&&h.includes(w)).length*3;
    return {item,index,score};
  }).sort((a,b)=>b.score-a.score||a.index-b.index).map(entry=>entry.item);
};

// Curated pins: verified-by-title GIF ids where the automated ranker picked badly.
const pins={
  '2b/glitch':'PNJsHOZX9v6lZRSyt7','2b/orders':'MMG3ZHGZ4Yd5Xbip9R',
  'a2/rust':'zfrYBNnoEWaWlhPbVD',
  'bayonetta/invitation':'n4paIAee3zwEqgerRm',
  'aerith/church':'stTY0gJzXa1vM8W3iR','aerith/flower':'gaTYo5Oql8HikE2LSP',
  'tifa/last-call':'f8Uc67PoxfOrAecEbf','tifa/hands':'p7VF0j02l2zl5fPUYJ',
  'cloud/phone':'Px4i3XAfYriBW','cloud/ride':'XAwFE0aae7lkCMPTbtg',
  'naruto/shadow-clone-rat':'FYTG5OdrlLhVcwAJp1','naruto/hokage-bowl':'11YMFLRM0gWZ1u',
  'nanami/quick-debrief':'W8CnfF3x3s0aaFoA8z','nanami/katsu-sando':'o59XjVXy3dErtsT3Ei',
  'nami/invoice':'Z4DJjoV2e2dWdYLQVT','nami/storm':'RYD2R9W4TqX5q1Bopk',
  'lucy/trace':'3VLajsSQMEMxvQQv8N',
};
const queryOverrides={'2b':'2B Nier Automata',a2:'A2 Nier Automata anime',panam:'Panam Cyberpunk',judy:'Cyberpunk 2077 Judy',lucy:'Cyberpunk Edgerunners',kakashi:'Kakashi Hatake Naruto',yoruichi:'Yoruichi Shihouin Bleach',makima:'Makima Chainsaw Man',himmel:'Himmel Frieren',yor:'Yor Forger Spy Family',ciri:'Ciri Witcher 3',ranni:'Ranni Elden Ring',frieren:'Frieren anime',yennefer:'Yennefer Witcher',triss:'Triss Witcher',rangiku:'Rangiku Matsumoto',tsunade:'Tsunade Naruto'};

const outputPath=new URL('../fixtures/fandom-media.json',import.meta.url);
const output=[];
if(process.argv.includes('--merge')&&existsSync(outputPath))output.push(...JSON.parse(readFileSync(outputPath,'utf8')));
const used=new Set(output.map(item=>item.id));
const refresh=process.argv.includes('--refresh');
const credit='Powered by GIPHY · original character rights remain with their owners',license='GIPHY Terms; unofficial fan media';
const recordFor=(handle,name,post,query,pick)=>({handle,name,post,query,id:pick.id,title:pick.title||'character GIF',page:pick.page,url:pick.url,
  alt:`${name}: ${pick.title||'character GIF'}`,credit,license});
const upsert=record=>{
  const at=output.findIndex(item=>item.handle===record.handle&&item.post===record.post);
  if(at>=0)output[at]=record;else output.push(record);
};
const pinRecord=async(id,page,title)=>({id,page:page||'https://giphy.com/gifs/'+id,url:`https://media.giphy.com/media/${id}/giphy.gif`,title:title||''});

if(process.argv.includes('--posts')){
  const extras=(await Promise.all(['fandom-extra-a.mjs','fandom-extra-b.mjs'].map(async file=>existsSync(new URL('../fixtures/'+file,import.meta.url))
    ?(await import('../fixtures/'+file)).extraPosts:{}))).reduce((all,part)=>({...all,...part}),{});
  const byHandle=new Map(people.map(person=>[person.handle,person]));
  const selected=process.argv.slice(2).filter(value=>!value.startsWith('--'));
  for(const [handle,list] of Object.entries(extras)){
    const person=byHandle.get(handle);
    if(!person)throw Error(`Extra post for unknown handle ${handle}`);
    if(selected.length&&!selected.includes(handle))continue;
    const avatar=output.find(item=>item.handle===handle&&!item.post);
    for(const post of list){
      const key=handle+'/'+post.slug;
      const existing=output.find(item=>item.handle===handle&&item.post===post.slug);
      if(existing&&!refresh){used.add(existing.id);console.log(`${key}: kept ${existing.id} ${existing.title}`);continue;}
      if(pins[key]){const pinned=await pinRecord(pins[key]);const pick={...pinned,title:pinned.title||(await (async()=>{try{const r=await fetch(pinned.page,{headers:agent,signal:AbortSignal.timeout(15_000)});const m=(await r.text()).match(/property="og:title" content="([^"]+)"/);return m?clean(m[1]).replace(/\s*-\s*Find & Share on GIPHY/i,'').trim():'';}catch{return '';}})())};used.add(pick.id);upsert(recordFor(handle,person.name,post.slug,post.gif,pick));console.log(`${key}: ${pick.id} ${pick.title} (pinned)`);continue;}
      let picked=null;
      const tried=[];
      for(const query of [post.gif,queryOverrides[handle],person.mediaQuery,person.name].filter((q,i,all)=>q&&all.indexOf(q)===i)){
        let choices;
        try{choices=await search(query);}catch(error){tried.push(`${query} (${error.message})`);continue;}
        const pool=relevant(choices,handle,query);
        if(!pool.length){tried.push(`${query} (no titled result)`);continue;}
        const ranked=rank(pool,handle,query);
        picked=ranked.find(item=>!used.has(item.id))??ranked[0];
        if(used.has(picked.id))console.log(`  note: ${key} reuses ${picked.id} (only titled result)`);
        used.add(picked.id);
        upsert(recordFor(handle,person.name,post.slug,post.gif,picked));
        console.log(`${key}: ${picked.id} ${picked.title}`);
        break;
      }
      if(!picked){
        if(!avatar)throw Error(`No GIF for ${key}: ${tried.join('; ')}`);
        // Last resort: the character's own verified avatar GIF is always correct.
        used.add(avatar.id);upsert(recordFor(handle,person.name,post.slug,post.gif,avatar));
        console.log(`${key}: ${avatar.id} ${avatar.title} (avatar fallback: ${tried.join('; ')})`);
      }
      await delay(key?400:450);
    }
  }
}else{
  const selected=process.argv.slice(2).filter(value=>!value.startsWith('--'));
  const roster=selected.length?people.filter(person=>selected.includes(person.handle)):people;
  const selectedHandles=new Set(roster.map(person=>person.handle));
  for(let index=output.length-1;index>=0;index--)if(!output[index].post&&selectedHandles.has(output[index].handle))output.splice(index,1);
  for(const person of roster){
    const {handle,name}=person;
    const query=queryOverrides[handle]||person.mediaQuery||name;
    const choices=await search(query);
    const pool=relevant(choices,handle,query);
    if(!pool.length)throw Error(`No GIF titled for ${name} among ${choices.length} results for "${query}"`);
    const ranked=rank(pool,handle,query);
    const pick=ranked.find(item=>!used.has(item.id))??ranked[0];
    used.add(pick.id);
    output.push(recordFor(handle,name,undefined,query,pick));
    console.log(`${handle}: ${pick.id} ${pick.title}`);
    await delay(key?400:450);
  }
}
mkdirSync(new URL('../fixtures/',import.meta.url),{recursive:true});
writeFileSync(outputPath,JSON.stringify(output,null,2)+'\n');
console.log(`Saved ${output.length} GIPHY records to fixtures/fandom-media.json`);
