import {STATIC_BUILD} from './site-config.js';
import {BOT_ID} from './bot-contract.js';

export const SITE_ROOT = new URL('../', import.meta.url);

// Use the module's location, not the domain root: GitHub project sites live
// below /repository-name/, including their module workers and bot imports.
export function normalizeRegistry(data, base = SITE_ROOT) {
  if (data?.apiVersion !== 1 || !Array.isArray(data.bots)) {
    throw Error('Unsupported bot registry.');
  }
  return data.bots.map(bot => {
    if (!BOT_ID.test(bot.id || '')) throw Error('Invalid bot ID in registry.');
    const hash = typeof bot.sourceHash === 'string' ? bot.sourceHash : '';
    return {
      ...bot,
      entryUrl: new URL(`bots/${bot.id}/bot.js?v=${encodeURIComponent(hash)}`, base).href,
      reportUrl: new URL(STATIC_BUILD ? `data/reports/${bot.id}.json` : `api/bots/${bot.id}/report`, base).href,
    };
  });
}

export async function fetchBotRegistry() {
  const url = new URL(STATIC_BUILD ? 'data/bots.json' : 'api/bots', SITE_ROOT);
  const response = await fetch(url, {cache: 'no-store'});
  if (!response.ok) throw Error(`Could not load bot registry (${response.status}).`);
  return normalizeRegistry(await response.json());
}

export async function fetchBotReport(id) {
  if (!BOT_ID.test(id || '')) throw Error('Invalid bot ID.');
  const path = STATIC_BUILD ? `data/reports/${id}.json` : `api/bots/${id}/report`;
  const response = await fetch(new URL(path, SITE_ROOT), {cache: 'no-store'});
  return response.ok ? (await response.json()).report : null;
}
