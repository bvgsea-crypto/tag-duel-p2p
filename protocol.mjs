// The host is the round authority. Camera frames never enter this protocol.
export const VERSION = 2;
export const MAX_HP = 100;
export const TAG_COST = 20;
export const encodeSignal = (kind, description, name) => {
  const json = JSON.stringify({v:VERSION,kind,description:{type:description.type,sdp:description.sdp},name:String(name).slice(0,18)});
  const bytes = new TextEncoder().encode(json);
  let binary = ''; for (const b of bytes) binary += String.fromCharCode(b);
  return 'TAGDUEL2.' + btoa(binary).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
};
export function decodeSignal(raw, expected){
  const match=String(raw).trim().match(/TAGDUEL2\.([A-Za-z0-9_-]+)/);
  if(!match || match[1].length>100000) throw Error('두 기기 모두 최신 버전인지 확인한 뒤 TAG DUEL 2 연결 코드를 붙여넣으세요.');
  let data;
  try {const str=match[1].replace(/-/g,'+').replace(/_/g,'/');const bytes=Uint8Array.from(atob(str),x=>x.charCodeAt(0));data=JSON.parse(new TextDecoder().decode(bytes));}catch{throw Error('연결 코드를 읽을 수 없습니다. 전체 코드를 복사하세요.');}
  if(data?.v!==VERSION || data.kind!==expected || data.description?.type!==expected || typeof data.description.sdp!=='string' || !data.description.sdp.startsWith('v=0'))throw Error(expected==='offer'?'방장의 초대 코드가 필요합니다.':'참가자의 응답 코드가 필요합니다.');
  return {...data,name:String(data.name||'플레이어').slice(0,18)};
}
const ROLES = ['host','guest'];
export const initialState=(round=1)=>({
  round,rev:0,phase:'waiting',winner:null,
  hp:{host:MAX_HP,guest:MAX_HP},ready:{host:false,guest:false},
  seq:{host:0,guest:0},lastTag:null
});
export function nextState(state,event){
  if(!event || typeof event!=='object') return state;
  const update=patch=>({...state,...patch,rev:state.rev+1});
  if(event.type==='ready'&&state.phase==='waiting'&&event.round===state.round&&ROLES.includes(event.role)&&!state.ready[event.role]){
    return update({ready:{...state.ready,[event.role]:true}});
  }
  if(event.type==='start'&&state.phase==='waiting'&&state.ready.host&&state.ready.guest)
    return update({phase:'playing',winner:null});
  if(event.type==='tag'&&state.phase==='playing'&&event.round===state.round&&ROLES.includes(event.role)&&Number.isSafeInteger(event.seq)&&event.seq===state.seq[event.role]+1){
    const other=event.role==='host'?'guest':'host';
    const hp={...state.hp,[other]:Math.max(0,state.hp[other]-TAG_COST)};
    const ended=hp[other]===0;
    return update({hp,seq:{...state.seq,[event.role]:event.seq},lastTag:event.role,phase:ended?'ended':'playing',winner:ended?event.role:null});
  }
  if(event.type==='reset'&&state.phase==='ended')
    return {...initialState(state.round+1),ready:{...state.ready},rev:state.rev+1};
  return state;
}
export function validState(state){
  if(!state||!Number.isSafeInteger(state.round)||state.round<1||!Number.isSafeInteger(state.rev)||state.rev<0||!['waiting','playing','ended'].includes(state.phase)) return false;
  if(!ROLES.every(r=>Number.isSafeInteger(state.hp?.[r])&&state.hp[r]>=0&&state.hp[r]<=MAX_HP&&state.hp[r]%TAG_COST===0&&typeof state.ready?.[r]==='boolean'&&Number.isSafeInteger(state.seq?.[r])&&state.seq[r]>=0))return false;
  if(state.lastTag!==null&&!ROLES.includes(state.lastTag))return false;
  if(state.hp.host!==MAX_HP-TAG_COST*state.seq.guest||state.hp.guest!==MAX_HP-TAG_COST*state.seq.host)return false;
  if(state.phase==='waiting') return state.winner===null&&ROLES.every(r=>state.hp[r]===MAX_HP&&state.seq[r]===0)&&state.lastTag===null;
  if(!state.ready.host||!state.ready.guest)return false;
  if(state.phase==='ended')return ROLES.includes(state.winner)&&state.hp[state.winner]>0&&state.hp[state.winner==='host'?'guest':'host']===0&&state.lastTag===state.winner;
  return state.winner===null&&state.hp.host>0&&state.hp.guest>0;
}
