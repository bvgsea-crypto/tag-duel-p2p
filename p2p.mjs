import {encodeSignal,decodeSignal} from './protocol.mjs';
// STUN discovers network addresses. No application server or TURN relay.
const iceServers=[{urls:'stun:stun.l.google.com:19302'},{urls:'stun:stun1.l.google.com:19302'}];
export class PeerLink{
  constructor(role,name,onEvent){
    if(typeof RTCPeerConnection!=='function')throw Error('이 브라우저는 WebRTC를 지원하지 않습니다.');
    this.role=role;this.name=name;this.onEvent=onEvent;this.closed=false;
    this.pc=new RTCPeerConnection({iceServers,iceTransportPolicy:'all'});
    this.pc.onconnectionstatechange=()=>{if(!this.closed)this.onEvent('connection',this.pc.connectionState)};
    this.pc.ondatachannel=e=>this.attach(e.channel);
    if(role==='host')this.attach(this.pc.createDataChannel('tag-duel',{ordered:true}));
  }
  attach(channel){
    if(this.channel && this.channel!==channel){channel.close();return;}
    this.channel=channel;
    channel.onopen=()=>{if(!this.closed)this.onEvent('open')};
    channel.onclose=()=>{if(!this.closed)this.onEvent('close')};
    channel.onerror=()=>{if(!this.closed)this.onEvent('error','P2P 데이터 연결 오류')};
    channel.onmessage=e=>{if(this.closed||typeof e.data!=='string'||e.data.length>10000)return;try{this.onEvent('message',JSON.parse(e.data))}catch{}};
  }
  async gather(){
    if(this.pc.iceGatheringState==='complete')return;
    // A complete, non-trickle SDP is required because the app has no signaling server.
    await new Promise((resolve,reject)=>{
      let timer;
      const cleanup=()=>{clearTimeout(timer);this.pc.removeEventListener('icegatheringstatechange',check)};
      const check=()=>{if(this.pc.iceGatheringState==='complete'){cleanup();resolve()}};
      this.pc.addEventListener('icegatheringstatechange',check);
      timer=setTimeout(()=>{cleanup();reject(Error('연결 정보 준비 시간이 초과되었습니다. 네트워크를 확인하고 다시 시도하세요.'))},20000);
      check();
    });
  }
  async offer(){await this.pc.setLocalDescription(await this.pc.createOffer());await this.gather();return encodeSignal('offer',this.pc.localDescription,this.name)}
  async answer(code){const offer=decodeSignal(code,'offer');this.remoteName=offer.name;await this.pc.setRemoteDescription(offer.description);await this.pc.setLocalDescription(await this.pc.createAnswer());await this.gather();return encodeSignal('answer',this.pc.localDescription,this.name)}
  async accept(code){const answer=decodeSignal(code,'answer');this.remoteName=answer.name;await this.pc.setRemoteDescription(answer.description)}
  send(message){if(this.channel?.readyState!=='open')return false;this.channel.send(JSON.stringify(message));return true}
  close(){this.closed=true;this.channel?.close();this.pc.close()}
}
