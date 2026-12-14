// Usage: node print-table.mjs <audit.json>
import {readFile} from 'node:fs/promises';

const audit = JSON.parse(await readFile(process.argv[2], 'utf8'));
const pct = x => (x * 100).toFixed(1) + '%';
const num = x => x.toFixed(3);
const columns = [
  ['Bot', r => r.id],
  ['Score', r => pct(r.scoreRate)],
  ['W-L-D', r => `${r.wins}-${r.losses}-${r.draws}`],
  ['Hits dealt', r => num(r.hitsDealtPerMatch)],
  ['Hits taken', r => num(r.hitsTakenPerMatch)],
  ['Avoidable taken', r => num(r.avoidableHitsTakenPerMatch)],
  ['Forced taken', r => num(r.forcedHitsTakenPerMatch)],
  ['Self-hits', r => num(r.selfHitsPerMatch)],
  ['Shots', r => r.shotsPerMatch.toFixed(1)],
  ['Forced shots', r => num(r.forcedShotsPerMatch)],
  ['Kill chances', r => num(r.opportunitiesPerMatch)],
  ['Capture rate', r => pct(r.captureRate)],
  ['Missed kills', r => num(r.missedCheckmatesPerMatch)],
  ['Regret', r => num(r.regretPerMatch)],
];
console.log(`Seeds ${audit.seeds.join(':')}, maps ${audit.maps.join('/')}, ${audit.duration} s, ${audit.table[0].matches} matches per bot. Per-match values.\n`);
console.log('| ' + columns.map(c => c[0]).join(' | ') + ' |');
console.log('|' + columns.map((_, i) => (i ? '---:' : '---')).join('|') + '|');
for (const row of audit.table) console.log('| ' + columns.map(c => c[1](row)).join(' | ') + ' |');
