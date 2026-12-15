import { readdir, readFile, stat, lstat } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { BOT_ID, manifestErrors } from '../../src/bot-contract.js';
export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const sha256 = data => createHash('sha256').update(data).digest('hex');
export function cliArgs(raw = process.argv.slice(2)) {
  const args = {};
  for (let i=0;i<raw.length;i++) if(raw[i].startsWith('--')) {
    const key=raw[i].slice(2); args[key]=raw[i+1]&&!raw[i+1].startsWith('--')?raw[++i]:'true';
  }
  return args;
}
export async function codeFiles(dir, prefix='') {
  const files=[];
  for(const entry of await readdir(dir,{withFileTypes:true})) {
    if(entry.name.startsWith('.') || ['training','history','node_modules'].includes(entry.name)) continue;
    const relative=prefix+entry.name, path=resolve(dir,entry.name);
    if(entry.isSymbolicLink()) throw Error('Symlinks are not allowed in a bot folder.');
    if(entry.isDirectory()) files.push(...await codeFiles(path,relative+'/'));
    else if(entry.isFile() && /\.(m?js|json)$/.test(entry.name) && entry.name!=='manifest.json') files.push({path:relative,sha256:sha256(await readFile(path))});
  }
  return files.sort((a,b)=>a.path.localeCompare(b.path));
}
// Archived entries stay available for explicit historical runs, not roster discovery.
export async function listBots(root=ROOT, {includeArchived=false}={}) {
  const dir=resolve(root,'bots'), bots=[];
  for(const entry of await readdir(dir,{withFileTypes:true})) {
    if(!entry.isDirectory() || !BOT_ID.test(entry.name)) continue;
    let manifest;
    try { manifest=JSON.parse(await readFile(resolve(dir,entry.name,'manifest.json'),'utf8')); }
    catch { bots.push({id:entry.name,name:entry.name,status:'invalid',issues:['Missing or invalid manifest.json'],ready:false}); continue; }
    if(manifest?.archived===true && !includeArchived) continue;
    const issues=manifestErrors(manifest,entry.name); let files=[];
    if(manifest.status!=='untrained') {
      try { const info=await lstat(resolve(dir,entry.name,'bot.js')); if(!info.isFile()||info.isSymbolicLink()) throw Error('Invalid entry'); files=await codeFiles(resolve(dir,entry.name)); }
      catch { issues.push('bot.js is missing or is not a regular file.'); }
    }
    const sourceHash=sha256(JSON.stringify(files));
    bots.push({...manifest,issues,ready:manifest.status==='ready'&&issues.length===0,sourceHash,entryUrl:`/bots/${entry.name}/bot.js?v=${sourceHash.slice(0,12)}`,reportUrl:`/api/bots/${entry.name}/report`});
  }
  return bots.sort((a,b)=>a.name.localeCompare(b.name));
}
export async function loadBot(id,{allowDraft=true,legacy=true,root=ROOT}={}) {
  if(!BOT_ID.test(id||'')) throw Error('Invalid bot id.');
  const bots=await listBots(root,{includeArchived:true}), bot=bots.find(b=>b.id===id);
  let file;
  if(bot) {
    if(bot.issues.length) throw Error(bot.issues.join(' '));
    if(bot.status==='untrained') throw Error(`${id} is untrained; no controller is available.`);
    if(!allowDraft&&!bot.ready) throw Error(`${id} is not ready.`);
    file=resolve(root,'bots',id,'bot.js');
  } else if(legacy) { file=resolve(root,'src/bots',id+'.js'); await stat(file); }
  else throw Error('Bot not found.');
  const mod=await import(pathToFileURL(file).href+'?hash='+sha256(await readFile(file)));
  if(typeof mod.createController!=='function') throw Error(`${id} must export createController.`);
  return {create:mod.createController,metadata:mod.metadata||{},manifest:bot,file};
}
export async function readBotReport(id,root=ROOT) {
  if(!BOT_ID.test(id)) throw Error('Invalid bot id.');
  try {return JSON.parse(await readFile(resolve(root,'bots',id,'training/report.json'),'utf8'));}
  catch {return null;}
}
