# AGENTS.md — Agent Entry Point

> **Project:** CNB 面板 (`m20.cnb.panel`) — quotas and Cloud Native Dev container history for multiple CNB accounts/organizations.
>
> **Runtime:** Expo SDK 58, React Native 0.88, React 19.3, TypeScript; debugged in **Expo Go**.
>
> **Platforms:** iOS 26+ primary; Android only for Windows Expo Go debugging; **Web strictly forbidden**.

## 1. Always-Applicable Constraints

1. **Platform scope:** Keep `"platforms": ["ios", "android"]` in [app.json](<app.json>). Android is permitted solely for Windows developers to debug on physical/emulator Expo Go via `npm start` → `expo start --go` without Xcode. Do not introduce Web compatibility shims or platform branches unless required by an underlying library's TypeScript signature (such as `md` on `NativeTabs.Trigger.Icon`).
2. **Expo Go compatibility:** Every dependency must be natively bundled in Expo Go SDK 58. Do not introduce custom native Swift/Obj-C modules or incompatible plugins. Do **not** enable `requireAuthentication: true` on `expo-secure-store` or rely on OS-killed `BGTaskScheduler` execution requiring a custom dev build.
3. **Static verification first:** Use TypeScript, ESLint, and architectural boundary checks; avoid dynamic debugging unless strictly unavoidable. **Never start, build, or debug Expo Web**, including `npx expo start --web`, `npx expo export --platform web`, or browser-based app debugging.
4. **Language:** All source comments, JSDoc, and inline engineering notes must be **English** (including every `//` and `/* ... */` comment in `.ts`/`.tsx`). User-facing UI strings remain Simplified Chinese (`zh-CN`).
5. **Read-only remote access:** Both CNB parsers query live `https://cnb.cool` read-only `GET` endpoints, and `status-monitor` queries a user-configured `/api/status` endpoint via read-only `GET`. All three use `fetch` with `credentials: 'omit'` to prevent cross-account cookie leakage through iOS `NSHTTPCookieStorage`.
6. **Credential safety:** Never log raw Cookies or secrets. Store account secrets through SecureStore, not plaintext SQLite. Account backup files intentionally contain plaintext Cookies: warn before export and log counts only. Stage logs must be credential-redacted; build config summaries must never expose `env` values.
7. **Strict modification isolation:** `ui`, `storage`, `parser`, `workspace-parser`, and `status-monitor` work must stay within the respective service directory, aside from necessary shared contracts, router shell, and global configuration (for example [ESLint config](<eslint.config.js>) and [boundary checker](<scripts/check-boundaries.mjs>)). Modifying another service's source is forbidden. `exchange` may adjust interface-exchange glue where needed, but not other services' core code.
8. **Core architecture:** Six isolated services; a thin Expo Router shell; contracts containing **only `type` and `interface` declarations**, with zero runtime code. Preserve the dependency rules below.
9. **UI guardrails:** No `RefreshControl` on the four main tabs. Do not introduce `expo-glass-effect` or `expo-blur`; use native tabs for iOS 26 Liquid Glass.

## 2. Dependency & Access Rules (Strictly Enforced)

- **`src/contracts/*`** contains only TypeScript `type`/`interface` declarations and may only import from `contracts`.
- **`src/app/*` (Router Shell)** may only import `contracts` and `services/ui` (never `exchange` or any leaf service).
- **`src/services/ui/*`** may only import `contracts`, itself, and `services/exchange` (never leaf services directly).
- **`src/services/exchange/*`** may import `contracts`, itself, and all leaf services (`storage`, `parser`, `workspace-parser`, `status-monitor`), but never `services/ui` or `src/app/*`.
- **All leaf services** (`storage`, `parser`, `workspace-parser`, `status-monitor`, and any future non-UI/non-exchange service) are strictly isolated: each may only import `contracts` and itself — never `exchange`, `ui`, `app`, or other leaf services.

`exchange` instantiates each leaf service through a factory and injects `LogReporter` from [ports.ts](<src/contracts/ports.ts>). All services emit structured `V`/`I`/`W`/`E` logs (UI logs via `exchange.reportUiLog(...)`) into a log database separate from application storage.

## 3. Read Detailed Instructions On Demand

**Before editing, identify the affected area and explicitly read the matching documents below.** A link does not automatically load its contents. Read only the relevant guides, not the entire directory. These guides extend this entry point; they do not relax its global constraints.

| Task / affected area | Required reading before editing |
| :--- | :--- |
| Locate modules; change directory layout, service composition, dependency injection, or boundaries | [Architecture & directory layout](<docs/agents/architecture.md>) |
| Change `src/contracts/`, domain models, port signatures, structured results, or cross-service data shapes | [Contracts](<docs/agents/contracts.md>) |
| Change `src/services/storage/`, SQLite persistence, Keychain, or logical tables | [Storage service](<docs/agents/storage.md>) |
| Change `src/services/parser/`, quota HTTP requests, organization discovery, billing extraction, or unit conversion | [Usage parser](<docs/agents/parser.md>) |
| Change `src/services/exchange/`, validation, account transactions, caching, backups, logs, or schedulers | [Exchange & logging](<docs/agents/exchange.md>) |
| Change `src/services/ui/` or `src/app/`, screens, components, hooks, navigation, or layout | [UI & router shell](<docs/agents/ui.md>) |
| Change `src/services/workspace-parser/`, container lists, pagination, build/stage logs, or sanitization | [Workspace parser](<docs/agents/workspace-parser.md>) |
| Change `src/services/status-monitor/`, `/api/status` HTTP polling client, or health payload decoding | [Status monitor](<docs/agents/status-monitor.md>) |

### Tasks Spanning Multiple Topics

- Read **all matching guides** when a task crosses topics; reading a guide does not grant permission to bypass modification isolation.
- For shared interface/data-shape changes, also read the contracts guide and the affected producer/consumer service guides.
- Account backup changes: read contracts, exchange, and UI; also read storage if persistence is affected.
- Container history or build/stage log changes: read workspace parser, exchange, and UI; also read contracts when the exposed data changes.
- Status monitor changes: read status monitor, exchange, and UI; also read contracts when the exposed data changes and storage if persistence changes.
- Refresh or log-retention settings: read exchange and UI; also read contracts when settings fields change.
- Pure documentation or global configuration work needs only the guides relevant to the change; do not load unrelated service specifications.

## 4. Verification After Edits

Run the static quality gate from the repository root:

```sh
npx tsc --noEmit
npx eslint . --max-warnings 0
node scripts/check-boundaries.mjs
```

The combined shortcut is `npm run verify` (typecheck + lint + boundaries); its lint script does not set `--max-warnings 0`, so run the strict ESLint command above when using that shortcut.

- The [boundary checker](<scripts/check-boundaries.mjs>) and [ESLint config](<eslint.config.js>) enforce service import boundaries across `src/` `.ts`/`.tsx` files and block `RefreshControl` in UI screens and forbidden glass/blur dependencies.
- Audit source comments for English; preserve Chinese UI string literals.
- For documentation changes, also check local links and preserve existing requirements when moving content.
- Report checks run and any failures. Do not substitute Expo Web or browser debugging for static verification.

## 5. Maintaining This Documentation

- Keep this root entry point short: project identity, universal constraints, dependency boundaries, reading triggers, and verification commands belong here.
- Put service-specific API contracts, schemas, endpoint details, navigation rules, and implementation examples in the matching guide under `docs/agents/`.
- Update the owning guide alongside behavior/contract changes. Keep one canonical detailed specification per topic rather than copying it into multiple guides.
- When a guide becomes too large, split it by a cohesive topic and add an explicit reading trigger here or in its parent guide; keep every new guide reachable from this entry point.
- Do not duplicate the full specification into nested agent entry files or assume tool-specific include syntax. Agents must explicitly read the linked guides when the task matches.
