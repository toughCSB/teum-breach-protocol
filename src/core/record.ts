import type { InputFrame, ReplayRecord, ReplaySegment } from '../contracts/sim';

export function unpack(run: ReplaySegment): InputFrame {
  return { qx: run.qx, qy: run.qy };
}

// FNV-1a over an ordered header plus the integer RLE fields. Changes to valid
// inputs can leave the death time unchanged, so check data integrity separately.
export function inputChecksum(record: ReplayRecord): number {
  const header = JSON.stringify([record.format, record.engineVersion, record.mode, record.chassis,
    record.effectiveSeed, record.dailyKey, record.drillKind, record.startSeconds, !!record.practiceOnly]);
  let hash = 2166136261;
  const byte = (value: number) => { hash = Math.imul(hash ^ (value & 255), 16777619); };
  for (let i = 0; i < header.length; i++) byte(header.charCodeAt(i));
  for (const run of record.segments) {
    byte(run.n);
    byte(run.n >>> 8);
    byte(run.n >>> 16);
    byte(run.n >>> 24);
    byte(run.qx);
    byte(run.qy);
    byte(run.flags);
  }
  return hash >>> 0;
}
