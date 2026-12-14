import {createController, CONFIG} from '../bot.js';
import {loadBot} from '../../../scripts/lib/bots.mjs';
import {playCandidateMatch, summarize} from '../../../src/runner.js';

const maps = ['foundry', 'crossfire', 'pillars'];
const opponent = await loadBot('prototype');
const baseline = {...CONFIG};

const trials = [
  {name:'v2-base', range:180, lead:.35, dodgeWeight:2000, danger:40, strafe:.85},
  {name:'r170', range:170, lead:.35, dodgeWeight:2000, danger:40, strafe:.85},
  {name:'r190', range:190, lead:.35, dodgeWeight:2000, danger:40, strafe:.85},
  {name:'r200', range:200, lead:.35, dodgeWeight:2000, danger:40, strafe:.85},
  {name:'l30', range:180, lead:.30, dodgeWeight:2000, danger:40, strafe:.85},
  {name:'l40', range:180, lead:.40, dodgeWeight:2000, danger:40, strafe:.85},
  {name:'d34', range:180, lead:.35, dodgeWeight:2000, danger:34, strafe:.85},
  {name:'d38', range:180, lead:.35, dodgeWeight:2000, danger:38, strafe:.85},
  {name:'d44', range:180, lead:.35, dodgeWeight:2000, danger:44, strafe:.85},
  {name:'w1800', range:180, lead:.35, dodgeWeight:1800, danger:40, strafe:.85},
  {name:'w2300', range:180, lead:.35, dodgeWeight:2300, danger:40, strafe:.85},
  {name:'s75', range:180, lead:.35, dodgeWeight:2000, danger:40, strafe:.75},
  {name:'s95', range:180, lead:.35, dodgeWeight:2000, danger:40, strafe:.95},
  {name:'combo', range:175, lead:.38, dodgeWeight:2100, danger:38, strafe:.88},
  {name:'combo2', range:185, lead:.33, dodgeWeight:1900, danger:42, strafe:.82},
];

function apply(cfg){Object.assign(CONFIG, baseline, cfg);}

const results=[];
for(const trial of trials){
  apply(trial);
  const matches=[];
  for(const map of maps)for(let seed=1;seed<=8;seed++)for(const swap of[false,true])for(const candidateSlot of[0,1])
    matches.push(playCandidateMatch({createCandidate:createController,createOpponent:opponent.create,candidateSlot,seed,map,swap,duration:60}));
  const s=summarize(matches);
  results.push({name:trial.name,scoreRate:s.scoreRate,wins:s.wins,losses:s.losses,draws:s.draws,hits:s.hits,selfHits:s.selfHits,accuracy:s.accuracy});
  console.log(JSON.stringify({name:trial.name,w:s.wins,l:s.losses,d:s.draws,score:+s.scoreRate.toFixed(4),hits:s.hits,self:s.selfHits}));
}
apply(baseline);
results.sort((a,b)=>b.scoreRate-a.scoreRate);
console.log('RANK', results.map(r=>r.name+':'+r.scoreRate.toFixed(3)).join(' '));
