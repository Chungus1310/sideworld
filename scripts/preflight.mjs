import { readFileSync,readdirSync } from 'node:fs';
const prod=process.argv.includes('--production');
const wrangler=JSON.parse(readFileSync(new URL('../wrangler.jsonc',import.meta.url),'utf8'));
const issues=[];
const v=wrangler.vars;
const demo=v.DEPLOYMENT_MODE==='guarded_demo';
if((v.DEPLOYMENT_MODE!=='free_only'&&!demo)||v.FIXTURE_MODE!=='false')issues.push('Hosted inference requires a recognized mode with fixture mode disabled.');
const paidModels=(v.PAID_AI_MODEL_ALLOWLIST??'').split(',').map(x=>x.trim()).filter(Boolean);
if(demo){
  if(v.ALLOW_PAID_MODELS!=='true'||!paidModels.length||paidModels.some(x=>!['glm-5.3-flash','deepseek-v4.1-flash-1017'].includes(x)))
    issues.push('The guarded demo requires an explicit supported paid model list.');
}else if(v.ALLOW_PAID_MODELS!=='false'||paidModels.length)issues.push('Free-only operation disallows paid model IDs.');
if(wrangler.r2_buckets||wrangler.routes||wrangler.route||wrangler.kv_namespaces)issues.push('Remove unused public deployment bindings.');
if(wrangler.workers_dev!==true||wrangler.preview_urls!==false)issues.push('Use the workers.dev deployment hostname and disable preview URLs.');
if(v.IMAGE_GEN_ENABLED==='true'&&wrangler.ai?.binding!=='IMAGE_AI')issues.push('Image generation requires the IMAGE_AI binding.');
if(v.UPLOAD_MEDIA_ENABLED!=='false')issues.push('File uploads are unavailable.');
const models=v.AI_MODEL_ALLOWLIST.split(',').map(x=>x.trim()).filter(Boolean);
if(models.length>4||models.some(k=>!/^[a-zA-Z0-9][\w./-]{1,95}:free$/.test(k)))issues.push('Use a short allowlist of explicit :free model identifiers.');
const toolModels=(v.AI_TOOL_MODELS??'').split(',').map(k=>k.trim()).filter(Boolean);
if(toolModels.some(k=>![...models,...paidModels].includes(k)))issues.push('Tool models must appear in the configured model allowlists.');
if(!readdirSync(new URL('../migrations/',import.meta.url)).some(x=>x.endsWith('.sql')))issues.push('Migrations unavailable.');
const dbId=wrangler.d1_databases?.find(x=>x.binding==='DB')?.database_id??'';
if(!wrangler.queues?.producers?.some(x=>x.binding==='JOBS_QUEUE'))issues.push('Missing queue binding.');
if(prod){
  if(!/^[a-f0-9-]{36}$/i.test(dbId)||/^0{8}/.test(dbId))issues.push('Set the actual free D1 database ID.');
  if(!/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(v.APP_ORIGIN))issues.push('Set the exact HTTPS workers.dev application origin.');
  if(process.env.SIDEWORLD_FREE_PLAN_VERIFIED!=='yes')issues.push('The operator needs to confirm Workers Free, D1, and Queues in the Cloudflare dashboard.');
  if(v.AI_ENABLED==='true'&&(!(models.length||paidModels.length)||v.PROVIDER_TERMS_REVIEWED!=='true'))issues.push('Configure an eligible model and record provider consent review before enabling inference.');
  if(v.PRIVATE_AI_ENABLED==='true'&&v.PRIVATE_PROVIDER_TERMS_REVIEWED!=='true')issues.push('Review provider handling of private content before enabling bot DMs.');
}else{
  if(!v.APP_ORIGIN||/^0{8}/.test(dbId))console.log('Local configuration detected. Cloudflare resource IDs and origin are required for deployment.');
}
if(issues.length){for(const issue of issues)console.error(issue);process.exitCode=1;}
else console.log(prod?'Production configuration ready for the deployment command.':'Local deployment configuration checks passed.');

