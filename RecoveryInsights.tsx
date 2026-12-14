import React, { useMemo, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import Svg, { Line, Rect, Text as SvgText } from 'react-native-svg';
import { useSavedHealth } from './HealthDataPanel';
import { usePlus } from './PlusStore';
import { PlusBadge } from './TodayUpsell';
import { APP_THEME as T, CARD_EDGE } from './MoodMascot';
import {
  median,
  BASELINE_DAYS,
  MIN_BASELINE_DAYS,
  MIN_BASELINE_SAMPLES,
  type ScoredReading,
} from './StressEngine';
import { t as tr, locale } from './i18n';

const PURPLE = '#8A63D2',
  PALE = '#DCD2EF';
export function recoveryTrend(readings: ScoredReading[], now = new Date()) {
  const end = now.getTime();
  const samples = readings
    .filter(
      (r) =>
        r.metric === 'hrv' &&
        Number.isFinite(r.value) &&
        r.value > 0 &&
        Number.isFinite(Date.parse(r.recorded_at)) &&
        Date.parse(r.recorded_at) <= end &&
        Date.parse(r.recorded_at) >= end - BASELINE_DAYS * 864e5
    )
    .sort((a, b) => Date.parse(a.recorded_at) - Date.parse(b.recorded_at));
  const latest = samples[samples.length - 1] ?? null;
  const prior = latest
    ? samples.filter((r) => Date.parse(r.recorded_at) < Date.parse(latest.recorded_at))
    : [];
  const sufficient =
    prior.length >= MIN_BASELINE_SAMPLES &&
    new Set(prior.map((r) => new Date(r.recorded_at).toLocaleDateString(locale()))).size >=
      MIN_BASELINE_DAYS;
  const baseline = sufficient ? median(prior.map((r) => r.value)) : null;
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(now);
    date.setDate(date.getDate() - 6 + i);
    date.setHours(0, 0, 0, 0);
    const next = new Date(date);
    next.setDate(next.getDate() + 1);
    const values = samples
      .filter(
        (r) =>
          Date.parse(r.recorded_at) >= date.getTime() && Date.parse(r.recorded_at) < next.getTime()
      )
      .map((r) => r.value);
    return { date, value: median(values), count: values.length };
  });
  const delta =
    latest && baseline !== null && baseline > 0
      ? Math.round(((latest.value - baseline) / baseline) * 100)
      : null;
  const max = Math.max(20, baseline ?? 0, ...days.map((d) => d.value ?? 0));
  const top = Math.ceil(max / 20) * 20;
  return { latest, baseline, days, delta, top };
}

export default function RecoveryInsights({ onChat }: { companion: string; onChat: () => void }) {
  const { readings, loading } = useSavedHealth();
  const { isPlus } = usePlus();
  const [selected, setSelected] = useState<number | null>(null);
  const [width, setWidth] = useState(300);
  const { latest, baseline, days, delta, top } = useMemo(() => recoveryTrend(readings), [readings]);
  const hasWeek = days.some((d) => d.count > 0);
  const active = selected === null ? null : days[selected];
  const displayDate = latest
    ? new Date(latest.recorded_at).toLocaleString(locale(), {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      })
    : null;
  const summary =
    delta === null
      ? tr('recoveryInsights.buildingBaseline')
      : delta < -15
        ? tr('recoveryInsights.belowMedian')
        : delta > 15
          ? tr('recoveryInsights.aboveMedian')
          : tr('recoveryInsights.nearMedian');
  const H = 118,
    left = 32,
    right = 8,
    plotW = Math.max(1, width - left - right),
    step = plotW / 7,
    barW = Math.min(24, step * 0.6),
    bottom = H - 7;
  const y = (v: number) => bottom - Math.max(0, Math.min(1, v / top)) * (bottom - 8);
  const labelDate = (d: Date) =>
    d.toLocaleDateString(locale(), { weekday: 'short', month: 'short', day: 'numeric' });
  return (
    <View style={s.box}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9 }}>
        <View style={s.icon}>
          <Ionicons name="pulse-outline" color={PURPLE} size={22} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text accessibilityRole="header" style={s.title}>
            {tr('recoveryInsights.trendsTitle')}
          </Text>
          <Text style={s.sub}>{tr('recoveryInsights.trendsSubtitle')}</Text>
        </View>
      </View>
      {latest ? (
        <>
          <View style={s.metrics}>
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={s.sub}>{tr('recoveryInsights.latestReading')}</Text>
              <Text style={s.value}>
                {Math.round(latest.value)} <Text style={s.unit}>ms</Text>
              </Text>
              <Text style={s.sub}>{displayDate}</Text>
            </View>
            <View style={s.divider} />
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={s.sub}>{tr('recoveryInsights.recentMedian')}</Text>
              <Text style={s.value}>
                {baseline !== null ? Math.round(baseline) : '—'}
                {baseline !== null ? <Text style={s.unit}> ms</Text> : null}
              </Text>
              <Text style={s.sub}>{tr('recoveryInsights.priorReadings')}</Text>
            </View>
          </View>
          <View style={s.compare}>
            <Ionicons
              name={
                delta === null
                  ? 'time-outline'
                  : delta < -15
                    ? 'arrow-down'
                    : delta > 15
                      ? 'arrow-up'
                      : 'remove-outline'
              }
              size={17}
              color={T.primary}
            />
            <Text style={s.compareText}>
              {delta !== null && Math.abs(delta) > 15
                ? delta < 0
                  ? tr('recoveryInsights.deltaBelowMedian', { percent: Math.abs(delta) })
                  : tr('recoveryInsights.deltaAboveMedian', { percent: Math.abs(delta) })
                : summary}
            </Text>
          </View>
          {hasWeek ? (
            <View
              style={{ gap: 4 }}
              onLayout={(e) => setWidth(Math.max(1, e.nativeEvent.layout.width))}
            >
              <Svg
                width={width}
                height={H}
                accessible
                accessibilityLabel={tr('recoveryInsights.chartA11yLabel')}
              >
                {[0, top / 2, top].map((v) => (
                  <React.Fragment key={v}>
                    <Line
                      x1={left}
                      x2={width - right}
                      y1={y(v)}
                      y2={y(v)}
                      stroke={T.border}
                      strokeWidth={1}
                    />
                    <SvgText
                      x={left - 6}
                      y={y(v) + 4}
                      fill={T.muted}
                      fontSize={10}
                      textAnchor="end"
                    >
                      {v}
                    </SvgText>
                  </React.Fragment>
                ))}
                {days.map((d, i) => {
                  const x = left + step * (i + 0.5) - barW / 2;
                  return d.value === null ? null : (
                    <Rect
                      key={i}
                      x={x}
                      y={y(d.value)}
                      width={barW}
                      height={Math.max(1, bottom - y(d.value))}
                      rx={5}
                      fill={selected === i || (selected === null && i === 6) ? PURPLE : PALE}
                    />
                  );
                })}
                {baseline !== null ? (
                  <Line
                    x1={left}
                    x2={width - right}
                    y1={y(baseline)}
                    y2={y(baseline)}
                    stroke={T.primary}
                    strokeWidth={1.5}
                    strokeDasharray="4 4"
                    strokeLinecap="round"
                  />
                ) : null}
              </Svg>
              <View style={{ flexDirection: 'row', paddingLeft: left, paddingRight: right }}>
                {days.map((d, i) => (
                  <TouchableOpacity
                    key={d.date.toISOString()}
                    accessibilityRole="button"
                    accessibilityState={{ selected: selected === i }}
                    accessibilityLabel={
                      labelDate(d.date) +
                      ', ' +
                      (d.value === null
                        ? tr('recoveryInsights.noReadings')
                        : d.count === 1
                          ? tr('recoveryInsights.dayA11y_one', {
                              ms: Math.round(d.value),
                              count: d.count,
                            })
                          : tr('recoveryInsights.dayA11y_other', {
                              ms: Math.round(d.value),
                              count: d.count,
                            }))
                    }
                    onPress={() => setSelected(selected === i ? null : i)}
                    style={{
                      flex: 1,
                      minHeight: 40,
                      alignItems: 'center',
                      justifyContent: 'center',
                      borderRadius: 9,
                      backgroundColor: selected === i ? '#F1EAF8' : 'transparent',
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 11,
                        fontWeight: i === 6 || selected === i ? '800' : '600',
                        color: selected === i || i === 6 ? T.primary : T.muted,
                      }}
                    >
                      {d.date.toLocaleDateString(locale(), { weekday: 'short' })}
                    </Text>
                    <Text style={{ fontSize: 10, color: T.muted }}>{d.date.getDate()}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              {active ? (
                <Text accessibilityLiveRegion="polite" style={s.sub}>
                  {labelDate(active.date)} ·{' '}
                  {active.value === null
                    ? tr('recoveryInsights.noHrvReadingsDay')
                    : active.count === 1
                      ? tr('recoveryInsights.activeDayStats_one', {
                          ms: Math.round(active.value),
                          count: active.count,
                        })
                      : tr('recoveryInsights.activeDayStats_other', {
                          ms: Math.round(active.value),
                          count: active.count,
                        })}
                </Text>
              ) : null}
              <View
                style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}
              >
                <View style={s.legend}>
                  <View style={{ width: 9, height: 9, borderRadius: 3, backgroundColor: PURPLE }} />
                  <Text style={s.sub}>{tr('recoveryInsights.dailyMedian')}</Text>
                </View>
                {baseline !== null ? (
                  <View style={s.legend}>
                    <Svg width={19} height={8}>
                      <Line
                        x1={0}
                        x2={19}
                        y1={4}
                        y2={4}
                        stroke={T.primary}
                        strokeWidth={1.5}
                        strokeDasharray="3 3"
                      />
                    </Svg>
                    <Text style={s.sub}>{tr('recoveryInsights.recentMedian')}</Text>
                  </View>
                ) : null}
              </View>
            </View>
          ) : (
            <Text style={s.description}>{tr('recoveryInsights.noRecentReadingsSevenDays')}</Text>
          )}
          <Text style={s.description}>
            {baseline === null ? tr('recoveryInsights.baselineRequirementNotice') : ''}HRV can vary
            with sleep, activity, illness and stress. Not a diagnosis.
          </Text>
        </>
      ) : (
        <Text style={s.description}>
          {loading
            ? tr('recoveryInsights.loadingReadings')
            : tr('recoveryInsights.emptyConnectPrompt')}
        </Text>
      )}
      <TouchableOpacity accessibilityRole="button" onPress={onChat} style={s.reflect}>
        <Ionicons name="chatbubble-ellipses-outline" size={18} color={T.primary} />
        <Text style={s.link}>{tr('recoveryInsights.reflectWithMoodPal')}</Text>
        {isPlus ? null : <PlusBadge />}
        <Ionicons name="chevron-forward" size={17} color={T.muted} />
      </TouchableOpacity>
    </View>
  );
}
const s = StyleSheet.create({
  box: { backgroundColor: T.surface, borderRadius: 24, padding: 16, gap: 12, ...CARD_EDGE },
  icon: {
    width: 39,
    height: 39,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F1EAF8',
  },
  title: { fontSize: 18, fontWeight: '900', color: T.ink },
  sub: { fontSize: 12, color: T.muted, lineHeight: 16 },
  metrics: { flexDirection: 'row', gap: 12, alignItems: 'stretch' },
  divider: { width: StyleSheet.hairlineWidth, backgroundColor: T.border },
  value: { fontSize: 29, fontWeight: '900', color: T.primary },
  unit: { fontSize: 13, fontWeight: '700', color: T.muted },
  compare: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#F5F1FA',
    borderRadius: 12,
    padding: 9,
  },
  compareText: { fontSize: 12, fontWeight: '700', color: T.primary, flex: 1 },
  legend: { flexDirection: 'row', gap: 5, alignItems: 'center' },
  description: { fontSize: 12, lineHeight: 17, color: T.muted },
  reflect: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 44,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: T.border,
    paddingTop: 7,
  },
  link: { fontSize: 13, fontWeight: '800', color: T.primary, flex: 1 },
});
