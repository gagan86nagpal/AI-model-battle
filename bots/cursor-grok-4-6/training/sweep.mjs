import {createController, CONFIG} from '../bot.js';
import {loadBot} from '../../../scripts/lib/bots.mjs';
import {playCandidateMatch, summarize} from '../../../src/runner.js';

const maps = ['foundry', 'crossfire', 'pillars'];
const seedStart = 1, seedEnd = 6;
const opponent = await loadBot('prototype');
const baseline = {...CONFIG};

const trials = [
  {name:'v2-base', range:180, lead:.35, dodgeWeight:2000, danger:40, strafe:.85, closeDist:110, closePenalty:200, wallLookahead:36},
  {name:'close-lowlead', range:150, lead:.28, dodgeWeight:2200, danger:36, strafe:.9, closeDist:95, closePenalty:220, wallLookahead:36},
  {name:'closer', range:140, lead:.32, dodgeWeight:2400, danger:36, strafe:1, closeDist:90, closePenalty:260, wallLookahead:34},
  {name:'proto-tight', range:220, lead:.65, dodgeWeight:1550, danger:36, strafe:.75, closeDist:110, closePenalty:200, wallLookahead:38},
  {name:'mid-40', range:195, lead:.45, dodgeWeight:1800, danger:44, strafe:.8, closeDist:110, closePenalty:200, wallLookahead:36},
  {name:'far-dodge', range:250, lead:.5, dodgeWeight:2300, danger:50, strafe:.7, closeDist:120, closePenalty:180, wallLookahead:40},
  {name:'press-36', range:160, lead:.38, dodgeWeight:2100, danger:36, strafe:.95, closeDist:100, closePenalty:240, wallLookahead:36},
  {name:'lead25-r170', range:170, lead:.25, dodgeWeight:2000, danger:38, strafe:.88, closeDist:105, closePenalty:210, wallLookahead:36},
];

function apply(cfg) {
  for (const k of Object.keys(baseline)) delete CONFIG[k];
  Object.assign(CONFIG, baseline, cfg);
}

const results = [];
for (const trial of trials) {
  apply(trial);
  const matches = [];
  for (const map of maps)
    for (let seed = seedStart; seed <= seedEnd; seed++)
      for (const swap of [false, true])
        for (const candidateSlot of [0, 1])
          matches.push(playCandidateMatch({
            createCandidate: createController,
            createOpponent: opponent.create,
            candidateSlot, seed, map, swap, duration: 60
          }));
  const summary = summarize(matches);
  results.push({name: trial.name, ...trial, ...summary});
  console.log(JSON.stringify({name: trial.name, w: summary.wins, l: summary.losses, d: summary.draws, score: +summary.scoreRate.toFixed(4), hits: summary.hits, self: summary.selfHits, acc: +summary.accuracy.toFixed(4)}));
}
apply(baseline);
console.log('BEST', results.slice().sort((a,b)=>b.scoreRate-a.scoreRate)[0].name);
