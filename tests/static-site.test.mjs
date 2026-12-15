import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile, access, rm} from 'node:fs/promises';
import {resolve} from 'node:path';
import {normalizeRegistry} from '../src/data-source.js';
import {buildSite, publicReport} from '../scripts/build-site.mjs';
import {ROOT, listBots} from '../scripts/lib/bots.mjs';

test('registry imports stay below a GitHub Pages project prefix', () => {
  const registry = normalizeRegistry({apiVersion: 1, bots: [{id: 'hybrid-v2', sourceHash: 'abc', entryUrl: '/bots/hybrid-v2/bot.js'}]}, new URL('https://example.github.io/arena/'));
  assert.equal(registry[0].entryUrl, 'https://example.github.io/arena/bots/hybrid-v2/bot.js?v=abc');
  assert.throws(() => normalizeRegistry({apiVersion: 1, bots: [{id: '../escape'}]}), /Invalid bot ID/);
  assert.throws(() => normalizeRegistry({bots: []}), /Unsupported/);
});

test('public reports omit local tools, histories and execution metadata', () => {
  assert.deepEqual(publicReport(null), null);
  const report = publicReport({model: 'example', iterations: [{privatePath: '/machine/path'}], execution: {host: 'local'}, holdout: {opponent: 'guard', source: '/local/path', summary: {matches: 12}}});
  assert.deepEqual(report.iterations, [{}]);
  assert.equal(report.execution, undefined);
  assert.equal(report.holdout.source, undefined);
});

test('static build contains every ready runtime bot without a server dependency', async () => {
  const out = resolve(ROOT, 'dist/site-test');
  try {
    const build = await buildSite(out), bots = await listBots();
    assert.equal(build.readyBots, bots.filter(b => b.ready).length);
    const registry = JSON.parse(await readFile(resolve(out, 'data/bots.json')));
    assert.equal(registry.bots.length, bots.length);
    assert.equal(registry.bots.find(b=>b.id==='gpt-6-3-astra-v2')?.name,'Astra 6.3');
    for (const id of ['astra','gpt-6-3-astra']) {
      assert.ok(!registry.bots.some(b=>b.id===id));
      await assert.rejects(access(resolve(out,'bots',id,'bot.js')), {code:'ENOENT'});
      await assert.rejects(access(resolve(out,'data/reports',id+'.json')), {code:'ENOENT'});
    }
    assert.match(await readFile(resolve(out, 'src/site-config.js'), 'utf8'), /STATIC_BUILD = true/);
    for (const bot of bots.filter(b => b.ready)) {
      assert.deepEqual(await readFile(resolve(out, 'bots', bot.id, 'bot.js')), await readFile(resolve(ROOT, 'bots', bot.id, 'bot.js')));
      await access(resolve(out, 'data/reports', bot.id + '.json'));
    }
    await assert.rejects(access(resolve(out, 'server.mjs')));
    await assert.rejects(access(resolve(out, 'training')));
    await assert.rejects(access(resolve(out, 'bots/hybrid-v2/training/tools')));
    const html = await readFile(resolve(out, 'index.html'), 'utf8');
    assert.doesNotMatch(html, /(?:src|href)="\/(?!\/)/);
    assert.equal(await readFile(resolve(ROOT, 'src/site-config.js'), 'utf8').then(s => /STATIC_BUILD = false/.test(s)), true);
  } finally {
    await rm(out, {recursive: true, force: true});
  }
});

test('static builder refuses to erase paths outside the build directory', async () => {
  await assert.rejects(buildSite(ROOT), /inside this project/);
  await assert.rejects(buildSite(resolve(ROOT, 'bots')), /inside this project/);
});

test('public navigation links to the repository without the removed footer slogans', async () => {
  const html = await readFile(resolve(ROOT, 'index.html'), 'utf8');
  assert.doesNotMatch(html, /LOCAL-FIRST · NO API KEYS IN THE BROWSER|MODEL-WRITTEN BOTS ≠ LIVE MODEL CONTROL/);
  const footer = html.match(/<footer class="page-footer">([\s\S]*?)<\/footer>/)?.[1];
  assert.ok(footer);
  assert.match(footer, /href="https:\/\/github.com\/gagan86nagpal\/AI-model-battle"/);
  assert.match(footer, /href="\.\/media\/"/);
  assert.match(html.match(/<header[\s\S]*?<\/header>/)?.[0] || '', /GitHub ↗/);
  const media = await readFile(resolve(ROOT, 'media/index.html'), 'utf8');
  assert.match(media, /href="https:\/\/github.com\/gagan86nagpal\/AI-model-battle" target="_blank" rel="noopener noreferrer"/);
});
