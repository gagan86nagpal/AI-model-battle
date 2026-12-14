import {playCandidateMatch,summarize} from './runner.js';
import {fetchBotRegistry} from './data-source.js';
onmessage=async({data})=>{try{
 const bots=await fetchBotRegistry();
 async function load(id){const bot=bots.find(b=>b.id===id&&b.ready);if(!bot)throw Error(id+' is not ready.');const m=await import(bot.entryUrl);if(typeof m.createController!=='function')throw Error('Missing controller');return m.createController;}
 const a=await load(data.candidate),b=await load(data.opponent),results=[];
 for(const map of ['foundry','crossfire','pillars'])for(const swap of [false,true])for(const candidateSlot of [0,1]){results.push(playCandidateMatch({createCandidate:a,createOpponent:b,candidateSlot,seed:201,map,swap,duration:60}));postMessage({progress:results.length,total:12});}
 postMessage({done:true,summary:summarize(results),matches:results,balancedControllerSlots:true});
}catch(e){postMessage({error:String(e.message||e)});}};
