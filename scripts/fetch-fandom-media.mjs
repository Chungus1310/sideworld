import { existsSync,mkdirSync,readFileSync,writeFileSync } from 'node:fs';
import { people } from '../fixtures/fandom-people.mjs';

const key=process.env.GIPHY_API_KEY;
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const mediaHost=/^https:\/\/media[0-9]?\.giphy\.com\/media\/(?:[^/]+\/)?([A-Za-z0-9]+)\/[^?"']+\.gif(?:\?[^"']*)?$/;
const clean=value=>String(value??'').replaceAll('\\/','/').replaceAll('&amp;','&').replaceAll('\\u0026','&');

async function apiSearch(query){
  const url=new URL('https://api.giphy.com/v1/gifs/search');
  url.searchParams.set('api_key',key);url.searchParams.set('q',query);url.searchParams.set('limit','30');
  url.searchParams.set('rating','pg-13');url.searchParams.set('lang','en');
  url.searchParams.set('fields','id,title,url,images.original,images.downsized_medium,images.fixed_height');
  const response=await fetch(url,{signal:AbortSignal.timeout(20_000)});
  if(!response.ok)throw Error(`GIPHY API ${response.status}`);
  const result=await response.json();
  return (result.data??[]).map(item=>({
    id:item.id,title:clean(item.title),page:clean(item.url||`https://giphy.com/gifs/${item.id}`),
    url:clean(item.images?.downsized_medium?.url||item.images?.fixed_height?.url||item.images?.original?.url),
  })).filter(item=>mediaHost.test(item.url));
}

async function webSearch(query){
  const response=await fetch('https://giphy.com/search/'+encodeURIComponent(query),{
    headers:{'user-agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36'},
    signal:AbortSignal.timeout(25_000),redirect:'follow',
  });
  if(!response.ok)throw Error(`GIPHY search ${response.status}`);
  const html=clean(await response.text());
  const urls=[...new Set([...html.matchAll(/https:\/\/media[0-9]?\.giphy\.com\/media\/[A-Za-z0-9]+\/[^"'<>\\ ]+\.gif(?:\?[^"'<>\\ ]*)?/g)].map(match=>match[0]))];
  return urls.map(url=>{
    const id=url.match(mediaHost)?.[1];if(!id)return null;
    return {id,title:query+' GIF',page:'https://giphy.com/gifs/'+id,url};
  }).filter(Boolean);
}

const output=[];
const outputPath=new URL('../fixtures/fandom-media.json',import.meta.url);
if(process.argv.includes('--merge')&&existsSync(outputPath))output.push(...JSON.parse(readFileSync(outputPath,'utf8')));
const useWeb=process.argv.includes('--web')||!key;
const queryOverrides={'2b':'2B Nier Automata',a2:'A2 Nier Automata anime',panam:'Panam Cyberpunk',judy:'Cyberpunk 2077 Judy',lucy:'Cyberpunk Edgerunners',kakashi:'Kakashi Hatake Naruto',yoruichi:'Yoruichi Shihouin Bleach',makima:'Makima Chainsaw Man',himmel:'Frieren anime',yor:'Yor Forger Spy Family',ciri:'Ciri Witcher 3',ranni:'Ranni Elden Ring'};
const selected=process.argv.slice(2).filter(value=>!value.startsWith('--'));
const roster=selected.length?people.filter(person=>selected.includes(Array.isArray(person)?person[0]:person.handle)):people;
const selectedHandles=new Set(roster.map(person=>person.handle));
for(let index=output.length-1;index>=0;index--)if(selectedHandles.has(output[index].handle))output.splice(index,1);
const used=new Set(output.map(item=>item.id));
for(const person of roster){
  const handle=Array.isArray(person)?person[0]:person.handle;
  const name=Array.isArray(person)?person[1]:person.name;
  const query=queryOverrides[handle]||(Array.isArray(person)?null:person.mediaQuery)||name;
  let choices=[];
  let error;
  for(let attempt=0;attempt<3&&!choices.length;attempt++){
    try{
      choices=useWeb?await webSearch(query):await apiSearch(query);
      if(!choices.length&&!useWeb)choices=await webSearch(query);
    }catch(cause){error=cause;await delay(750*(attempt+1));}
  }
  if(!choices.length)throw Error(`No safe GIPHY result for ${name}: ${error?.message??'empty search'}`);
  const terms=[handle,name.toLowerCase(),...name.toLowerCase().split(/\s+/),...query.toLowerCase().split(/\s+/)]
    .filter(term=>term.length>2&&!['anime','game','with','the','gif','gifs'].includes(term));
  const ranked=choices.map((item,index)=>{
    const title=item.title.toLowerCase();
    const score=(title.includes(name.toLowerCase())?20:0)+(title.split(/[^a-z0-9]+/).includes(handle)?12:0)+terms.reduce((sum,term)=>sum+(title.includes(term)?3:0),0);
    return {item,index,score};
  }).sort((a,b)=>b.score-a.score||a.index-b.index).map(entry=>entry.item);
  const choice=ranked.find(item=>!used.has(item.id))??ranked[0];
  used.add(choice.id);
  output.push({handle,name,query,...choice,alt:`${name}: ${choice.title||'character GIF'}`,credit:'Powered by GIPHY · original character rights remain with their owners',license:'GIPHY Terms; unofficial fan media'});
  console.log(`${handle}: ${choice.id} ${choice.title}`);
  await delay(key?120:450);
}
mkdirSync(new URL('../fixtures/',import.meta.url),{recursive:true});
writeFileSync(new URL('../fixtures/fandom-media.json',import.meta.url),JSON.stringify(output,null,2)+'\n');
console.log(`Saved ${output.length} character GIF records to fixtures/fandom-media.json`);
