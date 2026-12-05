# User Interface Service & Router Shell

> Read before changing screens, components, hooks, navigation, layout, or account backup interactions.
> These instructions supplement the root [AGENTS.md](<../../AGENTS.md>); all global constraints still apply.

- **Root Navigation (`src/app/_layout.tsx`)**:
  - Calls `enableLegacyHeaderAppearance()` at module top level so native Stack screens use classic iOS 18 opaque styling on iOS 26+.
  - Uses `<Stack>` with `headerShown: false` for `(tabs)` and `headerShown: true` (`headerTransparent: false`, `headerTintColor: palette.themeAccent` `#F76945`, explicit opaque `bgCard` background, `headerBlurEffect: undefined`) for standalone pages (`account-editor`, `workspaces`, `workspace-history`, `workspace-logs`, `logs`, `status-monitor`).
  - Initializes `exchangeService.initialize()` once on mount via `useExchangeBootstrap()` and subscribes cleanly.
- **Tab Bar (`src/app/(tabs)/_layout.tsx`)**:
  - Uses `expo-router/native-tabs` (`NativeTabs` with `tintColor={palette.themeAccent}` `#F76945` and `disableAutomaticContentInsets` on each trigger) to get the authentic **iOS 26 Liquid Glass** bottom tab bar with SF Symbols (and required `md` fallback symbols):
    1. `index` -> Title: `概览`, SF Symbol: `{ default: 'chart.bar', selected: 'chart.bar.fill' }`, MD: `'bar_chart'`
    2. `accounts` -> Title: `账户`, SF Symbol: `{ default: 'person.2', selected: 'person.2.fill' }`, MD: `'group'`
    3. `usage` -> Title: `用量`, SF Symbol: `{ default: 'gauge.with.dots.needle.33percent', selected: 'gauge.with.dots.needle.67percent' }`, MD: `'speed'`
    4. `settings` -> Title: `设置`, SF Symbol: `{ default: 'gearshape', selected: 'gearshape.fill' }`, MD: `'settings'`
- **Tab Screen Layout Rules**:
  - No `RefreshControl` (pull-to-refresh is strictly disabled on all 4 main tabs).
  - App Store-inspired inline header (`AppStoreTabHeader`) inside the scroll view starting cleanly at `insets.top + 8`: large bold title on the left + circular action button(s) (`themeAccent` `#F76945`) on the right.
  - ScrollView uses `contentInsetAdjustmentBehavior="never"` alongside `disableAutomaticContentInsets` on tab triggers and explicit `paddingBottom: insets.bottom + 84` so content scrolls cleanly under the Liquid Glass tab bar without double top insets or hidden final items.
- **Cloud Native Dev Navigation Flow:**
  - Tapping the `云原生开发-CPU` card on `概览` pushes `workspaces` (up to 5 recent containers per user + `"查看更多"` action per user).
  - Tapping `"查看更多"` pushes `workspace-history` for that account to load paginated older containers.
  - Tapping any container row in either `workspaces` or `workspace-history` pushes `workspace-logs` to inspect the full build summary and stage logs.
- **Status Monitor Navigation & Polling Flow:**
  - On the `用量` tab (when at least one account exists), the right header action button uses SF Symbol `display` (`id: 'go-status-monitor'`) and pushes `/status-monitor`. When no accounts exist, the empty `用量` header has no right action button.
  - `StatusMonitorScreen` loads the saved address from `exchangeService.getStatusMonitorConfig()`, auto-saves edits (800 ms debounce + immediate commit on blur/submit/unmount), and polls `exchangeService.fetchServerStatus(url)` every 5 seconds while focused (`useFocusEffect`) and foregrounded (`AppState === 'active'`), skipping ticks when a request is already in flight. No `RefreshControl`.
- **Account Backup UI (Settings tab)**:
  - A "账户数据" inset grouped section between "诊断日志" and "数据清理" exposes `导出账户` and `导入账户` rows.
  - Export: `Alert.alert` warns that the file contains plaintext Cookies; on confirm, call `exchangeService.exportAccounts()`, write JSON to `FileSystem.documentDirectory` (`cnb-panel-accounts-YYYYMMDD-HHmmss.json`), then open the iOS share sheet via `Sharing.shareAsync(uri, { mimeType: 'application/json' })`.
  - Import: `DocumentPicker.getDocumentAsync({ type: 'application/json', copyToCacheDirectory: true })`, read the selected file with `FileSystem.readAsStringAsync`, pass the raw text to `exchangeService.importAccounts(...)`, and show an `Alert.alert` summary of created/updated/skipped/failed accounts. Disable both rows while a backup transaction or sync is running; log every interaction with `reportUiLog(...)`. The UI never keeps a second copy of the file contents.
  - Dependencies are Expo Go SDK 58 modules only: `expo-document-picker`, `expo-file-system`, `expo-sharing`. No custom native code and no Web fallback.
- **App Version Retrieval in Expo Go**:
  - Reads `Constants.expoConfig?.version ?? '1.0.3'` so Settings displays the CNB 面板 project version rather than the Expo Go host app binary version.
