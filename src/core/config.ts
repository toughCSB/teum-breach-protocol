import { ENGINE_VERSION, type RunConfig, type InputFrame } from '../contracts/sim';
import { getTrapCatalogEntry } from './catalog';
import { getChassisSpec } from './chassis';

export function dailyKeyToSeed(key: string): number {
  if (typeof key !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(key)) throw new RangeError('Invalid daily key');
  const time = Date.parse(key + 'T00:00:00.000Z');
  if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== key) throw new RangeError('Invalid daily date');
  let hash = 2166136261;
  for (let i = 0; i < key.length; i++) hash = Math.imul(hash ^ key.charCodeAt(i), 16777619);
  return hash >>> 0;
}

export function formatTimeMs(ms: number) {
  const centis = Math.max(0, Math.floor(ms / 10));
  const pad = (v: number) => String(v).padStart(2, '0');
  return pad(Math.floor(centis / 6000)) + ':' + pad(Math.floor(centis / 100) % 60) + '.' + pad(centis % 100);
}

export function validateConfig(config: RunConfig) {
  if (config.version !== undefined && config.version !== ENGINE_VERSION) throw new RangeError('Unsupported engine version');
  if (!['pure', 'tactical', 'daily', 'drill'].includes(config.mode)) throw new RangeError('Invalid mode');
  getChassisSpec(config.chassis);
  if (!Number.isInteger(config.seed) || (config.seed >>> 0) !== config.seed) throw new RangeError('Invalid uint32 seed');
  if (config.dailyKey !== undefined) {
    if (config.mode !== 'daily') throw new RangeError('Unexpected daily key');
    dailyKeyToSeed(config.dailyKey);
  }
  const offset = config.startSeconds ?? 0;
  if (!Number.isFinite(offset) || offset < 0 || !Number.isSafeInteger(Math.round(offset * 1000))) throw new RangeError('Invalid start time');
  if (config.mode === 'drill') {
    if (!config.drillKind || !getTrapCatalogEntry(config.drillKind)) throw new RangeError('Invalid drill');
  } else if (config.drillKind !== undefined || offset !== 0) throw new RangeError('Unexpected drill parameters');
}

export function validAxis(n: number) {
  return Number.isInteger(n) && n >= -127 && n <= 127;
}
export function validateInput(input: InputFrame) {
  if (!validAxis(input.qx) || !validAxis(input.qy)) {
    throw new RangeError('Invalid input frame');
  }
}
