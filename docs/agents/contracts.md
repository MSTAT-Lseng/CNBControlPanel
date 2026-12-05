# Contracts Layer

> Read before changing shared domain models, port interfaces, or service result types.
> These instructions supplement the root [AGENTS.md](<../../AGENTS.md>); all global constraints still apply.

Zero runtime code—only `type` and `interface` declarations.

Key domain models:
- `QuotaMetricKey`: `'ai_credits' | 'build_cpu' | 'dev_cpu'`
- `QuotaUnit`: `'Credits' | '核时'`
- `QuotaPackage`:
  ```ts
  export interface QuotaPackage {
    id: string;
    name: string;        // e.g., "免费配额", "高校师生专属特权"
    total: number;       // Total quota (>= 0)
    used: number;        // Used quota (>= 0)
    locked?: number;     // Optional locked quota (>= 0, omitted if absent)
    unit: QuotaUnit;
  }
  ```
- `MetricQuotaGroup`:
  ```ts
  export interface MetricQuotaGroup {
    metric: QuotaMetricKey;
    label: string;       // "AI Credits" | "云原生构建-CPU" | "云原生开发-CPU"
    unit: QuotaUnit;
    packages: QuotaPackage[]; // Guaranteed >= 1 package
  }
  ```
- `UsageSnapshot`:
  ```ts
  export interface UsageSnapshot {
    username: string;
    fetchedAt: number;   // Unix epoch ms
    aiCredits: MetricQuotaGroup;
    buildCpu: MetricQuotaGroup;
    devCpu: MetricQuotaGroup;
  }
  ```
- `AccountProfile` / `AccountView` / `AccountEditorPayload`:
  ```ts
  export interface AccountProfile {
    username: string;    // Immutable primary key
    remark: string;      // Optional user note (empty string when unset)
    createdAt: number;
    updatedAt: number;
    lastSyncedAt: number | null;
  }
  // AccountSecret stores { cookie, updatedAt } separately via SecureStore.
  // AccountView exposes maskedCookie + isStale for list UIs; AccountEditorPayload supplies full cookie when editing.
  ```
- `AppSettings`:
  ```ts
  export interface AppSettings {
    autoRefreshOnLaunch: boolean; // Auto-refresh in background on app activation
    autoRefreshEnabled: boolean;  // Periodic interval auto-refresh toggle
    autoRefreshIntervalMinutes: number; // Clamped integer 1..1440 (default: 15)
    autoLogCleanupEnabled: boolean; // Foreground automatic expired-log cleanup toggle (default: false)
    logRetentionHours: number; // Clamped integer 1..720 (default: 24)
  }
  ```
- **Account Backup Contracts (`ExchangePort` only):**
  - `AccountBackupFile`: `{ format: 'cnb-panel-accounts'; schemaVersion: 1; appVersion: string; exportedAt: number; accounts: AccountBackupEntry[] }`
  - `AccountBackupEntry`: `{ username: string; cookie: string; remark: string; createdAt: number; updatedAt: number; lastSyncedAt: number | null }` – account profiles plus plaintext Cookies; no settings, caches, or logs.
  - `AccountImportSummary`: `{ total: number; created: number; updated: number; skipped: number; failed: { username: string; message: string }[] }`
- `LogLevel`: `'V' | 'I' | 'W' | 'E'`
- `ServiceSource`: `'UI' | 'Storage' | 'Parser' | 'WorkspaceParser' | 'StatusMonitor' | 'Exchange'`
- `LogEntry`:
  ```ts
  export interface LogEntry {
    id: string;
    timestamp: number;
    level: LogLevel;
    source: ServiceSource;
    action: string;
    message: string;
    details?: string;
    note?: string;       // Supports Log CRUD update operations
  }
  ```
- **Cloud Native Dev Contracts (`WorkspaceParserPort` domain models):**
  - `WorkspaceLifecycleStatus`: `'running' | 'closed'` (container lifecycle, distinct from build result status)
  - `BuildResultStatus`: `'pending' | 'success' | 'failed' | string`
  - `WorkspaceSummary`: `{ sn: string; pipelineId: string; slug: string; branch: string; userName: string; status: WorkspaceLifecycleStatus; createTime: string; durationMs: number; fileCount: number; repoUrl: string; ssh: boolean }`
  - `WorkspaceListSnapshot`: `{ requestedUsername: string; ownerUsername: string; ownerMismatch: boolean; total: number; page: number; pageSize: number; hasMore: boolean; fetchedAt: number; items: WorkspaceSummary[] }`
  - `WorkspaceStageSummary`: `{ id: string; name: string; status: BuildResultStatus; durationMs: number }`
  - `WorkspaceBuildConfigSummary`: `{ image?: string; stages: string[]; envKeys: string[] }` (key names only; raw `env` values are never exposed)
  - `WorkspaceBuildLogDetail`: `{ sn: string; slug: string; title: string; event: string; sha: string; buildStatus: BuildResultStatus; startTimestamp: number; endTimestamp: number; durationMs: number; canRebuild: boolean; logRetentionDays: number; buildLogUrl: string; pipelineId: string; image?: string; cpus?: number; isGpu?: boolean; metricCoreHours?: number; ip?: string; port?: number; aiUsage?: { totalTokens: number; totalMilliCredit: number }; stages: WorkspaceStageSummary[]; configSummary?: WorkspaceBuildConfigSummary; fetchedAt: number }`
  - `WorkspaceStageLog`: `{ id: string; name: string; status: BuildResultStatus; durationMs: number; startTime: number; endTime: number; error: string; lines: string[] }` (ANSI-stripped and credential-redacted lines)
- **Status Monitor Contracts (`StatusMonitorPort` & `ExchangePort` domain models):**
  - `MonitorRunStatus`: `'healthy' | 'recovered' | 'recovery_failed' | 'dry_run' | 'cooldown' | 'no_samples' | 'failed' | 'cancelled' | 'unknown'`
  - `MonitorRunHealth`: `{ healthy: boolean | null; healthyCount: number | null; unhealthyCount: number | null; attempts: number | null }`
  - `MonitorRun`: `{ startedAt: number | null; finishedAt: number | null; durationMs: number | null; status: MonitorRunStatus; rawStatus: string; health: MonitorRunHealth | null; error?: string; stopCount?: number }`
  - `ServerStatusSnapshot`: `{ endpoint: string; serviceStartedAt: number | null; currentRun: MonitorRun | null; runs: MonitorRun[]; fetchedAt: number }`
  - `StatusMonitorConfig`: `{ baseUrl: string; updatedAt: number | null }`
  - `StatusMonitorConfigInput`: `{ baseUrl: string }`
