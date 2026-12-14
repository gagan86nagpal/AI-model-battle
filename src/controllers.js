import {createController as baseline} from './bots/baseline.js';
import {fetchBotRegistry,fetchBotReport} from './data-source.js';
export const controllers={baseline:{name:'Baseline',caption:'REFERENCE CONTROLLER',create:o=>baseline(o)},guard:{name:'Guard',caption:'REFERENCE CONTROLLER',create:o=>baseline({...o,variant:'guard'})}};
export let botRegistry=[];
export async function loadCandidate(){
 botRegistry=await fetchBotRegistry();
 const loaded=new Set();
 for(const bot of botRegistry){
  if(!bot.ready)continue;
  try{const m=await import(bot.entryUrl);if(typeof m.createController!=='function')throw Error('Missing createController export');controllers[bot.id]={name:bot.name,caption:bot.model?'BOT BY '+bot.model.toUpperCase():'REFERENCE CONTROLLER',create:m.createController,manifest:bot};loaded.add(bot.id);}
  catch(e){bot.ready=false;bot.status='invalid';bot.issues=[e.message];}
 }
 for(const id of Object.keys(controllers))if(!loaded.has(id))delete controllers[id];
 return botRegistry;
}
export const getBotReport=fetchBotReport;
