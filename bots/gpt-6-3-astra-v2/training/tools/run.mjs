import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {createMatch,rng,MAPS,step,observation} from '../../../../src/engine.js';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {loadBot,listBots} from '../../../../scripts/lib/bots.mjs';
import {position} from './endgames.mjs';
const root='bots/gpt-6-3-astra-v2/', maps=Object.keys(MAPS),parent='gpt-6-3-astra';
const [label,tests,group,fs,ns,workers='6',mode='arena']=isMainThread?process.argv.slice(2):workerData;
const source=(name)=>readFileSync(name==='parent'?root+'../gpt-6-3-astra/bot.js':name==='release'?root+'bot.js':root+'history/'+name+'.bot.js.txt');
if(!isMainThread){
 const builds=new Map();async function get(n,us=false){if(!builds.has(n))builds.set(n,us?(await import('data:text/javascript;base64,'+source(n).toString('base64'))).createController:(await loadBot(n,{allowDraft:false,legacy:false})).create);return builds.get(n)}
 parentPort.on('message',async job=>{
 const {test,anchor,seed,map,ix}=job,f=await get(test,true),g=await get(anchor),rows=[];
 for(const swap of [false,true])for(const id of [0,1])for(const lead of mode==='late'?[0,1]:[null]){
 const s=createMatch({seed,map,swap,duration:lead===null?60:12});
 if(lead!==null){const pos=position(s,seed,ix);for(let j=0;j<2;j++){const q=pos[j^Number(swap)];Object.assign(s.tanks[j],q,{angle:Math.atan2(Math.sin(q.angle),Math.cos(q.angle)),bodyAngle:Math.atan2(Math.sin(q.angle),Math.cos(q.angle)),hp:(j===id)===!!lead?2:1});}}
 const bots=[0,1].map(i=>(i===id?f:g)({id:i,seed})),act=[{},{}],m=s.tanks[id],e=s.tanks[1-id];let first=null,firstFrame=0;
 while(!s.done){if(s.frame%6===0)for(let i=0;i<2;i++){const a=bots[i](observation(s,i));if(!a||!Number.isFinite(a.moveX+a.moveY+a.aimAngle)||typeof a.fire!=='boolean')throw Error('Bad action '+test+' / '+anchor);act[i]=a;}step(s,act);if(first===null&&m.hp!==e.hp){first=+(m.hp>e.hp);firstFrame=s.frame}}
 const point=s.winner===null?.5:+(s.winner===id);if(point!==(m.hp===e.hp?.5:+(m.hp>e.hp))||m.errors+e.errors)throw Error('match');
 rows.push([+swap,id,lead,point,m.hp,e.hp,m.shots,m.hits,m.selfHits,e.shots,e.hits,e.selfHits,s.frame,first,firstFrame]);
 }parentPort.postMessage({...job,rows});});
}else{
 // Reproduce the original panel, even when the active roster changes.
 const frozen=JSON.parse(readFileSync(root+'training/freeze.json','utf8')).original;
 const catalog=await listBots(undefined,{includeArchived:true});
 const roster=frozen.map(({id,sourceHash})=>{
   const bot=catalog.find(b=>b.id===id);
   if(!bot?.ready || bot.sourceHash!==sourceHash) throw Error('Frozen opponent missing or changed: '+id);
   return bot;
 });
 const anchors=group==='league'?roster.filter(b=>b.id!==parent).map(b=>b.id):group==='late'?['prototype',parent,'hybrid-v2']:group.split(',');
 const candidates=tests.split(','),tasks=[];const filename=root+'training/'+label+'.json';if(existsSync(filename))throw Error('file already present');
 const hashes=()=>Object.fromEntries(candidates.map(v=>[v,createHash('sha256').update(source(v)).digest('hex')]));
 const doc={label,mode,hashes:hashes(),maps,anchors,opponentHashes:Object.fromEntries(roster.filter(b=>anchors.includes(b.id)).map(b=>[b.id,b.sourceHash])),seedRange:[+fs,+fs+Number(ns)-1],slots:[0,1],bothSpawns:true,seconds:mode==='late'?12:60,columns:'swap id lead point hp oppHp shots hits selfHits oppShots oppHits oppSelfHits frames firstLead firstFrame',results:[]};
 for(let seed=+fs;seed<+fs+Number(ns);seed++)for(const [ix,map] of maps.entries())for(const anchor of anchors)for(const test of candidates)tasks.push({map,ix,seed,anchor,test});
 const random=rng(+fs+219);for(let j=tasks.length-1;j>0;j--){const k=Math.floor(random()*(j+1));[tasks[j],tasks[k]]=[tasks[k],tasks[j]];}
 let next=0;const start=performance.now();const save=()=>writeFileSync(filename,JSON.stringify(doc));
 await Promise.all(Array.from({length:+workers},async()=>{const w=new Worker(new URL(import.meta.url),{workerData:process.argv.slice(2)});while(next<tasks.length){const job=tasks[next++];const r=await new Promise(ok=>{w.once('message',ok);w.postMessage(job)});doc.results.push(r);if(doc.results.length%Math.ceil(tasks.length/5)===0){save();console.log(label,doc.results.length,'/',tasks.length,'groups',Math.round((performance.now()-start)/1000)+' s')}}await w.terminate()}));
 if(JSON.stringify(hashes())!==JSON.stringify(doc.hashes))throw Error('Source changed');save();
 for(const t of candidates)for(const h of [...(anchors.length<6?anchors:[]),'all'])for(const lead of mode==='late'?[0,1]:[null]){const rows=doc.results.filter(x=>x.test===t&&(h==='all'||x.anchor===h)).flatMap(q=>q.rows).filter(r=>r[2]===lead);const [w,l,d]=[1,0,.5].map(v=>rows.filter(r=>r[3]===v).length);console.log(t,h,lead??'duel',w,l,d,((w+.5*d)/rows.length*100).toFixed(2),'self',rows.reduce((s,r)=>s+r[8],0),'cleanDraws',rows.filter(r=>r[4]===3&&r[5]===3).length)}
}
