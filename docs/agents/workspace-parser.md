# Cloud Native Dev Parser Service

> Read before changing workspace requests, pagination, build details, stage logs, or sanitization.
> These instructions supplement the root [AGENTS.md](<../../AGENTS.md>); all global constraints still apply.

**Purpose:** Read-only service for querying a CNB account's historical "云原生开发" container list and inspecting single-container build logs and stage outputs from `https://cnb.cool`.

**Core API Contract (`WorkspaceParserPort`):**
- `parseWorkspaceList({ username, cookie, page?, pageSize?, status?, slug?, branch? })` -> `Promise<ServiceResult<WorkspaceListSnapshot>>`
- `parseWorkspaceBuildLog({ username, cookie, slug, sn, includeConfig? })` -> `Promise<ServiceResult<WorkspaceBuildLogDetail>>`
- `parseWorkspaceStageLog({ username, cookie, slug, sn, pipelineId, stageId, status? })` -> `Promise<ServiceResult<WorkspaceStageLog>>`

**Interface Boundaries & Constraints:**
- Instantiated by `exchange` via `createWorkspaceParserService(logger: LogReporter)` and emits `V`/`I`/`W`/`E` trace events without ever logging raw cookies or secrets.
- Uses `fetch` with `credentials: 'omit'`, `CNBSESSION` cookie authentication (no `csrftoken` required for read-only `GET`), and exact `Accept: application/json` content negotiation.
- **Account Scope Boundary:** `GET /workspace/list` returns workspaces belonging to the authenticated Cookie owner regardless of `username`; the response explicitly reports `ownerUsername` and `ownerMismatch` so callers can warn users when the configured `username` differs from the Cookie owner.
- **Repository & Retention Boundary:** Build and stage logs (`/{slug}/-/build/...`) are repository-scoped, distinguish container lifecycle (`running`/`closed`) from build result (`pending`/`success`/`failed`), and are subject to CNB's 7-day retention window (`logRetentionDays`).
- **Sanitization Guarantee:** `parseWorkspaceStageLog` returns ANSI-stripped, credential-redacted plain-text lines; `configSummary` exposes structural metadata (`image`, `stages`, `envKeys`) and never exposes `env` values.
