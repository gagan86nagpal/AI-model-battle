import {createMatch,step,observation,MAPS,rng,validPosition,lineClear} from '../../../../src/engine.js';
import {loadBot,listBots} from '../../../../scripts/lib/bots.mjs';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
const maps=Object.keys(MAPS),P=Math.PI,T=2*P,still={moveX:0,moveY:0,fire:false};
const dirs=Array.from({length:16},(_,i)=>({moveX:Math.cos(i*T/16),moveY:Math.sin(i*T/16),fire:false}));
function make(seed,map){const s=createMatch({seed,map,duration:60});const rand=rng(seed+38719*maps.indexOf(map)); const i=seed%2,t=s.tanks[i],e=s.tanks[1-i];
 for(;;){let x=26+rand()*1228,y=26+rand()*748;if(validPosition(x,y,s.walls)&&Math.hypot(e.x-x,e.y-y)>440){Object.assign(t,{x,y,hp:1,angle:rand()*T-P});break}}
 const n=3+Math.floor(3*rand());for(let k=0;k<n;k++){
  let placed=false;for(let att=0;att<40;att++){
  const theta=rand()*T,u=Math.cos(theta),v=Math.sin(theta),l=k===0?51+rand()*51:85+rand()*192,offset=(rand()-.5)*(k===0?29:106),x=t.x-u*l-v*offset,y=t.y-v*l+u*offset;
  if(!validPosition(x,y,s.walls,5)||!lineClear(x,y,t.x,t.y,s.walls,3.5))continue;
  const own=k>0&&rand()<.34;s.bullets.push({id:s.nextBullet++,x,y,vx:u*420,vy:v*420,age:.47+k*.62,owner:own?i:1-i,bounces:own?1:0,trail:[]});placed=true;break;
  }if(!placed)return null;
 }
 return s;
}
function reset(s){return {...s,tanks:s.tanks.map(t=>({...t})),bullets:s.bullets.map(b=>({...b,trail:[]})),events:[]};}
function escape(base,j,k,at,bot){
 const s=reset(base),i=s.seed%2,t=s.tanks[i],act=[still,still];let f;if(bot)f=bot({id:i,seed:s.seed});
 for(let frame=0;frame<60&&!s.done;frame++){
 if(frame%6===0)act[i]=bot?f(observation(s,i)):(dirs[frame<at?j:k]||still);step(s,act);
 }return t.hp===1&&s.frame===60;
}
function suite(){return JSON.parse(readFileSync('bots/gpt-6-3-astra-v2/training/drills-fixed.json')).fixtures;}
function finish(seed,map,bot){
 // At the terminal frame the target is at most 14.2 units from its original point.
 // Standing still and firing on axis reaches within 5.65 units of that point by frame 6.
 const s=createMatch({seed,map,duration:60}),i=seed%2,t=s.tanks[i],e=s.tanks[1-i],r=rng(seed+map.length*3187),delay=1+(seed%3),far=25+7*(7-delay)+5.65,dist=far-8*r(),axis=r()*T-P;
 const dx=Math.cos(axis),dy=Math.sin(axis);for(;;){t.x=60+r()*1160;t.y=60+r()*680;e.x=t.x+dx*dist;e.y=t.y+dy*dist;if(validPosition(t.x,t.y,s.walls,33)&&validPosition(e.x,e.y,s.walls,33)&&lineClear(t.x,t.y,e.x,e.y,s.walls,8))break;}
 const v=r()*T-P;t.hp=1;t.cooldown=delay===1?0:delay/60-.001;t.angle=axis+(r()-.5)*1.98*delay*5.8/60;t.angle=Math.atan2(Math.sin(t.angle),Math.cos(t.angle));
 Object.assign(e,{hp:1,cooldown:.38,vx:142*Math.cos(v),vy:142*Math.sin(v),bodyAngle:v,angle:Math.atan2(-dy,-dx)});
 const a=bot?bot({id:i,seed})(observation(s,i)):{...still,aimAngle:axis,fire:true};let wins=0;
 for(const b of [still,...dirs]){const st=reset(s);for(let f=0;f<6&&!st.done;f++)step(st,i?[b,a]:[a,b]);if(st.winner===i)wins++;}
 return wins;
}
export {suite,escape,finish,make};
