import {CONFIG, createController as cand} from '../bot.js';
import {createController as proto} from '../../prototype/bot.js';
import {createController as guard} from '../../guard/bot.js';
import {playCandidateMatch} from '../../../src/runner.js';

const base = {...CONFIG};
function reset(over) { Object.assign(CONFIG, base, over); }
function evalRange(createOpponent, seed0, seed1) {
  let W=0,L=0,D=0,hits=0,taken=0,shots=0,selfH=0,err=0;
  const by = {};
  for (const map of ['foundry','crossfire','pillars']) {
    by[map] = {W:0,L:0,D:0};
    for (let seed=seed0; seed<=seed1; seed++) {
      for (const swap of [false,true]) {
        for (const slot of [0,1]) {
          const m = playCandidateMatch({createCandidate:cand, createOpponent, candidateSlot:slot, seed, map, swap, duration:60});
          if (m.winner===0) { W++; by[map].W++; }
          else if (m.winner===1) { L++; by[map].L++; }
          else { D++; by[map].D++; }
          hits += m.tanks[0].hits; taken += m.tanks[1].hits; shots += m.tanks[0].shots; selfH += m.tanks[0].selfHits; err += m.tanks[0].errors;
        }
      }
    }
  }
  const n=W+L+D;
  return {n,W,L,D,score:+((W+.5*D)/n).toFixed(3),hits,taken,acc:+(shots?hits/shots:0).toFixed(3),selfH,err,by};
}
const configs = [
  ['c30-84', {clearWeight:3.0, clearMin:84}],
  ['c22-84', {clearWeight:2.2, clearMin:84}],
  ['c22-84-f22', {clearWeight:2.2, clearMin:84, strafeFreq:2.2}],
  ['c22-84-late', {clearWeight:2.2, clearMin:84, latePush:true}],
  ['c30-84-f22', {clearWeight:3.0, clearMin:84, strafeFreq:2.2}],
  ['c30-84-late', {clearWeight:3.0, clearMin:84, latePush:true}],
  ['c14-78', {clearWeight:1.4, clearMin:78}]
];
for (const [name, over] of configs) {
  reset(over);
  const t0 = Date.now();
  console.log(name, 'proto 101-112', evalRange(proto, 101, 112), 'ms', Date.now()-t0);
}
reset({clearWeight:3.0, clearMin:84});
console.log('c30-84 guard 101-112', evalRange(guard, 101, 112));
reset({clearWeight:2.2, clearMin:84, strafeFreq:2.2});
console.log('c22-f22 guard 101-112', evalRange(guard, 101, 112));
