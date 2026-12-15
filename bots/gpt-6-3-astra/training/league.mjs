// Offline, independent self-play optimizer. Only reads snapshots made by this entry.
// Usage (from this directory): node league.mjs v1 search1 24 3 21
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {rng} from '../../../src/engine.js';
import {playCandidateMatch,summarize} from '../../../src/runner.js';
const [tag='v1',label='search1',size='24',gens='3',first='21',rivals='v1']=isMainThread?process.argv.slice(2):workerData;
const maps=['foundry','crossfire','pillars'];
const read=t=>readFileSync(new URL(`../history/${t}.bot.js.txt`,import.meta.url),'utf8');
const settings=async src=>(await import('data:text/javascript;base64,'+Buffer.from(src+'\nexport {TUNE}').toString('base64'))).TUNE;
const finals=label.startsWith('final');
const src=read(tag);
const initial=await settings(src);
const bounds={range:[104,167],punish:[75,134],commit:[97,210],lead:[0,1.45],weave:[.15,1.6],far:[143,331],reset:[.2,1.3],pace:[.1,1.55],bias:[0,1],probe:[0,1],caution:[.2,2],halt:[.05,.9],sidestep:[.1,1.8],guard:[.4,1.7],pressure:[0,1],gap:[.12,.6]};
if(finals)Object.assign(bounds,{range:[100,136],punish:[65,115],commit:[100,166],lead:[.3,1.42],weave:[.25,1.24],far:[178,355],caution:[1.12,3.8],pace:[.5,2],bias:[.05,.95],pressure:[.18,1.3],gap:[.095,.36],guard:[.6,1.65],reset:[.8,2.1],probe:[0,1.4],halt:[.15,1.15],sidestep:[.1,1.9]});
const keys=Object.keys(initial).filter(k=>Object.hasOwn(bounds,k));
if(!isMainThread){
  const builders=new Map();
  async function make(t,p){
    const key=t+JSON.stringify(p);if(builders.has(key))return builders.get(key);
    let s=read(t);if(p)s=s.replace(/const TUNE = [^;]+;/,'const TUNE = '+JSON.stringify(p)+';');
    const fn=(await import('data:text/javascript;base64,'+Buffer.from(s).toString('base64'))).createController;
    builders.set(key,fn);return fn;
  }
  parentPort.on('message',async job=>{
    const me=await make(tag,job.p),rows=[];
    for(const {t,variant,p,seed,seconds} of job.suite){
      const other=await make(t,p);
      for(const map of maps)for(const swap of [false,true])for(const candidateSlot of [0,1]){
        const m=playCandidateMatch({createCandidate:me,createOpponent:other,candidateSlot,seed,map,swap,duration:seconds});
        rows.push({...m,variant});
      }
    }
    parentPort.postMessage({i:job.i,summary:summarize(rows),rows});
  });
}else{
  const random=rng(+first*9323+37),pop=+size;
  const pool=Array.from({length:Math.min(pop,8)},()=>new Worker(new URL(import.meta.url),{workerData:process.argv.slice(2)}));
  const presets=[{}, {range:98,punish:85,commit:111,lead:1.05,far:310,weave:.34}, {range:150,punish:124,commit:195,lead:.38,far:201,weave:1.27}, {range:115,punish:83,commit:144,lead:0,far:157,weave:1.1}];
  let archive=[];
  const tags=rivals.split(',');
  for(const t of tags){const base=await settings(read(t));for(const [i,values] of presets.entries())archive.push({t,variant:t+'-'+i,p:{...base,...values}});}
  const report={tag,label,rivals,first:+first,hash:createHash('sha256').update(src).digest('hex'),keys,bounds,maps,pairedSpawns:true,balancedSlots:true,initial,rounds:[]};
  const breed=(parent,scale)=>{
    const p={...parent};for(const k of keys){const [lo,hi]=bounds[k];if(scale>=1)p[k]=lo+random()*(hi-lo);else if(random()<.72)p[k]=Math.min(hi,Math.max(lo,parent[k]+(random()+random()-1)*scale*(hi-lo)));p[k]=+p[k].toFixed(3);}return p;
  };
  let candidates=[initial,...Array.from({length:pop-1},(_,i)=>breed(initial,finals&&i%4?.41:1))];
  for(let round=0;round<+gens;round++){
    const suite=[];
    for(let i=0;i<(round===+gens-1?5:3);i++){
      const rival=archive[(round*3+i+Math.floor(i/2)*4)%archive.length];
      suite.push({...rival,seed:+first+round*6+i,seconds:round===+gens-1?42:24});
    }
    if(round>0)suite[1]={t:tag,p:candidates[1],variant:'previous-elite',seed:+first+round*6+1,seconds:30};
    if(finals){
      suite.length=0;
      for(const [i,t] of tags.entries())suite.push({t,variant:t,p:await settings(read(t)),seed:+first+round*10+i,seconds:60});
      if(round)suite.push({t:tag,p:candidates[1],variant:'previous-elite',seed:+first+round*10+tags.length,seconds:60});
      if(round===+gens-1)suite.push({...suite[0],seed:+first+round*10+tags.length+1});
    }
    let ptr=0;const results=[];
    await Promise.all(pool.map(async w=>{while(ptr<pop){const i=ptr++;const r=await new Promise(resolve=>{w.once('message',resolve);w.postMessage({p:candidates[i],suite,i});});
      const margin=r.rows.reduce((s,m)=>s+m.tanks[0].hp-m.tanks[1].hp,0)/r.rows.length;
      r.fitness=r.summary.scoreRate+.035*margin-r.summary.errors;r.p=candidates[i];results.push(r);
    }}));
    if(round===0&&tags[0]===tag){
      const mirror=summarize(results.find(r=>r.i===0).rows.slice(0,12));
      if(mirror.scoreRate!==.5||mirror.errors!==0)throw Error('Mirror-match check failed');
    }
    if(results.some(r=>r.rows.some(m=>m.tanks.some(t=>t.errors))))throw Error('Controller error');
    results.sort((a,b)=>b.fitness-a.fitness||a.i-b.i);
    const elite=results.slice(0,Math.ceil(pop*.20));
    console.log(label,round,'control:',results.find(r=>r.i===0).summary.scoreRate,'best:',elite.slice(0,3).map(r=>[r.i,r.summary.scoreRate,r.summary.wins,r.summary.losses,r.summary.draws]),JSON.stringify(elite[0].p));
    report.rounds.push({round,suite,results});
    writeFileSync(new URL(label+'.json',import.meta.url),JSON.stringify(report));
    candidates=[initial,...elite.map(r=>r.p)];
    while(candidates.length<pop){const a=elite[Math.floor(random()*elite.length)].p,b=elite[Math.floor(random()*elite.length)].p,f={...a};for(const k of keys)if(random()<.35)f[k]=b[k];candidates.push(breed(f,random()<.14?1:.45/(round+1)));}
  }
  for(const w of pool)await w.terminate();
}
