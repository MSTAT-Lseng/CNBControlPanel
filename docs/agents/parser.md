# Usage Parser Service

> Read before changing quota requests, organization discovery, billing parsing, or unit conversion.
> These instructions supplement the root [AGENTS.md](<../../AGENTS.md>); all global constraints still apply.

**Purpose:** Given `{ username, cookie }`, execute read-only GET requests against `https://cnb.cool`, parse organization billing data, and output a structured `UsageSnapshot`.

**Core API Contract:**
- `parseUsage({ username, cookie })` -> `Promise<ServiceResult<UsageSnapshot>>`

**Live Implementation (`httpClient.ts`, `cnbHtmlParser.ts`, `index.ts`):**
1. **Cookie Isolation & Resilience (`httpClient.ts`):**
   - Strips optional leading `Cookie:` prefix and line breaks via `sanitizeCookieHeader` without ever logging raw cookies.
   - Calls `fetch` with `credentials: 'omit'` so React Native's native `NSHTTPCookieStorage` never leaks cookies across accounts.
   - Applies a 20-second `AbortController` timeout and up to 2 exponential-backoff retries on HTTP `429`/`5xx` or network errors.
2. **Account & Organization Discovery (`index.ts`):**
   - Verifies session validity via `GET /user` (`Accept: application/json`), rejecting HTTP `401` clearly.
   - If `username` matches the authenticated Cookie user (case-insensitive), paginates `GET /user/groups?page=N&page_size=100` using `x-cnb-total` / `x-cnb-page-size`.
   - If `username` differs from the Cookie user, fetches `GET /u/{username}/groups` HTML and extracts `props.pageProps.initialState.user.global.userGroups` from `__NEXT_DATA__`.
3. **Billing Extraction, Unit Conversion & Freeze Allocation (`cnbHtmlParser.ts`):**
   - Fetches `GET /{org}/-/settings/charge` HTML (rate-limited at 450 ms between organizations) and extracts `props.pageProps.initialState.group.setting.charge` from `__NEXT_DATA__`.
   - Sub-organizations (`org/sub`) lacking an independent charge page automatically fall back to their root organization (`org`) and are deduplicated by resolved root path to avoid double-counting.
   - Converts raw metrics: `credit_in_milli ÷ 1000` -> `Credits`; `ci_in_sec ÷ 3600` & `dev_in_sec ÷ 3600` -> `核时`.
   - Allocates `formattedPacks` sequentially in array order and assigns pre-frozen amounts (`charge.freezeVolume[resType]` falling back to `usage.data['freeze_' + usageKey]`) to remaining pack capacity (`QuotaPackage.locked`, omitted when zero).
   - Emits `V`/`I`/`W`/`E` trace events for every stage while keeping credentials redacted.
