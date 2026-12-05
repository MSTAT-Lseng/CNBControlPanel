# Directory Layout & Service Composition

> Read when locating modules or changing service composition and dependency injection.
> These instructions supplement the root [AGENTS.md](<../../AGENTS.md>); all global constraints still apply.

The application is strictly partitioned into **six independent services** plus a thin Expo Router entry layer and a zero-logic TypeScript contract layer:

```text
CNBControlPanel/
├── logo.svg                          # Master vector app icon
├── app.json                          # Expo SDK 58 config (bundleIdentifier: m20.cnb.panel, ios + android for Windows Expo Go)
├── package.json
├── tsconfig.json
├── eslint.config.js                  # Enforces service boundary & English-comment/lint rules
├── scripts/
│   └── check-boundaries.mjs          # Static dependency-graph verifier across services
├── assets/                           # PNG icons/splash generated from logo.svg
└── src/
    ├── contracts/                    # Pure TypeScript types & port interfaces (NO runtime code)
    │   ├── domain.ts                 # Account, UsageSnapshot, Workspace, ServerStatusSnapshot, AppSettings, LogEntry
    │   ├── results.ts                # Structured ServiceResult<T>, ErrorCode
    │   └── ports.ts                  # LogReporter, StoragePort, ParserPort, WorkspaceParserPort, StatusMonitorPort, ExchangePort
    ├── app/                          # Thin Expo Router file-system routes (UI routing shell ONLY)
    │   ├── _layout.tsx               # Root Stack (hosts (tabs) + standalone native-header pages)
    │   ├── (tabs)/
    │   │   ├── _layout.tsx           # expo-router/native-tabs (iOS 26 Liquid Glass bottom bar)
    │   │   ├── index.tsx             # Re-exports OverviewScreen
    │   │   ├── accounts.tsx          # Re-exports AccountsScreen
    │   │   ├── usage.tsx             # Re-exports UsageScreen
    │   │   └── settings.tsx          # Re-exports SettingsScreen
    │   ├── account-editor.tsx        # Standalone create/edit account page (native Stack header)
    │   ├── workspaces.tsx            # Standalone per-user recent containers (up to 5/user) page
    │   ├── workspace-history.tsx     # Standalone paginated container list ("查看更多") page
    │   ├── workspace-logs.tsx        # Standalone container build log page (native Stack header)
    │   ├── logs.tsx                  # Standalone Log viewer page (native Stack header)
    │   └── status-monitor.tsx        # Standalone Status Monitor page (native Stack header)
    └── services/
        ├── ui/                       # [Service 1] User Interface Service
        │   ├── theme/
        │   ├── components/
        │   ├── hooks/
        │   └── screens/
        ├── storage/                  # [Service 2] Information Storage Service
        │   ├── index.ts
        │   ├── sqliteStore.ts
        │   └── secureCookieStore.ts
        ├── parser/                   # [Service 3] Usage Parser Service
        │   ├── index.ts
        │   ├── httpClient.ts
        │   └── cnbHtmlParser.ts
        ├── exchange/                 # [Service 4] Update Exchange Service + Log Subsystem
        │   ├── index.ts
        │   ├── validator.ts
        │   ├── transactions.ts
        │   ├── statusMonitor.ts            # Status monitor address persistence & transition-logged polling
        │   ├── backup.ts                   # Account backup export/import serialization & validation
        │   ├── scheduler.ts
        │   ├── logCleanupScheduler.ts
        │   └── logger/
        │       ├── index.ts
        │       └── logDatabase.ts
        ├── workspace-parser/         # [Service 5] Cloud Native Dev Parser Service
        │   ├── index.ts              # Exposes createWorkspaceParserService(logger) -> WorkspaceParserPort
        │   ├── httpClient.ts
        │   ├── sanitizer.ts
        │   └── workspaceApi.ts
        └── status-monitor/           # [Service 6] Status Monitor Service
            ├── index.ts              # Exposes createStatusMonitorService(logger) -> StatusMonitorPort
            ├── httpClient.ts
            └── statusParser.ts
```

## Dependency Rules

The authoritative dependency rules and modification boundaries are in the root [AGENTS.md](<../../AGENTS.md>).

**How Logging Stays Decoupled Without Circular Imports:**
- `src/contracts/ports.ts` defines a pure TypeScript interface `LogReporter` (`verbose`, `info`, `warn`, `error`).
- `exchange` instantiates `storage`, `parser`, `workspace-parser`, and `status-monitor` via factory functions (`createStorageService(logger)`, `createParserService(logger)`, `createWorkspaceParserService(logger)`, and `createStatusMonitorService(logger)`), injecting a bound `LogReporter` instance.
- Consequently, `storage`, `parser`, `workspace-parser`, and `status-monitor` **never** import `exchange`, `ui`, or each other, yet every single operation across all six services can emit structured `V`/`I`/`W`/`E` logs into the Exchange Log Subsystem.
- `ui` reports UI interaction and lifecycle logs through `exchange.reportUiLog(...)`.
