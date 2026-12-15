import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {rng,MAPS} from '../../../../src/engine.js';
import {playCandidateMatch,summarize} from '../../../../src/runner.js';
import {loadBot} from '../../../../scripts/lib/bots.mjs';
const root='bots/gpt-6-3-astra-v2/',maps=Object.keys(MAPS),parent='gpt-6-3-astra';
const args=isMainThread?process.argv.slice(2):workerData;
const [tag='a3',name='spar',start='7230001',N='16',gens='3',workers='6']=args;
const readFile=(label)=>readFileSync(root+'history/'+label+'.bot.js.txt','utf8');
if(isMainThread&&existsSync(root+'training/'+name+'.json'))throw Error('Use a new label.');
const source=readFile(tag),initial=JSON.parse(source.match(/const DUEL = (.+);/)[1]);
const bounds={space:[0,38],offset:[-5,34],returnGap:[0,82],reserve:[0,8],late:[0,1.5],range:[101,129],favour:[.2,1.5],swing:[.38,1.5],danger:[0,2],delay:[.025,.45]};
const keys=Object.keys(bounds),decode=async s=>(await import('data:text/javascript;base64,'+Buffer.from(s).toString('base64'))).createController;
if(!isMainThread){
 const make=await decode(source.replace('createController({id,seed})','createController({id,seed},settings)').replace('duel=DUEL','duel=settings'));
 const old=await decode(readFile('a2'));const bots={a2:old};for(const id of [parent,'hybrid-v2'])bots[id]=(await loadBot(id)).create;
 parentPort.on('message',({p,i,suite})=>{
 const rows=[];
 for(const {anchor,seed,seconds} of suite)for(const map of maps)for(const swap of [false,true])for(const candidateSlot of [0,1]){
 const r=playCandidateMatch({createCandidate:i===-1?old:x=>make(x,p),createOpponent:bots[anchor],candidateSlot,map,seed,swap,duration:seconds});
 if(r.tanks.some(t=>t.errors))throw Error('controller error');rows.push({...r,anchor});}
 const q=summarize(rows);const fitness=q.scoreRate-.22*q.selfHits/q.matches+.015*rows.reduce((s,r)=>s+r.tanks[0].hp-r.tanks[1].hp,0)/q.matches;
 parentPort.postMessage({i,p,rows,summary:q,fitness});});
}else{
 const random=rng(+start);const pool=Array.from({length:+workers},()=>new Worker(new URL(import.meta.url),{workerData:args}));
 function breed(a,b,d){const p={};for(let k of keys){const [lo,hi]=bounds[k];const parent=random()<.5?a[k]:b[k];p[k]=+(d===1?lo+(hi-lo)*random():Math.min(hi,Math.max(lo,parent+(hi-lo)*(random()+random()-1)*d))).toFixed(4)}return p;}
 const log={tag,bounds,initial,args,rounds:[]};let gen=[initial,...Array.from({length:+N-1},()=>breed(initial,initial,1))];
 for(let j=0;j<+gens;j++){
  const suite=[];for(let i=0;i<(j===+gens-1?2:1);i++)for(const anchor of [parent,'a2','hybrid-v2'])suite.push({anchor,seed:+start+10*j+i,seconds:j===+gens-1?60:38});
  const results=[];let ptr=-1;await Promise.all(pool.map(async w=>{while(ptr<gen.length){const i=ptr++;const res=await new Promise(ok=>{w.once('message',ok);w.postMessage({i,suite,p:gen[i]})});results.push(res)}}));
  results.sort((a,b)=>b.fitness-a.fitness||a.i-b.i);const elites=results.filter(t=>t.i>=0).slice(0,4);
  log.rounds.push({j,suite,results});writeFileSync(root+'training/'+name+'.json',JSON.stringify(log));
  console.log('gen',j,'a2',results.find(r=>r.i===-1).summary.scoreRate,'a3',results.find(r=>r.i===0).summary.scoreRate,'best',elites[0].summary.scoreRate,JSON.stringify(elites[0].p));
  gen=[initial,...elites.map(x=>x.p)];while(gen.length<+N){gen.push(breed(elites[Math.floor(random()*4)].p,elites[Math.floor(random()*4)].p,random()<.14?1:.42/(1+.6*j)))}
 }
 await Promise.all(pool.map(w=>w.terminate()));
}
