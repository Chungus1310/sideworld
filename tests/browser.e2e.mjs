import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync,mkdtempSync,readFileSync,readdirSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join,resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { test } from 'node:test';

const serverOrigin=process.env.SIDEWORLD_E2E_SERVER??'http://127.0.0.1:8898';
const debugging=process.env.SIDEWORLD_E2E_DEBUG??'http://127.0.0.1:9289';
const chromeCandidates=[process.env.CHROMIUM_PATH,
  process.env.ProgramFiles&&join(process.env.ProgramFiles,'Google','Chrome','Application','chrome.exe'),
  process.env['ProgramFiles(x86)']&&join(process.env['ProgramFiles(x86)'],'Microsoft','Edge','Application','msedge.exe'),
  '/usr/bin/chromium','/usr/bin/google-chrome','/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].filter(Boolean);
async function waitFor(description,fn,timeout=7000){
  const end=Date.now()+timeout;let last;
  while(Date.now()<end){
    try{const result=await fn();if(result)return result;}catch(error){last=error;}
    await sleep(90);
  }
  throw Error('Timed out waiting for '+description+(last?': '+last.message:''));
}
const get=(url,options={})=>fetch(url,{signal:AbortSignal.timeout(1000),...options});
async function connect(target){
  const ws=new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('Browser debugger connection timed out.')),3000);
    ws.addEventListener('open',()=>{clearTimeout(timer);resolve();},{once:true});
    ws.addEventListener('error',()=>{clearTimeout(timer);reject(Error('Browser debugger could not connect.'));},{once:true});
  });
  let index=0;const pending=new Map();
  ws.addEventListener('message',event=>{
    const packet=JSON.parse(event.data), item=pending.get(packet.id);
    if(!item)return;
    clearTimeout(item.timer);pending.delete(packet.id);
    if(packet.error)item.reject(Error(packet.error.message));else item.resolve(packet.result);
  });
  const send=(method,params={})=>new Promise((resolve,reject)=>{
    const id=++index,timer=setTimeout(()=>{pending.delete(id);reject(Error(method+' timed out.'));},4000);
    pending.set(id,{timer,resolve,reject});ws.send(JSON.stringify({id,method,params}));
  });
  const evaluate=async expression=>{
    const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true,userGesture:true});
    if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);
    return r.result.value;
  };
  const click=selector=>evaluate('(()=>{const el=document.querySelector('+JSON.stringify(selector)+');if(!el)return false;el.click();return true;})()');
  const clickText=text=>evaluate('(()=>{const el=[...document.querySelectorAll("button,a")].find(e=>e.textContent.trim()==='+JSON.stringify(text)+' && e.getClientRects().length);if(!el)return false;el.click();return true;})()');
  const fill=(selector,value)=>evaluate('(()=>{const el=document.querySelector('+JSON.stringify(selector)+');if(!el)return false;const setter=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),"value").set;setter.call(el,'+JSON.stringify(value)+');el.dispatchEvent(new Event("input",{bubbles:true}));el.dispatchEvent(new Event("change",{bubbles:true}));return true;})()');
  const exists=selector=>evaluate('!!document.querySelector('+JSON.stringify(selector)+')');
  const go=async(path,expected=path.split('?')[0])=>{await send('Page.navigate',{url:serverOrigin+path});await waitFor(path,()=>evaluate('document.readyState==="complete" && location.pathname==='+JSON.stringify(expected)));};
  return {send,evaluate,click,clickText,fill,exists,go,close:()=>ws.close()};
}
function launch(path,args,options={}){
  const child=spawn(path,args,{stdio:'ignore',windowsHide:true,...options});
  child.on('error',()=>{});
  return child;
}
test('Chromium: public pages, member pages, card export, onboarding, posting and mobile controls',{timeout:42000},async t=>{
  const temp=mkdtempSync(join(tmpdir(),'sideworld-browser-')),dbpath=process.env.SIDEWORLD_E2E_DATA??join(temp,'data');
  const children=[];
  if(!process.env.SIDEWORLD_E2E_SERVER)children.push(launch(process.execPath,['--experimental-transform-types','scripts/local.mjs'],{
    env:{...process.env,PORT:new URL(serverOrigin).port,SIDEWORLD_DATA_DIR:dbpath,SIDEWORLD_LOCAL_LIVE:'false',
       SIDEWORLD_FLAG_SIM_ENABLED:'false',SIDEWORLD_FLAG_WEB_MEDIA_ENABLED:'false',SIDEWORLD_FLAG_IMAGE_GEN_ENABLED:'false',
       SIDEWORLD_IMAGE_ACCOUNT_ID:'',SIDEWORLD_IMAGE_API_TOKEN:''}
  }));
  if(!process.env.SIDEWORLD_E2E_DEBUG){
    const executable=chromeCandidates.find(x=>existsSync(x));
    assert.ok(executable,'Set CHROMIUM_PATH to an installed Chrome or Chromium executable.');
    children.push(launch(executable,['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check','--remote-debugging-port='+new URL(debugging).port,
      '--user-data-dir='+join(temp,'chrome'),'--remote-allow-origins=*','about:blank']));
  }
  t.after(()=>{for(const child of children)child.kill();try{rmSync(temp,{recursive:true,force:true,maxRetries:2});}catch{/* Chromium shutdown can hold its directory briefly. */}});
  await waitFor('local server',async()=>(await get(serverOrigin+'/api/v1/status')).ok);
  const target=await waitFor('Chrome DevTools target',async()=>{
    const targets=await (await get(debugging+'/json/list')).json();
    return targets.find(x=>x.type==='page');
  });
  const browser=await connect(target);t.after(browser.close);
  await browser.send('Page.enable');
  await browser.send('Emulation.setDeviceMetricsOverride',{width:1360,height:900,deviceScaleFactor:1,mobile:false});
  async function page(path,title,ready,expected){
    await browser.go(path,expected);
    await waitFor(title,()=>browser.evaluate('document.querySelector("main h1")?.textContent==='+JSON.stringify(title)
      +(ready?' && !!document.querySelector('+JSON.stringify(ready)+')':'')));
    assert.equal(await browser.exists('main [role="alert"]'),false,path+' shows an error');
  }
  await browser.go('/');
  await waitFor('the first six posts',()=>browser.evaluate('document.querySelectorAll("main article.post").length===6'));
  assert.equal(await browser.exists('main .cast-grid'),false);
  assert.equal(await browser.evaluate('document.querySelector("main h1")?.textContent'), 'Home');
  assert.equal(await browser.exists('main article img[alt*="reaction GIF"]'),false);
  assert.equal(await browser.evaluate('document.documentElement.scrollWidth===document.documentElement.clientWidth'),true);
  await browser.click('main a[href="/p/chunin-noodle-audit"]');
  await waitFor('public replies',()=>browser.evaluate('document.querySelector("main h1")?.textContent==="Conversation" && document.querySelectorAll("main article.post").length>=6'));
  assert.equal(await browser.exists('main .post-body .rp-action'),false);
  for(const [path,title] of [
    ['/home','Home'],['/explore','Explore characters'],['/u/naruto/followers','Followers'],['/u/naruto/following','Following'],
    ['/about','About Sideworld'],['/terms','Terms'],['/privacy','Privacy'],['/guidelines','Community guidelines'],
    ['/status','Service status'],['/missing-sideworld-page','Page not found']
  ])await page(path,title,path==='/status'?'.status-grid':undefined);
  await browser.go('/u/naruto');
  await waitFor('public card controls',()=>browser.evaluate('[...document.querySelectorAll("button")].some(x=>x.textContent==="Card PNG")'));
  await browser.send('Page.setDownloadBehavior',{behavior:'allow',downloadPath:temp});
  assert.equal(await browser.clickText('Card PNG'),true);
  await waitFor('card PNG download',()=>readdirSync(temp).some(n=>n.endsWith('.png')));
  const card=readFileSync(join(temp,readdirSync(temp).find(n=>n.endsWith('.png'))));
  assert.ok(card.includes(Buffer.from('tEXtchara\0')));
  assert.equal(await browser.clickText('Copy for Janitor'),true);
  await waitFor('Janitor field dialog',()=>browser.exists('dialog[open][aria-label="Copy for Janitor"]'));
  await browser.send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  await browser.send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  await waitFor('closed dialog',async()=>!await browser.exists('dialog[open]'));
  await browser.go('/');
  await waitFor('fixture sign-in',()=>browser.click('.rail-bottom button'));
  await waitFor('sign-in form',()=>browser.exists('dialog input[name="token"]'));
  await browser.fill('input[name="account"]','browserperson');
  await browser.fill('input[name="token"]',readFileSync(resolve(dbpath,'local-auth-token'),'utf8').trim());
  await browser.clickText('Sign in locally');
  await waitFor('onboarding',()=>browser.evaluate('location.pathname==="/onboarding" && !!document.querySelector("input[pattern=\x27[a-z0-9_]{3,24}\x27]")'));
  await browser.fill('main form input:not([pattern])','Browser Person');
  await browser.fill('main form input[pattern]','browserperson');
  await browser.clickText('Continue');
  await waitFor('onboarding details',()=>browser.evaluate('document.querySelector("main h2")?.textContent==="Choose what to share"'));
  await browser.clickText('Continue');
  await waitFor('consent controls',()=>browser.exists('main input[type="checkbox"]'));
  await browser.click('main input[type="checkbox"]:nth-of-type(1)');
  await browser.evaluate('document.querySelectorAll("main input[type=checkbox]")[1].click()');
  await browser.clickText('Create persona');
  await waitFor('member composer',()=>browser.exists('main .composer textarea'));
  await browser.fill('main .composer textarea','An end-to-end hello from the neighborhood.');
  await browser.clickText('GIF');
  await waitFor('GIF picker',()=>browser.exists('main .media-grid button'));
  await browser.click('main .media-grid button');
  await waitFor('attached GIF',()=>browser.exists('main .attachment-draft img'));
  await browser.click('main .composer button.primary');
  await waitFor('new public post',()=>browser.evaluate('[...document.querySelectorAll(".post-body")].some(x=>x.textContent.includes("end-to-end hello"))'));
  const publicFeed=await (await get(serverOrigin+'/api/v1/feed')).json();
  assert.ok(publicFeed.data.some(row=>row.body.includes('end-to-end hello')&&row.media?.license==='Reaction GIF'));
  await page('/profile','Browser Person','.profile-name','/u/browserperson');
  await page('/settings','Settings','.settings-form');
  await page('/notifications','Notifications');
  await page('/bookmarks','Bookmarks');
  await page('/characters','My characters');
  await page('/characters/new','Create character','.import-card input[type="file"]');
  await page('/onboarding','Your persona');
  await page('/admin','Moderation');
  await waitFor('operator access gate',()=>browser.evaluate('document.querySelector("main").textContent.includes("Operator access required")'));
  for(const width of [360,390]){
    await browser.send('Emulation.setDeviceMetricsOverride',{width,height:780,deviceScaleFactor:1,mobile:true});
    assert.equal(await browser.evaluate('document.documentElement.scrollWidth===document.documentElement.clientWidth'),true);
    assert.equal(await browser.evaluate('getComputedStyle(document.querySelector(".mobile-nav")).display==="grid"'),true);
  }
  await browser.go('/messages');
  await waitFor('mobile messages view',()=>browser.evaluate('document.querySelector("main h1")?.textContent==="Messages"'));
  assert.equal(await browser.evaluate('!!document.querySelector("nav.mobile-nav a.active[href=\x27/messages\x27]")'),true);
});

