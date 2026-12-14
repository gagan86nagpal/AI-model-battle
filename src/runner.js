import {createMatch,step,observation} from './engine.js';
export function playMatch({createA,createB,seed=1,map='foundry',duration=60,swap=false,record=false}){const state=createMatch({seed,map,duration,swap}),bots=[createA({id:0,seed}),createB({id:1,seed})],actions=[{},{}],frames=[];while(!state.done){if(state.frame%6===0){for(let i=0;i<2;i++){try{actions[i]=bots[i](observation(state,i))||{};}catch{actions[i]={};state.tanks[i].errors++;}}}if(record)frames.push(actions.map(a=>({...a})));step(state,actions);}return{seed,map,swap,winner:state.winner,reason:state.reason,seconds:state.time,frames:state.frame,tanks:state.tanks.map(t=>({hp:t.hp,shots:t.shots,hits:t.hits,selfHits:t.selfHits,distance:Math.round(t.distance),errors:t.errors})),...(record?{replay:{version:1,seed,map,duration,swap,actions:frames}}:{})};}
export function summarize(matches){let wins=0,losses=0,draws=0,errors=0,selfHits=0,shots=0,hits=0,seconds=0;for(const m of matches){if(m.winner===0)wins++;else if(m.winner===1)losses++;else draws++;errors+=m.tanks[0].errors;selfHits+=m.tanks[0].selfHits;shots+=m.tanks[0].shots;hits+=m.tanks[0].hits;seconds+=m.seconds;}const n=matches.length;return{matches:n,wins,losses,draws,winRate:n?wins/n:0,scoreRate:n?(wins+.5*draws)/n:0,errors,selfHits,shots,hits,accuracy:shots?hits/shots:0,meanSeconds:n?seconds/n:0};}

// Normalize results so winner 0 and tanks[0] always refer to the candidate,
// while physically swapping both controller/color assignments and spawns.
export function playCandidateMatch({createCandidate,createOpponent,candidateSlot=0,...options}) {
 const m=playMatch({...options,createA:candidateSlot===0?createCandidate:createOpponent,createB:candidateSlot===0?createOpponent:createCandidate});
 return {...m,candidateSlot,rawWinner:m.winner,winner:m.winner===null?null:(m.winner===candidateSlot?0:1),tanks:candidateSlot===0?m.tanks:[m.tanks[1],m.tanks[0]]};
}
