# Information Storage Service

> Read before changing persistence, logical tables, SQLite storage, or Keychain credentials.
> These instructions supplement the root [AGENTS.md](<../../AGENTS.md>); all global constraints still apply.

**Purpose:** Pure table/key/value persistence abstraction without business validation or knowledge of UI/Parser.

**Selected Persistence Stack (Optimal for Expo SDK 58 & Expo Go):**
1. **`expo-sqlite` (`cnb_panel_storage.db`)**: Primary structured key-value table store:
   - Schema: `CREATE TABLE IF NOT EXISTS storage_records (table_name TEXT NOT NULL, record_key TEXT NOT NULL, value_json TEXT NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY (table_name, record_key));`
   - Supports arbitrary `table` + `key` + `value` serialization with prepared statements (`runAsync`, `getFirstAsync`, `getAllAsync`).
2. **`expo-secure-store` (iOS Keychain)**: Transparently isolates sensitive credential payloads (specifically `accounts_secrets` / cookie strings) inside iOS Keychain rather than plaintext SQLite, while keeping key indexing and non-sensitive metadata in SQLite.
   - SecureStore key naming uses an Expo-Go-safe sanitized identifier (`cnb.panel.secret.<hex-encoded-key>`) because iOS Keychain keys only permit `[A-Za-z0-9._-]`.
   - `requireAuthentication` is explicitly **not** used so Expo Go never fails due to missing `NSFaceIDUsageDescription`.

**Core API Contract:**
- `save({ table, key, value })` -> `Promise<ServiceResult<{ table: string; key: string; savedAt: number }>>`
- `read<T>({ table, key })` -> `Promise<ServiceResult<{ table: string; key: string; exists: boolean; value: T | null; updatedAt: number | null }>>`
- Supporting table management methods on the same service:
  - `remove({ table, key })` -> `Promise<ServiceResult<{ table: string; key: string; deleted: boolean }>>`
  - `readTable<T>({ table })` -> `Promise<ServiceResult<Array<{ key: string; value: T; updatedAt: number }>>>`
  - `clearTable({ table })` -> `Promise<ServiceResult<{ table: string; clearedCount: number }>>`

**Logical Tables Managed by Exchange via Storage:**
- `accounts`: Account profiles (`username`, `remark`, `createdAt`, `updatedAt`, `lastSyncedAt`)
- `accounts_secrets`: Sensitive `cookie` values (routed to `expo-secure-store` inside Storage service)
- `usage_cache`: Latest `UsageSnapshot` keyed by `username`
- `workspace_cache`: Latest `WorkspaceListSnapshot` keyed by `username`
- `settings`: App configuration keyed by `'app_settings'`
- `status_monitor`: User-configured status monitor address (`StatusMonitorConfig`) keyed by `'config'`
