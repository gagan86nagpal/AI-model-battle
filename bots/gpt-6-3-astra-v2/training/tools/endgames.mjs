import {Worker,isMainThread,parentPort} from 'node:worker_threads';
import {createMatch,step,observation,MAPS,rng,validPosition,lineClear} from '../../../../src/engine.js';
import {loadBot,listBots} from '../../../../scripts/lib/bots.mjs';
import {writeFileSync} from 'node:fs';
const maps=Object.keys(MAPS),anchors=['prototype','hybrid-v2','gpt-6-3-astra'];
function position(s,seed,ix){
 const rand=rng(seed+7853*ix+937); const angle=rand()*2*Math.PI;
 const sep=118+rand()*148;
 for(let tries=0;tries<1000;tries++){
 const a=angle+tries*2.398,dx=Math.cos(a)*sep/2,dy=Math.sin(a)*sep/2,x=60+rand()*1160,y=60+rand()*680;
 if(!validPosition(x-dx,y-dy,s.walls,22)||!validPosition(x+dx,y+dy,s.walls,22)||!lineClear(x-dx,y-dy,x+dx,y+dy,s.walls,8))continue;
 const tilt=(rand()-.5)*.48,cd=[0,.18,.38][(seed+ix)%3];
 return [{x:x-dx,y:y-dy,angle:a+tilt,cooldown:cd},{x:x+dx,y:y+dy,angle:a+Math.PI+tilt,cooldown:cd}];
 }throw Error('no room');
}
export {position};
