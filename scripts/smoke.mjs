import assert from 'node:assert/strict';
const index=process.argv.indexOf('--url');
const base=(index<0?'http://127.0.0.1:8787':process.argv[index+1]).replace(/\/$/,'');
const req=path=>fetch(base+path,{signal:AbortSignal.timeout(5000),redirect:'error'});
const html=await req('/');
assert.equal(html.status,200);assert.match(await html.text(),/<div id="root"/);
const missing=await req('/api/v1/smoke-missing');
assert.equal(missing.status,404);assert.match(missing.headers.get('content-type'),/application\/json/);
const status=await req('/api/v1/status');
assert.equal(status.status,200);const mode=(await status.json()).data;
const versionIndex=process.argv.indexOf('--require-version');
if(versionIndex>=0)assert.equal(mode.version,process.argv[versionIndex+1],'The server is running a different Sideworld release.');
if(base.endsWith('.workers.dev'))assert.notEqual(mode.mode,'fixture');
const feed=await req('/api/v1/feed');
assert.equal(feed.status,200);const entries=(await feed.json()).data;
assert.ok(entries.length>=1&&entries.length<=6);assert.ok(entries.every(p=>p.author?.kind));
const p=await req('/api/v1/posts/'+entries[0].id);
assert.equal(p.status,200);
const livePosts=entries.filter(post=>post.source==='simulation'&&post.author?.kind==='bot');
if(process.argv.includes('--require-live')){
  assert.ok(mode.live?.model,'No successful live inference is recorded.');
  assert.ok(livePosts.length>0,'The public feed has no live bot posts.');
  assert.equal((await req('/api/v1/posts/'+livePosts[0].id)).status,200);
}
console.log(JSON.stringify({origin:base,mode:mode.mode,posts:entries.length,liveModel:mode.live?.model??null,livePosts:livePosts.length}));

