export const BOT_API_VERSION = 1;
export const BOT_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export function manifestErrors(manifest, folderId) {
  const errors = [];
  if (!manifest || typeof manifest !== 'object') return ['Manifest must be an object.'];
  if (manifest.apiVersion !== BOT_API_VERSION) errors.push('apiVersion must be 1.');
  if (!BOT_ID.test(manifest.id || '') || manifest.id !== folderId) errors.push('id must match the lowercase folder slug.');
  if (typeof manifest.name !== 'string' || !manifest.name.trim() || manifest.name.length > 80) errors.push('name must contain 1–80 characters.');
  if (manifest.model != null && (typeof manifest.model !== 'string' || manifest.model.length > 100)) errors.push('model must be a string or null.');
  if (typeof manifest.version !== 'string' || !manifest.version) errors.push('version is required.');
  if (!['ready','draft','untrained'].includes(manifest.status)) errors.push('status must be ready, draft, or untrained.');
  if (manifest.entry !== 'bot.js') errors.push('entry must be bot.js.');
  return errors;
}
