import {decodeCardFile,encodeCardPng,type Card} from '../../../packages/card-codec/src/index.ts';
self.onmessage=(event:MessageEvent<{kind:'decode';name:string;bytes:ArrayBuffer}|{kind:'encode';bytes:ArrayBuffer;card:Card}>)=>{
  const d=event.data;
  try{
    const out=d.kind==='decode'?decodeCardFile(d.name,new Uint8Array(d.bytes)):encodeCardPng(new Uint8Array(d.bytes),d.card);
    self.postMessage({ok:true,out});
  }catch(error){self.postMessage({ok:false,error:error instanceof Error?error.message:'Invalid card file.'});}
};
