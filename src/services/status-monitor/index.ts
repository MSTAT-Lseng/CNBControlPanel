/**
 * Public entry point for the Status Monitor Service.
 * Fetches a user-configured health monitor `/api/status` endpoint and decodes it
 * into a ServerStatusSnapshot. Depends only on contracts; Exchange injects the logger.
 *
 * Logging note: the UI polls every 5 seconds, so this service never logs routine
 * successes or failures (that would flood the log database). It only warns about
 * malformed records; outcome transitions are logged by Exchange.
 */

import type {
  LogReporter,
  ServerStatusSnapshot,
  ServiceResult,
  StatusMonitorFetchInput,
  StatusMonitorPort,
} from '@/contracts';
import { buildStatusUrl, fetchStatusJson, StatusMonitorError } from './httpClient';
import { decodeStatusPayload } from './statusParser';

function fail<T>(message: string, cause?: string): ServiceResult<T> {
  return {
    ok: false,
    error: { code: 'STATUS_MONITOR_ERROR', message, cause },
    timestamp: Date.now(),
  };
}

export function createStatusMonitorService(logger: LogReporter): StatusMonitorPort {
  // Deduplicates malformed-record warnings across 5-second polling ticks.
  let lastDropWarningKey = '';

  return {
    async fetchServerStatus(
      input: StatusMonitorFetchInput,
    ): Promise<ServiceResult<ServerStatusSnapshot>> {
      let url: string;
      try {
        url = buildStatusUrl(input.baseUrl);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return {
          ok: false,
          error: { code: 'VALIDATION_ERROR', message },
          timestamp: Date.now(),
        };
      }

      try {
        const payload = await fetchStatusJson(url);
        const { snapshot, droppedRuns } = decodeStatusPayload(payload, url);
        const dropWarningKey = droppedRuns > 0 ? `${url}|${droppedRuns}` : '';
        if (dropWarningKey && dropWarningKey !== lastDropWarningKey) {
          logger.warn(
            'statusMonitor.fetch',
            `Dropped ${droppedRuns} malformed run record(s) from ${url}`,
          );
        }
        lastDropWarningKey = dropWarningKey;
        return { ok: true, data: snapshot, timestamp: Date.now() };
      } catch (err) {
        if (err instanceof StatusMonitorError) {
          return fail(err.message, err.kind);
        }
        const message = err instanceof Error ? err.message : String(err);
        return fail(`状态接口处理失败：${message}`, 'UNKNOWN');
      }
    },
  };
}
