// GPT 6.3 Astra | Agent Arena v1. No dependencies, no state shared between matches.
export const metadata = {name:'GPT 6.3 Astra v2', model:'gpt-6.3-astra', version:'2.0.0'};
const TUNE = {"range": 113.818, "punish": 70.117, "commit": 129.521, "lead": 0.837, "weave": 0.669, "far": 235.189, "caution": 2, "pace": 1.371, "bias": 0.05, "pressure": 0.71, "gap": 0.095, "guard": 0.935, "reset": 1.118, "probe": 0.934, "halt": 0.281, "sidestep": 0.812};
// Recovery parameters are fitted separately from the tied and leading policy.
const RECOVER = {"rush": 2.623, "capture": 88.1194, "risk": 1.8282, "side": 0.3723, "cut": 0.5355, "drift": 0.8819, "release": 147.3845, "gap": 0.1845, "long": 186.4987, "aim": 0.6252, "learn": 0.5002, "press": 0.328};
const {abs,min,max,sin,cos,sqrt,atan2,ceil,PI}=Math;
const clip=(n,l,h)=>n<l?l:n>h?h:n;
const length=(x,y)=>sqrt(x*x+y*y);
const diff=(a,b)=>{let d=a-b;while(d>PI)d-=2*PI;while(d< -PI)d+=2*PI;return d;};
const directions=Array.from({length:32},(_,i)=>[cos(i*PI/16),sin(i*PI/16)]);
const exits=directions.filter((_,i)=>i%2===0);

// Return the distance as a fraction of the proposed displacement, or 2 for clear.
function entry(x,y,dx,dy,w,r){
  let ax=w.x-r-x,bx=w.x+w.w+r-x,ay=w.y-r-y,by=w.y+w.h+r-y;
  if(max(0,dx)<ax||min(0,dx)>bx||max(0,dy)<ay||min(0,dy)>by)return 2;
  const a=dx>0?ax/dx:dx<0?bx/dx:-Infinity,b=dx>0?bx/dx:dx<0?ax/dx:Infinity;
  const c=dy>0?ay/dy:dy<0?by/dy:-Infinity,d=dy>0?by/dy:dy<0?ay/dy:Infinity;
  return max(a,c)<=min(b,d)?max(0,a,c):2;
}
function clear(x,y,X,Y,walls,r){for(const w of walls)if(entry(x,y,X-x,Y-y,w,r)<=1)return false;return true;}
function free(x,y,ws,r=17){
  for(const w of ws){const a=max(0,w.x-x,x-w.x-w.w),b=max(0,w.y-y,y-w.y-w.h);if(a*a+b*b<r*r-1e-7)return false;}
  return true;
}
function navigate({walls:ws,width:W,height:H}){
  const nodes=[];
  for(const w of ws)for(const x of [w.x-21,w.x+w.w+21])for(const y of [w.y-21,w.y+w.h+21])
    if(free(x,y,ws,18))nodes.push({x,y});
  const paths=nodes.map(a=>nodes.map(b=>clear(a.x,a.y,b.x,b.y,ws,17)?length(a.x-b.x,a.y-b.y):1e6));
  for(let k=0;k<paths.length;k++)for(const pi of paths)
    for(let j=0;j<pi.length;j++)pi[j]=min(pi[j],pi[k]+paths[k][j]);
  function route(m,e,escape){
    const visible=clear(m.x,m.y,e.x,e.y,ws,16.99);
    if(!escape&&visible)return e;
    const direct=nodes.map(p=>clear(e.x,e.y,p.x,p.y,ws,16.9)?length(e.x-p.x,e.y-p.y):1e6);
    const dist=paths.map(row=>{let best=1e6;for(let j=0;j<row.length;j++)best=min(best,row[j]+direct[j]);return best;});
    let best=1e7,goal=e;
    if(!visible)for(let i=0;i<nodes.length;i++){
      const p=nodes[i],d=length(p.x-m.x,p.y-m.y);
      if(d<2||!clear(m.x,m.y,p.x,p.y,ws,16.8))continue;
      if(d+dist[i]<best){best=d+dist[i];goal=p;}
    }
    if(!escape)return goal;
    // Score escape corridors by the pursuer's shortest route, not Euclidean range.
    best=-1e9;
    for(const [u,v] of exits){
      const X=m.x+u*210,Y=m.y+v*210;
      let f=1;
      if(X<27||X>W-27)f=min(f,((X<27?27:W-27)-m.x)/(u*210));
      if(Y<27||Y>H-27)f=min(f,((Y<27?27:H-27)-m.y)/(v*210));
      for(const w of ws)f=min(f,entry(m.x,m.y,u*210,v*210,w,17));
      if(f<.12)continue;
      const x=m.x+u*(210*f-1),y=m.y+v*(210*f-1);
      let d=clear(x,y,e.x,e.y,ws,16.8)?length(x-e.x,y-e.y):1e6;
      for(let i=0;i<nodes.length;i++){
        const p=nodes[i],a=dist[i]+length(x-p.x,y-p.y);
        if(a<d&&clear(x,y,p.x,p.y,ws,16.8))d=a;
      }
      if(d>=1e6)d=length(x-e.x,y-e.y);
      const margin=min(x-25,W-25-x,y-25,H-25-y,140);
      const score=d+margin*.46+f*60+(m.vx*u+m.vy*v)*.21;
      if(score>best){best=score;goal={x,y};}
    }
    return goal;
  }
  return route;
}

// Unfold each observed trajectory until it expires or leaves the planning horizon.
// Store only pieces that can overlap the player's reachable disk. Times are frames.
function predict(b,o,list){
  const {self:m,walls:ws,width:W,height:H,rules:R}=o;
  let x=b.x,y=b.y,u=b.vx/60,v=b.vy/60,k=b.bounces,t=0;
  const life=min(68,Math.floor((R.bulletLifetime-b.age)*60+.000001)+1);
  if(length(x-m.x,y-m.y)>life*(R.bulletSpeed+R.tankSpeed)/60+36)return;
  while(t<life-1e-7&&k<=R.maxBounces){
    const tx=u>0?(W-11-x)/u:u<0?(11-x)/u:1e6,ty=v>0?(H-11-y)/v:v<0?(11-y)/v:1e6;
    let dt=min(tx,ty,life-t),vertical=tx<=ty;
    for(const w of ws){
      const f=entry(x,y,u*dt,v*dt,w,3);
      if(f>1)continue;
      dt*=f;
      const X=x+u*dt;
      vertical=abs(X-w.x+3)<1e-5||abs(X-w.x-w.w-3)<1e-5;
    }
    if(k||b.owner!==m.id){
      const d=clip(((m.x-x)*u+(m.y-y)*v)/49,0,dt);
      if(length(x+u*d-m.x,y+v*d-m.y)<(t+dt)*2.37+42)
        list.push({x:x-m.x-u*t,y:y-m.y-v*t,u,v,t,end:t+dt});
    }
    x+=u*dt;y+=v*dt;t+=dt;k++;
    if(vertical){u=-u;x+=u>0?.02:-.02;}else{v=-v;y+=v>0?.02:-.02;}
  }
}
// A continuous closest approach test with a half-frame offset for move-before-hit.
function risk(segments,x,y,u,v,start,stop){
  let cost=0;
  for(const b of segments){
    const lo=max(start,b.t),hi=min(stop,b.end);if(lo>=hi)continue;
    const X=b.x-x+u*(start-.5),Y=b.y-y+v*(start-.5),a=b.u-u,c=b.v-v;
    const t=clip(-(X*a+Y*c)/(a*a+c*c),lo,hi),dx=X+a*t,dy=Y+c*t,d2=dx*dx+dy*dy;
    if(d2>1296)continue;
    const r=sqrt(d2),urgency=1/(1+t*t*.011);
    cost+=urgency*(max(0,30-r)**2*.023+(r<21.25?450+6*(21.25-r):0));
  }
  return cost;
}
// Exact six-frame wall sliding in the first decision, then check each branch
// against obstacles before extrapolating it. A collision must never count as a dodge.
function walk(x,y,u,v,near,W,H){
  if(!near.length)return [clip(x+6*u,25,W-25),clip(y+6*v,25,H-25)];
  const X=clip(x+6*u,25,W-25),Y=clip(y+6*v,25,H-25);
  if(free(X,Y,near)&&free(X,y,near)&&free(x,Y,near))return [X,Y];
  for(let i=0;i<6;i++){
    const px=clip(x+u,25,W-25);if(free(px,y,near))x=px;
    const py=clip(y+v,25,H-25);if(free(x,py,near))y=py;
  }
  return [x,y];
}
function steer(o,segments,dx,dy,p,desperate){
  const {self:m,opponent:e,width:W,height:H,walls:ws,rules:R}=o,S=R.tankSpeed/60;
  const nearby=ws.filter(w=>m.x>w.x-92&&m.y>w.y-92&&m.x<w.x+w.w+92&&m.y<w.y+w.h+92);
  let best=-1e9,out=[0,0];const choices=[];
  const n=length(dx,dy)||1,ex=m.x-e.x,ey=m.y-e.y,D=length(ex,ey)||1;
  const wait=max(1,ceil(e.cooldown*60-1e-6)),angle=atan2(ey,ex);
  const cone=diff(e.angle,angle),arc=wait*R.turretSpeed/60;
  const possible=!desperate&&D<183&&wait<=6&&abs(cone)<arc+.55&&clear(m.x,m.y,e.x,e.y,ws,-4);
  const edge=min(m.x-25,W-25-m.x,m.y-25,H-25-m.y);
  const constrained=edge<72||nearby.length;
  const room=(x,y)=>{
    let space=min(x-25,W-25-x,y-25,H-25-y,58);
    for(const w of nearby){
      const a=max(0,w.x-x,x-w.x-w.w),b=max(0,w.y-y,y-w.y-w.h);
      space=min(space,sqrt(a*a+b*b)-17);
    }
    return space;
  };
  const initialSpace=room(m.x,m.y);
  // Evaluate five successive legal displacements, respecting axis sliding on every leg.
  // The terminal cost is deliberately softer: another decision is possible in 100 ms.
  const futureCost=(x,y,u,v,t,bound)=>{
    if(!constrained)return risk(segments,x-m.x,y-m.y,u,v,t,30)+min(.65,risk(segments,x-m.x,y-m.y,u,v,30,68));
    let c=0;
    for(;t<30;t+=6){
      const [X,Y]=walk(x,y,u,v,nearby,W,H);
      c+=risk(segments,x-m.x,y-m.y,(X-x)/6,(Y-y)/6,t,t+6);
      if(c>bound)return c;
      x=X;y=Y;
    }
    return c+min(.65,risk(segments,x-m.x,y-m.y,u,v,30,68));
  };
  const lead=clip(((m.vy*ex-m.vx*ey)/D)*.105/D,-.32,.32);
  const likely=clip(lead*.48,cone-arc,cone+arc);
  const approach=clip((e.vx*ex+e.vy*ey)/(D*142),-.6,1);
  const latent=wait>6&&wait<=17&&D<166&&abs(cone)<arc+.27&&!desperate;
  const px=ex/D,py=ey/D;
  const clutter=segments.filter(b=>{
    const t=clip(-(b.x*b.u+b.y*b.v)/49,max(6,b.t),min(24,b.end));
    return b.end>6&&b.t<24&&length(b.x+t*b.u,b.y+t*b.v)<82;
  });
  // Estimate remaining lateral clearance on both sides of a hypothetical new
  // shot. Existing projectiles and walls can remove either of those exits.
  function reserve(x,y,run,sign){
    const ideal=run*.359;
    if(!clutter.length&&initialSpace>ideal+16)return ideal;
    let best=0;
    for(const f of [.34,-.28,.79]){
      const g=sqrt(1-f*f)*sign;
      const a=(px*f-py*g)*S,b=(py*f+px*g)*S;
      const [X,Y]=walk(x,y,a,b,nearby,W,H);
      const ux=(X-x)/6,uy=(Y-y)/6;
      const lateral=sign*(uy*px-ux*py),closing=7-ux*px-uy*py;
      let room=lateral*run/closing;
      if(room<=best)continue;
      if(run>6*closing&&initialSpace<60){
        const [x2,y2]=walk(X,Y,a,b,nearby,W,H);
        const left=run-6*closing;
        room=6*lateral+sign*((y2-Y)*px-(x2-X)*py)*left/(42-(x2-X)*px-(y2-Y)*py);
      }
      if(clutter.length){
        const c=risk(clutter,x-m.x,y-m.y,ux,uy,6,min(22,6+run/closing+2));
        if(c>4)room*=.25;else room-=min(5,c*2);
      }
      best=max(best,room);
      if(best>ideal-.25)break;
    }
    return best;
  }
  for(const vec of [[dx/n,dy/n],...directions,[0,0]]){
    const [a,b]=vec;
    const [x,y]=walk(m.x,m.y,a*S,b*S,nearby,W,H);
    const u=(x-m.x)/6,v=(y-m.y)/6;
    const progress=(u*dx+v*dy)/(S*n);
    let base=progress+.055*(u*u+v*v)/(S*S);
    if(initialSpace<54&&D<480){
      const more=room(x,y)-initialSpace;
      base+=p.guard*more*(initialSpace<23?.041:.015);
    }
    if(possible){
      // Can a new shot cover every escape when the next action becomes available?
      const along=D+(u*ex+v*ey)*6/D,across=(v*ex-u*ey)*6/D;
      const run=along-67+7*(wait-1)-2.37*wait*max(0,approach);
      if(run<105){
        const left=reserve(x,y,run,1),right=reserve(x,y,run,-1);
        const centre=across+(left-right)/2;
        const half=(left+right)/2;
        const ideal=half+max(0,abs(centre-along*cone)-along*arc-2.37*wait);
        const expect=half+abs(centre-along*likely);
        const head=half+abs(centre-along*clip(0,cone-arc,cone+arc));
        base-=p.caution*(.31*max(0,22.4-ideal)+.26*max(0,26-expect)+.18*max(0,25-head));
        if(run<72)base+=p.sidestep*.045*min(14,abs(across));
      }
    }
    if(latent){
      const predicted=D+6*(u*px+v*py)-14.2*max(0,approach);
      const danger=119+(m.cooldown>e.cooldown+.03?7:0)-max(0,wait-7)*2.2;
      base-=p.reset*.23*max(0,danger-predicted);
    }
    let score=base;
    if(segments.length){
      base-=risk(segments,0,0,u,v,0,6)*2.1;
      score=base;
      if(base>best)score-=futureCost(x,y,a*S,b*S,6,base-best);
      choices.push({vec,base,u,v,x,y});
    }
    if(score>best){best=score;out=vec;}
  }
  if(segments.length&&best<.81){
    // A second turn can thread a gap that no single heading can clear.
    let top=best;
    for(const c of choices){
      if(c.base+.18<top)continue;
      for(const [a,b] of exits){
        const bonus=.18*(a*dx+b*dy)/n;
        if(c.base+bonus<=top)continue;
        const score=c.base+bonus-futureCost(c.x,c.y,a*S,b*S,6,c.base+bonus-top);
        if(score>top){top=score;out=c.vec;}
      }
    }
    if(top < -12){
      // Emergency beam: keep distinct positions so that a narrow safe corridor
      // is not pruned just because every straight continuation eventually fails.
      let frontier=choices;
      for(let step=6;step<30;step+=6){
        const cells=new Map();
        for(const c of frontier)for(const [a,b] of exits){
          const [x,y]=walk(c.x,c.y,a*S,b*S,nearby,W,H);
          const loss=risk(segments,c.x-m.x,c.y-m.y,(x-c.x)/6,(y-c.y)/6,step,step+6);
          const base=c.base-loss+.07*(a*dx+b*dy)/n;
          const key=Math.round(x/6)*200+Math.round(y/6);
          if(!cells.has(key)||cells.get(key).base<base)cells.set(key,{x,y,base,vec:c.vec});
        }
        frontier=[...cells.values()].sort((a,b)=>b.base-a.base).slice(0,35);
      }
      if(frontier[0]?.base>top)out=frontier[0].vec;
    }
  }
  return out;
}

// Online, match-local motion model. Similar recent situations vote on the next
// displacement in line-of-centres coordinates; no access to the opponent's action.
function learner(){
  const memory=[];let last,prevX=0,prevY=0;
  return (m,e,nx,ny,D)=>{
    const r=(e.vx*nx+e.vy*ny)/142,l=(e.vy*nx-e.vx*ny)/142;
    const a=(m.vx*nx+m.vy*ny)/142,b=(m.vy*nx-m.vx*ny)/142;
    if(last){
      last.outR=((e.x-prevX)*last.nx+(e.y-prevY)*last.ny)/14.2;
      last.outL=((e.y-prevY)*last.nx-(e.x-prevX)*last.ny)/14.2;
      memory.push(last);if(memory.length>95)memory.shift();
    }
    const f={nx,ny,r,l,a,b,D,cd:m.cooldown,cd2:e.cooldown,pl:last?.l||0,pr:last?.r||0};
    last=f;prevX=e.x;prevY=e.y;
    let total=1.3,rad=r*1.3,lat=l*1.3;
    if(D<310)for(const h of memory){
      if(abs(h.D-D)>82)continue;
      const delta=(h.r-r)**2+(h.l-l)**2+((h.D-D)/43)**2+3*((h.cd-f.cd)**2+(h.cd2-f.cd2)**2)
        +.25*((h.pl-f.pl)**2+(h.pr-f.pr)**2)+.15*((h.a-a)**2+(h.b-b)**2);
      if(delta>3)continue;
      const w=1/(.45+delta)**2;
      total+=w;rad+=w*h.outR;lat+=w*h.outL;
    }
    return [rad/total,lat/total];
  };
}

// Check each frame of the escape, including move-before-hit ordering and wall
// sliding. A certificate covers visible trajectories, not future enemy decisions.
function safety(){
  const stop=[0,0], alternatives=[...exits,stop];
  let last=[];
  return (o,known,action,delay)=>{
    const {self:m,rules:R,walls:ws,width:W,height:H}=o;
    const speed=R.tankSpeed/60,radius=R.tankRadius+R.bulletRadius;
    const limit=min(60,Math.round(o.timeRemaining*60));
    const proposed=[action.moveX,action.moveY],pieces=[];
    let final=0;
    function add(b,shift,own){
      const lo=max(0,b.t+shift),hi=min(limit,b.end+shift);
      if(hi<=lo)return;
      const x=b.x-b.u*shift,y=b.y-b.v*shift;
      const tc=clip(-(x*b.u+y*b.v)/(b.u*b.u+b.v*b.v),lo,hi);
      if(length(x+tc*b.u,y+tc*b.v)>hi*speed+radius+3)return;
      for(let i=Math.floor(lo);i<hi;i++){
        const t=max(i,lo),dt=min(i+1,hi)-t;
        const X=x+b.u*t,Y=y+b.v*t,r=(i+1)*speed+radius+8;
        if(X*X+Y*Y>r*r)continue;
        const row=pieces[i]??=[];
        row.push({X:X+m.x,Y:Y+m.y,u:b.u,v:b.v,dt,own});final=max(i+1,final);
      }
    }
    for(const b of known)add(b,0,false);
    if(action.fire){
      let x=m.x,y=m.y;
      for(let k=0;k<delay;k++){
        const X=clip(x+speed*action.moveX,25,W-25);if(free(X,y,ws))x=X;
        const Y=clip(y+speed*action.moveY,25,H-25);if(free(x,Y,ws))y=Y;
      }
      const arc=delay*R.turretSpeed/60,alpha=m.angle+clip(diff(action.aimAngle,m.angle),-arc,arc);
      const u=cos(alpha),v=sin(alpha),tmp=[];
      predict({x:x+25*u,y:y+25*v,vx:u*R.bulletSpeed,vy:v*R.bulletSpeed,age:0,bounces:0,owner:m.id},o,tmp);
      for(const b of tmp)add(b,delay-1,true);
    }
    if(!final){last=[];return action;}
    const near=ws.filter(w=>m.x>w.x-165&&m.x<w.x+w.w+165&&m.y>w.y-165&&m.y<w.y+w.h+165);
    const horizon=ceil(final/6),origin=[m.x,m.y];
    function trace(point,dir,start,end,ignore){
      let x=point[0],y=point[1];const dx=dir[0]*speed,dy=dir[1]*speed;
      for(let i=start;i<end;i++){
        const X=clip(x+dx,25,W-25);if(!near.length||free(X,y,near))x=X;
        const Y=clip(y+dy,25,H-25);if(!near.length||free(x,Y,near))y=Y;
        const row=pieces[i];if(!row)continue;
        for(const b of row){
          if(ignore&&b.own)continue;
          const px=x-b.X,py=y-b.Y,t=clip((px*b.u+py*b.v)/49,0,b.dt);
          if((px-b.u*t)**2+(py-b.v*t)**2<=(radius+.001)**2)return null;
        }
      }
      return [x,y];
    }
    function solution(d,ignore){
      const at=trace(origin,d,0,6,ignore);if(!at)return null;
      if(horizon<=1||trace(at,d,6,final,ignore))return Array(horizon).fill(d);
      if(last.length){
        let pos=at;const plan=[d];
        for(let i=1;i<horizon&&pos;i++){
          const v=last[min(i,last.length-1)];pos=trace(pos,v,i*6,i*6+6,ignore);plan.push(v);
        }
        if(pos)return plan;
      }
      for(const v of alternatives)if(trace(at,v,6,final,ignore))return [d,...Array(horizon-1).fill(v)];
      return null;
    }
    let plan=solution(proposed,false);
    if(!plan&&action.fire){plan=solution(proposed,true);if(plan)action.fire=false;}
    if(!plan){
      // Prefer the previous verified tail over an untested change of direction.
      if(last.length)plan=solution(last[0],true);
      const a=Math.round(atan2(proposed[1],proposed[0])*16/PI);
      for(let k=0;k<32&&!plan;k++)plan=solution(directions[(a+(k%2?1:-1)*ceil(k/2)+64)%32],true);
      if(!plan)plan=solution(stop,true);
      if(!plan&&final>12){
        // Rescue paths that require holding a direction for two or more turns.
        search:for(const n of [12,18,24])for(const d of exits){
          if(n>=final)continue;
          const at=trace(origin,d,0,n,true);if(!at)continue;
          for(const v of alternatives)if(trace(at,v,n,final,true)){
            plan=[...Array(n/6).fill(d),...Array(horizon-n/6).fill(v)];break search;
          }
        }
      }
      if(plan){action.moveX=plan[0][0];action.moveY=plan[0][1];action.fire=false;}
    }
    last=plan?plan.slice(1):[];
    return action;
  };
}

export function createController({id,seed}){
  const shield=safety();
  const learn=learner(),k=RECOVER;
  const chase={...TUNE,range:k.capture,caution:k.risk,weave:k.side,commit:k.release,gap:k.gap,far:k.long,lead:k.aim,probe:k.learn,pressure:k.press};
  let route,side=((seed*13+id)&1)?1:-1,oldX=0,oldY=0,stall=0,orbit=0,avgX=0,avgY=0,quiet=0;
  return o=>{
    const {self:m,opponent:e,walls:ws,rules:R}=o;
    route??=navigate(o);
    const X=e.x-m.x,Y=e.y-m.y,D=length(X,Y)||1,nx=X/D,ny=Y/D,axis=atan2(Y,X);
    // A stationary launch covers the target's entire next reachable disk when
    // endpoint error plus one decision of travel fits inside the hit radius.
    const fireFrame=max(1,ceil((m.cooldown-1e-8)*60));
    const guaranteed=R.tankRadius+8+R.bulletSpeed*(7-fireFrame)/60+R.tankRadius+R.bulletRadius-R.tankSpeed*.1;
    if(e.hp===1&&e.cooldown>.1&&fireFrame<=6&&D<=guaranteed&&D>2*R.tankRadius+R.tankSpeed*.1&&
       abs(diff(axis,m.angle))<=R.turretSpeed*fireFrame/60&&clear(m.x,m.y,e.x,e.y,ws,5)&&
       o.bullets.every(b=>length(b.x-m.x,b.y-m.y)>R.bulletSpeed*.1+R.tankRadius+R.bulletRadius+1)&&
       o.bullets.filter(b=>b.owner===id).length<R.maxBullets)
      return {moveX:0,moveY:0,aimAngle:axis,fire:true};
    const [rad,lat]=learn(m,e,nx,ny,D);
    const clearShot=clear(m.x,m.y,e.x,e.y,ws,3.1);
    avgX=avgX*.52+e.vx*.48;avgY=avgY*.52+e.vy*.48;
    const ahead=m.hp>e.hp,behind=m.hp<e.hp;
    const p=behind?chase:TUNE;
    const attack=behind&&o.timeRemaining<k.rush;
    quiet=abs(m.lastHit-o.time)<.11||abs(e.lastHit-o.time)<.11||D>245?0:quiet+1;
    const LOS=clearShot&&D<370;
    const turn=max(0,(abs(diff(e.angle,axis+PI))-.18)/R.turretSpeed);
    const reload=max(e.cooldown,turn),mine=max(m.cooldown,(abs(diff(m.angle,axis))-.16)/R.turretSpeed);
    const advantage=reload-mine;
    if(length(oldX-m.x,oldY-m.y)<4)stall++;else stall=0;
    oldX=m.x;oldY=m.y;
    if(stall>=3){side=-side;stall=0;orbit=0;}
    const approach=-(e.vx*nx+e.vy*ny)/R.tankSpeed;
    const safe=reload>p.gap&&advantage>.09;
    const escape=ahead&&!attack;
    let pursuit=e;
    if(!ahead&&D>(behind?155:300)){
      const leadX=clip(e.x+avgX*(behind?k.cut:.77),25,o.width-25),leadY=clip(e.y+avgY*(behind?k.cut:.77),25,o.height-25);
      if(clear(e.x,e.y,leadX,leadY,ws,17))pursuit={x:leadX,y:leadY};
    }
    const goal=route(m,pursuit,escape);
    let dx=goal.x-m.x,dy=goal.y-m.y;
    const dl=length(dx,dy)||1;dx/=dl;dy/=dl;
    if((LOS||D<153&&clear(m.x,m.y,e.x,e.y,ws,-6))&&!escape&&D<255){
      const pulse=quiet>18?sin(quiet*.23)*18*p.pace:0;
      const target=attack?73:safe?p.punish-55*advantage:p.range+max(0,mine-reload)*83-pulse-(behind?8:0);
      let close=clip((D-target)/30,-1,1);
      if(safe&&D>85)close=max(close,.86);
      if(reload<.22&&D<170)close=min(close,(D-123+reload*95)/17);
      if(!safe&&D<target+25)close-=max(0,approach)*.31;
      const lateral=(-ny*m.vx+nx*m.vy)/R.tankSpeed;
      if(--orbit<=0){
        if(abs(lateral)>.24)side=lateral>0?-1:1;else side=-side;
        orbit=reload<.11?2+((o.frame/6+seed)%3):5;
      }
      const swing=side*max(.06,sqrt(max(0,1-close*close)))*(safe?.3:1)*p.weave*1.8;
      dx=nx*close-ny*swing;dy=ny*close+nx*swing;
      if(behind&&D>112){
        const drift=k.drift*clip((D-112)/60,0,1);
        dx+=drift*avgX/142;dy+=drift*avgY/142;
      }
    }
    const time=clip((D-25)/420,.035,2.5),short=D<195;
    const horizon=short?min(time,.104)*p.lead:min(time,.52)*.8;
    const blend=short?p.bias:0;
    const vx=(e.vx*.72+avgX*.28)*(1-blend)+142*(nx*rad-ny*lat)*blend;
    const vy=(e.vy*.72+avgY*.28)*(1-blend)+142*(ny*rad+nx*lat)*blend;
    let ax=clip(e.x+vx*horizon,25,o.width-25),ay=clip(e.y+vy*horizon,25,o.height-25);
    if(D<169&&D>71){
      // Blend the player's movement prior with the learned one-turn estimate
      // only if there is enough match history to support a prediction.
      const adjust=p.probe*clip((o.time-4)*.25,0,1)*clip((D-83)/35,0,1)*14.2*lat;
      ax-=adjust*ny;ay+=adjust*nx;
    }
    if(!free(ax,ay,ws)){if(!free(ax,e.y,ws))ax=e.x;if(!free(ax,ay,ws))ay=e.y;}
    if(!clear(m.x,m.y,ax,ay,ws,3.1)&&clearShot){ax=e.x;ay=e.y;}
    // Align before the cooldown expires; don't send a shot at a wall on the way round.
    let aim=atan2(ay-m.y,ax-m.x);
    const count=max(1,ceil(m.cooldown*60-1e-7));
    const can=count<=6&&o.bullets.filter(b=>b.owner===id).length<R.maxBullets;
    const launch=m.angle+clip(diff(aim,m.angle),-count*R.turretSpeed/60,count*R.turretSpeed/60);
    const ready=abs(diff(launch,aim))*D<(D<80?13:D<122?9:6);
    const intercept=D+rad*14;
    const stale=quiet>28&&quiet%19<9&&D<211;
    const attempt=intercept<p.commit||D>p.far||attack||ahead||D<155&&approach>.57||stale;
    let fire=can&&ready&&attempt&&clear(m.x,m.y,ax,ay,ws,3.2)&&(!safe||D>p.far||intercept<115||reload<.27);
    if(count>1&&D>90&&D<p.far)fire=false;
    if(D<148&&D>106&&approach>.45&&intercept>121-p.halt*7&&reload>.16&&!ahead&&!attack)fire=false;
    if(D>228&&ahead)fire=false;
    if(mine<.02&&intercept>123&&intercept<177&&!ahead&&!attack&&approach>.6&&D>138&&reload>.13)fire=false;
    if(fire&&D<225&&D>90&&!ahead&&reload<.4&&(!behind||approach>-.25)){
      const f=clip((D-95)/40,.2,1);
      dx=-nx*f-ny*side*p.pressure;dy=-ny*f+nx*side*p.pressure;
    }
    const threats=[];
    for(const b of o.bullets)predict(b,o,threats);
    const observed=threats.length;
    if(fire)predict({x:m.x+25*cos(launch),y:m.y+25*sin(launch),vx:420*cos(launch),vy:420*sin(launch),age:0,bounces:0,owner:id},o,threats);
    const [moveX,moveY]=steer(o,threats,dx,dy,p,attack);
    if(can){
      const sx=m.x+moveX*count*R.tankSpeed/60,sy=m.y+moveY*count*R.tankSpeed/60;
      const corrected=atan2(ay-sy,ax-sx);
      if(abs(diff(corrected,aim))<.15)aim=corrected;
      if(fire&&!clear(sx,sy,ax,ay,ws,3.05))fire=false;
    }
    if(!fire&&D<280){
      const dt=min(time,.11);
      aim=atan2(Y+vy*dt-moveY*14.2,X+vx*dt-moveX*14.2);
    }
    threats.length=observed;
    return shield(o,threats,{moveX,moveY,aimAngle:aim,fire},count);
  };
}
