# Status Monitor Service

> Read before changing `/api/status` HTTP requests, payload decoding, or status monitor error handling.
> These instructions supplement the root [AGENTS.md](<../../AGENTS.md>); all global constraints still apply.

**Purpose:** Read-only service for querying a user-configured remote health monitor's `GET {baseUrl}/api/status` endpoint and decoding its response into a structured `ServerStatusSnapshot`.

**Core API Contract (`StatusMonitorPort`):**
- `fetchServerStatus({ baseUrl })` -> `Promise<ServiceResult<ServerStatusSnapshot>>`

**Live Implementation (`httpClient.ts`, `statusParser.ts`, `index.ts`):**
1. **HTTP Transport (`httpClient.ts`):**
   - Expects a normalized `http(s)://` base URL (validated by `exchange` and re-checked by `buildStatusUrl`) and appends `/api/status`.
   - Calls `fetch` with `method: 'GET'`, `credentials: 'omit'`, `cache: 'no-store'`, `Accept: application/json`, and a 4.5-second `AbortController` timeout.
   - Performs no retries: the UI polls every 5 seconds, so the next tick naturally retries without piling up overlapping requests.
   - Caps response size at 512 KB and reports typed failures (`VALIDATION`, `NETWORK`, `TIMEOUT`, `HTTP`, `PARSE`).
2. **Defensive Payload Decoding (`statusParser.ts`):**
   - Requires a JSON object containing a `runs` array; slices up to the latest 10 entries (`MAX_RUNS = 10`).
   - Maps known run statuses (`healthy`, `recovered`, `recovery_failed`, `dry_run`, `cooldown`, `no_samples`, `failed`, `cancelled`) and normalizes any unknown string to `'unknown'` while preserving `rawStatus`.
   - Parses optional `startedAt`, `finishedAt`, `durationMs`, `health` (`healthy`, `healthyCount`, `unhealthyCount`, `attempts`), `error`, and `stopCount`; invalid timestamps or counters degrade to `null` rather than failing the whole payload.
   - Drops non-object entries in `runs` and reports `droppedRuns`.
3. **Log Hygiene (`index.ts`):**
   - Instantiated by `exchange` via `createStatusMonitorService(logger: LogReporter)`.
   - Never logs routine polling successes or failures (5-second polling would flood the 5,000-row log database); deduplicates malformed-record `W` warnings by `{url}|{droppedRuns}`, leaving transition logging to `exchange`.
