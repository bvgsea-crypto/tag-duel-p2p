import {PeerLink} from './p2p.mjs';
import {initialState,nextState,validState} from './protocol.mjs';
const $=id=>document.getElementById(id);
let peer=null, role=null, state=initialState(), practice=false, remoteName='플레이어',myName='플레이어', stream=null, cameraGeneration=0, scanTimer=null, shots=0, lock=false, lastShot=0, pendingTag=false, currentScreen='home', stage='', installEvent=null, connected=false;
let canvas=document.createElement('canvas');canvas.width=canvas.height=32;const ctx=canvas.getContext('2d',{willReadFrequently:true});
const error=msg=>{$('error').hidden=!msg;$('error').textContent=msg||''};
const status=(text,live=false)=>{$('connection').querySelector('span').textContent=text;$('connection').classList.toggle('live',live)};
function show(screen){currentScreen=screen;for(const id of ['home','pair','lobby','game','result'])$(id).hidden=id!==screen;error('');window.scrollTo(0,0)}
function name(){return $('name').value.trim().slice(0,18)||'플레이어'}
try{$('name').value=localStorage.getItem('tagduel_name')||''}catch{}
function saveName(){myName=name();try{localStorage.setItem('tagduel_name',myName)}catch{}}
function stopCamera(){cameraGeneration++;if(scanTimer){clearInterval(scanTimer);scanTimer=null}stream?.getTracks().forEach(t=>t.stop());stream=null;$('video').srcObject=null;$('cameraPrompt').hidden=false;$('fire').disabled=true;$('cameraStatus').textContent='CAMERA OFF';setLock(false)}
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
 if(value.type==='hello'){remoteName=String(value.name||'플레이어').slice(0,18);if(currentScreen==='lobby')renderLobby();if(currentScreen==='game')$('opponent').textContent=remoteName}
 if(role==='host'&&value.type==='tag'&&Number.isSafeInteger(value.round))hostTransition({type:'tag',role:'guest',round:value.round});
 if(role==='guest'&&value.type==='state'&&validState(value.state)&&value.state.round>=state.round){state=value.state;pendingTag=false;renderState()}
 return}
 if(type==='connection'){if(value==='failed'){stopCamera();connected=false;status('연결 실패');error('직접 연결에 실패했습니다. 같은 Wi-Fi에서 다시 시도하거나 연결을 새로 만들어 보세요.');if(currentScreen==='pair')pairStatus('연결 실패')}else if(value==='disconnected'||value==='closed'){status('연결 끊김');error('P2P 연결이 끊어졌습니다. 연결을 다시 만들어 주세요.');$('fire').disabled=true}else if(value==='connected'&&connected){status('P2P 연결',true);$('fire').disabled=!stream||pendingTag}}
 if(type==='close'||type==='error'){connected=false;stopCamera();status('연결 끊김');error('상대방 연결이 종료되었습니다. 다시 연결해 주세요.')}
}
function hostTransition(event){if(role!=='host'||!connected)return;const next=nextState(state,event);if(next===state)return;state=next;peer.send({type:'state',state});pendingTag=false;renderState()}
function renderState(){if(state.phase==='waiting'){stopCamera();show('lobby');renderLobby()}else if(state.phase==='playing'){if(currentScreen!=='game')startGame()}else if(state.phase==='ended'){stopCamera();renderResult()}}
function renderLobby(){$('lobbyRound').textContent='ROUND '+state.round;$('hostName').textContent=role==='host'?myName:remoteName;$('guestName').textContent=role==='guest'?myName:remoteName;$('ownMarker').textContent=role==='host'?'청록색':'분홍색';$('ownMarker').className=role==='host'?'cyan':'pink';$('start').hidden=role!=='host';$('waiting').hidden=role==='host'}
$('start').onclick=()=>hostTransition({type:'start'});
$('practice').onclick=()=>{exit();practice=true;state={round:1,phase:'playing',winner:null};status('연습 모드',true);startGame()};
function targetColor(){return practice||role==='host'?'pink':'cyan'}
function startGame(){stopCamera();shots=0;pendingTag=false;lastShot=0;show('game');$('shots').textContent='00';$('roundLabel').textContent=practice?'PRACTICE':'ROUND '+state.round;$('opponent').textContent=practice?'카메라 연습':remoteName;$('gameMessage').textContent='색상 표식을 중앙에 맞추고 태그하세요.';setLock(false)}
async function openCamera(){error('');if(!navigator.mediaDevices?.getUserMedia){error('카메라는 HTTPS 또는 localhost에서만 작동합니다. GitHub Pages 주소로 접속하세요.');return}
 const generation=++cameraGeneration;$('openCamera').disabled=true;
 try{const s=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:720}},audio:false});if(generation!==cameraGeneration||currentScreen!=='game'){s.getTracks().forEach(t=>t.stop());return;}stream=s;$('video').srcObject=s;await $('video').play();if(generation!==cameraGeneration)return;$('cameraPrompt').hidden=true;$('cameraStatus').textContent='LIVE CAMERA';$('fire').disabled=false;scanTimer=setInterval(()=>setLock(detect()),120)}
 catch{if(generation===cameraGeneration){stopCamera();error('카메라를 켜지 못했습니다. 브라우저 권한과 HTTPS 접속을 확인하세요.')}}
 finally{$('openCamera').disabled=false}
}
$('openCamera').onclick=openCamera;
function detect(){const v=$('video');if(!ctx||v.readyState<2||!v.videoWidth)return false;const s=Math.round(Math.min(v.videoWidth,v.videoHeight)*.07);ctx.drawImage(v,(v.videoWidth-s)/2,(v.videoHeight-s)/2,s,s,0,0,32,32);const pixels=ctx.getImageData(0,0,32,32).data;let hits=0;for(let i=0;i<pixels.length;i+=4){const r=pixels[i],g=pixels[i+1],b=pixels[i+2];if(targetColor()==='pink'?r>115&&b>80&&r>g*1.45&&b>g*1.25:g>105&&b>115&&g>r*1.35&&b>r*1.45)hits++}return hits/1024>.4}
function setLock(value){lock=value;$('reticle').classList.toggle('lock',lock);$('fire').classList.toggle('lock',lock);$('scan').textContent=lock?'LOCK':'SCAN';$('targetStatus').textContent=lock?'표식 인식 완료':('대상: '+(targetColor()==='pink'?'분홍색':'청록색'))}
$('fire').onclick=()=>{if(currentScreen!=='game'||!stream||pendingTag||(!practice&&!connected)||Date.now()-lastShot<500)return;lastShot=Date.now();shots++;$('shots').textContent=String(shots).padStart(2,'0');$('viewfinder').classList.add('flash');setTimeout(()=>$('viewfinder').classList.remove('flash'),150);
 if(!detect()){$('gameMessage').textContent='빗나감 · 표식을 중앙에 맞추세요.';return;}
 $('gameMessage').textContent='명중!';
 if(practice){state={round:1,phase:'ended',winner:'host'};stopCamera();renderResult()}
 else if(role==='host')hostTransition({type:'tag',role:'host',round:state.round});
 else {pendingTag=true;$('fire').disabled=true;if(!peer.send({type:'tag',round:state.round})){pendingTag=false;error('연결이 끊겨 결과를 전송하지 못했습니다.')}}
};
function renderResult(){show('result');$('resultTitle').textContent=practice?'연습 성공':state.winner===role?'승리!':'게임 오버';$('resultMessage').textContent=practice?'중앙의 분홍색 표식을 태그했습니다.':state.winner===role?'상대 표식을 먼저 태그했습니다.':remoteName+' 님이 먼저 태그했습니다.';$('resultShots').textContent=String(shots);$('resultRound').textContent=String(state.round);$('again').hidden=!practice&&role!=='host';$('resultWait').hidden=practice||role==='host'}
$('again').onclick=()=>{if(practice){state={round:state.round+1,phase:'playing',winner:null};startGame()}else hostTransition({type:'reset'})};
window.addEventListener('pagehide',()=>{stopCamera();peer?.close()});
if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installEvent=e;$('install').hidden=false});
$('install').onclick=async()=>{if(installEvent){await installEvent.prompt();installEvent=null;$('install').hidden=true}};
