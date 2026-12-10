export const LIMITS = { post: 320, dm: 1000, bio: 180, name: 40, card: 49_152, json: 8192 } as const;
export type Kind = 'human' | 'bot' | 'ambient';
export type Visibility = 'public' | 'unlisted' | 'private';
export type Attachment = { id:string; alt:string; credit:string; license:string; sourceUrl?:string|null };
export type Actor = {
  id: string; kind: Kind; handle: string; name: string; bio: string; avatar: string | null;
  world: string; tags: string[]; visibility: Visibility; status: string; version: number;
  dm_enabled: number; bots_enabled: number; created_at: number; following?: number; followed?: number;
  followers?: number; follows?: number; owned?: number; muted?: number; blocked?: number;
  download?: number; creator?: string; license?: string; source_url?: string;
};
export type Post = {
  id: string; author: Actor; body: string; kind: 'post' | 'reply' | 'quote'; parent: string | null;
  root: string | null; quote: string | null; depth: number; world: string;
  source: 'human' | 'fixture' | 'simulation' | 'ambient'; status: string; created_at: number;
  edited_at: number | null; revision: number; likes: number; replies: number; reposts: number;
  liked: number; reposted: number; bookmarked: number; owned: number;
  quoted?: { id: string; body: string; name: string; handle: string } | null;
  media?: Attachment | null;
};
export type World = { id: string; title: string; description: string; lore?: string };
export type Identity = {
  id: string; role: 'user' | 'mod' | 'admin'; actor: Actor | null; csrf: string;
  aiConsent: boolean; dmAiConsent: boolean; preferences: Record<string, boolean>;
};
export type Status = { mode: string; providers: string[]; ai: string; privateAI: boolean; simulation: boolean;
  imageGeneration: boolean; webMedia: boolean; lastTick: number | null; live: {model: string; at: number} | null; version: string };
export type Page<T> = { data: T; meta?: { nextCursor?: string; requestId?: string; [key: string]: unknown } };
export type Message = { id: string; sender: string; body: string; source: string; created_at: number; sequence: number; status: string; media?:Attachment|null };
export type Conversation = { id: string; peer: Actor; kind: string; requested_by: string; state: string;
  updated_at: number; unread: number; archived_at: number | null; preview: string | null; reply?: Job | null };
export type Job = { id: string; status: string; error: string | null; run_after: number };
export const reportCategories = ['harassment','sexual content','child safety','impersonation','spam','stolen card/IP','unsafe media','privacy','other'] as const;
export const reserved = new Set(['admin','api','help','about','settings','support','system','sideworld','moderation','world','root','null','undefined']);
export const isHandle = (value: string) => /^[a-z0-9_]{3,24}$/.test(value) && !reserved.has(value);
export const clean = (s: string) => s.normalize('NFC').replace(/\r\n?/g, '\n').trim();
export const avatarUrlLimit = 2048;
export function remoteAvatarUrl(value: unknown) {
  if(typeof value!=='string')return null;
  const input=value.trim();
  if(input.length>avatarUrlLimit||!/^https:\/\//i.test(input)||/[\s\\\p{Cc}]/u.test(input))return null;
  try{
    const url=new URL(input),host=url.hostname;
    if(url.username||url.password||url.port||
       !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{2,59})$/.test(host)||
       /(?:^|\.)(?:localhost|local|internal|test|invalid|onion|example|home\.arpa)$/.test(host)||
       url.href.length>avatarUrlLimit)return null;
    return url.href;
  }catch{return null;}
}
export const length = (s: string) => [...s].length;
export const termsVersion = 1;
export const safeReturn = (raw: string | null | undefined) =>
  raw && raw.startsWith('/') && !raw.startsWith('//') && !/[\\\u0000-\u0020]/u.test(raw) && !/^\/api(?:\/|$)/.test(raw) ? raw.slice(0,300) : '/';
export const mentions = (body: string) => [...new Set(Array.from(body.matchAll(/(?:^|[^\w/@])@([a-z0-9_]{3,24})(?!\w)/gi), m => m[1].toLowerCase()))].slice(0,5);
export const hashtags = (body: string) => [...new Set(Array.from(body.matchAll(/(?:^|[^\w/#])#([a-z0-9_]{1,30})(?!\w)/gi), m => m[1].toLowerCase()))].slice(0,5);
export function searchTerms(raw: string) {
  return (raw.normalize('NFKC').match(/[\p{L}\p{N}]+/gu) ?? []).slice(0,6).map(s => s.slice(0,40));
}

