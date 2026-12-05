/**
 * HTTP transport helper for the Status Monitor Service.
 * Executes a single read-only GET request against a user-configured health
 * monitor endpoint with cookie isolation (credentials: 'omit') and a short
 * timeout. No retries: the UI polls every 5 seconds, so the next tick retries.
 */

export const STATUS_PATH = '/api/status';

const DEFAULT_TIMEOUT_MS = 4_500;
const MAX_BODY_CHARS = 512 * 1024;

export type StatusMonitorFailureKind = 'VALIDATION' | 'NETWORK' | 'TIMEOUT' | 'HTTP' | 'PARSE';

export class StatusMonitorError extends Error {
  readonly kind: StatusMonitorFailureKind;
  readonly httpStatus?: number;

  constructor(kind: StatusMonitorFailureKind, message: string, httpStatus?: number) {
    super(message);
    this.name = 'StatusMonitorError';
    this.kind = kind;
    this.httpStatus = httpStatus;
  }
}

/**
 * Builds the absolute `/api/status` URL from an already-normalized base URL.
 * Rejects anything that is not a plain http(s) origin plus optional path.
 */
export function buildStatusUrl(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, '');
  if (!/^https?:\/\/[^\s/?#@]+(\/[^\s?#]*)?$/i.test(trimmed)) {
    throw new StatusMonitorError('VALIDATION', '监控地址格式无效，请输入 http(s):// 开头的地址');
  }
  return `${trimmed}${STATUS_PATH}`;
}

/**
 * Fetches and JSON-decodes the status payload.
 */
export async function fetchStatusJson(
  url: string,
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
): Promise<unknown> {
  const controller = new AbortController();
  const timeoutHandle = setTimeout(() => controller.abort(), timeoutMs);

  try {
    let response: Response;
    try {
      response = await fetch(url, {
        method: 'GET',
        credentials: 'omit',
        cache: 'no-store',
        headers: {
          Accept: 'application/json',
          'Cache-Control': 'no-cache',
        },
        signal: controller.signal,
      });
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new StatusMonitorError('TIMEOUT', `请求超时（${Math.round(timeoutMs / 1000)} 秒）`);
      }
      const detail = err instanceof Error ? err.message : String(err);
      throw new StatusMonitorError('NETWORK', `网络请求失败：${detail}`);
    }

    const status = response.status;
    if (status < 200 || status >= 300) {
      throw new StatusMonitorError('HTTP', `状态接口请求失败（HTTP ${status}）`, status);
    }

    const body = await response.text();
    if (body.length > MAX_BODY_CHARS) {
      throw new StatusMonitorError('PARSE', '状态接口响应过大', status);
    }

    try {
      return JSON.parse(body) as unknown;
    } catch {
      const contentType = response.headers.get('content-type') ?? 'unknown';
      throw new StatusMonitorError(
        'PARSE',
        `状态接口未返回有效 JSON（Content-Type: ${contentType}）`,
        status,
      );
    }
  } finally {
    clearTimeout(timeoutHandle);
  }
}
