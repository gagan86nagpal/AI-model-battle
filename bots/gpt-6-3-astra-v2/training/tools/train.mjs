import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {createMatch,rng,MAPS,step,observation} from '../../../../src/engine.js';
import {position} from './endgames.mjs';
import {loadBot} from '../../../../scripts/lib/bots.mjs';
const root='bots/gpt-6-3-astra-v2/',maps=Object.keys(MAPS),parent='gpt-6-3-astra';
const args=isMainThread?process.argv.slice(2):workerData;
const [tag='a1',name='recovery',start='7210001',N='24',gens='4',workers='6']=args;
const readFile=(label)=>readFileSync(root+'history/'+label+'.bot.js.txt','utf8');
if(isMainThread&&existsSync(root+'training/'+name+'.json'))throw Error('Use a new label.');
const source=readFile(tag),initial=JSON.parse(source.match(/const RECOVER = (.+);/)[1]);
const bounds={rush:[0,6],capture:[64,135],risk:[0.15,3.3],side:[.05,1.2],cut:[0,1.9],drift:[0,1.6],release:[92,210],gap:[.04,.39],long:[145,320],aim:[0,1.5],learn:[0,1.4],press:[.06,1.25]};
const keys=Object.keys(bounds);
if(!isMainThread){
 const make=(await import('data:text/javascript;base64,'+Buffer.from(source.replace('createController({id,seed})','createController({id,seed},settings)').replace('k=RECOVER','k=settings')).toString('base64'))).createController;
 const bots={};for(const id of [parent,'prototype','hybrid-v2'])bots[id]=(await loadBot(id)).create;
 parentPort.on('message',({p,i,suite})=>{
 const rows=[];
 for(const {anchor,seed} of suite)for(const [ix,map] of maps.entries())for(const swap of [false,true])for(const id of [0,1]){
 const s=createMatch({seed,map,duration:12}),pos=position(s,seed,ix);s.swap=swap;
 for(let j=0;j<2;j++){const q=pos[j^Number(swap)];Object.assign(s.tanks[j],q,{angle:Math.atan2(Math.sin(q.angle),Math.cos(q.angle)),bodyAngle:Math.atan2(Math.sin(q.angle),Math.cos(q.angle)),hp:j===id?1:2})}
 const f=i===-1?bots[parent]({id,seed}):make({id,seed},p),g=bots[anchor]({id:1-id,seed}),act=[{},{}];
 while(!s.done){if(s.frame%6===0){act[id]=f(observation(s,id));act[1-id]=g(observation(s,1-id))}step(s,act)}
 const [m,e]=[s.tanks[id],s.tanks[1-id]];rows.push([anchor,seed,map,+swap,id,s.winner===null?.5:+(s.winner===id),m.hp,e.hp,m.shots,m.hits,m.selfHits,s.frame]);}
 const score=rows.reduce((t,r)=>t+r[5],0)/rows.length;
 const fitness=score+rows.reduce((t,r)=>t+.025*(2-r[7])-.02*r[10],0)/rows.length;
 parentPort.postMessage({i,p,rows,score,fitness});});
}else{
 const random=rng(+start);const pool=Array.from({length:+workers},()=>new Worker(new URL(import.meta.url),{workerData:args}));
 function breed(a,b,d){const p={};for(let k of keys){const [lo,hi]=bounds[k];const parent=random()<.5?a[k]:b[k];p[k]=+(d===1?lo+(hi-lo)*random():Math.min(hi,Math.max(lo,parent+(hi-lo)*(random()+random()-1)*d))).toFixed(4)}return p;}
 const log={tag,bounds,initial,args,columns:'anchor seed map swap slot score hp otherHP shots hits selfHits frames',rounds:[]};let gen=[initial,...Array.from({length:+N-1},()=>breed(initial,initial,1))];
 for(let j=0;j<+gens;j++){
  const suite=[];for(let i=0;i<(j===+gens-1?4:2);i++)for(const anchor of ['prototype',parent,'hybrid-v2'])suite.push({anchor,seed:+start+10*j+i});
  const results=[];let ptr=-1;await Promise.all(pool.map(async w=>{while(ptr<gen.length){const i=ptr++;const res=await new Promise(ok=>{w.once('message',ok);w.postMessage({i,suite,p:gen[i]})});results.push(res)}}));
  results.sort((a,b)=>b.fitness-a.fitness||a.i-b.i);const elites=results.filter(t=>t.i>=0).slice(0,5);
  log.rounds.push({j,suite,results});writeFileSync(root+'training/'+name+'.json',JSON.stringify(log));
  console.log('gen',j,'v1',results.find(r=>r.i===-1).score,'a1',results.find(r=>r.i===0).score,'best',elites[0].score,JSON.stringify(elites[0].p));
  gen=[initial,...elites.map(x=>x.p)];while(gen.length<+N){gen.push(breed(elites[Math.floor(random()*5)].p,elites[Math.floor(random()*5)].p,random()<.14?1:.45/(1+.6*j)))}
 }
 await Promise.all(pool.map(w=>w.terminate()));
}
