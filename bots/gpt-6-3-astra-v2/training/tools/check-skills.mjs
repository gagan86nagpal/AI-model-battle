import {escape,finish,make} from './drills.mjs';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {loadBot} from '../../../../scripts/lib/bots.mjs';
for(const label of ['fixed','fresh']){
 const data=JSON.parse(readFileSync(new URL('../drills-'+label+'.json',import.meta.url)));
 for(const [key,name] of [['parent','gpt-6-3-astra'],['release','gpt-6-3-astra-v2']]){
  const {create}=await loadBot(name);
  const dodge=data.fixtures.map(p=>+escape(make(p.seed,p.map),0,0,0,create));
  const close=data.finishes.map(p=>finish(p.seed,p.map,create));
  assert.deepEqual({dodge,close},data.results[key]);
  console.log(label,name,'escape',dodge.reduce((a,b)=>a+b,0),'/ 240; finish',close.filter(k=>k===17).length,'/ 300');
 }
}
