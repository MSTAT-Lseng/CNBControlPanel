/**
 * Status monitor workflows for the Update Exchange Service.
 * Persists the user-configured monitor address via Storage and delegates
 * `/api/status` retrieval to the Status Monitor Service.
 *
 * The UI polls every 5 seconds, so outcome logs are emitted only on transitions
 * (endpoint change, reachable <-> failing, latest run status change) to avoid
 * flooding the log database.
 */

import type {
  ErrorCode,
  LogReporter,
  MonitorRunStatus,
  ServerStatusSnapshot,
  ServiceResult,
  StatusMonitorConfig,
  StatusMonitorConfigInput,
  StatusMonitorPort,
  StoragePort,
} from '@/contracts';
import {
  normalizeStatusMonitorBaseUrl,
  validateServerStatusSnapshot,
  validateStatusMonitorConfigInput,
} from './validator';

const TABLE_STATUS_MONITOR = 'status_monitor';
const KEY_STATUS_MONITOR_CONFIG = 'config';

const FAILING_RUN_STATUSES: ReadonlySet<MonitorRunStatus> = new Set<MonitorRunStatus>([
  'failed',
  'recovery_failed',
]);

function ok<T>(data: T): ServiceResult<T> {
  return { ok: true, data, timestamp: Date.now() };
}

function fail<T>(code: ErrorCode, message: string, cause?: string): ServiceResult<T> {
  return { ok: false, error: { code, message, cause }, timestamp: Date.now() };
}

export class StatusMonitorCoordinator {
  private readonly storage: StoragePort;
  private readonly monitor: StatusMonitorPort;
  private readonly logger: LogReporter;
  private lastOutcomeKey: string | null = null;

  constructor(storage: StoragePort, monitor: StatusMonitorPort, logger: LogReporter) {
    this.storage = storage;
    this.monitor = monitor;
    this.logger = logger;
  }

  async getConfig(): Promise<ServiceResult<StatusMonitorConfig>> {
    const readRes = await this.storage.read<StatusMonitorConfig>({
      table: TABLE_STATUS_MONITOR,
      key: KEY_STATUS_MONITOR_CONFIG,
    });
    if (!readRes.ok) {
      this.logger.error(
        'exchange.statusMonitor.getConfig',
        'Failed to read status monitor config',
        readRes.error.message,
      );
      return fail('STORAGE_ERROR', readRes.error.message, readRes.error.cause);
    }

    const stored = readRes.data.value;
    if (!readRes.data.exists || !stored || typeof stored.baseUrl !== 'string') {
      return ok({ baseUrl: '', updatedAt: null });
    }
    return ok({
      baseUrl: stored.baseUrl,
      updatedAt: typeof stored.updatedAt === 'number' ? stored.updatedAt : readRes.data.updatedAt,
    });
  }

  async saveConfig(input: StatusMonitorConfigInput): Promise<ServiceResult<StatusMonitorConfig>> {
    const validated = validateStatusMonitorConfigInput(input);
    if (!validated.valid || !validated.value) {
      this.logger.warn(
        'exchange.statusMonitor.saveConfig',
        'Status monitor address validation failed',
        validated.message,
      );
      return fail('VALIDATION_ERROR', validated.message ?? '监控地址无效');
    }

    const config: StatusMonitorConfig = {
      baseUrl: validated.value.baseUrl,
      updatedAt: Date.now(),
    };
    const saveRes = await this.storage.save({
      table: TABLE_STATUS_MONITOR,
      key: KEY_STATUS_MONITOR_CONFIG,
      value: config,
    });
    if (!saveRes.ok) {
      this.logger.error(
        'exchange.statusMonitor.saveConfig',
        'Failed to persist status monitor address',
        saveRes.error.message,
      );
      return fail('STORAGE_ERROR', saveRes.error.message, saveRes.error.cause);
    }

    this.logger.info(
      'exchange.statusMonitor.saveConfig',
      config.baseUrl
        ? `Saved status monitor address (${config.baseUrl.length} chars)`
        : 'Cleared status monitor address',
    );
    return ok(config);
  }

  async fetchStatus(rawBaseUrl: string): Promise<ServiceResult<ServerStatusSnapshot>> {
    const normalized = normalizeStatusMonitorBaseUrl(rawBaseUrl);
    if (!normalized.valid || !normalized.value) {
      const message = normalized.message ?? '监控地址无效';
      this.recordOutcome(`invalid|${message}`, 'W', 'Status monitor address rejected', message);
      return fail('VALIDATION_ERROR', message);
    }
    const baseUrl = normalized.value;

    const res = await this.monitor.fetchServerStatus({ baseUrl });
    if (!res.ok) {
      this.recordOutcome(
        `error|${baseUrl}|${res.error.code}|${res.error.message}`,
        'W',
        `Status endpoint unreachable: ${baseUrl}`,
        res.error.message,
      );
      return fail(res.error.code, res.error.message, res.error.cause);
    }

    const validated = validateServerStatusSnapshot(res.data);
    if (!validated.valid || !validated.value) {
      const message = validated.message ?? '状态快照结构无效';
      this.recordOutcome(`invalid-output|${baseUrl}`, 'E', 'Invalid status snapshot', message);
      return fail('STATUS_MONITOR_ERROR', message);
    }

    const snapshot = validated.value;
    const latestStatus: MonitorRunStatus | 'none' = snapshot.runs[0]?.status ?? 'none';
    const isFailing = latestStatus !== 'none' && FAILING_RUN_STATUSES.has(latestStatus);
    this.recordOutcome(
      `ok|${snapshot.endpoint}|${latestStatus}`,
      isFailing ? 'W' : 'I',
      `Status endpoint reachable: ${snapshot.endpoint} (latest=${latestStatus})`,
      `runs=${snapshot.runs.length}, currentRun=${snapshot.currentRun ? 'active' : 'idle'}`,
    );
    return ok(snapshot);
  }

  private recordOutcome(
    key: string,
    level: 'I' | 'W' | 'E',
    message: string,
    details?: string,
  ): void {
    if (key === this.lastOutcomeKey) {
      return;
    }
    this.lastOutcomeKey = key;
    const action = 'exchange.statusMonitor.fetch';
    if (level === 'I') {
      this.logger.info(action, message, details);
    } else if (level === 'W') {
      this.logger.warn(action, message, details);
    } else {
      this.logger.error(action, message, details);
    }
  }
}
