/**
 * Core domain models shared across services.
 * Contains pure TypeScript types without any runtime logic.
 */

export type QuotaMetricKey = 'ai_credits' | 'build_cpu' | 'dev_cpu';

export type QuotaUnit = 'Credits' | '核时';

export interface QuotaPackage {
  id: string;
  name: string;
  total: number;
  used: number;
  locked?: number;
  unit: QuotaUnit;
}

export interface MetricQuotaGroup {
  metric: QuotaMetricKey;
  label: string;
  unit: QuotaUnit;
  packages: QuotaPackage[];
}

export interface UsageSnapshot {
  username: string;
  fetchedAt: number;
  aiCredits: MetricQuotaGroup;
  buildCpu: MetricQuotaGroup;
  devCpu: MetricQuotaGroup;
}

export interface AccountProfile {
  username: string;
  remark: string;
  createdAt: number;
  updatedAt: number;
  lastSyncedAt: number | null;
}

export interface AccountSecret {
  cookie: string;
  updatedAt: number;
}

export interface AccountView {
  username: string;
  remark: string;
  maskedCookie: string;
  hasCookie: boolean;
  createdAt: number;
  updatedAt: number;
  lastSyncedAt: number | null;
  isStale: boolean;
}

export interface AccountEditorPayload {
  username: string;
  cookie: string;
  remark: string;
  createdAt: number;
  updatedAt: number;
  lastSyncedAt: number | null;
}

export interface CreateAccountInput {
  username: string;
  cookie: string;
  remark?: string;
}

export interface UpdateAccountInput {
  username: string;
  cookie: string;
  remark?: string;
}

export interface AccountBackupEntry {
  username: string;
  cookie: string;
  remark: string;
  createdAt: number;
  updatedAt: number;
  lastSyncedAt: number | null;
}

export interface AccountBackupFile {
  format: 'cnb-panel-accounts';
  schemaVersion: 1;
  appVersion: string;
  exportedAt: number;
  accounts: AccountBackupEntry[];
}

export interface AccountImportFailure {
  username: string;
  message: string;
}

export interface AccountImportSummary {
  total: number;
  created: number;
  updated: number;
  skipped: number; // Reserved for non-overwrite import policies; zero under the overwrite policy.
  failed: AccountImportFailure[];
}

export interface MetricAggregateSummary {
  metric: QuotaMetricKey;
  label: string;
  unit: QuotaUnit;
  total: number;
  used: number;
  locked: number;
  remaining: number;
  percentage: number;
  packageCount: number;
}

export interface OverviewSummary {
  accountCount: number;
  staleUsernames: string[];
  hasStaleAccounts: boolean;
  lastUpdatedAt: number | null;
  metrics: [MetricAggregateSummary, MetricAggregateSummary, MetricAggregateSummary];
}

export interface UserUsageEntry {
  account: AccountView;
  snapshot: UsageSnapshot | null;
}

export interface AppSettings {
  autoRefreshOnLaunch: boolean;
  autoRefreshEnabled: boolean;
  autoRefreshIntervalMinutes: number;
  autoLogCleanupEnabled: boolean;
  logRetentionHours: number;
}

export type LogLevel = 'V' | 'I' | 'W' | 'E';

export type ServiceSource =
  | 'UI'
  | 'Storage'
  | 'Parser'
  | 'WorkspaceParser'
  | 'StatusMonitor'
  | 'Exchange';

export interface LogEntry {
  id: string;
  timestamp: number;
  level: LogLevel;
  source: ServiceSource;
  action: string;
  message: string;
  details?: string;
  note?: string;
}

export interface LogQueryFilter {
  levels?: LogLevel[];
  sources?: ServiceSource[];
  search?: string;
  limit?: number;
  offset?: number;
}

export interface LogUpdateInput {
  id: string;
  note?: string;
  level?: LogLevel;
  message?: string;
}

export interface BatchSyncSummary {
  total: number;
  succeeded: number;
  failed: number;
  errors: { username: string; message: string }[];
  completedAt: number;
}

export type WorkspaceLifecycleStatus = 'running' | 'closed';

export type BuildResultStatus = 'pending' | 'success' | 'failed' | (string & {});

export interface WorkspaceSummary {
  sn: string;
  pipelineId: string;
  slug: string;
  branch: string;
  userName: string;
  status: WorkspaceLifecycleStatus;
  createTime: string;
  durationMs: number;
  fileCount: number;
  repoUrl: string;
  ssh: boolean;
}

export interface WorkspaceListSnapshot {
  requestedUsername: string;
  ownerUsername: string;
  ownerMismatch: boolean;
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
  fetchedAt: number;
  items: WorkspaceSummary[];
}

export interface WorkspaceStageSummary {
  id: string;
  name: string;
  status: BuildResultStatus;
  durationMs: number;
}

export interface WorkspaceBuildConfigSummary {
  image?: string;
  stages: string[];
  envKeys: string[];
}

export interface WorkspaceAiUsage {
  totalTokens: number;
  totalMilliCredit: number;
}

export interface WorkspaceBuildLogDetail {
  sn: string;
  slug: string;
  title: string;
  event: string;
  sha: string;
  buildStatus: BuildResultStatus;
  startTimestamp: number;
  endTimestamp: number;
  durationMs: number;
  canRebuild: boolean;
  logRetentionDays: number;
  buildLogUrl: string;
  pipelineId: string;
  image?: string;
  cpus?: number;
  isGpu?: boolean;
  metricCoreHours?: number;
  ip?: string;
  port?: number;
  aiUsage?: WorkspaceAiUsage;
  stages: WorkspaceStageSummary[];
  configSummary?: WorkspaceBuildConfigSummary;
  fetchedAt: number;
}

export interface WorkspaceStageLog {
  id: string;
  name: string;
  status: BuildResultStatus;
  durationMs: number;
  startTime: number;
  endTime: number;
  error: string;
  lines: string[];
}

export interface WorkspaceSyncInput {
  username: string;
  page?: number;
  pageSize?: number;
  status?: WorkspaceLifecycleStatus | '';
  slug?: string;
  branch?: string;
}

export interface WorkspaceBuildLogQueryInput {
  username: string;
  slug: string;
  sn: string;
  includeConfig?: boolean;
}

export interface WorkspaceStageLogQueryInput {
  username: string;
  slug: string;
  sn: string;
  pipelineId: string;
  stageId: string;
  status?: string;
}

/**
 * Known run outcomes reported by a remote health monitor `/api/status` endpoint.
 * Any unrecognized upstream value is normalized to 'unknown'.
 */
export type MonitorRunStatus =
  | 'healthy'
  | 'recovered'
  | 'recovery_failed'
  | 'dry_run'
  | 'cooldown'
  | 'no_samples'
  | 'failed'
  | 'cancelled'
  | 'unknown';

export interface MonitorRunHealth {
  healthy: boolean | null;
  healthyCount: number | null;
  unhealthyCount: number | null;
  attempts: number | null;
}

export interface MonitorRun {
  startedAt: number | null;
  finishedAt: number | null;
  durationMs: number | null;
  status: MonitorRunStatus;
  rawStatus: string;
  health: MonitorRunHealth | null;
  error?: string;
  stopCount?: number;
}

export interface ServerStatusSnapshot {
  endpoint: string;
  serviceStartedAt: number | null;
  currentRun: MonitorRun | null;
  runs: MonitorRun[];
  fetchedAt: number;
}

export interface StatusMonitorConfig {
  baseUrl: string;
  updatedAt: number | null;
}

export interface StatusMonitorConfigInput {
  baseUrl: string;
}
