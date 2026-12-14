import {CONFIG, createController as cand} from '../bot.js';
import {createController as proto} from '../../prototype/bot.js';
import {createController as guard} from '../../guard/bot.js';
import {playCandidateMatch} from '../../../src/runner.js';

const base = {...CONFIG};
function reset(over) { Object.assign(CONFIG, base, over); }
function evalOpp(createCandidate, createOpponent, seeds) {
  let W=0,L=0,D=0,hits=0,taken=0,shots=0,selfH=0,err=0;
  for (const map of ['foundry','crossfire','pillars']) {
    for (let seed=1; seed<=seeds; seed++) {
      for (const swap of [false,true]) {
        for (const slot of [0,1]) {
          const m = playCandidateMatch({createCandidate, createOpponent, candidateSlot:slot, seed, map, swap, duration:60});
          if (m.winner===0) W++; else if (m.winner===1) L++; else D++;
          hits += m.tanks[0].hits; taken += m.tanks[1].hits; shots += m.tanks[0].shots; selfH += m.tanks[0].selfHits; err += m.tanks[0].errors;
        }
      }
    }
  }
  const n=W+L+D;
  return {n,W,L,D,score:+((W+.5*D)/n).toFixed(3),hits,taken,acc:+(shots?hits/shots:0).toFixed(3),selfH,err};
}
const trials = [
  ['c14-78', {clearWeight:1.4, clearMin:78}],
  ['c22-70', {clearWeight:2.2, clearMin:70}],
  ['c22-84', {clearWeight:2.2, clearMin:84}],
  ['c22-100', {clearWeight:2.2, clearMin:100}],
  ['c22-120', {clearWeight:2.2, clearMin:120}],
  ['c30-84', {clearWeight:3.0, clearMin:84}],
  ['c18-96', {clearWeight:1.8, clearMin:96}],
  ['c22-84-f15', {clearWeight:2.2, clearMin:84, strafeFreq:1.5}],
  ['c22-84-f22', {clearWeight:2.2, clearMin:84, strafeFreq:2.2}],
  ['c30-90-f15', {clearWeight:3.0, clearMin:90, strafeFreq:1.5}],
  ['c22-84-pre', {clearWeight:2.2, clearMin:84, preDodge:true, horizon:1.35}],
  ['c22-84-kite', {clearWeight:2.2, clearMin:84, kiteSeconds:16}],
  ['c22-84-late', {clearWeight:2.2, clearMin:84, latePush:true}]
];
for (const [name, over] of trials) {
  reset(over);
  const t0 = Date.now();
  const row = evalOpp(cand, proto, 8);
  console.log(name, row, 'ms', Date.now()-t0);
}
reset({clearWeight:2.2, clearMin:84});
console.log('guard c22-84', evalOpp(cand, guard, 6));
reset({clearWeight:3, clearMin:90, strafeFreq:1.5});
console.log('guard open', evalOpp(cand, guard, 6));
