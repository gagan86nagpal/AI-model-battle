// Run a fully balanced development match between two of this bot's own snapshots.
import {readFileSync,writeFileSync} from 'node:fs';
import {playCandidateMatch,summarize} from '../../../src/runner.js';
import {createHash} from 'node:crypto';
const [candidate,opponent,first='151',count='4']=process.argv.slice(2);
const load=async name=>{
  if(!/^v[0-9]+$/.test(name))throw Error('Provide a numbered snapshot');
  const source=readFileSync(new URL('../history/'+name+'.bot.js.txt',import.meta.url));
  const {createController}=await import('data:text/javascript;base64,'+source.toString('base64'));
  return {createController,hash:createHash('sha256').update(source).digest('hex')};
};
const a=await load(candidate),b=await load(opponent),matches=[];
const maps=['foundry','crossfire','pillars'],seeds=[+first,+first+Number(count)-1];
for(const map of maps)for(let seed=seeds[0];seed<=seeds[1];seed++)for(const swap of [false,true])for(const candidateSlot of [0,1])
  matches.push(playCandidateMatch({createCandidate:a.createController,createOpponent:b.createController,candidateSlot,map,swap,seed,duration:60}));
const report={candidate,opponent,candidateSha256:a.hash,opponentSha256:b.hash,suite:'self-play development',maps,seeds,duration:60,pairedStarts:true,balancedControllerSlots:true,summary:summarize(matches),matches};
writeFileSync(new URL(`duel-${candidate}-${opponent}-${first}.json`,import.meta.url),JSON.stringify(report));
console.log(candidate,opponent,report.summary);
