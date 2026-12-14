import {playSeries,regenerateRound} from './tournament-series.js';
let registry=[],cache=new Map();
async function load(id){if(cache.has(id))return cache.get(id);const bot=registry.find(b=>b.id===id&&b.ready);if(!bot)throw Error('Bot is not ready: '+id);const m=await import(bot.entryUrl);if(typeof m.createController!=='function')throw Error('Missing controller: '+id);cache.set(id,m.createController);return m.createController;}
onmessage=async({data})=>{
  if(data.type==='init'){registry=data.registry;postMessage({type:'ready'});return;}
  if(data.type!=='job')return;
  try{
    let result;
    if(data.operation==='replay'){const r=data.round;result=regenerateRound({round:r,createRed:await load(r.playerOrder[0]),createBlue:await load(r.playerOrder[1])});}
    else{const s=data.settings;result=playSeries({...s,createA:await load(s.players[0]),createB:await load(s.players[1]),onRound:progress=>postMessage({type:'progress',jobId:data.jobId,progress})});}
    postMessage({type:'result',jobId:data.jobId,result});
  }catch(e){postMessage({type:'result',jobId:data.jobId,error:String(e.message||e)});}
};
