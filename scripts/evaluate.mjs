import {writeFile,mkdir} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {cliArgs,loadBot} from './lib/bots.mjs';
import {playCandidateMatch,summarize} from '../src/runner.js';
import {MAPS} from '../src/engine.js';
const args=cliArgs(),candidate=args.candidate||args.red||'gpt-6-3-astra-v2',opponent=args.opponent||args.blue||'prototype';
const a=await loadBot(candidate),b=await loadBot(opponent),maps=(args.maps||'foundry,crossfire,pillars').split(',');
if(maps.some(m=>!Object.hasOwn(MAPS,m))) throw Error('Unknown map.');
const range=(args.seeds||'1:6').split(':').map(Number),end=range[1]??range[0];
if(!range.every(Number.isSafeInteger)||range[0]<0||end<range[0]||end-range[0]>10000||end>4294967295)throw Error('Invalid seed range (maximum 10,001 seeds).');
const balanced=args['balance-slots']!=='false',results=[],start=Date.now();
for(const map of maps)for(let seed=range[0];seed<=end;seed++)for(const swap of [false,true])for(const candidateSlot of balanced?[0,1]:[0])results.push(playCandidateMatch({createCandidate:a.create,createOpponent:b.create,candidateSlot,seed,map,swap,duration:Number(args.duration)||60}));
const result={candidate,opponent,suite:args.suite||'development',createdAt:new Date().toISOString(),maps,seeds:[range[0],end],pairedStarts:true,balancedControllerSlots:balanced,resultsNormalizedToCandidate:true,summary:summarize(results),elapsedMs:Date.now()-start,matches:results};
if(args.out){await mkdir(dirname(resolve(args.out)),{recursive:true});await writeFile(args.out,JSON.stringify(result,null,2));}
console.log(JSON.stringify({...result,matches:undefined},null,2));
