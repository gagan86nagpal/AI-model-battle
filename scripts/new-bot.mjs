import {mkdir,readFile,writeFile,access} from 'node:fs/promises';
import {resolve} from 'node:path';
import {ROOT,cliArgs} from './lib/bots.mjs';
import {BOT_ID} from '../src/bot-contract.js';
const args=cliArgs(),id=args.id,name=args.name||id,model=args.model||null;
if(!BOT_ID.test(id||''))throw Error('Use --id with a lowercase slug, e.g. opus-5-5.');
const dir=resolve(ROOT,'bots',id);
try{await access(dir);throw Error('Bot directory already exists; it will not be overwritten.');}catch(e){if(e.code!=='ENOENT')throw e;}
await mkdir(resolve(dir,'training'),{recursive:true});
const starter=await readFile(resolve(ROOT,'bots/prototype/bot.js'),'utf8');
const metadata={name:name+' / draft',author:'Untrained shared starter',model:null,version:'0.0.0'};
const source=starter.replace(/export const metadata=\{[^\n]+\};/, 'export const metadata='+JSON.stringify(metadata)+';');
await writeFile(resolve(dir,'bot.js'),source);
await writeFile(resolve(dir,'manifest.json'),JSON.stringify({apiVersion:1,id,name,model,version:'0.0.0',status:'draft',entry:'bot.js',description:'Draft copied from the shared Prototype v2 starter. Not yet attributed to or trained by the requested model.',reference:false,provenance:{attribution:'untrained-template',startingBot:'prototype'}},null,2)+'\n');
await writeFile(resolve(dir,'README.md'),`# ${name} — draft\n\nRead ../../AGENTS.md and ../../docs/AGENT_BOT_WORKFLOW.md. Revise this controller, record actual authorship and evidence, validate it, and only then mark it ready. The model field is a requested label, not an API invocation.\n`);
console.log('Created '+dir+' as draft. It is not playable until validated and marked ready.');
