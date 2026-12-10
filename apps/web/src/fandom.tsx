import { Link } from 'react-router';
import { ArrowUpRight } from 'lucide-react';
import { fandomCast,fandomWorlds } from '../../../packages/contracts/src/fandom.ts';
import type { Actor } from '../../../packages/contracts/src/index.ts';
import { useData } from './api.ts';

export const characterFor=(actor?:Actor)=>fandomCast.find(character=>'fandom-'+character.handle===actor?.id);
const worldName=(world:string)=>fandomWorlds.find(item=>item.id===world)?.title;

export function CastGallery({world=''}:{world?:string}){
  const data=useData<Actor[]>('/discover?kind=bot&cast=1');
  const visible=new Map(data.data?.map(actor=>[actor.id,actor.handle]));
  const cards=fandomCast.filter(character=>visible.has('fandom-'+character.handle)&&(!world||character.world===world));
  if(!cards.length)return null;
  const sorted=[...cards].sort((a,b)=>Number(!['gojo','frieren','howl','sophie'].includes(a.handle))-Number(!['gojo','frieren','howl','sophie'].includes(b.handle)));
  return <div className="cast-grid">{sorted.map(character=><Link key={character.handle} className="cast-card" to={'/u/'+visible.get('fandom-'+character.handle)}>
    <img className={'character-art art-'+character.position} src={'/fandom/'+character.image} alt="" loading="lazy"/>
    <span className="cast-detail"><small>{worldName(character.world)}</small><strong>{character.name}</strong>
      <span className="cast-tag">{character.tags[0]}</span></span>
    <span className="cast-arrow" aria-hidden="true"><ArrowUpRight size={17}/></span>
  </Link>)}</div>;
}
