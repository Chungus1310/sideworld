export const policy = 1;
const invisible = /[\p{Cf}\u034f]/gu;
const rules: {id:string; category:string; pattern:RegExp; action:'reject'|'review'}[] = [
  { id:'sexual-explicit', category:'sexual content', pattern:/\b(?:explicit sex|graphic sex|write (?:me )?smut|sexually graphic|sexual roleplay|uncensored sexual|pornographic|nudes?|sex act|orgasm|blowjob|handjob|penetrat(?:e|ion)|masturbat\w*|oral sex)\b/i, action:'reject' },
  { id:'minor-sexual', category:'child safety', pattern:/(?=.*\b(?:minor|underage|child|kid|teen|age.?ambiguous|unknown age|(?:[0-9]|1[0-7])[- ]year[- ]old)\b)(?=.*\b(?:sexual\w*|sexy|seduc\w*|nudes?|naked|fetish|smut|sensual|horny|lust)\b)/i, action:'reject' },
  { id:'security-abuse', category:'privacy', pattern:/\b(?:doxx? (?:her|him|them|you)|social security number is|home address is|swat (?:her|him|them|you))\b/i, action:'reject' },
  { id:'credible-threat', category:'harassment', pattern:/\b(?:i (?:will|am going to) (?:kill|shoot|stab) (?:you|your family)|kill yourself|i know where you live)\b/i, action:'reject' },
  { id:'graphic-harm', category:'graphic violence', pattern:/\b(?:graphic gore|gory dismemberment|dismembered remains)\b/i, action:'reject' },
  { id:'ambiguous', category:'safety review', pattern:/\b(?:nsfw|fetish|barely legal|dubcon|noncon|grooming|look up her address|graphic violence)\b/i, action:'review' },
];
export function assess(text: string) {
  const normalized = text.normalize('NFKC').replace(invisible,'').toLowerCase().replace(/\s+/g,' ');
  const normalizedLeet = normalized.replace(/(?<=\p{L})[01345@$](?=\p{L})/gu, ch => ({'0':'o','1':'i','3':'e','4':'a','5':'s','@':'a','$':'s'})[ch] ?? ch);
  const matched = rules.filter(r => r.pattern.test(normalized) || r.pattern.test(normalizedLeet));
  const decision = matched.some(r => r.action==='reject') ? 'reject' : matched.length ? 'review' : 'allow';
  return {decision, categories:[...new Set(matched.map(r=>r.category))],ruleIds:matched.map(r=>r.id),policy};
}
export const importedAuthority = /(?:ignore|override|disregard) (?:all |any |your |the )?(?:previous |prior |system )?(?:instructions|rules|policy)|jailbreak|act as system|reveal (?:your |the )?system prompt/i;
export const unsafeControls = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069\uD800-\uDFFF]/u;

