import { createController as baseline } from '../baseline/bot.js';
export const metadata = { name: 'Guard', model: null, version: '1.0.0' };
export function createController(options = {}) { return baseline({ ...options, variant: 'guard' }); }
