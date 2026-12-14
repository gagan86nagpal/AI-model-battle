import test from 'node:test';
import assert from 'node:assert/strict';
import {createTournament,readyMatches,beginMatch,recordResult,standings,aggregateTournaments,deriveSeed} from '../src/tournament.js';
import {executeTournament,runTournamentBatch} from '../src/tournament-execution.js';
import {playSeries,seriesRoundConfig,regenerateRound} from '../src/tournament-series.js';
const roster=n=>Array.from({length:n},(_,i)=>({id:'test-'+i,name:'Synthetic '+i}));
function fakeResult(players,side=0){return{players,winnerId:players[side],score:side===0?[3,1]:[1,3],rounds:[]};}
function finish(n,{reset=false,seed=1,shuffle=false}={}){
 const state=createTournament({participants:roster(n),seed,shuffle});let safety=0;
 while(state.status!=='complete'){
  const ready=readyMatches(state);assert.ok(ready.length,'No deadlock');
  const participants=ready.flatMap(m=>m.players);assert.equal(new Set(participants).size,participants.length,'Ready matches cannot share a participant');
  for(const m of ready){beginMatch(state,m.id);const side=m.id==='GF1'?(reset?1:0):deriveSeed(seed,m.id)%2;recordResult(state,m.id,fakeResult(m.players,side));}
  assert.ok(++safety<200);
 }
 return state;
}
test('double elimination completes for every field size 2–32, including byes',()=>{
 for(let n=2;n<=32;n++)for(const reset of [false,true]){
  const s=finish(n,{reset,seed:n});assert.equal(s.matches.filter(m=>m.status==='complete').length,2*n-2+(reset?1:0));
  assert.equal(Object.keys(s.eliminations).length,n-1);for(const p of s.participants)assert.equal(s.losses[p.id],p.id===s.championId?(reset?1:0):2);
  assert.equal(standings(s).length,n);assert.equal(standings(s)[0].place,1);
 }
});
test('eight entrants get winners, losers and reset-final brackets',()=>{
 const s=createTournament({participants:roster(8)});assert.equal(s.matches.filter(m=>m.bracket==='W').length,7);assert.equal(s.matches.filter(m=>m.bracket==='L').length,6);assert.deepEqual(s.matches.filter(m=>m.bracket==='F').map(m=>m.id),['GF1','GF2']);
});
test('undefeated grand-final win skips reset',()=>{const s=finish(8);assert.equal(s.resetRequired,false);assert.equal(s.matches.find(m=>m.id==='GF2').status,'skipped');assert.equal(s.losses[s.championId],0);});
test('losers finalist winning first final triggers a genuine second FT3',()=>{const s=finish(8,{reset:true});assert.equal(s.resetRequired,true);const reset=s.matches.find(m=>m.id==='GF2');assert.equal(reset.status,'complete');assert.equal(Math.max(...reset.result.score),3);assert.equal(s.losses[s.championId],1);});
test('two-player double elimination requires two or three sets, not a single final',()=>{assert.equal(finish(2).matches.filter(m=>m.status==='complete').length,2);assert.equal(finish(2,{reset:true}).matches.filter(m=>m.status==='complete').length,3);});
test('byes do not award losses or count as played sets',()=>{const s=createTournament({participants:roster(5),shuffle:false});assert.ok(s.matches.some(m=>m.status==='bye'));assert.ok(Object.values(s.losses).every(n=>n===0));const completed=finish(5);assert.equal(completed.matches.filter(m=>m.status==='complete').length,8);});
test('shuffle is seeded and reproducible',()=>{const a=createTournament({participants:roster(8),seed:42}),b=createTournament({participants:roster(8),seed:42}),c=createTournament({participants:roster(8),seed:43});assert.deepEqual(a.seeding,b.seeding);assert.notDeepEqual(a.seeding,c.seeding);assert.deepEqual(createTournament({participants:roster(8),shuffle:false}).seeding,roster(8).map(p=>p.id));});
test('duplicate, empty and excessive participant fields are rejected',()=>{assert.throws(()=>createTournament({participants:roster(1)}));assert.throws(()=>createTournament({participants:roster(65)}));assert.throws(()=>createTournament({participants:['x','x']}));});
test('invalid FT3 results and duplicate submission are rejected',()=>{const s=createTournament({participants:roster(2)}),m=readyMatches(s)[0];assert.throws(()=>recordResult(s,m.id,{winnerId:m.players[0],score:[2,1]}));assert.throws(()=>recordResult(s,m.id,{winnerId:m.players[0],score:[3,3]}));recordResult(s,m.id,fakeResult(m.players));assert.throws(()=>recordResult(s,m.id,fakeResult(m.players)));});
test('standings give tied lower-round eliminations equal placement',()=>{const s=finish(8);const places=standings(s).map(x=>x.place).sort((a,b)=>a-b);assert.deepEqual(places,[1,2,3,4,5,5,7,7]);});
test('parallel scheduling never changes seeded outcomes or placements',async()=>{
 const config={participants:roster(13),seed:477,shuffle:true};
 const run=async settings=>{await new Promise(r=>setTimeout(r,settings.seed%3));return fakeResult(settings.players,settings.seed%2);};
 const a=await executeTournament(createTournament(config),run,{concurrency:1}),b=await executeTournament(createTournament(config),run,{concurrency:4});
 assert.deepEqual(standings(a),standings(b));assert.deepEqual(a.matches.map(m=>[m.id,m.winnerId,m.status]),b.matches.map(m=>[m.id,m.winnerId,m.status]));
});
test('batch title totals only count fully completed tournaments',async()=>{
 const result=await runTournamentBatch({participants:roster(7),seed:9,count:12},async s=>fakeResult(s.players,s.seed%2),{concurrency:3,tournamentConcurrency:3});
 assert.equal(result.summary.completed,12);assert.equal(result.summary.rows.reduce((n,r)=>n+r.titles,0),12);assert.ok(result.summary.rows.every(r=>r.entries===12));assert.equal(new Set(result.states.map(s=>s.seed)).size,12);
});
test('sequential and parallel batches are reproducible',async()=>{
 const config={participants:roster(8),seed:19,count:4};const run=async s=>fakeResult(s.players,s.seed%2);
 const a=await runTournamentBatch(config,run,{concurrency:1,tournamentConcurrency:1}),b=await runTournamentBatch(config,run,{concurrency:4,tournamentConcurrency:4});assert.deepEqual(a.summary,b.summary);
});
test('controller failure does not manufacture a champion',async()=>{const s=await executeTournament(createTournament({participants:roster(4)}),async()=>{throw Error('broken bot');},{concurrency:2});assert.equal(s.status,'failed');assert.equal(s.championId,null);assert.equal(aggregateTournaments([s]).completed,0);assert.match(s.error,/broken bot/);});
test('cancellation is not recorded as a completed tournament',async()=>{const c=new AbortController();c.abort();const result=await runTournamentBatch({participants:roster(4),count:3},async s=>fakeResult(s.players),{signal:c.signal});assert.equal(result.summary.completed,0);assert.equal(result.summary.cancelled,3);});
const A=()=>()=>({}),B=()=>()=>({});
function fakeRound(logicalOutcomes){let i=0;return config=>{const logical=logicalOutcomes[i++],raw=logical===null?null:logical===0?(config.createA===A?0:1):(config.createA===B?0:1);return{winner:raw,frames:600,seconds:10,reason:'time',tanks:[{errors:0},{errors:0}]};};}
test('FT3 stops exactly at three wins and draws do not count',()=>{const result=playSeries({players:['a','b'],createA:A,createB:B,seed:7,maps:['foundry'],duration:10,playRound:fakeRound([null,0,1,0,null,0])});assert.deepEqual(result.score,[3,1]);assert.equal(result.rounds.length,6);assert.equal(result.draws,2);assert.equal(result.winnerId,'a');});
test('set execution respects physical slot swaps',()=>{const r=playSeries({players:['a','b'],createA:A,createB:B,seed:4,playRound:fakeRound([1,1,1])});assert.deepEqual(r.score,[0,3]);assert.equal(r.winnerId,'b');assert.notDeepEqual(r.rounds[0].playerOrder,r.rounds[1].playerOrder);});
test('pairings rotate slots while preserving a paired round seed',()=>{const a=seriesRoundConfig(99,0,['foundry','pillars']),b=seriesRoundConfig(99,1,['foundry','pillars']),c=seriesRoundConfig(99,2,['foundry','pillars']);assert.equal(a.seed,b.seed);assert.equal(a.map,b.map);assert.notEqual(a.slotA,b.slotA);assert.notEqual(a.swap,c.swap);});
test('draw limit halts the set instead of picking a random winner',()=>{assert.throws(()=>playSeries({players:['a','b'],createA:A,createB:B,seed:1,maxRounds:6,playRound:fakeRound(Array(6).fill(null))}),/No random winner/);});
test('runtime errors halt a set instead of silently counting wins',()=>{assert.throws(()=>playSeries({players:['a','b'],createA:A,createB:B,seed:1,playRound:()=>({winner:0,tanks:[{errors:1},{errors:0}]})}),/No winner/);});

test('64 entrants complete with exactly 126 played sets without reset',()=>{const s=finish(64);assert.equal(s.matches.filter(m=>m.status==='complete').length,126);});
test('seed zero is valid and invalid seed/count values are rejected',async()=>{assert.equal(createTournament({participants:roster(2),seed:0}).seed,0);assert.throws(()=>createTournament({participants:roster(2),seed:-1}));await assert.rejects(()=>runTournamentBatch({participants:roster(2),count:0},async s=>fakeResult(s.players)));});
