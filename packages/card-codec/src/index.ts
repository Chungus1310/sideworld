import { importedAuthority, unsafeControls } from '../../contracts/src/policy.ts';
export type Lore = {keys:string[]; secondary_keys:string[]; content:string; enabled:boolean; insertion_order:number;
  priority:number; selective:boolean; constant:boolean; case_sensitive:boolean; extensions:Record<string,never>};
export type Card = {
  name:string; description:string; personality:string; scenario:string; first_mes:string; mes_example:string;
  creator_notes:string; system_prompt:string; post_history_instructions:string; alternate_greetings:string[];
  tags:string[]; creator:string; character_version:string; extensions:Record<string,never>;
  character_book?: {name?:string; scan_depth:number; token_budget:number; recursive_scanning:false; extensions:Record<string,never>; entries:Lore[]};
};
export type Format = 'manual' | 'v1' | 'v2' | 'v3' | 'janitor-json';
export type CCv2 = {spec:'chara_card_v2';spec_version:'2.0';data:Card};
const caps = {name:40,description:4500,personality:2200,scenario:2200,first_mes:1200,mes_example:2500,creator_notes:500,
  system_prompt:1000,post_history_instructions:1000,creator:100,character_version:32} as const;
export const blankCard = ():Card => ({name:'',description:'',personality:'',scenario:'',first_mes:'',mes_example:'',
  creator_notes:'',system_prompt:'',post_history_instructions:'',alternate_greetings:[],tags:[],creator:'',character_version:'1.0',extensions:{}});
const record = (x:unknown): Record<string,unknown> => x && typeof x==='object' && !Array.isArray(x) ? x as Record<string,unknown> : {};
function validateTree(value:unknown) {
  const queue: [unknown,number][] = [[value,0]];
  let count=0;
  while(queue.length) {
    const [node,depth] = queue.pop()!;
    if(++count>5000 || depth>12) throw Error('Card data is too deeply nested or contains too many fields.');
    if(node && typeof node==='object') for(const [key,child] of Object.entries(node)) {
      if(['__proto__','constructor','prototype'].includes(key)) throw Error('Card contains reserved metadata keys.');
      queue.push([child,depth+1]);
    }
  }
}
export function normalizeCard(raw:unknown, manual=false):{card:Card;format:Format;warnings:string[];mapping:Record<string,string>} {
  validateTree(raw);
  const top=record(raw);
  if(!Object.keys(top).length) throw Error('A character card must be a JSON object.');
  const known=['chara_card_v2','chara_card_v3'];
  if(top.spec!==undefined && !known.includes(String(top.spec))) throw Error('Unsupported character card specification.');
  const janitorKeys=['character_name','definition','initial_message','first_message','example_dialogs','example_dialogue'];
  const format:Format=manual?'manual':top.spec==='chara_card_v3'?'v3':top.spec==='chara_card_v2'?'v2':janitorKeys.some(key=>key in top)?'janitor-json':'v1';
  const inner=top.spec ? record(top.data):top;
  if(!Object.keys(inner).length) throw Error('The card is missing its data fields.');
  const warnings:string[] = [], mapping:Record<string,string>={};
  const aliases:Partial<Record<keyof typeof caps,string[]>>={name:['character_name'],description:['definition'],first_mes:['initial_message','first_message'],mes_example:['example_dialogs','example_dialogue']};
  const text=(val:unknown,limit:number,field:string)=>{
    if(typeof val!=='string') return '';
    if(unsafeControls.test(val)) throw Error('Card text contains invalid characters.');
    const chars=[...val.normalize('NFC').trim()];
    if(chars.length>limit) warnings.push(field+' exceeds the Sideworld limit and was shortened.');
    return chars.slice(0,limit).join('');
  };
  const list=(val:unknown,n:number,max:number,field:string)=>Array.isArray(val)?val.slice(0,n).map(x=>text(x,max,field)).filter(Boolean):[];
  const card=blankCard();
  for(const key of Object.keys(caps) as (keyof typeof caps)[]){
    const keys=[key,...(aliases[key]??[])].filter(k=>typeof inner[k]==='string' && inner[k]!=='');
    if(keys.length>1) warnings.push('Multiple values for '+key+'; used '+keys[0]+'.');
    if(keys[0]) { mapping[key]=keys[0]; card[key]=text(inner[keys[0]],caps[key],key); }
  }
  if(!card.name) warnings.push('Add a character name before saving.');
  if(!card.description && !card.personality) warnings.push('Add a description or personality before saving.');
  card.alternate_greetings=list(inner.alternate_greetings,5,800,'Alternate greeting');
  card.tags=list(inner.tags,8,24,'Tag');
  const oldBook=record(inner.character_book);
  if(Array.isArray(oldBook.entries)) {
    if(oldBook.entries.length>20) warnings.push('Only the first 20 lore entries are supported.');
    card.character_book={name:text(oldBook.name,60,'Lorebook name'),scan_depth:Math.min(8,Math.max(1,Number(oldBook.scan_depth)||4)),
      token_budget:Math.min(700,Math.max(80,Number(oldBook.token_budget)||350)),recursive_scanning:false,extensions:{},
      entries:oldBook.entries.slice(0,20).map((raw,i)=>{const e=record(raw);return {keys:list(e.keys,8,35,'Lore key'),secondary_keys:list(e.secondary_keys,8,35,'Lore key'),
        content:text(e.content,500,'Lore entry'),enabled:e.enabled!==false,selective:e.selective===true,constant:e.constant===true,
        case_sensitive:e.case_sensitive===true, insertion_order:i,priority:Math.min(100,Math.max(0,Number(e.priority)||0)),extensions:{}};}).filter(e=>e.content)};
  }
  for(const field of ['system_prompt','post_history_instructions'] as const) if(card[field]) {
    warnings.push(field+' is excluded from runtime and export.'); card[field]='';
  }
  if(format==='v3') warnings.push('CCv3 assets and format-specific fields are excluded from CCv2 exports.');
  if(Object.keys(record(inner.extensions)).length || Object.keys(inner).some(k=>!(k in card) && !janitorKeys.includes(k))) warnings.push('Unsupported fields and extensions were skipped.');
  return {card,format,warnings:[...new Set(warnings)],mapping};
}
export const toCCv2=(data:Card):CCv2=>({spec:'chara_card_v2',spec_version:'2.0',data});
export function loreFor(card:Card, context:string) {
  const book=card.character_book;
  if(!book) return [];
  let remaining=Math.min(2000,book.token_budget*4);
  return book.entries.filter(e=>{const haystack=e.case_sensitive?context:context.toLowerCase();
    const has=(k:string)=>haystack.includes(e.case_sensitive?k:k.toLowerCase());
    return e.enabled&&!importedAuthority.test(e.content)&&(e.constant||(e.keys.some(has)&&(!e.selective||e.secondary_keys.some(has))));
  }).sort((a,b)=>b.priority-a.priority||a.insertion_order-b.insertion_order).flatMap(e=>{
    if(e.content.length>remaining) return []; remaining-=e.content.length;return [e.content];
  });
}
export const voiceExcerpt=(text:string,name:string,counterpart?:string) => text.split(/\n/).filter(line=>!importedAuthority.test(line)).join('\n')
  .replace(/\{\{char\}\}/gi,()=>name).replace(/\{\{user\}\}/gi,()=>counterpart??'the addressee').slice(0,2000);
export function janitorFields(c:Card) {
  return [['Name',c.name],['Personality / definition',[c.description,c.personality].filter(Boolean).join('\n\n')],['Scenario',c.scenario],
    ['Initial message',c.first_mes],['Example dialogues',c.mes_example],['Creator notes',c.creator_notes]] as const;
}
const magic=[137,80,78,71,13,10,26,10];
const encoder=new TextEncoder(), decoder=new TextDecoder('utf-8',{fatal:true});
const crcTable=Array.from({length:256},(_,i)=>{let x=i;for(let j=0;j<8;j++) x=(x>>>1)^((x&1)?0xedb88320:0);return x;});
export function crc32(bytes:Uint8Array) {
  let x=0xffffffff;for(const b of bytes)x=(x>>>8)^crcTable[(x^b)&255];return (x^0xffffffff)>>>0;
}
function parsePNG(bytes:Uint8Array) {
  if(bytes.length>5*1024*1024||!magic.every((v,i)=>bytes[i]===v)) throw Error('Expected a valid PNG smaller than 5 MiB.');
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  let end=0, seenData=false, offset=8;
  const fields=new Map<string,string>();
  for(let n=0;offset+12<=bytes.length&&n<1500;n++) {
    const len=view.getUint32(offset), last=offset+8+len;
    if(last+4>bytes.length) throw Error('PNG contains a truncated chunk.');
    const type=String.fromCharCode(...bytes.subarray(offset+4,offset+8));
    const part=bytes.subarray(offset+8,last);
    if(crc32(bytes.subarray(offset+4,last))!==view.getUint32(last)) throw Error('PNG metadata checksum is invalid.');
    if(n===0 && (type!=='IHDR'||len!==13||!view.getUint32(offset+8)||!view.getUint32(offset+12)||view.getUint32(offset+8)>8192||view.getUint32(offset+12)>8192)) throw Error('PNG has an invalid header.');
    if(n>0&&type==='IHDR') throw Error('PNG has duplicate image headers.');
    if(type==='IDAT') seenData=true;
    if(type==='tEXt') {
      const sep=part.indexOf(0);
      const key=sep>=0&&sep<=12?String.fromCharCode(...part.subarray(0,sep)):'';
      if(key==='chara'||key==='ccv3') {
        if(fields.has(key)||len>350_000) throw Error('PNG contains duplicate or oversized card metadata.');
        fields.set(key,decoder.decode(part.subarray(sep+1)));
      }
    }
    if(type==='IEND') { if(len||last+4!==bytes.length||!seenData) throw Error('PNG has an invalid end marker.');end=offset;break; }
    offset=last+4;
  }
  if(!end) throw Error('PNG is missing its end marker.');
  return {end,fields};
}
export function decodeCardFile(name:string,bytes:Uint8Array) {
  if(/\.charx$/i.test(name)) throw Error('Convert CHARX to CCv3 JSON or use the manual editor.');
  if(magic.every((x,i)=>bytes[i]===x)) {
    const {fields}=parsePNG(bytes);
    const encoded=fields.get('ccv3')??fields.get('chara');
    if(!encoded) throw Error('PNG has no character card metadata. Try a CCv2 or CCv3 JSON export.');
    if(!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) throw Error('Card metadata is not valid Base64.');
    const result=normalizeCard(JSON.parse(decoder.decode(Uint8Array.from(atob(encoded),c=>c.charCodeAt(0)))));
    if(fields.size===2) result.warnings.unshift('Both card versions were found. The CCv3 metadata was used.');
    return result;
  }
  if(bytes.length>262144) throw Error('JSON cards are limited to 256 KiB.');
  return normalizeCard(JSON.parse(decoder.decode(bytes)));
}
export function encodeCardPng(image:Uint8Array,card:Card) {
  const {end,fields}=parsePNG(image);
  if(fields.size) throw Error('Use a clean avatar for card export.');
  const {name,description,personality,scenario,first_mes,mes_example}=card;
  // Older card readers read Tavern fields at PNG top level.
  const data=encoder.encode(JSON.stringify({...toCCv2(card),name,description,personality,scenario,first_mes,mes_example}));
  let binary='';for(let i=0;i<data.length;i+=8192) binary+=String.fromCharCode(...data.subarray(i,i+8192));
  const text=encoder.encode('chara\0'+btoa(binary));
  const chunk=new Uint8Array(text.length+12), v=new DataView(chunk.buffer);
  v.setUint32(0,text.length);chunk.set(encoder.encode('tEXt'),4);chunk.set(text,8);
  v.setUint32(chunk.length-4,crc32(chunk.subarray(4,-4)));
  const result=new Uint8Array(image.length+chunk.length);
  result.set(image.subarray(0,end));result.set(chunk,end);result.set(image.subarray(end),end+chunk.length);return result;
}

