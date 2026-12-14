import {createController, CONFIG} from '../bot.js';
import {loadBot} from '../../../scripts/lib/bots.mjs';
import {playCandidateMatch, summarize} from '../../../src/runner.js';

const maps=['foundry','crossfire','pillars'];
const opponent=await loadBot('prototype');
const baseline={...CONFIG};
const trials=[
  {name:'v2-core', intentStrafe:false},
  {name:'intent', intentStrafe:true},
  {name:'intent-r175', intentStrafe:true, range:175},
  {name:'intent-r185', intentStrafe:true, range:185},
  {name:'intent-d38', intentStrafe:true, danger:38},
  {name:'intent-w2200', intentStrafe:true, dodgeWeight:2200},
  {name:'intent-s90', intentStrafe:true, strafe:.9},
  {name:'intent-fire08', intentStrafe:true, fireAlign:.08},
  {name:'intent+bg', intentStrafe:true, bounceGuard:true},
];
function apply(cfg){for(const k of Object.keys(CONFIG))delete CONFIG[k];Object.assign(CONFIG,baseline,cfg);}
const results=[];
for(const trial of trials){
  apply(trial);
  const matches=[];
  for(const map of maps)for(let seed=1;seed<=12;seed++)for(const swap of[false,true])for(const candidateSlot of[0,1])
    matches.push(playCandidateMatch({createCandidate:createController,createOpponent:opponent.create,candidateSlot,seed,map,swap,duration:60}));
  const s=summarize(matches);
  results.push({name:trial.name,...s});
  console.log(JSON.stringify({name:trial.name,w:s.wins,l:s.losses,d:s.draws,score:+s.scoreRate.toFixed(4),hits:s.hits,self:s.selfHits}));
}
apply(baseline);
results.sort((a,b)=>b.scoreRate-a.scoreRate);
console.log('RANK',results.map(r=>`${r.name}:${r.scoreRate.toFixed(3)}`).join(' '));
