import http from 'node:http';
import {readFile,realpath} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {ROOT,listBots,readBotReport,cliArgs} from './scripts/lib/bots.mjs';
const port=Number(cliArgs().port||process.env.PORT)||4173;
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.md':'text/plain; charset=utf-8','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.gif':'image/gif','.mp4':'video/mp4','.webm':'video/webm'};
const server=http.createServer(async(req,res)=>{
 res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Cache-Control','no-store');
 res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; worker-src 'self'; object-src 'none'; frame-ancestors 'none'");
 if(!['GET','HEAD'].includes(req.method)){res.writeHead(405);return res.end('Read-only server');}
 const json=value=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(value));};
 try {
  const url=new URL(req.url,'http://localhost');
  if(url.pathname==='/api/bots') return json({apiVersion:1,bots:await listBots()});
  const reportMatch=url.pathname.match(/^\/api\/bots\/([a-z0-9-]+)\/report$/);
  if(reportMatch) return json({report:await readBotReport(reportMatch[1])});
  let decoded;try{decoded=decodeURIComponent(url.pathname);}catch{res.writeHead(400);return res.end('Bad path');}
  if(!['/src/','/bots/','/training/','/replays/','/docs/','/media/'].some(p=>decoded.startsWith(p))&&!['/','/index.html','/style.css','/README.md','/AGENTS.md'].includes(decoded)){res.writeHead(404);return res.end('Not found');}
  if(decoded.split('/').some(part=>part.startsWith('.')||/\.(pem|key|env)$/i.test(part))){res.writeHead(403);return res.end('Forbidden');}
  const path=resolve(ROOT,'.'+(decoded==='/'?'/index.html':decoded==='/media/'?'/media/index.html':decoded)),canonical=await realpath(path);
  if(!canonical.startsWith(ROOT+sep)){res.writeHead(403);return res.end('Forbidden');}
  const body=await readFile(canonical);res.setHeader('Content-Type',mime[extname(canonical)]||'application/octet-stream');res.writeHead(200);res.end(req.method==='HEAD'?undefined:body);
 }catch{res.writeHead(404);res.end('Not found');}
});
server.listen(port,'127.0.0.1',()=>console.log(`Agent Arena: http://localhost:${port} — loopback only; bots discovered from bots/*/manifest.json`));
