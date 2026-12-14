import {listBots} from './lib/bots.mjs';
console.table((await listBots()).map(({id,name,model,status,ready,issues})=>({id,name,model:model||'reference',status,playable:ready,issues:issues.join('; ')})));
