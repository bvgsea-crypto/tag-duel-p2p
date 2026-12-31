import test from 'node:test';
import assert from 'node:assert/strict';
import {encodeSignal,decodeSignal,initialState,nextState,validState} from '../protocol.mjs';
test('signaling code round trips with Korean nickname and pasted message',()=>{const d={type:'offer',sdp:'v=0\r\na=ice-ufrag:test\r\n'};const code=encodeSignal('offer',d,'현우');const parsed=decodeSignal('초대 코드: '+code,'offer');assert.deepEqual(parsed.description,d);assert.equal(parsed.name,'현우')});
test('rejects damaged and wrong-direction signals',()=>{assert.throws(()=>decodeSignal('abc','offer'));assert.throws(()=>decodeSignal(encodeSignal('offer',{type:'offer',sdp:'v=0'},'A'),'answer'))});
import {enrollment,zoneAtCenter} from '../vision.mjs';
const ready=(s,role)=>nextState(s,{type:'ready',role,round:s.round});
const hit=(s,zone,role='guest')=>nextState(s,{type:'tag',role,zone,round:s.round});
test('both devices must enroll and only valid zones count',()=>{
  let s=ready(initialState(),'guest');
  assert.equal(hit(s,'head'),s);
  assert.equal(ready(s,'guest'),s);
  s=ready(s,'host');
  assert.ok(validState(s));
  assert.equal(hit(s,'constructor'),s);
  assert.equal(hit(s,'head','invalid'),s);
  assert.equal(hit(s,'head').winner,'guest');
  assert.equal(hit(s,'lower','host').hp.guest,80);
});
test('mixed damage, exact zero, overkill, stale messages and rematch',()=>{
  let s=ready(ready(initialState(),'host'),'guest');
  for(const hp of [70,40,10]){
    s=hit(s,'upper');
    assert.equal(s.hp.host,hp);
    assert.ok(validState(s));
  }
  assert.equal(hit(s,'lower').hp.host,0);
  s=hit(s,'head');
  assert.ok(validState(s));
  assert.equal(hit(s,'head','host'),s);
  s=nextState(s,{type:'reset'});
  assert.deepEqual(s,{...initialState(),round:2});
  s=ready(ready(s,'host'),'guest');
  assert.equal(nextState(s,{type:'tag',role:'guest',round:1,zone:'head'}),s);
  for(let n=0;n<5;n++)s=hit(s,'lower');
  assert.equal(s.winner,'guest');
  assert.ok(!validState({...s,winner:null}));
});
test('scan progress and appearance rejection',()=>{
  const p=enrollment();
  for(let i=0;i<23;i++)p.add([20,30,40]);
  assert.equal(p.percent,95);
  assert.ok(!p.accepts([20,30,40]));
  p.add([19,28,39]);
  assert.equal(p.percent,100);
  assert.ok(p.accepts([21,31,41]));
  assert.ok(!p.accepts([220,110,140]));
});
test('center relative to pose',()=>{
  for(const [y,zone] of [[.62,'head'],[.35,'upper'],[.1,'lower']]){
    const p=Array.from({length:33},()=>({visibility:1,x:.5,y}));
    p[0].y=y-.12;
    p[23].y=p[24].y=y+.3;
    assert.equal(zoneAtCenter(p,300,500),zone);
  }
});
import {poseHint} from '../vision.mjs';
test('a visible ankle suffices even with uncertain toes and a small head margin',()=>{
  const p=Array.from({length:33},()=>({x:.5,y:.35,visibility:1}));
  p[0].y=.05;
  p[23].y=p[24].y=.46;
  for(let i=28;i<=32;i++)p[i].visibility=.1;
  assert.equal(poseHint([p],true),'');
  p[27].visibility=0;
  assert.match(poseHint([p],true),/발이/);
  assert.equal(poseHint([p],false),'');
  p[25].visibility=0;
  assert.match(poseHint([p],true),/무릎/);
});
test('missing and multiple poses produce distinct scan hints',()=>{
  assert.match(poseHint([],true),/사람/);
  assert.match(poseHint([[],[]],true),/여러 명/);
});
