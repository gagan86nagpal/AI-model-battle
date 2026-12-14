import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {ROOT,cliArgs,loadBot,listBots,readBotReport,sha256} from './lib/bots.mjs';
import {verifyEngine} from './verify-engine.mjs';
import {createMatch,observation} from '../src/engine.js';
import {playMatch} from '../src/runner.js';
await verifyEngine();const args=cliArgs(),id=args.id;if(!id)throw Error('Use --id <bot-id>.');
const bot=await loadBot(id,{legacy:false}),metadata=bot.metadata;
for(const map of ['foundry','crossfire','pillars'])for(const side of [0,1]){
 const s=createMatch({seed:778,map}),a=bot.create({id:side,seed:778})(observation(s,side));
 if(!a||typeof a!=='object')throw Error('Controller must return an action object.');
 for(const key of ['moveX','moveY','aimAngle'])if(!Number.isFinite(a[key]))throw Error(key+' must be finite.');
 if(typeof a.fire!=='boolean')throw Error('fire must be boolean.');
}
const opponent=(await loadBot('guard')).create,options={createA:bot.create,createB:opponent,seed:779,map:'crossfire',duration:15};
const first=playMatch(options),second=playMatch(options);assert.deepEqual(first,second,'Controller must be deterministic.');assert.equal(first.tanks[0].errors,0,'Controller threw exceptions.');
const path=resolve(ROOT,'bots',id,'manifest.json'),manifest=JSON.parse(await readFile(path,'utf8'));
if(args.ready==='true'){
 const report=await readBotReport(id);if(!report)throw Error('Save bots/'+id+'/training/report.json before promoting.');
 const summary=report.summary||report.holdout?.summary;
 if(!summary||!Number.isInteger(summary.matches)||summary.matches<1||summary.errors!==0||summary.wins+summary.losses+summary.draws!==summary.matches)throw Error('Report needs a valid nonempty evaluation summary with zero controller errors.');
 if(report.sha256!==sha256(await readFile(bot.file)))throw Error('Training report sha256 does not match the final bot.js.');
 if(manifest.model && (metadata.model!==manifest.model||report.model!==manifest.model))throw Error('Manifest, module metadata and report must agree on actual model authorship.');
 if(!Array.isArray(report.iterations)||!report.iterations.length)throw Error('Report must describe actual iterations, not just rename the template.');
 manifest.status='ready';manifest.provenance={...manifest.provenance,attribution:manifest.provenance?.attribution==='untrained-template'?'agent-declared':manifest.provenance?.attribution||'agent-declared',validatedAt:new Date().toISOString()};await writeFile(path,JSON.stringify(manifest,null,2)+'\n');
}
console.log(JSON.stringify({id,valid:true,status:args.ready==='true'?'ready':manifest.status,sha256:sha256(await readFile(bot.file)),checks:['manifest','finite actions','determinism','zero controller errors','shared engine integrity'],note:'Ready means API-compatible and evidenced, not optimal or independently authenticated model identity.'},null,2));
