// The host is the round authority. Camera frames never enter this protocol.
export const VERSION = 1;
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
export const initialState=()=>({round:1,phase:'waiting',winner:null});
export function nextState(state,event){
  if(event.type==='start'&&state.phase==='waiting')return {...state,phase:'playing',winner:null};
  if(event.type==='tag'&&state.phase==='playing'&&event.round===state.round&&['host','guest'].includes(event.role))return {...state,phase:'ended',winner:event.role};
  if(event.type==='reset'&&state.phase==='ended')return {round:state.round+1,phase:'waiting',winner:null};
  return state;
}
export function validState(state){
  return !!state && Number.isSafeInteger(state.round)&&state.round>0&&['waiting','playing','ended'].includes(state.phase)&&(state.phase==='ended'?['host','guest'].includes(state.winner):state.winner===null);
}
