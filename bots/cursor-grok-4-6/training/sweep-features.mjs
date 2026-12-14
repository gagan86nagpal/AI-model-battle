import {createController, CONFIG} from '../bot.js';
import {loadBot} from '../../../scripts/lib/bots.mjs';
import {playCandidateMatch, summarize} from '../../../src/runner.js';

const maps=['foundry','crossfire','pillars'];
const opponent=await loadBot('prototype');
const baseline={...CONFIG};
const trials=[
  {name:'v2-core'},
  {name:'bounceGuard', bounceGuard:true},
  {name:'stalemate', stalemate:true},
  {name:'hpTime', hpTime:true},
  {name:'ownBias', ownBias:true},
  {name:'aimFallback', aimFallback:true},
  {name:'reverseLead', reverseLead:true},
  {name:'intentStrafe', intentStrafe:true},
  {name:'wallBias', wallBias:true},
  {name:'orbit47', orbitHz:.47, orbitPhase:1.9},
  {name:'fire14', fireAlign:.14},
  {name:'fire07', fireAlign:.07},
  {name:'bg+own', bounceGuard:true, ownBias:true},
  {name:'bg+hp', bounceGuard:true, hpTime:true},
  {name:'bg+stall', bounceGuard:true, stalemate:true},
];
function apply(cfg){for(const k of Object.keys(CONFIG))delete CONFIG[k];Object.assign(CONFIG,baseline,cfg);}
const results=[];
for(const trial of trials){
  apply(trial);
  const matches=[];
  for(const map of maps)for(let seed=1;seed<=8;seed++)for(const swap of[false,true])for(const candidateSlot of[0,1])
    matches.push(playCandidateMatch({createCandidate:createController,createOpponent:opponent.create,candidateSlot,seed,map,swap,duration:60}));
  const s=summarize(matches);
  results.push({name:trial.name,...s});
  console.log(JSON.stringify({name:trial.name,w:s.wins,l:s.losses,d:s.draws,score:+s.scoreRate.toFixed(4),hits:s.hits,self:s.selfHits,err:s.errors}));
}
apply(baseline);
results.sort((a,b)=>b.scoreRate-a.scoreRate);
console.log('RANK',results.map(r=>`${r.name}:${r.scoreRate.toFixed(3)}`).join(' '));
