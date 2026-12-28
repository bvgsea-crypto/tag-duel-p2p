// The host is the round authority. Camera frames never enter this protocol.
export const VERSION = 2;
export const encodeSignal = (kind, description, name) => {
  const json = JSON.stringify({v:VERSION,kind,description:{type:description.type,sdp:description.sdp},name:String(name).slice(0,18)});
  const bytes = new TextEncoder().encode(json);
  let binary = ''; for (const b of bytes) binary += String.fromCharCode(b);
  return 'TAGDUEL1.' + btoa(binary).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
};
export function decodeSignal(raw, expected){
  const match=String(raw).trim().match(/TAGDUEL1\.([A-Za-z0-9_-]+)/);
  if(!match || match[1].length>100000) throw Error('유효한 TAG DUEL 연결 코드를 붙여넣으세요.');
  let data;
  try {const str=match[1].replace(/-/g,'+').replace(/_/g,'/');const bytes=Uint8Array.from(atob(str),x=>x.charCodeAt(0));data=JSON.parse(new TextDecoder().decode(bytes));}catch{throw Error('연결 코드를 읽을 수 없습니다. 전체 코드를 복사하세요.');}
  if(data?.v!==VERSION || data.kind!==expected || data.description?.type!==expected || typeof data.description.sdp!=='string' || !data.description.sdp.startsWith('v=0'))throw Error(expected==='offer'?'방장의 초대 코드가 필요합니다.':'참가자의 응답 코드가 필요합니다.');
  return {...data,name:String(data.name||'플레이어').slice(0,18)};
}
export const damage={head:100,upper:30,lower:20};
export const other=role=>role==='host'?'guest':'host';
const roles=['host','guest'];
export const initialState=()=>({
  round:1, phase:'scanning', winner:null, last:null,
  ready:{host:false,guest:false}, hp:{host:100,guest:100}
});
export function nextState(s,e){
  if(e.type==='reset' && s.phase==='ended')return {...initialState(),round:s.round+1};
  if(e.round!==s.round || !roles.includes(e.role))return s;
  if(e.type==='ready' && s.phase==='scanning' && !s.ready[e.role]){
    const ready={...s.ready,[e.role]:true};
    return {...s,ready,phase:ready.host&&ready.guest?'playing':'scanning'};
  }
  if(e.type!=='tag'||s.phase!=='playing'||typeof e.zone!=='string'||!Object.hasOwn(damage,e.zone))return s;
  const target=other(e.role);
  const hp={...s.hp,[target]:Math.max(0,s.hp[target]-damage[e.zone])};
  const ended=hp[target]===0;
  return {...s,hp,last:{role:e.role,zone:e.zone},phase:ended?'ended':'playing',winner:ended?e.role:null};
}
export function validState(s){
  if(!Number.isSafeInteger(s?.round)||s.round<1||!roles.every(r=>
    typeof s.ready?.[r]==='boolean' && Number.isInteger(s.hp?.[r]) && s.hp[r]>=0 && s.hp[r]<=100))return false;
  if(!s.ready.host||!s.ready.guest)return s.phase==='scanning'&&s.last===null&&s.winner===null&&roles.every(r=>s.hp[r]===100);
  if(s.last!==null && (!roles.includes(s.last?.role)||typeof s.last.zone!=='string'||!Object.hasOwn(damage,s.last.zone)))return false;
  if(s.phase==='playing')return s.winner===null&&roles.every(r=>s.hp[r]>0);
  return s.phase==='ended'&&roles.includes(s.winner)&&s.last?.role===s.winner&&s.hp[s.winner]>0&&s.hp[other(s.winner)]===0;
}
