import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import type { ChassisId, GameMode, ReplayRecord } from '../src/contracts/sim';
import { verifyReplay } from '../src/replay';

interface StoredScoreRow {
  id: string;
  nickname: string;
  scoreMs: number;
  mode: Exclude<GameMode, 'drill'>;
  chassis: ChassisId;
  dailyKey?: string;
  grazeCount: number;
  createdAt: number;
  verified: boolean;
}

const DB_FILENAME = 'leaderboard.local.json';
const VALID_MODES = new Set(['tactical', 'pure', 'daily']);
const VALID_CHASSIS = new Set(['vanguard', 'phantom', 'oracle', 'bulwark', 'nova']);
const DAILY_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

function poolPilotKey(row: Pick<StoredScoreRow, 'mode' | 'nickname' | 'chassis' | 'dailyKey'>): string {
  if (row.mode === 'tactical') return `tactical::${row.chassis}::${row.nickname}`;
  if (row.mode === 'daily') return `daily::${row.dailyKey ?? ''}::${row.nickname}`;
  return `pure::${row.nickname}`;
}

export function rankStoredPool(
  allRows: readonly StoredScoreRow[],
  query: {
    mode: Exclude<GameMode, 'drill'>;
    chassis?: ChassisId | null;
    dailyKey?: string | null;
    me?: string;
  },
): Array<StoredScoreRow & { rank: number; me: boolean }> {
  const filtered = allRows.filter((r) => {
    if (r.mode !== query.mode) return false;
    if (query.mode === 'tactical' && query.chassis && r.chassis !== query.chassis) return false;
    if (query.mode === 'daily' && query.dailyKey && r.dailyKey !== query.dailyKey) return false;
    return true;
  });

  const bestPerPilot = new Map<string, StoredScoreRow>();
  for (const r of filtered) {
    const key = poolPilotKey(r);
    const prev = bestPerPilot.get(key);
    if (!prev || r.scoreMs > prev.scoreMs || (r.scoreMs === prev.scoreMs && r.createdAt < prev.createdAt)) {
      bestPerPilot.set(key, r);
    }
  }

  const sorted = [...bestPerPilot.values()].sort(
    (a, b) => b.scoreMs - a.scoreMs || a.createdAt - b.createdAt,
  );

  let lastScore = -1;
  let lastRank = 0;
  return sorted.map((item, idx) => {
    const rank = idx > 0 && item.scoreMs === lastScore ? lastRank : idx + 1;
    lastScore = item.scoreMs;
    lastRank = rank;
    return {
      ...item,
      rank,
      me: query.me ? item.nickname === query.me : false,
    };
  });
}

function compactRowsPreservingBests(rows: readonly StoredScoreRow[], recentCap = 500): StoredScoreRow[] {
  if (rows.length <= recentCap) return [...rows];
  const bestIds = new Set<string>();
  const bestByPool = new Map<string, StoredScoreRow>();
  for (const r of rows) {
    const k = poolPilotKey(r);
    const prev = bestByPool.get(k);
    if (!prev || r.scoreMs > prev.scoreMs) {
      bestByPool.set(k, r);
    }
  }
  for (const b of bestByPool.values()) bestIds.add(b.id);
  const recent = rows.slice(-recentCap);
  const recentIds = new Set(recent.map((r) => r.id));
  const preservedOldBests = rows.filter((r) => bestIds.has(r.id) && !recentIds.has(r.id));
  return [...preservedOldBests, ...recent];
}

function loadRows(rootDir: string): StoredScoreRow[] {
  const file = path.join(rootDir, DB_FILENAME);
  if (!fs.existsSync(file)) return [];
  const raw = fs.readFileSync(file, 'utf8');
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed)) {
    throw new Error('리더보드 저장소 형식이 손상되었습니다.');
  }
  return parsed as StoredScoreRow[];
}

function saveRows(rootDir: string, rows: StoredScoreRow[]): void {
  const file = path.join(rootDir, DB_FILENAME);
  const tmpFile = `${file}.tmp`;
  const compacted = compactRowsPreservingBests(rows, 500);
  const payload = JSON.stringify(compacted, null, 2);
  fs.writeFileSync(tmpFile, payload, 'utf8');
  try {
    fs.renameSync(tmpFile, file);
  } catch {
    fs.writeFileSync(file, payload, 'utf8');
    try {
      fs.unlinkSync(tmpFile);
    } catch {
      // Ignore temp cleanup failure
    }
  }
}

function readBody(req: IncomingMessage, maxBytes = 512_000): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

export function teumApiPlugin(): Plugin {
  let rootDir = process.cwd();

  const attachMiddleware = (middlewares: {
    use: (fn: (req: IncomingMessage, res: ServerResponse, next: () => void) => void) => void;
  }) => {
    middlewares.use(async (req, res, next) => {
      const urlStr = req.url ?? '';
      if (!urlStr.startsWith('/api/')) {
        next();
        return;
      }

      const parsedUrl = new URL(urlStr, 'http://localhost');

      if (req.method === 'GET' && parsedUrl.pathname === '/api/leaderboard') {
        try {
          const rawMode = parsedUrl.searchParams.get('mode') ?? 'tactical';
          const mode = (VALID_MODES.has(rawMode) ? rawMode : 'tactical') as Exclude<
            GameMode,
            'drill'
          >;
          const rawChassis = parsedUrl.searchParams.get('chassis');
          const chassis =
            rawChassis && VALID_CHASSIS.has(rawChassis) ? (rawChassis as ChassisId) : null;
          const dailyKey = parsedUrl.searchParams.get('dailyKey');
          const me = parsedUrl.searchParams.get('me') ?? '';

          const ranked = rankStoredPool(loadRows(rootDir), {
            mode,
            chassis,
            dailyKey,
            me,
          }).slice(0, 30);

          sendJson(res, 200, { rows: ranked });
        } catch (err) {
          sendJson(res, 500, {
            rows: [],
            error: err instanceof Error ? err.message : '리더보드 조회 오류',
          });
        }
        return;
      }

      if (req.method === 'POST' && parsedUrl.pathname === '/api/runs/submit') {
        try {
          const raw = await readBody(req);
          const body = JSON.parse(raw) as { nickname?: string; replay?: ReplayRecord };
          const nickname = String(body.nickname ?? '파일럿').trim();
          if (!/^[가-힣a-zA-Z0-9_-]{2,12}$/.test(nickname)) {
            sendJson(res, 400, { verified: false, error: '유효하지 않은 닉네임입니다.' });
            return;
          }
          const replay = body.replay;
          if (!replay || replay.practiceOnly || replay.mode === 'drill') {
            sendJson(res, 400, { verified: false, error: '연습/드릴 기록은 랭킹 대상이 아닙니다.' });
            return;
          }
          if (replay.mode === 'daily' && (!replay.dailyKey || !DAILY_KEY_RE.test(replay.dailyKey))) {
            sendJson(res, 400, {
              verified: false,
              error: '오늘의 시드 기록에는 유효한 날짜 키(YYYY-MM-DD)가 필요합니다.',
            });
            return;
          }
          if (replay.expectedOutcome !== 'hit') {
            sendJson(res, 400, { verified: false, error: '정상 종료된 기록만 등록할 수 있습니다.' });
            return;
          }

          // Server-authoritative deterministic 100Hz replay verification!
          const check = verifyReplay(replay);
          if (!check.valid || !check.summary) {
            sendJson(res, 400, {
              verified: false,
              error: check.reason ?? '리플레이 검증 실패',
              mismatchTick: check.mismatchTick,
            });
            return;
          }

          let rows: StoredScoreRow[];
          let newRow: StoredScoreRow;
          try {
            rows = loadRows(rootDir);
            newRow = {
              id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
              nickname,
              scoreMs: check.summary.scoreMs,
              mode: check.summary.mode as Exclude<GameMode, 'drill'>,
              chassis: check.summary.chassis,
              dailyKey: check.summary.dailyKey,
              grazeCount: check.summary.grazeCount,
              createdAt: Date.now(),
              verified: true,
            };
            rows.push(newRow);
            saveRows(rootDir, rows);
          } catch (storageErr) {
            sendJson(res, 500, {
              verified: false,
              error:
                storageErr instanceof Error ? storageErr.message : '리더보드 저장에 실패했습니다.',
            });
            return;
          }

          const rankedPool = rankStoredPool(rows, {
            mode: newRow.mode,
            chassis: newRow.mode === 'tactical' ? newRow.chassis : null,
            dailyKey: newRow.mode === 'daily' ? newRow.dailyKey : null,
            me: nickname,
          });
          const pilotEntry = rankedPool.find((r) => r.nickname === nickname);
          const rank = pilotEntry?.rank ?? 1;

          sendJson(res, 200, {
            verified: true,
            scoreMs: check.summary.scoreMs,
            rank,
            personalBestUpdated: pilotEntry ? pilotEntry.id === newRow.id : true,
          });
        } catch (err) {
          const msg = err instanceof Error ? err.message : '잘못된 요청입니다.';
          const status = msg === 'Payload too large' ? 413 : 400;
          sendJson(res, status, {
            verified: false,
            error: msg,
          });
        }
        return;
      }

      next();
    });
  };

  return {
    name: 'teum-api-plugin',
    configResolved(cfg) {
      rootDir = cfg.root;
    },
    configureServer(server) {
      attachMiddleware(server.middlewares);
    },
    configurePreviewServer(server) {
      attachMiddleware(server.middlewares);
    },
  };
}
