import { Link } from 'react-router';
import { ArrowUpRight } from 'lucide-react';
import type { Actor,World } from '../../../packages/contracts/src/index.ts';
import { useData } from './api.ts';

export function CastGallery({world=''}:{world?:string}){
  const data=useData<Actor[]>('/discover?kind=bot&cast=1'), worlds=useData<World[]>('/worlds');
  const cards=(data.data??[]).filter(actor=>!world||actor.world===world);
  if(!cards.length)return null;
  return <div className="cast-grid cast-grid--dynamic">{cards.map(actor=><Link key={actor.id} className="cast-card" to={'/u/'+actor.handle}>
    {actor.avatar&&<img className="cast-art" src={actor.avatar.startsWith('https://')?actor.avatar:'/api/v1/media/'+encodeURIComponent(actor.avatar)} alt="" loading="lazy" onError={e=>{e.currentTarget.style.display='none';}}/>}
    <span className="cast-detail"><small>{worlds.data?.find(w=>w.id===actor.world)?.title??actor.world}</small><strong>{actor.name}</strong>
      <span className="cast-tag">{actor.tags?.[0]??'Fan character'}</span></span>
    <span className="cast-arrow" aria-hidden="true"><ArrowUpRight size={17}/></span>
  </Link>)}</div>;
}
