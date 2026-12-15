import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {listBots,loadBot,readBotReport,sha256} from '../scripts/lib/bots.mjs';
import {manifestErrors} from '../src/bot-contract.js';
import {verifyEngine} from '../scripts/verify-engine.mjs';
import {playMatch,playCandidateMatch} from '../src/runner.js';
import {createController as originalAstra} from '../src/bots/astra.js';
import {createController as originalPrototype} from '../src/bots/prototype-v2.js';

test('bot registry discovers ready folders and respects current Sol status',async()=>{
 const bots=await listBots();for(const id of ['gpt-6-3-astra-v2','prototype','baseline','guard'])assert.equal(bots.find(b=>b.id===id)?.ready,true);
 const sol=bots.find(b=>b.id==='sol');assert.ok(sol);if(sol.status==='untrained')assert.equal(sol.ready,false);else if(sol.status==='ready')assert.equal(sol.ready,true);
});
test('untrained slots cannot load, but a genuinely added Sol controller is supported',async()=>{const sol=(await listBots()).find(b=>b.id==='sol');if(sol.status==='untrained')await assert.rejects(()=>loadBot('sol'),/untrained/);else if(sol.ready)assert.equal(typeof(await loadBot('sol')).create,'function');});
test('registry rejects path traversal and unsafe entry points',async()=>{
 await assert.rejects(()=>loadBot('../astra'),/Invalid/);
 assert.ok(manifestErrors({apiVersion:1,id:'safe',name:'Safe',model:null,version:'1',status:'ready',entry:'../../secret.js'},'safe').length);
 assert.ok(manifestErrors({apiVersion:1,id:'other',name:'Safe',model:null,version:'1',status:'ready',entry:'bot.js'},'safe').length);
});
test('only the frozen v2 controller appears as Astra 6.3; previous versions remain reproducible',async()=>{
 const active=await listBots();
 const astras=active.filter(b=>b.model?.includes('astra'));
 assert.deepEqual(astras.map(b=>[b.id,b.name,b.model,b.ready]),[['gpt-6-3-astra-v2','Astra 6.3','gpt-6.3-astra',true]]);
 const bot=await loadBot(astras[0].id,{allowDraft:false,legacy:false});
 const report=await readBotReport(astras[0].id);
 assert.equal(sha256(await readFile(bot.file)),report.sha256);
 assert.equal(report.sha256,'3ab63278f54e7faae1a88b964f0af2bb2657f314712dec6b0cf28abeb05cad0e');
 for(const id of ['astra','gpt-6-3-astra']){
  const archived=await loadBot(id,{legacy:false});
  assert.equal(archived.manifest.archived,true);
  assert.equal(sha256(await readFile(archived.file)),(await readBotReport(id)).sha256);
 }
});
test('canonical Astra file matches its relocated report fingerprint',async()=>{
 const bot=await loadBot('astra'),report=await readBotReport('astra');assert.equal(sha256(await readFile(bot.file)),report.sha256);
});
test('relocation preserves Astra behavior exactly',async()=>{
 const astra=(await loadBot('astra')).create,prototype=(await loadBot('prototype')).create;
 for(const map of ['foundry','crossfire','pillars'])for(const swap of [false,true]){
  const options={seed:10001,map,swap,duration:30};
  assert.deepEqual(playMatch({...options,createA:astra,createB:prototype}),playMatch({...options,createA:originalAstra,createB:originalPrototype}));
 }
});
test('slot balancing normalizes error statistics to the candidate',()=>{
 const candidate=()=>()=>{throw Error('expected test failure');},opponent=()=>()=>({});
 for(const candidateSlot of [0,1]){const m=playCandidateMatch({createCandidate:candidate,createOpponent:opponent,candidateSlot,seed:4,duration:10});assert.equal(m.tanks[0].errors,100);assert.equal(m.tanks[1].errors,0);assert.equal(m.candidateSlot,candidateSlot);assert.equal(m.winner,null);}
});
test('shared engine lock remains intact',async()=>{await verifyEngine();});
