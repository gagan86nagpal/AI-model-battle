import {createTournament,deriveSeed,readyMatches,beginMatch,recordResult,matchById,aggregateTournaments} from './tournament.js';
export async function executeTournament(state,runSet,{concurrency=1,onUpdate=()=>{},signal}={}){
  const active=new Map();
  const cancel=()=>{state.status='cancelled';for(const m of state.matches)if(m.status==='running')m.status='cancelled';};
  try{
    while(state.status!=='complete'){
      if(signal?.aborted){cancel();return state;}
      const ready=readyMatches(state);
      for(const m of ready){
        if(active.size>=concurrency)break;
        beginMatch(state,m.id);onUpdate(state,m);
        const settings={players:m.players,seed:deriveSeed(state.seed,'set',m.id),maps:state.maps,duration:state.duration};
        const task=Promise.resolve().then(()=>runSet(settings,progress=>{if(['failed','cancelled'].includes(state.status))return;m.liveScore=progress.score;m.liveRound=progress.round.index;onUpdate(state,m);})).then(result=>({id:m.id,result}),error=>({id:m.id,error}));
        active.set(m.id,task);
      }
      if(!active.size)throw Error('Bracket has no runnable matches before completion.');
      const finished=await Promise.race(active.values());active.delete(finished.id);
      if(signal?.aborted){cancel();return state;}
      if(finished.error){matchById(state,finished.id).status='error';throw finished.error;}
      recordResult(state,finished.id,finished.result);onUpdate(state,matchById(state,finished.id));
    }
    return state;
  }catch(error){if(signal?.aborted)cancel();else{state.status='failed';state.error=String(error.message||error);for(const m of state.matches)if(m.status==='running')m.status='cancelled';}onUpdate(state);return state;}
}
export async function runTournamentBatch(config,runSet,{concurrency=1,tournamentConcurrency=1,onUpdate=()=>{},onState=()=>{},signal}={}){
  const count=Number(config.count??1);if(!Number.isInteger(count)||count<1||count>1000)throw Error('Tournament count must be 1–1000.');
  const states=Array.from({length:count},(_,index)=>createTournament({...config,seed:deriveSeed(config.seed,'tournament',index),index}));
  let next=0;onState(states);
  const pump=async()=>{while(next<count&&!signal?.aborted){const index=next++,state=states[index];await executeTournament(state,runSet,{concurrency,signal,onUpdate:(s,m)=>onUpdate(s,m,states)});}};
  await Promise.all(Array.from({length:Math.min(count,tournamentConcurrency)},pump));
  if(signal?.aborted)for(const s of states)if(!['complete','failed'].includes(s.status))s.status='cancelled';
  return{version:1,format:'double-elimination',firstTo:3,grandFinalReset:true,config,states,summary:aggregateTournaments(states)};
}
