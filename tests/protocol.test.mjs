import test from 'node:test';
import assert from 'node:assert/strict';
import {encodeSignal,decodeSignal,initialState,nextState,validState,MAX_HP,TAG_COST} from '../protocol.mjs';
const play=(round=1)=>{
 let s=initialState(round);
 s=nextState(s,{type:'ready',role:'host',round});
 s=nextState(s,{type:'ready',role:'guest',round});
 return nextState(s,{type:'start'});
};
test('v2 signaling code round trips with Korean nickname',()=>{
 const d={type:'offer',sdp:'v=0\r\na=ice-ufrag:test\r\n'};
 const code=encodeSignal('offer',d,'현우');
 assert.ok(code.startsWith('TAGDUEL2.'));
 const parsed=decodeSignal('초대 코드: '+code,'offer');
 assert.deepEqual(parsed.description,d);assert.equal(parsed.name,'현우');
 assert.throws(()=>decodeSignal(code.replace('TAGDUEL2.','TAGDUEL1.'),'offer'));
});
test('rejects damaged and wrong-direction signals',()=>{
 assert.throws(()=>decodeSignal('abc','offer'));
 assert.throws(()=>decodeSignal(encodeSignal('offer',{type:'offer',sdp:'v=0'},'A'),'answer'));
});
test('both registrations are required; stale and duplicate registrations ignored',()=>{
 const s=initialState();assert.ok(validState(s));
 assert.equal(nextState(s,{type:'start'}),s);
 const one=nextState(s,{type:'ready',role:'host',round:1});
 assert.equal(nextState(one,{type:'start'}),one);
 assert.equal(nextState(one,{type:'ready',role:'guest',round:2}),one);
 assert.equal(nextState(one,{type:'ready',role:'host',round:1}),one);
 const two=nextState(one,{type:'ready',role:'guest',round:1});
 assert.equal(nextState(two,{type:'start'}).phase,'playing');
});
test('each game token tag reduces 20 HP, fifth ends round',()=>{
 let s=play();assert.equal(s.hp.guest,MAX_HP);
 for(let seq=1;seq<=5;seq++){
  s=nextState(s,{type:'tag',round:1,role:'host',seq,damage:1000});
  assert.ok(validState(s));assert.equal(s.hp.guest,MAX_HP-seq*TAG_COST);
  assert.equal(s.hp.host,MAX_HP);assert.equal(s.phase,seq===5?'ended':'playing');
 }
 assert.equal(s.winner,'host');
 assert.equal(nextState(s,{type:'tag',round:1,role:'guest',seq:1}),s);
});
test('two sides track independent event sequences; stale or replayed events cannot reduce HP',()=>{
 let s=play();
 const first=nextState(s,{type:'tag',round:1,role:'guest',seq:1});
 assert.equal(first.hp.host,80);assert.equal(first.hp.guest,100);
 assert.equal(nextState(first,{type:'tag',round:1,role:'guest',seq:1}),first);
 assert.equal(nextState(first,{type:'tag',round:1,role:'guest',seq:3}),first);
 assert.equal(nextState(first,{type:'tag',round:2,role:'guest',seq:2}),first);
 s=nextState(first,{type:'tag',round:1,role:'host',seq:1});
 assert.deepEqual(s.hp,{host:80,guest:80});assert.ok(validState(s));
});
test('round reset restores both HP, preserves confirmed registration and clears event counters',()=>{
 let s=play();
 for(let seq=1;seq<=5;seq++)s=nextState(s,{type:'tag',round:1,role:'guest',seq});
 assert.equal(s.winner,'guest');
 const reset=nextState(s,{type:'reset'});
 assert.equal(reset.round,2);assert.deepEqual(reset.hp,{host:100,guest:100});
 assert.deepEqual(reset.ready,{host:true,guest:true});
 assert.deepEqual(reset.seq,{host:0,guest:0});assert.ok(validState(reset));
 const playing=nextState(reset,{type:'start'});
 assert.equal(nextState(playing,{type:'tag',round:1,role:'host',seq:1}),playing);
});
test('rejects invalid game state',()=>{
 const s=play();
 assert.equal(validState({...s,hp:{host:100,guest:-20}}),false);
 assert.equal(validState({...s,hp:{host:100,guest:80}}),false);
 assert.equal(validState({...s,rev:-1}),false);
 assert.equal(validState({...s,phase:'ended',winner:'host'}),false);
});
