import {lineClear,validPosition,rayRect,wrap,clamp} from '../../src/engine.js';

export const metadata={name:'Cursor Grok 4.6',author:'Cursor Grok 4.6',model:'cursor-grok-4.6',version:'1.0.0'};
export const CONFIG={range:180,lead:.35,dodgeWeight:2000,horizon:1.05,wallLookahead:36,strafe:.9,danger:38,closeDist:110,closePenalty:200,fireAlign:.08};

function route(o){
  const s=o.self,e=o.opponent,pad=o.rules.tankRadius+9,nodes=[{x:s.x,y:s.y},{x:e.x,y:e.y}];
  for(const w of o.walls)for(const x of[w.x-pad,w.x+w.w+pad])for(const y of[w.y-pad,w.y+w.h+pad])if(validPosition(x,y,o.walls))nodes.push({x,y});
  const n=nodes.length,dist=Array(n).fill(Infinity),prev=Array(n).fill(-1),done=Array(n).fill(false);
  dist[0]=0;
  for(let k=0;k<n;k++){
    let u=-1;
    for(let i=0;i<n;i++)if(!done[i]&&(u<0||dist[i]<dist[u]))u=i;
    if(u<0||!Number.isFinite(dist[u])||u===1)break;
    done[u]=true;
    for(let v=0;v<n;v++){
      if(done[v]||v===u)continue;
      const a=nodes[u],b=nodes[v];
      if(!lineClear(a.x,a.y,b.x,b.y,o.walls,o.rules.tankRadius+2))continue;
      const d=dist[u]+Math.hypot(a.x-b.x,a.y-b.y);
      if(d<dist[v]){dist[v]=d;prev[v]=u;}
    }
  }
  if(prev[1]<0)return null;
  let u=1;while(prev[u]>0)u=prev[u];
  return nodes[u];
}

function intercept(s,e,speed,lead){
  const dx=e.x-s.x,dy=e.y-s.y,vx=e.vx*lead,vy=e.vy*lead,a=vx*vx+vy*vy-speed*speed,b=2*(dx*vx+dy*vy),c=dx*dx+dy*dy,D=b*b-4*a*c;
  let t=Math.hypot(dx,dy)/speed;
  if(D>=0&&Math.abs(a)>1e-6){
    const r1=(-b-Math.sqrt(D))/(2*a),r2=(-b+Math.sqrt(D))/(2*a);
    const roots=[r1,r2].filter(x=>x>0);
    if(roots.length)t=Math.min(...roots);
  }
  return{x:e.x+vx*Math.min(t,2),y:e.y+vy*Math.min(t,2)};
}

function bounceBack(o,aim){
  const r=o.rules,s=o.self,mx=Math.cos(aim),my=Math.sin(aim);
  const x=s.x+mx*(r.tankRadius+8),y=s.y+my*(r.tankRadius+8),vx=mx*r.bulletSpeed,vy=my*r.bulletSpeed,horizon=.65;
  const dx=vx*horizon,dy=vy*horizon;let hit=null;
  const add=h=>{if(h&&h.t>=0&&h.t<=1&&(!hit||h.t<hit.t))hit=h;};
  if(dx<0)add({t:(8+r.bulletRadius-x)/dx,nx:1,ny:0});
  if(dx>0)add({t:(o.width-8-r.bulletRadius-x)/dx,nx:-1,ny:0});
  if(dy<0)add({t:(8+r.bulletRadius-y)/dy,nx:0,ny:1});
  if(dy>0)add({t:(o.height-8-r.bulletRadius-y)/dy,nx:0,ny:-1});
  for(const w of o.walls)add(rayRect(x,y,dx,dy,{x:w.x-r.bulletRadius,y:w.y-r.bulletRadius,w:w.w+2*r.bulletRadius,h:w.h+2*r.bulletRadius}));
  if(!hit||hit.t*horizon>.4)return false;
  const bx=x+dx*hit.t,by=y+dy*hit.t,dot=vx*hit.nx+vy*hit.ny,rx=vx-2*dot*hit.nx,ry=vy-2*dot*hit.ny;
  const sx=s.x-bx,sy=s.y-by,closing=rx*sx+ry*sy;if(closing<=0)return false;
  const tau=closing/(r.bulletSpeed*r.bulletSpeed);if(tau<0||tau>.85)return false;
  return Math.hypot(sx-rx*tau,sy-ry*tau)<36;
}

function forecast(o){
  const segments=[];
  for(const bullet of o.bullets){
    let x=bullet.x,y=bullet.y,vx=bullet.vx,vy=bullet.vy,start=0,bounces=bullet.bounces;
    const end=Math.min(CONFIG.horizon,o.rules.bulletLifetime-bullet.age),radius=o.rules.bulletRadius;
    for(let k=0;k<5&&start<end;k++){
      const length=end-start,dx=vx*length,dy=vy*length;let hit=null;
      const add=h=>{if(h&&h.t>=0&&h.t<=1&&(!hit||h.t<hit.t))hit=h;};
      if(dx<0)add({t:(8+radius-x)/dx,nx:1,ny:0});
      if(dx>0)add({t:(o.width-8-radius-x)/dx,nx:-1,ny:0});
      if(dy<0)add({t:(8+radius-y)/dy,nx:0,ny:1});
      if(dy>0)add({t:(o.height-8-radius-y)/dy,nx:0,ny:-1});
      for(const w of o.walls)add(rayRect(x,y,dx,dy,{x:w.x-radius,y:w.y-radius,w:w.w+2*radius,h:w.h+2*radius}));
      const finish=hit?start+length*hit.t:end;
      if(bullet.owner!==o.self.id||bounces>0)segments.push({x,y,vx,vy,start,end:finish,own:bullet.owner===o.self.id});
      if(!hit)break;
      x+=dx*hit.t;y+=dy*hit.t;
      const dot=vx*hit.nx+vy*hit.ny;vx-=2*dot*hit.nx;vy-=2*dot*hit.ny;
      x+=hit.nx*.03;y+=hit.ny*.03;start=finish;bounces++;
      if(bounces>o.rules.maxBounces)break;
    }
  }
  return segments;
}

export function createController({id=0}={}){
  let waypoint=null,nextPath=0,lastPos=null,stuck=0;
  return o=>{
    const s=o.self,e=o.opponent,r=o.rules,dx=e.x-s.x,dy=e.y-s.y,d=Math.hypot(dx,dy)||1;
    const visible=lineClear(s.x,s.y,e.x,e.y,o.walls,4);
    if(lastPos&&Math.hypot(s.x-lastPos.x,s.y-lastPos.y)<2)stuck++;else stuck=0;
    lastPos={x:s.x,y:s.y};
    if(!visible&&(o.time>=nextPath||!waypoint||Math.hypot(s.x-waypoint.x,s.y-waypoint.y)<30||stuck>4)){
      waypoint=route(o);nextPath=o.time+.4;
    }
    let px,py;
    const orbit=Math.sin(o.time*.42+id*1.7)>0?1:-1;
    if(visible){
      const radial=clamp((d-CONFIG.range)/90,-1,1);
      let sx=-dy/d*orbit,sy=dx/d*orbit;
      if(e.cooldown<.08){const ax=Math.cos(e.angle),ay=Math.sin(e.angle);sx=-ay*orbit;sy=ax*orbit;}
      px=dx/d*radial+sx*CONFIG.strafe;py=dy/d*radial+sy*CONFIG.strafe;
    }else{px=(waypoint?.x??e.x)-s.x;py=(waypoint?.y??e.y)-s.y;}
    const plen=Math.hypot(px,py)||1;px/=plen;py/=plen;
    const dangers=forecast(o);
    let best={score:-Infinity,x:0,y:0};
    for(let i=0;i<25;i++){
      const angle=i*Math.PI/12,mx=i===24?0:Math.cos(angle),my=i===24?0:Math.sin(angle);
      if(!validPosition(s.x+mx*CONFIG.wallLookahead,s.y+my*CONFIG.wallLookahead,o.walls))continue;
      let score=(mx*px+my*py)*55;
      if(!validPosition(s.x+mx*90,s.y+my*90,o.walls))score-=18;
      for(const b of dangers){
        const rx=b.x-s.x-mx*r.tankSpeed*b.start,ry=b.y-s.y-my*r.tankSpeed*b.start;
        const vx=b.vx-mx*r.tankSpeed,vy=b.vy-my*r.tankSpeed;
        const t=clamp(-(rx*vx+ry*vy)/(vx*vx+vy*vy||1),0,b.end-b.start);
        const closest=Math.hypot(rx+vx*t,ry+vy*t);
        const zone=CONFIG.danger+(b.own?10:0);
        if(closest<zone)score-=CONFIG.dodgeWeight*(b.own?1.2:1)*((zone-closest)/zone)**2*Math.exp(-(t+b.start)*1.3);
      }
      const future=Math.hypot(s.x+mx*65-e.x,s.y+my*65-e.y);
      if(future<CONFIG.closeDist)score-=CONFIG.closePenalty;
      if(score>best.score)best={score,x:mx,y:my};
    }
    const target=intercept(s,e,r.bulletSpeed,CONFIG.lead);
    const aim=Math.atan2(target.y-s.y,target.x-s.x);
    const clear=lineClear(s.x,s.y,target.x,target.y,o.walls,5);
    const fire=clear&&Math.abs(wrap(aim-s.angle))<CONFIG.fireAlign&&!bounceBack(o,aim);
    return{moveX:best.x,moveY:best.y,aimAngle:aim,fire};
  };
}
