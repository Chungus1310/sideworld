import { Hono } from 'hono';
import { remoteAvatarUrl } from '../../../packages/contracts/src/index.ts';
import { blockPair,cte,ctx,postWhere } from './access.ts';
import { all,body,bounded,content,fail,id,isFixture,jsonify,member,one,rate,run,sql,viewer,type Binding,type C,type Env } from './base.ts';

export const mediaRoutes=new Hono<Binding>();
export const webMediaReady=(env:Env)=>env.WEB_MEDIA_ENABLED==='true'||(env.WEB_MEDIA_ENABLED===undefined&&isFixture(env));
export const imageGenerationReady=(env:Env)=>env.IMAGE_GEN_ENABLED==='true'&&
  (env.DEPLOYMENT_MODE==='guarded_demo'?!!env.UNOROUTER_API_KEY&&env.PROVIDER_TERMS_REVIEWED==='true':!!env.IMAGE_AI);
export function commonsAssetUrl(value:unknown){
  const href=remoteAvatarUrl(value);
  if(!href)return null;
  const url=new URL(href);
  if(!['upload.wikimedia.org','thumb.wikimedia.org'].includes(url.hostname)||!url.pathname.startsWith('/wikipedia/commons/'))return null;
  url.search='';
  url.hash='';
  return url.href;
}
export function giphyAssetUrl(value:unknown){
  const href=remoteAvatarUrl(value);
  if(!href)return null;
  const url=new URL(href);
  if(url.protocol!=='https:'||!/^(?:media\d*\.giphy\.com|i\.giphy\.com)$/.test(url.hostname))return null;
  if(!/\.gif(?:$|[?#])/.test(url.pathname))return null;
  url.search='';
  url.hash='';
  return url.href;
}
export const mediaProjection=(id:string)=>`(SELECT json_object('id',m.id,'alt',m.alt,'credit',m.credit,'license',m.license,'sourceUrl',m.source_url)
  FROM media m WHERE m.id=${id} AND m.status='approved')`;

export async function checkAttachment(c:C,value:unknown,uid:string){
  if(value==null)return null;
  if(typeof value!=='string'||!await one(c.env.DB,`SELECT id FROM media WHERE id=? AND status='approved'
    AND (origin IN ('gallery','giphy') OR (owner=? AND origin IN ('generated','link')))`,String(value),uid))
    return fail(422,'attachment','Choose an available image.');
  return value;
}

mediaRoutes.get('/',async c=>jsonify(c,await all(c.env.DB,"SELECT id,alt,credit,license FROM media WHERE origin='seed' AND status='approved' ORDER BY id LIMIT 40")));
mediaRoutes.get('/gallery',async c=>jsonify(c,await all(c.env.DB,`SELECT id,alt,credit,license FROM media
  WHERE origin IN ('gallery','giphy') AND status='approved' ORDER BY created_at DESC,id LIMIT 48`)));

// Live GIPHY search for the composer: signed-in users only (the platform key
// stays server-side), pg-13 and below, rate-limited per user per day.
mediaRoutes.get('/giphy/search',async c=>{
  const {user}=member(c);
  if(!webMediaReady(c.env))return fail(503,'media_unavailable','GIF search is unavailable.');
  const key=c.env.GIPHY_API_KEY;
  if(!key)return fail(503,'media_unavailable','GIF search is unavailable.');
  const query=String(c.req.query('q')??'').trim();
  if(query.length<2||query.length>80)return fail(422,'search','Type at least 2 characters to search.');
  await rate(c.env.DB,'media-giphy-search:'+user.id,30,86_400_000);
  const params=new URLSearchParams({api_key:key,q:query,limit:'12',rating:'pg-13',lang:'en'});
  const response=await fetch('https://api.giphy.com/v1/gifs/search?'+params,{redirect:'error',signal:AbortSignal.timeout(8000),
    headers:{Accept:'application/json','User-Agent':'Sideworld/0.1'}});
  if(!response.ok)return fail(502,'media_unavailable','GIF search is unavailable. Try again shortly.');
  const data=JSON.parse(await bounded(response,256_000)) as {data?:{type?:unknown;id?:unknown;title?:unknown;rating?:unknown;is_sticker?:unknown;url?:unknown;images?:{fixed_height?:{url?:unknown};downsized_medium?:{url?:unknown};original?:{url?:unknown}}}[]};
  const results=((Array.isArray(data.data)?data.data:[])).flatMap(item=>{
    if(item?.type!=='gif'||item?.is_sticker)return [];
    if(typeof item.rating==='string'&&!['g','pg','pg-13'].includes(item.rating.toLowerCase()))return [];
    const gifId=String(item.id??'').replace(/[^A-Za-z0-9_-]/g,'').slice(0,60);
    const path=giphyAssetUrl(item.images?.downsized_medium?.url??item.images?.fixed_height?.url??item.images?.original?.url);
    const page=remoteAvatarUrl(item.url);
    const preview=remoteAvatarUrl(item.images?.downsized_medium?.url??item.images?.fixed_height?.url);
    if(!gifId||!path||!page||new URL(page).hostname.replace(/^www\./,'')!=='giphy.com'||!preview)return [];
    const title=typeof item.title==='string'&&item.title.trim()?item.title.trim().slice(0,120):'GIPHY GIF';
    return [{gifId,title,preview,page}];
  }).slice(0,12);
  return jsonify(c,results);
});

// Import a GIPHY GIF the user picked: re-validated by id (rating enforced),
// stored once as a shared attributed row the composer can attach.
mediaRoutes.post('/giphy',async c=>{
  const {user}=member(c),data=await body(c);
  if(!webMediaReady(c.env))return fail(503,'media_unavailable','GIF attachments are unavailable.');
  const key=c.env.GIPHY_API_KEY;
  if(!key)return fail(503,'media_unavailable','GIF attachments are unavailable.');
  const gifId=String((data as Record<string,unknown>).gifId??'').replace(/[^A-Za-z0-9_-]/g,'').slice(0,60);
  if(!gifId)return fail(422,'gif','Pick a GIF first.');
  await rate(c.env.DB,'media-giphy-import:'+user.id,20,86_400_000);
  const response=await fetch('https://api.giphy.com/v1/gifs/'+encodeURIComponent(gifId)+'?api_key='+encodeURIComponent(key),
    {redirect:'error',signal:AbortSignal.timeout(8000),headers:{Accept:'application/json','User-Agent':'Sideworld/0.1'}});
  if(!response.ok)return fail(502,'media_unavailable','That GIF could not be verified. Try another.');
  const item=(JSON.parse(await bounded(response,96_000)) as {data?:{type?:unknown;id?:unknown;title?:unknown;rating?:unknown;url?:unknown;images?:{original?:{url?:unknown};fixed_height?:{url?:unknown}}}}).data;
  if(!item||item.type!=='gif')return fail(422,'gif','That GIF is unavailable.');
  if(typeof item.rating==='string'&&!['g','pg','pg-13'].includes(item.rating.toLowerCase()))return fail(422,'gif_rating','That GIF is rated too mature.');
  const path=giphyAssetUrl(item.images?.original?.url??item.images?.fixed_height?.url);
  const page=remoteAvatarUrl(item.url);
  if(!path||!page||new URL(page).hostname.replace(/^www\./,'')!=='giphy.com')return fail(422,'gif','That GIF is unavailable.');
  const title=typeof item.title==='string'&&item.title.trim()?item.title.trim().slice(0,120):'GIPHY GIF';
  const asset='giphy-'+gifId;
  await one(c.env.DB,`INSERT OR IGNORE INTO media(id,owner,path,origin,status,alt,credit,license,source_url,created_at)
    VALUES(?,?,?,?,?,?,?,?,?,?)`,asset,user.id,path,'giphy','approved',title,'Powered by GIPHY','GIPHY Terms',page,Date.now());
  const attachment=await one(c.env.DB,"SELECT id,alt,credit,license FROM media WHERE id=? AND status='approved'",asset);
  if(!attachment)return fail(422,'gif','That GIF is unavailable.');
  return c.json({data:attachment},201);
});

mediaRoutes.get('/:id',async c=>{
  const mediaId=c.req.param('id'),db=c.env.DB;
  const item=await one(db,"SELECT path,origin,owner FROM media WHERE id=? AND status='approved'",mediaId);
  if(!item)return fail(404,'not_found','This image is unavailable.');
  if(item.origin==='seed'&&/^\/(?:avatars|scenes)\/[a-z0-9_-]+\.(?:png|jpg|webp|gif|svg)$/.test(item.path))
    return c.redirect(item.path);
  if(!['generated','link','commons','giphy'].includes(item.origin))return fail(404,'not_found','This image is unavailable.');
  // Public profile pictures are visible to everyone by design: every public
  // post renders its author's avatar, so gating the file behind attachment
  // visibility just 404s the whole cast gallery.
  const isAvatar=await one(db,'SELECT 1 FROM actors WHERE avatar=?',mediaId);
  if(!isAvatar&&item.owner!==viewer(c)?.id){
    const visible=await one(db,cte+`SELECT 1 FROM posts p JOIN actors a ON a.id=p.author CROSS JOIN v
      WHERE p.media_id=? AND p.status='approved' AND ${postWhere(true)}
      UNION ALL SELECT 1 FROM messages m JOIN conversations x ON x.id=m.conversation_id
      JOIN conversation_members cm ON cm.conversation_id=x.id
      JOIN actors self ON self.id=cm.actor_id
      JOIN actors peer ON peer.id=CASE WHEN x.first_actor=self.id THEN x.second_actor ELSE x.first_actor END
      WHERE m.media_id=? AND m.status='approved' AND x.state='accepted' AND cm.actor_id=?
      AND self.status='active' AND peer.status IN ('active','paused') AND ${blockPair('self','peer')} LIMIT 1`,
      ...ctx(c),mediaId,mediaId,viewer(c)?.actor?.id??null);
    if(!visible)return fail(404,'not_found','This image is unavailable.');
  }
  if(item.origin==='link'||item.origin==='commons'||item.origin==='giphy'){
    const url=item.origin==='commons'?commonsAssetUrl(item.path):item.origin==='giphy'?giphyAssetUrl(item.path):remoteAvatarUrl(item.path);
    return url?c.redirect(url):fail(404,'not_found','This image is unavailable.');
  }
  const blob=await one<{bytes:ArrayBuffer|ArrayLike<number>;mime:string}>(db,'SELECT bytes,mime FROM media_blobs WHERE media_id=?',mediaId);
  if(!blob)return fail(404,'not_found','This image is unavailable.');
  const bytes=blob.bytes instanceof ArrayBuffer?blob.bytes:Uint8Array.from(blob.bytes).buffer;
  c.header('Content-Type',blob.mime);
  return c.body(bytes);
});

mediaRoutes.post('/link',async c=>{
  const {user}=member(c),data=await body(c),url=remoteAvatarUrl(data.url);
  if(!webMediaReady(c.env))return fail(503,'media_unavailable','Image links are unavailable.');
  if(!url)return fail(422,'image_url','Use a direct HTTPS image or GIF link.');
  const alt=content(data.alt,160,'Image description');
  await rate(c.env.DB,'media-link:'+user.id,20,86_400_000);
  const attachment={id:id(),alt,credit:new URL(url).hostname,license:'Linked image'};
  await run(c.env.DB,`INSERT INTO media(id,owner,path,origin,status,alt,credit,license,created_at)
    VALUES(?,?,?,'link','approved',?,?,?,?)`,attachment.id,user.id,url,alt,attachment.credit,attachment.license,Date.now());
  return c.json({data:attachment},201);
});
