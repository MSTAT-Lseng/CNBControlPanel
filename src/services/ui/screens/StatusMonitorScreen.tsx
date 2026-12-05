/**
 * Standalone Status Monitor screen rendered inside a native iOS 18 Stack header.
 * Entered from the monitor button on the Usage tab header.
 *
 * The user types a monitor service address (auto-saved via Exchange); while this
 * screen is focused and the app is in the foreground, `{address}/api/status` is
 * polled every 5 seconds and the health monitor runs are rendered.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { MonitorRun, ServerStatusSnapshot } from '@/contracts';
import { exchangeService } from '@/services/exchange';
import { EmptyStateCard } from '../components/StatusBanners';
import {
  formatClockTime,
  formatCount,
  formatElapsedSpan,
  formatRelativePast,
  formatRunDuration,
  formatShortDateTime,
  getRunStatusLabel,
  getRunStatusTone,
  getToneColor,
} from '../theme/statusMonitorFormat';
import { type Ios18Palette, useIos18Palette } from '../theme/tokens';

const POLL_INTERVAL_MS = 5_000;
const SAVE_DEBOUNCE_MS = 800;

export function StatusMonitorScreen() {
  const insets = useSafeAreaInsets();
  const palette = useIos18Palette();

  const [inputUrl, setInputUrl] = useState('');
  const [committedUrl, setCommittedUrl] = useState('');
  const [configLoaded, setConfigLoaded] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<ServerStatusSnapshot | null>(null);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [lastAttemptAt, setLastAttemptAt] = useState<number | null>(null);
  const [isFetching, setIsFetching] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const [appState, setAppState] = useState<string | null | undefined>(AppState.currentState);

  const mountedRef = useRef(true);
  const inputUrlRef = useRef('');
  const committedUrlRef = useRef('');
  const lastSavedRef = useRef<string | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Load the persisted address once.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const res = await exchangeService.getStatusMonitorConfig();
      if (cancelled) {
        return;
      }
      const storedUrl = res.ok ? res.data.baseUrl : '';
      if (!res.ok) {
        setSaveError(res.error.message);
      }
      inputUrlRef.current = storedUrl;
      committedUrlRef.current = storedUrl;
      lastSavedRef.current = storedUrl;
      setInputUrl(storedUrl);
      setCommittedUrl(storedUrl);
      setConfigLoaded(true);
      exchangeService.reportUiLog(
        'V',
        'ui.statusMonitor.open',
        storedUrl ? 'Opened status monitor with saved address' : 'Opened status monitor without address',
      );
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  /**
   * Commits the typed address for polling and persists it when it changed.
   */
  const commitUrl = useCallback(async (value: string) => {
    const trimmed = value.trim();
    if (trimmed !== committedUrlRef.current) {
      committedUrlRef.current = trimmed;
      setCommittedUrl(trimmed);
      setSnapshot(null);
      setFetchError(null);
      setLastAttemptAt(null);
    }
    if (trimmed === lastSavedRef.current) {
      return;
    }
    lastSavedRef.current = trimmed;
    const res = await exchangeService.saveStatusMonitorConfig({ baseUrl: trimmed });
    if (!mountedRef.current) {
      return;
    }
    if (res.ok) {
      setSaveError(null);
    } else {
      lastSavedRef.current = null;
      setSaveError(res.error.message);
    }
  }, []);

  // Debounced auto-save while typing.
  useEffect(() => {
    if (!configLoaded) {
      return;
    }
    const handle = setTimeout(() => {
      void commitUrl(inputUrl);
    }, SAVE_DEBOUNCE_MS);
    return () => clearTimeout(handle);
  }, [commitUrl, configLoaded, inputUrl]);

  // Flush any pending edit when leaving the screen.
  useEffect(() => {
    return () => {
      const pending = inputUrlRef.current.trim();
      if (lastSavedRef.current !== null && pending !== lastSavedRef.current) {
        void exchangeService.saveStatusMonitorConfig({ baseUrl: pending });
      }
    };
  }, []);

  useFocusEffect(
    useCallback(() => {
      setIsFocused(true);
      return () => setIsFocused(false);
    }, []),
  );

  useEffect(() => {
    const subscription = AppState.addEventListener('change', setAppState);
    return () => subscription.remove();
  }, []);

  const pollingActive =
    configLoaded && isFocused && appState === 'active' && committedUrl.length > 0;

  // Poll `/api/status` every 5 seconds while visible; skip ticks while a request is in flight.
  useEffect(() => {
    if (!pollingActive) {
      return;
    }
    const target = committedUrl;
    let cancelled = false;
    let inFlight = false;

    const tick = async () => {
      if (inFlight) {
        return;
      }
      inFlight = true;
      await Promise.resolve();
      if (cancelled) {
        inFlight = false;
        return;
      }
      setIsFetching(true);
      try {
        const res = await exchangeService.fetchServerStatus(target);
        if (cancelled || !mountedRef.current) {
          return;
        }
        setLastAttemptAt(Date.now());
        if (res.ok) {
          setSnapshot(res.data);
          setFetchError(null);
        } else {
          setFetchError(res.error.message);
        }
      } finally {
        inFlight = false;
        if (!cancelled && mountedRef.current) {
          setIsFetching(false);
        }
      }
    };

    void tick();
    const handle = setInterval(() => {
      void tick();
    }, POLL_INTERVAL_MS);

    return () => {
      cancelled = true;
      clearInterval(handle);
      setIsFetching(false);
    };
  }, [committedUrl, pollingActive]);

  const handleChangeText = (text: string) => {
    inputUrlRef.current = text;
    setInputUrl(text);
  };

  const handleCommitNow = () => {
    void commitUrl(inputUrlRef.current);
  };

  // Relative times are anchored to the latest poll attempt so render stays pure.
  const now = lastAttemptAt ?? snapshot?.fetchedAt ?? 0;
  const hasAddress = committedUrl.length > 0;

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: palette.bgCanvas }]}
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      showsVerticalScrollIndicator={false}
    >
      <Text style={[styles.sectionHeader, { color: palette.textSecondary }]}>监控地址</Text>
      <View style={[styles.card, { backgroundColor: palette.bgCard }]}>
        <View style={styles.inputRow}>
          <SymbolView name="link" size={16} tintColor={palette.textTertiary} />
          <TextInput
            value={inputUrl}
            onChangeText={handleChangeText}
            onBlur={handleCommitNow}
            onSubmitEditing={handleCommitNow}
            editable={configLoaded}
            placeholder="例如 https://mstat.top:8443"
            placeholderTextColor={palette.textTertiary}
            autoCapitalize="none"
            autoCorrect={false}
            spellCheck={false}
            keyboardType="url"
            textContentType="URL"
            returnKeyType="done"
            clearButtonMode="while-editing"
            accessibilityLabel="监控地址"
            style={[styles.input, { color: palette.textPrimary }]}
          />
        </View>
        <View style={[styles.statusLine, { borderTopColor: palette.separator }]}>
          <StatusLine
            palette={palette}
            hasAddress={hasAddress}
            isFetching={isFetching}
            snapshot={snapshot}
            fetchError={fetchError}
            saveError={saveError}
            lastAttemptAt={lastAttemptAt}
          />
        </View>
      </View>
      {snapshot ? (
        <Text style={[styles.footnote, { color: palette.textTertiary }]} numberOfLines={2}>
          请求地址：{snapshot.endpoint}
        </Text>
      ) : null}

      {!hasAddress ? (
        <EmptyStateCard
          symbol="display"
          title="尚未配置监控地址"
          description="在上方输入监控服务地址，将自动请求其 /api/status 接口，并在本页面打开时每 5 秒刷新一次。"
        />
      ) : snapshot ? (
        <>
          <OverviewCard snapshot={snapshot} palette={palette} now={now} />
          {snapshot.runs.length > 0 ? (
            <>
              <Text style={[styles.sectionHeader, { color: palette.textSecondary }]}>
                最近 {snapshot.runs.length} 次检测
              </Text>
              <View style={[styles.card, { backgroundColor: palette.bgCard }]}>
                {snapshot.runs.map((run, idx) => (
                  <RunRow
                    key={`${run.startedAt ?? 'na'}-${idx}`}
                    run={run}
                    palette={palette}
                    showTopDivider={idx > 0}
                  />
                ))}
              </View>
            </>
          ) : (
            <EmptyStateCard
              symbol="waveform.path.ecg"
              title="暂无检测记录"
              description="监控服务尚未完成任何一轮检测。"
            />
          )}
        </>
      ) : fetchError ? null : (
        <View style={styles.loadingRow}>
          <ActivityIndicator size="small" color={palette.themeAccent} />
          <Text style={[styles.loadingText, { color: palette.textSecondary }]}>
            正在连接监控服务...
          </Text>
        </View>
      )}
    </ScrollView>
  );
}

interface StatusLineProps {
  palette: Ios18Palette;
  hasAddress: boolean;
  isFetching: boolean;
  snapshot: ServerStatusSnapshot | null;
  fetchError: string | null;
  saveError: string | null;
  lastAttemptAt: number | null;
}

function StatusLine({
  palette,
  hasAddress,
  isFetching,
  snapshot,
  fetchError,
  saveError,
  lastAttemptAt,
}: StatusLineProps) {
  let text: string;
  let color = palette.textSecondary;

  if (saveError) {
    text = `地址保存失败：${saveError}`;
    color = palette.accentRed;
  } else if (!hasAddress) {
    text = '输入地址后自动保存，并每 5 秒自动刷新';
  } else if (fetchError && snapshot) {
    text = `刷新失败，数据可能已过期（${formatClockTime(lastAttemptAt)}）：${fetchError}`;
    color = palette.accentOrange;
  } else if (fetchError) {
    text = fetchError;
    color = palette.accentRed;
  } else if (snapshot) {
    text = `最近更新 ${formatClockTime(snapshot.fetchedAt)} · 每 5 秒自动刷新`;
  } else {
    text = '正在请求...';
  }

  return (
    <View style={styles.statusLineInner}>
      <Text style={[styles.statusLineText, { color }]}>{text}</Text>
      {isFetching ? <ActivityIndicator size="small" color={palette.textTertiary} /> : null}
    </View>
  );
}

interface OverviewCardProps {
  snapshot: ServerStatusSnapshot;
  palette: Ios18Palette;
  now: number;
}

function OverviewCard({ snapshot, palette, now }: OverviewCardProps) {
  const latest = snapshot.runs[0] ?? null;
  const heroColor = latest ? getToneColor(getRunStatusTone(latest.status), palette) : palette.textTertiary;
  const heroLabel = latest ? getRunStatusLabel(latest.status) : '暂无检测记录';
  const okCount = snapshot.runs.filter((run) => getRunStatusTone(run.status) === 'success').length;
  const lastCheckAt = latest ? (latest.finishedAt ?? latest.startedAt) : null;
  const currentRun = snapshot.currentRun;

  return (
    <View style={[styles.card, styles.overviewCard, { backgroundColor: palette.bgCard }]}>
      <View style={styles.heroRow}>
        <View style={[styles.heroDot, { backgroundColor: heroColor }]} />
        <View style={styles.heroTextCol}>
          <Text style={[styles.heroCaption, { color: palette.textSecondary }]}>最近一次检测</Text>
          <Text style={[styles.heroLabel, { color: heroColor }]}>{heroLabel}</Text>
        </View>
      </View>

      <View style={[styles.currentRunRow, { backgroundColor: palette.bgSecondaryFill }]}>
        <SymbolView
          name={currentRun ? 'hourglass' : 'clock'}
          size={14}
          tintColor={currentRun ? palette.accentBlue : palette.textSecondary}
        />
        <Text style={[styles.currentRunText, { color: palette.textPrimary }]}>
          {currentRun
            ? `正在运行（开始于 ${formatClockTime(currentRun.startedAt)}）`
            : '等待下轮检测'}
        </Text>
      </View>

      <View style={styles.metricsRow}>
        <Metric
          palette={palette}
          label={`近 ${snapshot.runs.length} 次正常`}
          value={snapshot.runs.length > 0 ? `${okCount}/${snapshot.runs.length}` : '—'}
        />
        <Metric
          palette={palette}
          label="服务已运行"
          value={formatElapsedSpan(snapshot.serviceStartedAt, now)}
        />
        <Metric palette={palette} label="上次检测" value={formatRelativePast(lastCheckAt, now)} />
      </View>

      {snapshot.runs.length > 0 ? (
        <View>
          <View style={styles.heartbeatRow}>
            {[...snapshot.runs].reverse().map((run, idx) => (
              <View
                key={`${run.startedAt ?? 'na'}-${idx}`}
                style={[
                  styles.heartbeatBar,
                  { backgroundColor: getToneColor(getRunStatusTone(run.status), palette) },
                ]}
              />
            ))}
          </View>
          <View style={styles.heartbeatLegend}>
            <Text style={[styles.heartbeatLegendText, { color: palette.textTertiary }]}>较早</Text>
            <Text style={[styles.heartbeatLegendText, { color: palette.textTertiary }]}>最新</Text>
          </View>
        </View>
      ) : null}
      <Text style={[styles.footnote, { color: palette.textTertiary }]}>
        服务启动于 {formatShortDateTime(snapshot.serviceStartedAt)}
      </Text>
    </View>
  );
}

function Metric({ palette, label, value }: { palette: Ios18Palette; label: string; value: string }) {
  return (
    <View style={styles.metric}>
      <Text style={[styles.metricValue, { color: palette.textPrimary }]} numberOfLines={1}>
        {value}
      </Text>
      <Text style={[styles.metricLabel, { color: palette.textSecondary }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

interface RunRowProps {
  run: MonitorRun;
  palette: Ios18Palette;
  showTopDivider: boolean;
}

function RunRow({ run, palette, showTopDivider }: RunRowProps) {
  const toneColor = getToneColor(getRunStatusTone(run.status), palette);
  const health = run.health;
  const hasUnhealthy = health !== null && health.unhealthyCount !== null && health.unhealthyCount > 0;
  const details: string[] = [];
  if (run.error) {
    details.push(`错误：${run.error}`);
  }
  if (run.stopCount !== undefined) {
    details.push(`停止计划：${run.stopCount}`);
  }

  return (
    <View
      style={[
        styles.runRow,
        showTopDivider && {
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: palette.separator,
        },
      ]}
    >
      <View style={styles.runMain}>
        <Text style={[styles.runTime, { color: palette.textPrimary }]} numberOfLines={1}>
          {formatShortDateTime(run.startedAt)} → {formatClockTime(run.finishedAt)}
        </Text>
        <Text style={[styles.runMeta, { color: palette.textSecondary }]} numberOfLines={1}>
          耗时 {formatRunDuration(run.durationMs)}
          {health ? ' · 健康 ' : ''}
          {health ? formatCount(health.healthyCount) : ''}
          {health ? ' / 异常 ' : ''}
          {health ? (
            <Text style={hasUnhealthy ? { color: palette.accentRed, fontWeight: '600' } : undefined}>
              {formatCount(health.unhealthyCount)}
            </Text>
          ) : null}
          {health ? ` / 共 ${formatCount(health.attempts)}` : ''}
        </Text>
        {details.length > 0 ? (
          <Text style={[styles.runDetails, { color: palette.accentRed }]}>{details.join('；')}</Text>
        ) : null}
      </View>
      <View style={[styles.statusPill, { backgroundColor: `${toneColor}22` }]}>
        <Text style={[styles.statusPillText, { color: toneColor }]} numberOfLines={1}>
          {run.status === 'unknown' && run.rawStatus ? `未知（${run.rawStatus}）` : getRunStatusLabel(run.status)}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    padding: 16,
    gap: 10,
  },
  sectionHeader: {
    fontSize: 13,
    fontWeight: '500',
    textTransform: 'uppercase',
    marginTop: 6,
    marginLeft: 16,
  },
  card: {
    borderRadius: 12,
    overflow: 'hidden',
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
  },
  input: {
    flex: 1,
    fontSize: 16,
    paddingVertical: 12,
  },
  statusLine: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  statusLineInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  statusLineText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
    fontVariant: ['tabular-nums'],
  },
  footnote: {
    fontSize: 11,
    marginHorizontal: 16,
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 24,
  },
  loadingText: {
    fontSize: 13,
  },
  overviewCard: {
    padding: 16,
    gap: 14,
    marginTop: 6,
  },
  heroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  heroDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
  },
  heroTextCol: {
    flex: 1,
    gap: 2,
  },
  heroCaption: {
    fontSize: 12,
    fontWeight: '500',
  },
  heroLabel: {
    fontSize: 26,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  currentRunRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  currentRunText: {
    flex: 1,
    fontSize: 13,
    fontVariant: ['tabular-nums'],
  },
  metricsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  metric: {
    flex: 1,
    gap: 2,
  },
  metricValue: {
    fontSize: 17,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  metricLabel: {
    fontSize: 11,
  },
  heartbeatRow: {
    flexDirection: 'row',
    gap: 4,
    height: 28,
  },
  heartbeatBar: {
    flex: 1,
    borderRadius: 3,
  },
  heartbeatLegend: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  heartbeatLegendText: {
    fontSize: 10,
  },
  runRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  runMain: {
    flex: 1,
    gap: 3,
  },
  runTime: {
    fontSize: 14,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  runMeta: {
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  runDetails: {
    fontSize: 12,
    lineHeight: 16,
  },
  statusPill: {
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
    maxWidth: 130,
  },
  statusPillText: {
    fontSize: 12,
    fontWeight: '600',
  },
});
