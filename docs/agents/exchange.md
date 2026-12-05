# Update Exchange Service & Log Subsystem

> Read before changing transactions, validation, backups, logging, refresh, or retention scheduling.
> These instructions supplement the root [AGENTS.md](<../../AGENTS.md>); all global constraints still apply.

**Purpose:** Central transaction coordinator, validator, background/interval refresh scheduler, foreground log-retention scheduler, and independent logging subsystem.

## A. Independent Log Subsystem (`src/services/exchange/logger/`)
- **Physical Isolation:** Uses its own dedicated SQLite database (`cnb_panel_logs.db`) via `expo-sqlite`, completely separate from `storage` (`cnb_panel_storage.db` / Keychain). If `storage` fails or clears cache, logs remain intact unless the user explicitly clears logs.
- **Schema:**
  ```sql
  CREATE TABLE IF NOT EXISTS app_logs (
    id TEXT PRIMARY KEY NOT NULL,
    timestamp INTEGER NOT NULL,
    level TEXT NOT NULL,
    source TEXT NOT NULL,
    action TEXT NOT NULL,
    message TEXT NOT NULL,
    details TEXT,
    note TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_app_logs_timestamp ON app_logs(timestamp DESC);
  ```
- **Resilience:** Maintains a small in-memory pending queue if SQLite is still initializing at cold boot, flushing immediately once the DB handle opens, plus automatic retention cap (e.g., pruning oldest entries beyond 5,000 rows).
- **Mutation Serialization:** `flush`, `updateLog`, `deleteLogs`, `clearLogs`, and `deleteExpiredLogs` share one mutation tail so pending writes, manual edits/deletes, and automatic cleanup cannot interleave and resurrect expired rows.
- **CRUD Operations:**
  - **Create:** `LogSubsystem.record(...)` / `exchangeService.reportUiLog(...)`
  - **Read:** `queryLogs({ levels?, sources?, search?, limit?, offset? })`
  - **Update:** `updateLog({ id, note?, level?, message? })`
  - **Delete:** `deleteLogs({ ids })` / `clearLogs()`
  - **Time-Based Pruning:** `deleteExpiredLogs(cutoff, shouldRun)` deletes only rows older than the cutoff and rechecks the guard after database initialization.

## B. Validation & Transactions (`validator.ts`, `transactions.ts`, `statusMonitor.ts`)
Every transaction validates inputs before invoking `storage`, `parser`, `workspace-parser`, or `status-monitor`, logs start/success/failure, and emits state-change events to subscribed UI hooks:
1. `listAccounts()` — merges `accounts` metadata + secret presence status; returns sanitized `AccountView` (`maskedCookie` for UI lists), while `getAccountForEdit(username)` returns `AccountEditorPayload` (`cookie` only when requested for editing).
2. `createAccount({ username, cookie, remark })` — rejects empty `username`/`cookie` or duplicate `username`; persists account metadata + secret cookie.
3. `updateAccount({ username, cookie, remark })` — rejects `username` modification; updates `cookie` and `remark`.
4. `deleteAccount({ username })` — removes from `accounts`, `accounts_secrets`, `usage_cache`, and `workspace_cache`.
5. `syncAccountUsage({ username })` — reads account + cookie from `storage`, calls `parser.parseUsage`, validates returned `UsageSnapshot`, updates `usage_cache` and `lastSyncedAt` in `accounts`.
6. `syncAllAccountsUsage()` — iterates through all stored accounts sequentially/bounded-concurrently, aggregates per-account successes & failures, and updates state atomically per account.
7. `getOverviewSummary()` — reads all accounts + cached snapshots; computes aggregated totals (`remaining`, `total`, `used`, `locked`, `percentage`) for `aiCredits`, `buildCpu`, and `devCpu`, plus `hasStaleAccounts` (`lastSyncedAt === null` or `now - lastSyncedAt > 3_600_000` ms) and `staleUsernames`.
8. `getAllUsageSnapshots()` — returns ordered user list paired with their cached `UsageSnapshot | null`.
9. `syncAccountWorkspaces({ username, page?, pageSize?, status?, slug?, branch? })` / `getCachedWorkspaces(username)` — resolves account credentials via `storage`, invokes `workspaceParser.parseWorkspaceList`, caches unfiltered page-1 snapshots in `workspace_cache`, and exposes `hasMore` + `ownerMismatch` metadata for `"查看更多"` pagination.
10. `getWorkspaceBuildLog({ username, slug, sn, includeConfig? })` / `getWorkspaceStageLog({ username, slug, sn, pipelineId, stageId, status? })` — resolves account credentials via `storage` and delegates to `workspaceParser` for on-demand container build detail and stage output retrieval.
11. `getSettings()` / `updateSettings(patch)` — reads/updates `AppSettings`, reconfiguring both the auto-refresh scheduler and foreground log-cleanup scheduler immediately.
12. `clearCacheAndLogs()` — clears `usage_cache` and `workspace_cache` via `storage.clearTable(...)`, resets `lastSyncedAt` to `null` on accounts (preserving accounts and settings), and calls `logger.clearLogs()`, then logs a fresh `I` entry confirming the reset.
13. `exportAccounts()` — merges the `accounts` and `accounts_secrets` tables into a versioned `AccountBackupFile`; returns the plain object to UI (which writes/shares the file) and logs counts only, never Cookie values.
14. `importAccounts(rawJson)` — parses and validates the backup (`backup.ts` + `validator.ts`): rejects malformed JSON, wrong `format`/`schemaVersion`, oversized files, invalid fields, and duplicate usernames; overwrites same-name accounts (cookie + remark, preserving local `createdAt`; new accounts start unsynced), clears affected `usage_cache`/`workspace_cache` entries and resets `lastSyncedAt` to `null`, and returns an `AccountImportSummary`. Any storage failure rolls back every applied profile/secret write. The operation is serialized against usage sync so a cookie replacement cannot race with a refresh.
15. `getStatusMonitorConfig()` / `saveStatusMonitorConfig({ baseUrl })` (`statusMonitor.ts`) — reads/saves the trimmed user-entered monitor address in storage table `status_monitor` (key `'config'`); empty string clears the address; rejects control characters or values exceeding 2,048 characters.
16. `fetchServerStatus(baseUrl)` (`statusMonitor.ts`) — normalizes the address (`normalizeStatusMonitorBaseUrl`: defaults missing scheme to `https://`, allows only `http://`/`https://`, strips trailing slashes and optional `/api/status`, rejects embedded credentials/queries/fragments), invokes `statusMonitor.fetchServerStatus`, validates the returned `ServerStatusSnapshot`, and emits transition-only logs (endpoint change, reachable <-> unreachable, or latest run status change) so 5-second UI polling does not flood the log database.

## C. Auto-Refresh Scheduler (`scheduler.ts`)
- Listens to React Native `AppState` transitions (`'background' | 'inactive'` -> `'active'`).
  - When `autoRefreshOnLaunch` is `true`, triggers a non-blocking silent `syncAllAccountsUsage()` on initial app startup and when returning to foreground (debounced e.g. at least 15s between foreground triggers to avoid duplicate bursts).
- When `autoRefreshEnabled` is `true`, runs a `setInterval` timer every `autoRefreshIntervalMinutes * 60_000` ms while the app is active, triggering `syncAllAccountsUsage()`.
- Re-arms/cancels cleanly whenever settings change.

## D. Foreground Log-Cleanup Scheduler (`logCleanupScheduler.ts`)
- Independent of account refresh settings and account count; uses only `autoLogCleanupEnabled` and `logRetentionHours`.
- On start, settings change, or `'background' | 'inactive'` -> `'active'` transition, immediately checks for local log entries older than `Date.now() - logRetentionHours * 60 * 60_000`; while active, rechecks every 5 minutes.
- Cancels timers when the app leaves the foreground or the feature is disabled; rechecks the lifecycle/policy guard after waiting for queued database mutations and before SQLite deletion.
- Does not guarantee execution while suspended in Expo Go; missing checks are covered on the next launch/activation. The 5,000-row retention cap remains active regardless of this toggle.
