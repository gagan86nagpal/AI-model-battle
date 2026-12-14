import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {ROOT,sha256} from './lib/bots.mjs';
export async function verifyEngine(){const lock=JSON.parse(await readFile(resolve(ROOT,'ENGINE_LOCK.json'),'utf8'));for(const [file,expected]of Object.entries(lock.files)){if(sha256(await readFile(resolve(ROOT,file)))!==expected)throw Error('Shared engine changed: '+file+'. Bot-training agents must not change the engine or its lock.');}return lock;}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){await verifyEngine();console.log('Shared engine integrity verified.');}
