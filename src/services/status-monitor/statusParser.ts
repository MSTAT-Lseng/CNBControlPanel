/**
 * Defensive decoder converting a raw `/api/status` JSON payload into a
 * ServerStatusSnapshot. Mirrors the reference web renderer semantics:
 * invalid timestamps / counters become null instead of failing the whole payload.
 */

import type {
  MonitorRun,
  MonitorRunHealth,
  MonitorRunStatus,
  ServerStatusSnapshot,
} from '@/contracts';
import { StatusMonitorError } from './httpClient';

export const MAX_RUNS = 10;
const MAX_TEXT_CHARS = 500;

const KNOWN_STATUSES: ReadonlySet<string> = new Set<MonitorRunStatus>([
  'healthy',
  'recovered',
  'recovery_failed',
  'dry_run',
  'cooldown',
  'no_samples',
  'failed',
  'cancelled',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseTimestamp(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return value;
  }
  if (typeof value === 'string' && value.trim()) {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function parseCount(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

function parseDuration(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

function parseHealth(value: unknown): MonitorRunHealth | null {
  if (!isRecord(value)) {
    return null;
  }
  return {
    healthy: typeof value.healthy === 'boolean' ? value.healthy : null,
    healthyCount: parseCount(value.healthyCount),
    unhealthyCount: parseCount(value.unhealthyCount),
    attempts: parseCount(value.attempts),
  };
}

function parseRun(value: unknown): MonitorRun | null {
  if (!isRecord(value)) {
    return null;
  }
  const rawStatus = typeof value.status === 'string' ? value.status.slice(0, 64) : '';
  const status: MonitorRunStatus = KNOWN_STATUSES.has(rawStatus)
    ? (rawStatus as MonitorRunStatus)
    : 'unknown';

  const run: MonitorRun = {
    startedAt: parseTimestamp(value.startedAt),
    finishedAt: parseTimestamp(value.finishedAt),
    durationMs: parseDuration(value.durationMs),
    status,
    rawStatus,
    health: parseHealth(value.health),
  };

  if (typeof value.error === 'string' && value.error.trim()) {
    run.error = value.error.trim().slice(0, MAX_TEXT_CHARS);
  }
  const stopCount = parseCount(value.stopCount);
  if (stopCount !== null) {
    run.stopCount = stopCount;
  }
  return run;
}

export interface DecodeOutcome {
  snapshot: ServerStatusSnapshot;
  droppedRuns: number;
}

/**
 * Decodes the payload; throws StatusMonitorError('PARSE') when the top-level shape is invalid.
 */
export function decodeStatusPayload(payload: unknown, endpoint: string): DecodeOutcome {
  if (!isRecord(payload) || !Array.isArray(payload.runs)) {
    throw new StatusMonitorError('PARSE', '状态接口返回结构无效（缺少 runs 数组）');
  }

  const runs: MonitorRun[] = [];
  let droppedRuns = 0;
  for (const rawRun of payload.runs.slice(0, MAX_RUNS)) {
    const run = parseRun(rawRun);
    if (run) {
      runs.push(run);
    } else {
      droppedRuns += 1;
    }
  }

  return {
    snapshot: {
      endpoint,
      serviceStartedAt: parseTimestamp(payload.startedAt),
      currentRun: payload.currentRun ? parseRun(payload.currentRun) : null,
      runs,
      fetchedAt: Date.now(),
    },
    droppedRuns,
  };
}
