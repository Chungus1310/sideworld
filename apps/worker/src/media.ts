import { Hono } from 'hono';
import { remoteAvatarUrl } from '../../../packages/contracts/src/index.ts';
import { blockPair,cte,ctx,postWhere } from './access.ts';
import { all,body,content,fail,id,isFixture,jsonify,member,one,rate,run,sql,viewer,type Binding,type C,type Env } from './base.ts';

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

mediaRoutes.get('/:id',async c=>{
  const mediaId=c.req.param('id'),db=c.env.DB;
  const item=await one(db,"SELECT path,origin,owner FROM media WHERE id=? AND status='approved'",mediaId);
  if(!item)return fail(404,'not_found','This image is unavailable.');
  if(item.origin==='seed'&&/^\/(?:avatars|scenes)\/[a-z0-9_-]+\.(?:png|jpg|webp|gif|svg)$/.test(item.path))
    return c.redirect(item.path);
  if(!['generated','link','commons','giphy'].includes(item.origin))return fail(404,'not_found','This image is unavailable.');
  if(item.owner!==viewer(c)?.id){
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
