import {PeerLink} from './p2p.mjs';
import {initialState,nextState,validState,other,damage} from './protocol.mjs';
const $=id=>document.getElementById(id);
let peer=null, role=null, state=initialState(), practice=false, remoteName='플레이어',myName='플레이어', stream=null, cameraGeneration=0, scanTimer=null, shots=0, lock=false, lastShot=0, pendingTag=false, currentScreen='home', stage='', installEvent=null, connected=false;
import {loadVision,enrollment,analyze} from './vision.mjs';
let profile;
const error=msg=>{$('error').hidden=!msg;$('error').textContent=msg||''};
const status=(text,live=false)=>{$('connection').querySelector('span').textContent=text;$('connection').classList.toggle('live',live)};
function show(screen){currentScreen=screen;for(const id of ['home','pair','game','result'])$(id).hidden=id!==screen;error('');window.scrollTo(0,0)}
function name(){return $('name').value.trim().slice(0,18)||'플레이어'}
try{$('name').value=localStorage.getItem('tagduel_name')||''}catch{}
function saveName(){myName=name();try{localStorage.setItem('tagduel_name',myName)}catch{}}
function stopCamera(){cameraGeneration++;profile=null;if(scanTimer){clearInterval(scanTimer);scanTimer=null}stream?.getTracks().forEach(t=>t.stop());stream=null;$('video').srcObject=null;$('cameraPrompt').hidden=false;$('fire').disabled=true;$('cameraStatus').textContent='CAMERA OFF';display({})}
function closePeer(){peer?.close();peer=null;connected=false;pendingTag=false;role=null;status('연결 대기')}
function exit(){stopCamera();closePeer();practice=false;state=initialState();show('home')}
document.querySelectorAll('.exit').forEach(b=>b.onclick=exit);
function pairStatus(t){$('pairStatus').textContent=t}
function output(label,code){$('outputLabel').textContent=label;$('pairOutput').value=code;$('pairOutputBox').hidden=false;$('copyResult').textContent=''}
function input(label,button){$('pairLabel').textContent=label;$('applyCode').textContent=button;$('pairInput').value='';$('pairInputBox').hidden=false;$('applyCode').disabled=false}
function pairing(title,text){show('pair');$('pairTitle').textContent=title;$('pairText').textContent=text;$('pairOutputBox').hidden=true;$('pairInputBox').hidden=true;status('연결 준비');pairStatus('연결 준비 중')}
function makePeer(which){role=which;const p=new PeerLink(which,myName,(type,value)=>{if(peer===p)peerEvent(type,value)});peer=p;return p}
$('host').onclick=async()=>{
 exit();saveName();pairing('방 만들기','초대 코드를 친구에게 보내고, 친구가 보내준 응답 코드를 붙여넣으세요.');
 try{const p=makePeer('host');stage='host-gather';pairStatus('초대 정보를 만드는 중…');const code=await p.offer();if(peer!==p)return;output('1. 초대 코드',code);input('2. 친구의 응답 코드','연결 시작');stage='host-accept';pairStatus('친구의 응답 코드 대기 중');}
 catch(e){error(e.message);pairStatus('연결 준비 실패')}
};
$('guest').onclick=()=>{exit();saveName();pairing('친구의 방 참가','친구에게 받은 초대 코드를 붙여넣고, 생성된 응답 코드를 다시 친구에게 보내세요.');stage='guest-offer';input('1. 방장의 초대 코드','응답 코드 만들기');pairStatus('초대 코드 대기 중')};
$('applyCode').onclick=async()=>{
 $('applyCode').disabled=true;error('');const code=$('pairInput').value;
 try{
 if(stage==='guest-offer'){peer?.close();const p=makePeer('guest');pairStatus('응답 정보를 만드는 중…');const answer=await p.answer(code);if(peer!==p)return;output('2. 방장에게 보낼 응답 코드',answer);$('pairInputBox').hidden=true;stage='guest-wait';pairStatus('방장이 응답 코드를 입력하면 자동 연결됩니다.')}
 else if(stage==='host-accept'){const p=peer;await p.accept(code);if(peer!==p)return;$('pairInputBox').hidden=true;pairStatus('상대 스마트폰과 연결 중…');stage='host-wait'}
 }catch(e){error(e.message);$('applyCode').disabled=false;pairStatus('코드를 확인하거나 새 연결을 시도하세요.')}
};
async function copyCode(){if(!('clipboard' in navigator)){$('pairOutput').select();$('copyResult').textContent='코드를 선택했습니다. 길게 눌러 복사하세요.';return}try{await navigator.clipboard.writeText($('pairOutput').value);$('copyResult').textContent='복사 완료. 상대방에게 보내세요.'}catch{$('pairOutput').select();$('copyResult').textContent='코드를 직접 복사해 주세요.'}}
$('copyCode').onclick=copyCode;$('shareCode').onclick=async()=>{if(navigator.share){try{await navigator.share({title:'TAG DUEL 연결 코드',text:$('pairOutput').value})}catch(e){if(e.name!=='AbortError')await copyCode()}}else await copyCode()};
function peerEvent(type,value){
 if(type==='open'){connected=true;remoteName=peer.remoteName||remoteName;state=initialState();status('P2P 연결',true);peer.send({type:'hello',name:myName});if(role==='host')peer.send({type:'state',state});renderState();return}
 if(type==='message'&&value&&typeof value==='object'){
 if(value.type==='hello'){remoteName=String(value.name||'플레이어').slice(0,18);if(currentScreen==='game')$('opponent').textContent=remoteName}
 if(role==='host'&&['ready','tag'].includes(value.type)&&Number.isSafeInteger(value.round))hostTransition({type:value.type,role:'guest',round:value.round,zone:value.zone});
 if(role==='guest'&&value.type==='state'&&validState(value.state)&&value.state.round>=state.round){state=value.state;
 if(state.last?.role==='guest')pendingTag=false;renderState()}
 return}
 if(type==='connection'){if(value==='failed'){stopCamera();connected=false;status('연결 실패');error('직접 연결에 실패했습니다. 같은 Wi-Fi에서 다시 시도하거나 연결을 새로 만들어 보세요.');if(currentScreen==='pair')pairStatus('연결 실패')}else if(value==='disconnected'||value==='closed'){status('연결 끊김');error('P2P 연결이 끊어졌습니다. 연결을 다시 만들어 주세요.');$('fire').disabled=true}else if(value==='connected'&&connected){status('P2P 연결',true);$('fire').disabled=!stream||pendingTag||state.phase!=='playing'}}
 if(type==='close'||type==='error'){connected=false;stopCamera();status('연결 끊김');error('상대방 연결이 종료되었습니다. 다시 연결해 주세요.')}
}
function hostTransition(event){if(role!=='host'||!connected)return;const next=nextState(state,event);if(next===state)return;state=next;peer.send({type:'state',state});pendingTag=false;renderState()}
const labels={upper:'상체',lower:'하체',head:'머리'};
function renderState(){
  if(state.phase==='ended'){stopCamera();renderResult();return}
  if(currentScreen!=='game'){
    stopCamera();
    profile=enrollment();
    shots=lastShot=0;
    pendingTag=false;
    show('game');
    $('roundLabel').textContent=practice?'PRACTICE':'ROUND '+state.round;
    $('opponent').textContent=practice?'카메라 연습':remoteName;
  }
  $('health').textContent=state.hp[role];
  $('enemy').textContent=state.hp[other(role)];
  $('fire').disabled=!stream||pendingTag||state.phase!=='playing';
  const hit=state.last;
  $('gameMessage').textContent=hit?
    labels[hit.zone]+(hit.role===role?' 명중':' 피격')+' · −'+damage[hit.zone]+' HP':
    state.phase==='playing'?'대결 시작 · 머리 100 / 상체 30 / 하체 20':'상대가 정면을 보고 서도록 하고 발끝까지 담으세요.';
  display({});
}
function action(type,zone){
  const event={type,zone,round:state.round,role};
  if(practice){state=nextState(state,event);renderState()}
  else if(role==='host')hostTransition(event);
  else if(!peer.send(event)){exit();error('전송 실패 · 다시 연결해 주세요.')}
  else if(type==='tag'){pendingTag=true;$('fire').disabled=true}
}
function practiceRound(round){
  role='host';
  state=nextState({...initialState(),round},{type:'ready',role:'guest',round});
  renderState();
}
$('practice').onclick=()=>{exit();practice=true;status('연습 모드',true);practiceRound(1)};
function display({matched,zone,hint}){
  if(stream)$('cameraStatus').textContent=state.phase==='scanning'&&hint?'v3 · '+hint:'LOCAL AI · v3';
  lock=!!zone&&state.phase==='playing';
  for(const id of ['reticle','fire'])$(id).classList.toggle('lock',lock);
  const percent=profile?.percent||0;
  $('targetStatus').textContent=state.phase==='scanning'?
    (percent===100?'100% · 상대 스캔 대기':'전신 스캔 '+percent+'%'):
    lock?labels[zone]+' · −'+damage[zone]:matched?'상대 확인 · 중앙에 맞추세요':'상대 탐색 중';
}
function cameraFailure(message){
  if(profile?.percent===100){exit()}
  else stopCamera();
  error(message);
}
let frameTime=-1,lastFrameAt=0;
function inspect(){
  const video=$('video');
  if(!stream||document.hidden)return;
  if(video.currentTime===frameTime){
    if(performance.now()-lastFrameAt>2500 && profile.percent<100)
      display({hint:'영상이 멈췄어요 · 나갔다가 카메라를 다시 켜 주세요'});
    return;
  }
  lastFrameAt=performance.now();
  frameTime=video.currentTime;
  if(profile.percent===100&&state.phase==='scanning')return;
  try{
    const scanning=profile.percent<100;
    const result=analyze(video,profile);
    if(scanning&&profile.percent===100)action('ready');
    display(result);
  }catch{cameraFailure('AI 분석 실패 · 카메라를 다시 시작하세요.')}
}
$('openCamera').onclick=async()=>{
  const generation=++cameraGeneration;
  const button=$('openCamera');
  button.disabled=true;
  error('');
  profile=enrollment();
  frameTime=-1;
  let message='HTTPS 접속과 카메라 권한을 확인하세요.';
  try{
    const s=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:720}},audio:false});
    if(generation!==cameraGeneration){s.getTracks().forEach(t=>t.stop());return}
    stream=s;
    s.getVideoTracks()[0].onended=()=>{if(stream===s)cameraFailure('카메라가 종료되었습니다.')};
    $('video').srcObject=s;
    await $('video').play();
    if(generation!==cameraGeneration)return;
    button.textContent='AI 준비 중…';
    message='AI 로드 실패 · 인터넷 연결과 브라우저 지원을 확인하세요.';
    await loadVision();
    if(generation!==cameraGeneration)return;
    $('cameraPrompt').hidden=true;
    $('cameraStatus').textContent='LOCAL AI · v3';
    scanTimer=setInterval(inspect,140);
    inspect();
  }catch{if(generation===cameraGeneration)cameraFailure(message)}
  finally{button.disabled=false;button.textContent='카메라 켜기'}
};
$('fire').onclick=()=>{
  if(currentScreen!=='game'||!stream||pendingTag||state.phase!=='playing'||(!practice&&!connected)||Date.now()-lastShot<500)return;
  lastShot=Date.now();
  shots++;
  $('viewfinder').classList.add('flash');
  setTimeout(()=>$('viewfinder').classList.remove('flash'),150);
  try{
    const result=analyze($('video'),profile);
    display(result);
    if(result.zone)action('tag',result.zone);
    else $('gameMessage').textContent='빗나감 · 상대와 조준점을 확인하세요.';
  }catch{cameraFailure('AI 판정 실패 · 다시 시도하세요.')}
};
function renderResult(){
  show('result');
  $('resultTitle').textContent=practice?'연습 성공':state.winner===role?'승리!':'게임 오버';
  $('resultMessage').textContent=labels[state.last.zone]+(state.winner===role?' 명중':' 피격')+' · 내 HP '+state.hp[role]+' / 상대 HP '+state.hp[other(role)];
  $('resultShots').textContent=shots;
  $('resultRound').textContent=state.round;
  $('again').hidden=!practice&&role!=='host';
  $('resultWait').hidden=practice||role==='host';
}
$('again').onclick=()=>practice?practiceRound(state.round+1):hostTransition({type:'reset'});
window.addEventListener('pagehide',()=>{stopCamera();peer?.close()});
if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installEvent=e;$('install').hidden=false});
$('install').onclick=async()=>{if(installEvent){await installEvent.prompt();installEvent=null;$('install').hidden=true}};
