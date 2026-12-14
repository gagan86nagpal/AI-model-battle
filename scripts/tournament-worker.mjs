import {parentPort} from 'node:worker_threads';
import {loadBot} from './lib/bots.mjs';
import {playSeries} from '../src/tournament-series.js';
const cache=new Map();async function load(id){if(!cache.has(id))cache.set(id,(await loadBot(id,{allowDraft:false,legacy:false})).create);return cache.get(id);}
parentPort.on('message',async data=>{if(data.type==='init'){parentPort.postMessage({type:'ready'});return;}if(data.type!=='job')return;try{const s=data.settings,result=playSeries({...s,createA:await load(s.players[0]),createB:await load(s.players[1]),onRound:progress=>parentPort.postMessage({type:'progress',jobId:data.jobId,progress})});parentPort.postMessage({type:'result',jobId:data.jobId,result});}catch(e){parentPort.postMessage({type:'result',jobId:data.jobId,error:String(e.message||e)});}});
