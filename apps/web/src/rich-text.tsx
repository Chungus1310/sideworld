import { useMemo,type ReactNode } from 'react';
import { Link } from 'react-router';
import { ArrowUpRight } from 'lucide-react';
import { marked,type Token,type Tokens } from 'marked';
import DOMPurify from 'dompurify';

// Model output is untrusted prose, never executable UI. Raw HTML, images and
// arbitrary Markdown links are deliberately excluded; only social links and
// explicitly approved web URLs are interactive.
marked.use({gfm:true,breaks:true,renderer:{
  html(){return '';},
  image({title,text}){return title?`${text} — ${title}`:text;},
  link({title,text}){return title?`${text} (${title})`:text;},
}});
function inline(tokens:Token[]|undefined,key:string):ReactNode{
  return (tokens??[]).map((token,i)=>{
    const k=key+'-'+i;
    switch(token.type){
      case 'text':return <span key={k}>{social(token.text)}</span>;
      case 'strong':return <strong key={k}>{inline(token.tokens,k)}</strong>;
      case 'em':return <em key={k} className="rp-action">{inline(token.tokens,k)}</em>;
      case 'del':return <del key={k}>{inline(token.tokens,k)}</del>;
      case 'codespan':return <code key={k}>{token.text}</code>;
      case 'br':return <br key={k}/>;
      case 'escape':return token.text;
      default:return 'tokens' in token?inline(token.tokens as Token[],k):'text' in token?String(token.text):null;
    }
  });
}
function social(text:string):ReactNode{
  return text.split(/(https?:\/\/[^\s<>]+|@[a-z0-9_]{3,24}\b|#[a-z0-9_]{1,30}\b)/gi).map((part,i)=>{
    if(part[0]==='@')return <Link key={i} to={'/u/'+part.slice(1).toLowerCase()}>{part}</Link>;
    if(part[0]==='#')return <Link key={i} to={'/explore?q='+encodeURIComponent(part)+'&kind=tags'}>{part}</Link>;
    if(/^https?:\/\//i.test(part)){
      try{const url=new URL(part.replace(/[),.!?;:]+$/,''));if(!url.username&&!url.password&&['https:','http:'].includes(url.protocol))
        return <a key={i} className="message-link" href={url.href} target="_blank" rel="nofollow noopener noreferrer ugc">{url.href}<ArrowUpRight size={12}/></a>;}catch{return part;}
    }
    return part;
  });
}
function block(token:Token,key:string):ReactNode{
  switch(token.type){
    case 'paragraph':return <p key={key}>{inline(token.tokens,key)}</p>;
    case 'heading':{const Tag=`h${Math.min(6,token.depth+1)}` as 'h2'|'h3'|'h4'|'h5'|'h6';return <Tag key={key}>{inline(token.tokens,key)}</Tag>;}
    case 'list':{const Tag=token.ordered?'ol':'ul';return <Tag key={key} start={token.ordered?Number(token.start)||1:undefined}>{token.items.map((item:Tokens.ListItem,i:number)=><li key={key+'-'+i}>{inline(item.tokens??[],key+'-'+i)}</li>)}</Tag>;}
    case 'blockquote':return <blockquote key={key}>{(token.tokens??[]).map((t:Token,i)=>block(t,key+'-'+i))}</blockquote>;
    case 'code':return <pre key={key}><code>{token.text}</code></pre>;
    case 'hr':return <hr key={key}/>;
    case 'space':return null;
    default:return 'tokens' in token?<div key={key}>{inline(token.tokens as Token[],key)}</div>:null;
  }
}
export function RichText({body}:{body:string}){
  return useMemo(()=>{
    const tokens=marked.lexer(body,{gfm:true,breaks:true});
    // Run the sanitizer over every literal text node too. The renderer never
    // injects raw HTML; DOMPurify provides a second defence for token payloads.
    const clean=(text:string)=>DOMPurify.sanitize(text,{ALLOWED_TAGS:[],ALLOWED_ATTR:[]});
    const scrub=(list:Token[])=>{for(const token of list){if('text' in token&&typeof token.text==='string')token.text=clean(token.text);if('tokens' in token)scrub(token.tokens as Token[]);if('items' in token)for(const item of token.items as Tokens.ListItem[])scrub(item.tokens);}};
    scrub(tokens);
    return <div className="post-body rich-text">{tokens.map((t,i)=>block(t,String(i)))}</div>;
  },[body]);
}
