import {cp, mkdir, readFile, readdir, rm, writeFile} from 'node:fs/promises';
import {resolve, join, relative, sep} from 'node:path';
import {pathToFileURL} from 'node:url';
import {ROOT, listBots, codeFiles, readBotReport} from './lib/bots.mjs';
import {verifyEngine} from './verify-engine.mjs';

// Only fields displayed in the public training panel are deployed. Full
// histories and local training tools stay in the source package, not the site.
export function publicReport(report) {
  if (!report) return null;
  const {model, stage, sha256, summary, holdout, notes} = report;
  return {
    model, stage, sha256, summary,
    iterations: Array.isArray(report.iterations) ? report.iterations.map(() => ({})) : report.iterations,
    holdout: holdout ? {opponent: holdout.opponent, summary: holdout.summary} : undefined,
    notes,
  };
}

async function rejectSymlinks(path) {
  for (const entry of await readdir(path, {withFileTypes: true})) {
    if (entry.isSymbolicLink()) throw Error('Refusing to deploy symlink: ' + join(path, entry.name));
    if (entry.isDirectory()) await rejectSymlinks(join(path, entry.name));
  }
}

export async function buildSite(output = resolve(ROOT, 'dist/site')) {
  // A build must never erase source files or an arbitrary caller-supplied path.
  const out = resolve(output);
  const buildRoot = resolve(ROOT, 'dist');
  if (!out.startsWith(buildRoot + sep)) throw Error('Site output must be inside this project’s dist directory.');
  await verifyEngine();
  const bots = await listBots();
  if (bots.some(b => b.status === 'invalid' || b.issues?.length)) throw Error('Fix invalid bot manifests before building.');
  for (const folder of ['src', 'bots']) await rejectSymlinks(resolve(ROOT, folder));
  await rm(out, {recursive: true, force: true});
  await mkdir(out, {recursive: true});
  for (const file of ['index.html', 'style.css']) await cp(resolve(ROOT, file), join(out, file));
  await cp(resolve(ROOT, 'src'), join(out, 'src'), {recursive: true});
  await writeFile(join(out, 'src/site-config.js'), 'export const STATIC_BUILD = true;\n');
  await mkdir(join(out, 'data/reports'), {recursive: true});
  const registry = [];
  for (const bot of bots) {
    const folder = resolve(ROOT, 'bots', bot.id), dest = join(out, 'bots', bot.id);
    await mkdir(dest, {recursive: true});
    await cp(join(folder, 'manifest.json'), join(dest, 'manifest.json'));
    if (bot.ready) {
      for (const file of await codeFiles(folder)) {
        await mkdir(resolve(dest, file.path, '..'), {recursive: true});
        await cp(resolve(folder, file.path), resolve(dest, file.path));
      }
    }
    registry.push({...bot, entryUrl: `bots/${bot.id}/bot.js?v=${bot.sourceHash}`, reportUrl: `data/reports/${bot.id}.json`});
    await writeFile(join(out, 'data/reports', bot.id + '.json'), JSON.stringify({report: publicReport(await readBotReport(bot.id))}, null, 2) + '\n');
  }
  await writeFile(join(out, 'data/bots.json'), JSON.stringify({apiVersion: 1, bots: registry}, null, 2) + '\n');
  await writeFile(join(out, '.nojekyll'), '');
  try {
    await rejectSymlinks(resolve(ROOT, 'media'));
    await cp(resolve(ROOT, 'media'), join(out, 'media'), {recursive: true});
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  return {output: relative(ROOT, out), readyModels: bots.filter(b => b.ready && b.model && !b.reference).length, readyBots: bots.filter(b => b.ready).length};
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  console.log(JSON.stringify(await buildSite(), null, 2));
}
