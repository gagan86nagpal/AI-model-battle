import {playMatch} from './runner.js';
import {FIRST_TO,deriveSeed} from './tournament.js';
export function seriesRoundConfig(seed,index,maps){
  const pair=Math.floor(index/2),initialSlot=deriveSeed(seed,'initial-slot')%2;
  return{seed:deriveSeed(seed,'pair',pair),map:maps[(deriveSeed(seed,'map')+pair)%maps.length],swap:pair%2===1,slotA:(index%2)^initialSlot};
}
export function playSeries({players,createA,createB,seed,maps=['foundry','crossfire','pillars'],duration=60,maxRounds=64,onRound,playRound=playMatch}){
  if(players.length!==2||players[0]===players[1])throw Error('Two different bots are required.');
  const score=[0,0],rounds=[];
  for(let index=0;index<maxRounds&&Math.max(...score)<FIRST_TO;index++){
    const config=seriesRoundConfig(seed,index,maps),factories=config.slotA===0?[createA,createB]:[createB,createA],order=config.slotA===0?[...players]:[players[1],players[0]],before=[...score];
    const m=playRound({createA:factories[0],createB:factories[1],seed:config.seed,map:config.map,swap:config.swap,duration});
    if(m.tanks.some(t=>t.errors))throw Error('Controller exception in set '+players.join(' vs ')+'. No winner was awarded.');
    const logicalWinner=m.winner===null?null:(m.winner===config.slotA?0:1);if(logicalWinner!==null)score[logicalWinner]++;
    const round={index:index+1,...config,duration,playerOrder:order,winnerId:logicalWinner===null?null:players[logicalWinner],rawWinner:m.winner,scoreBefore:before,scoreAfter:[...score],frames:m.frames,seconds:m.seconds,reason:m.reason,tanks:m.tanks};rounds.push(round);onRound?.({round,score:[...score]});
  }
  if(Math.max(...score)<FIRST_TO)throw Error(`Set unresolved after ${maxRounds} rounds (draw limit). No random winner was awarded.`);
  return{players:[...players],winnerId:players[score[0]===FIRST_TO?0:1],score,firstTo:FIRST_TO,seed,rounds,draws:rounds.filter(r=>r.winnerId===null).length};
}
export function regenerateRound({round,createRed,createBlue}){
  const m=playMatch({createA:createRed,createB:createBlue,seed:round.seed,map:round.map,swap:round.swap,duration:round.duration,record:true});
  if(m.winner!==round.rawWinner||m.frames!==round.frames)throw Error('Replay differs from recorded result. Bot code may have changed.');
  return{...m.replay,engineVersion:'0.3.0',controllers:round.playerOrder,final:{winner:m.winner,frame:m.frames,reason:m.reason}};
}
