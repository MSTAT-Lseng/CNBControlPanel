/**
 * Display helpers for the Status Monitor screen: run status labels, semantic
 * tones, and compact duration / timestamp formatting.
 */

import type { MonitorRunStatus } from '@/contracts';
import type { Ios18Palette } from './tokens';

export type MonitorTone = 'success' | 'warning' | 'danger' | 'neutral';

const RUN_STATUS_LABELS: Record<MonitorRunStatus, string> = {
  healthy: '健康',
  recovered: '恢复成功',
  recovery_failed: '恢复失败',
  dry_run: '演练（未执行）',
  cooldown: '冷却中',
  no_samples: '无探测样本',
  failed: '执行失败',
  cancelled: '已取消',
  unknown: '未知',
};

const RUN_STATUS_TONES: Record<MonitorRunStatus, MonitorTone> = {
  healthy: 'success',
  recovered: 'success',
  recovery_failed: 'danger',
  dry_run: 'neutral',
  cooldown: 'warning',
  no_samples: 'warning',
  failed: 'danger',
  cancelled: 'neutral',
  unknown: 'neutral',
};

export function getRunStatusLabel(status: MonitorRunStatus): string {
  return RUN_STATUS_LABELS[status];
}

export function getRunStatusTone(status: MonitorRunStatus): MonitorTone {
  return RUN_STATUS_TONES[status];
}

export function getToneColor(tone: MonitorTone, palette: Ios18Palette): string {
  switch (tone) {
    case 'success':
      return palette.accentGreen;
    case 'warning':
      return palette.accentOrange;
    case 'danger':
      return palette.accentRed;
    case 'neutral':
      return palette.textTertiary;
  }
}

/**
 * Formats a run duration in seconds with up to 2 fractional digits.
 */
export function formatRunDuration(durationMs: number | null): string {
  if (durationMs === null) {
    return '—';
  }
  const seconds = Math.round((durationMs / 1000) * 100) / 100;
  if (seconds < 60) {
    return `${seconds} 秒`;
  }
  const mins = Math.floor(seconds / 60);
  const rest = Math.round(seconds - mins * 60);
  return rest > 0 ? `${mins} 分 ${rest} 秒` : `${mins} 分钟`;
}

/**
 * Formats a long elapsed span such as service uptime (days + hours).
 */
export function formatElapsedSpan(fromMs: number | null, now: number = Date.now()): string {
  if (fromMs === null) {
    return '—';
  }
  const diff = Math.max(0, now - fromMs);
  const minutes = Math.floor(diff / 60_000);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);
  if (days > 0) {
    return `${days} 天 ${hours % 24} 小时`;
  }
  if (hours > 0) {
    return `${hours} 小时 ${minutes % 60} 分`;
  }
  return `${minutes} 分钟`;
}

/**
 * Formats a past timestamp relative to now (just now / minutes / hours / days ago).
 */
export function formatRelativePast(timestamp: number | null, now: number = Date.now()): string {
  if (timestamp === null) {
    return '—';
  }
  const diff = Math.max(0, now - timestamp);
  if (diff < 60_000) {
    return '刚刚';
  }
  if (diff < 3_600_000) {
    return `${Math.floor(diff / 60_000)} 分钟前`;
  }
  if (diff < 86_400_000) {
    return `${Math.floor(diff / 3_600_000)} 小时前`;
  }
  return `${Math.floor(diff / 86_400_000)} 天前`;
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

/**
 * Formats a local clock time "HH:mm:ss".
 */
export function formatClockTime(timestamp: number | null): string {
  if (timestamp === null) {
    return '—';
  }
  const date = new Date(timestamp);
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`;
}

/**
 * Formats a compact local date-time "MM-DD HH:mm:ss".
 */
export function formatShortDateTime(timestamp: number | null): string {
  if (timestamp === null) {
    return '—';
  }
  const date = new Date(timestamp);
  return `${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${formatClockTime(timestamp)}`;
}

export function formatCount(value: number | null): string {
  return value === null ? '—' : String(value);
}
