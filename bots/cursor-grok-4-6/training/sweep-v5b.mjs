import {createController, CONFIG} from '../bot.js';
import {loadBot} from '../../../scripts/lib/bots.mjs';
import {playCandidateMatch, summarize} from '../../../src/runner.js';

const maps=['foundry','crossfire','pillars'];
const opponent=await loadBot('prototype');
const baseline={...CONFIG};
const trials=[
  {name:'v4'},
  {name:'ownBias', ownBias:true},
  {name:'stalemate', stalemate:true},
  {name:'own+stall', ownBias:true, stalemate:true},
  {name:'own+bg', ownBias:true, bounceGuard:true},
  {name:'own+stall+bg', ownBias:true, stalemate:true, bounceGuard:true},
];
function apply(cfg){for(const k of Object.keys(CONFIG))delete CONFIG[k];Object.assign(CONFIG,baseline,cfg);}
function run(start,end){
  const matches=[];
  for(const map of maps)for(let seed=start;seed<=end;seed++)for(const swap of[false,true])for(const candidateSlot of[0,1])
    matches.push(playCandidateMatch({createCandidate:createController,createOpponent:opponent.create,candidateSlot,seed,map,swap,duration:60}));
  return summarize(matches);
}
for(const trial of trials){
  apply(trial);
  const a=run(1,12), b=run(13,24);
  const tot={w:a.wins+b.wins,l:a.losses+b.losses,d:a.draws+b.draws,hits:a.hits+b.hits,self:a.selfHits+b.selfHits};
  const score=(tot.w+.5*tot.d)/288;
  console.log(JSON.stringify({
    name:trial.name,
    s1:{w:a.wins,l:a.losses,d:a.draws,score:+a.scoreRate.toFixed(3)},
    s2:{w:b.wins,l:b.losses,d:b.draws,score:+b.scoreRate.toFixed(3)},
    all:{...tot,score:+score.toFixed(4)}
  }));
}
apply(baseline);
