// Pure, serializable double-elimination bracket. No rendering or controller code.
export const TOURNAMENT_VERSION = 1;
export const FIRST_TO = 3;
export function deriveSeed(seed, ...parts) {
  let h = (seed >>> 0) ^ 2166136261;
  for (const c of parts.join(':')) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
export function shuffled(items, seed) {
  const a = [...items]; let s = seed >>> 0;
  const random = () => { s += 0x6D2B79F5; let t=s; t=Math.imul(t^t>>>15,t|1); t^=t+Math.imul(t^t>>>7,t|61); return ((t^t>>>14)>>>0)/4294967296; };
  for (let i=a.length-1;i>0;i--) { const j=Math.floor(random()*(i+1)); [a[i],a[j]]=[a[j],a[i]]; }
  return a;
}
function seedOrder(size) {
  let order=[1,2];
  for(let n=4;n<=size;n*=2) order=order.flatMap(x=>[x,n+1-x]);
  return order;
}
const outcome=(match,kind='winner')=>({kind,match});
export function createTournament({participants,seed=1,shuffle=true,index=0,maps=['foundry','crossfire','pillars'],duration=60}) {
  if(!Number.isInteger(seed)||seed<0||seed>4294967295)throw Error('Seed must be an unsigned 32-bit integer.');
  if(!Array.isArray(participants)||participants.length<2||participants.length>64) throw Error('Select 2–64 ready participants.');
  const roster=participants.map(p=>typeof p==='string'?{id:p,name:p}:{...p});
  if(roster.some(p=>!p.id)||new Set(roster.map(p=>p.id)).size!==roster.length) throw Error('Participants need unique IDs.');
  if(!Array.isArray(maps)||!maps.length||maps.some(m=>!['foundry','crossfire','pillars'].includes(m))) throw Error('Choose valid maps.');
  if(!Number.isFinite(duration)||duration<10||duration>180) throw Error('Round duration must be 10–180 seconds.');
  const entrants=shuffle?shuffled(roster,seed):roster,size=2**Math.ceil(Math.log2(roster.length)),k=Math.log2(size),matches=[];
  const add=(id,bracket,round,position,inputs)=>{const m={id,bracket,round,position,inputs,status:'pending',players:null,winnerId:null,loserId:null,result:null};matches.push(m);return m;};
  const w=[];
  for(let r=1;r<=k;r++){
    w[r]=[];
    for(let i=0;i<size/2**r;i++){
      const inputs=r===1?seedOrder(size).slice(i*2,i*2+2).map(rank=>({kind:'entrant',id:entrants[rank-1]?.id??null,seedRank:rank})): [outcome(w[r-1][2*i]),outcome(w[r-1][2*i+1])];
      const id=`W${r}-${i+1}`;add(id,'W',r,i,inputs);w[r].push(id);
    }
  }
  let lowerFinal;
  if(size===2)lowerFinal=outcome(w[1][0],'loser');
  else {
    const l=[];l[1]=[];
    for(let i=0;i<size/4;i++){const id=`L1-${i+1}`;add(id,'L',1,i,[outcome(w[1][2*i],'loser'),outcome(w[1][2*i+1],'loser')]);l[1].push(id);}
    for(let r=2;r<=k;r++){
      const injection=2*r-2,count=size/2**r;l[injection]=[];
      for(let i=0;i<count;i++){
        // Cross adjacent groups when new upper-bracket losers enter.
        const drop=count>1?(i^1):i,id=`L${injection}-${i+1}`;
        add(id,'L',injection,i,[outcome(l[injection-1][i]),outcome(w[r][drop],'loser')]);l[injection].push(id);
      }
      if(r<k){l[injection+1]=[];for(let i=0;i<count/2;i++){const id=`L${injection+1}-${i+1}`;add(id,'L',injection+1,i,[outcome(l[injection][2*i]),outcome(l[injection][2*i+1])]);l[injection+1].push(id);}}
    }
    lowerFinal=outcome(l[2*k-2][0]);
  }
  const upperFinal=outcome(w[k][0]);
  add('GF1','F',1,0,[upperFinal,lowerFinal]);add('GF2','F',2,0,[upperFinal,lowerFinal]);
  const state={version:TOURNAMENT_VERSION,index,seed:seed>>>0,shuffle,firstTo:FIRST_TO,maps:[...maps],duration,size,participants:roster,seeding:entrants.map(p=>p.id),matches,losses:Object.fromEntries(roster.map(p=>[p.id,0])),eliminations:{},status:'ready',championId:null,resetRequired:false,error:null};
  settleByes(state);return state;
}
export function matchById(state,id){const m=state.matches.find(m=>m.id===id);if(!m)throw Error('Unknown match: '+id);return m;}
export function resolveInput(state,input){
  if(input.kind==='entrant')return{resolved:true,id:input.id};
  const source=matchById(state,input.match);
  if(!['complete','bye'].includes(source.status))return{resolved:false,id:null};
  return{resolved:true,id:input.kind==='winner'?source.winnerId:source.loserId};
}
function eligibleFinal(state,m){
  if(m.id!=='GF2')return true;
  const first=matchById(state,'GF1');
  if(first.status!=='complete')return false;
  return state.resetRequired;
}
export function settleByes(state){
  if(['complete','failed','cancelled'].includes(state.status))return state;
  let changed=true;
  while(changed){changed=false;for(const m of state.matches){
    if(m.status!=='pending'||!eligibleFinal(state,m))continue;
    const resolved=m.inputs.map(i=>resolveInput(state,i));if(resolved.some(r=>!r.resolved))continue;
    m.players=resolved.map(r=>r.id);
    if(m.players.every(Boolean)){
      if(m.players[0]===m.players[1])throw Error('Invalid self-pairing in '+m.id);
      m.status='ready';changed=true;
    }else{
      m.status='bye';m.winnerId=m.players.find(Boolean)||null;m.loserId=null;changed=true;
    }
  }}
  return state;
}
export function readyMatches(state){settleByes(state);return state.matches.filter(m=>m.status==='ready');}
export function beginMatch(state,id){
  const m=matchById(state,id);if(m.status!=='ready')throw Error('Match is not ready: '+id);
  for(const p of m.players)if(state.losses[p]>=2)throw Error('Eliminated bot cannot play.');
  const busy=new Set(state.matches.filter(x=>x.status==='running').flatMap(x=>x.players));
  if(m.players.some(p=>busy.has(p)))throw Error('A bot cannot play simultaneous bracket matches.');
  m.status='running';state.status='running';return m;
}
export function recordResult(state,id,result){
  const m=matchById(state,id);if(!['ready','running'].includes(m.status))throw Error('Cannot record this match.');
  if(!result||!m.players.includes(result.winnerId)||!Array.isArray(result.score)||result.score.length!==2)throw Error('Invalid set result.');
  const side=m.players.indexOf(result.winnerId),other=1-side;
  if(result.score[side]!==FIRST_TO||!Number.isInteger(result.score[other])||result.score[other]<0||result.score[other]>=FIRST_TO)throw Error('Every played set must finish first to 3.');
  const loser=m.players[other];if(state.losses[loser]>=2)throw Error('Third loss is invalid.');
  m.status='complete';m.result=result;m.winnerId=result.winnerId;m.loserId=loser;state.losses[loser]++;
  if(state.losses[loser]===2)state.eliminations[loser]={matchId:id,stage:m.bracket==='F'?100+m.round:m.round};
  if(id==='GF1'){
    const undefeated=resolveInput(state,m.inputs[0]).id;
    if(m.winnerId===undefeated){matchById(state,'GF2').status='skipped';state.championId=m.winnerId;state.status='complete';}
    else state.resetRequired=true;
  }else if(id==='GF2'){state.championId=m.winnerId;state.status='complete';}
  settleByes(state);return state;
}
export function standings(state){
  if(state.status!=='complete')return [];
  const names=new Map(state.participants.map(p=>[p.id,p.name]));
  const result=[{id:state.championId,name:names.get(state.championId),place:1,losses:state.losses[state.championId]}];
  const groups=new Map();for(const [id,e]of Object.entries(state.eliminations)){if(!groups.has(e.stage))groups.set(e.stage,[]);groups.get(e.stage).push(id);}
  let place=2;for(const stage of [...groups.keys()].sort((a,b)=>b-a)){const ids=groups.get(stage).sort();for(const id of ids)result.push({id,name:names.get(id),place,losses:state.losses[id]});place+=ids.length;}
  return result;
}
export function aggregateTournaments(states){
  const rows=new Map(),completed=states.filter(s=>s?.status==='complete');
  for(const s of states.filter(Boolean))for(const p of s.participants)if(!rows.has(p.id))rows.set(p.id,{id:p.id,name:p.name,entries:0,titles:0,podiums:0,placeTotal:0,setWins:0,setLosses:0,roundWins:0,roundLosses:0});
  for(const s of completed){for(const p of standings(s)){const row=rows.get(p.id);row.entries++;row.titles+=p.place===1?1:0;row.podiums+=p.place<=3?1:0;row.placeTotal+=p.place;}
    for(const m of s.matches.filter(m=>m.status==='complete')){rows.get(m.winnerId).setWins++;rows.get(m.loserId).setLosses++;for(let i=0;i<2;i++){rows.get(m.players[i]).roundWins+=m.result.score[i];rows.get(m.players[i]).roundLosses+=m.result.score[1-i];}}
  }
  return{completed:completed.length,failed:states.filter(s=>s?.status==='failed').length,cancelled:states.filter(s=>s?.status==='cancelled').length,rows:[...rows.values()].map(r=>({...r,titleRate:r.entries?r.titles/r.entries:0,averagePlace:r.entries?r.placeTotal/r.entries:null})).sort((a,b)=>b.titles-a.titles||(a.averagePlace??Infinity)-(b.averagePlace??Infinity)||b.setWins-a.setWins||a.id.localeCompare(b.id))};
}
