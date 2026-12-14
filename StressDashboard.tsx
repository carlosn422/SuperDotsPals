import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Alert,
  Animated,
  Easing,
} from 'react-native';
import MoodMascot, { CARD_EDGE } from './MoodMascot';
import { usePlus } from './PlusStore';
import Svg, { Circle, Line, Path, Rect, Defs, LinearGradient, Stop } from 'react-native-svg';
import Ionicons from '@expo/vector-icons/Ionicons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import SuperdotMascot from './SuperdotMascot';
import { supabase } from './supabase';
import {
  useSavedHealth,
  syncNativeHealth,
  healthKitAvailable,
  Reading,
  Metric,
  HEALTH_SYNCED_FLAG,
} from './HealthDataPanel';
import { enableHealthBackgroundUpdates } from './HealthBackground';
import HealthDetail, {
  HealthKind,
  addDays,
  dayValue,
  hm,
  noon,
  useAppMindfulness,
  useHealthGoals,
} from './HealthDetail';
import {
  stressPointsWithSaved,
  dailyStress,
  baselineStatus,
  levelFor,
  levelDistribution,
  median,
  sameDay,
  sleepQuality,
  noiseLabel,
  formatMinutes,
  energyScore,
  energyLabel,
  STRESS_LEVELS,
  MIN_BASELINE_SAMPLES,
  MIN_BASELINE_DAYS,
} from './StressEngine';

import { SW } from './StressTheme';
import { t as tr, locale } from './i18n';
export { SW };
const SYNC_FLAG = HEALTH_SYNCED_FLAG;
let autoSynced = false;

export function useStress() {
  const health = useSavedHealth();
  const points = useMemo(() => stressPointsWithSaved(health.readings), [health.readings]);
  const today = useMemo(() => dailyStress(points), [points]);
  const baseline = useMemo(() => baselineStatus(health.readings), [health.readings]);
  return { ...health, points, today, baseline };
}

function useWidth(initial = 300) {
  const [w, setW] = useState(initial);
  return { width: w, onLayout: (e: any) => setW(Math.max(160, e.nativeEvent.layout.width)) };
}
const fmtTime = (iso: string) =>
  new Date(iso).toLocaleTimeString(locale(), { hour: 'numeric', minute: '2-digit' });

const TODAY_LINE = (): Record<string, string> => ({
  great: tr('stressDashboard.todayCalmer'),
  normal: tr('stressDashboard.todaySteady'),
  elevated: tr('stressDashboard.todayElevated'),
  overload: tr('stressDashboard.todayOverload'),
});
export function StressHero({
  name,
  mood,
  onCheckin,
  onHealthMood,
  onChat,
  onBreathing,
  corner,
}: {
  name?: string;
  mood: string;
  onCheckin: () => void;
  onHealthMood?: () => void;
  onChat?: () => void;
  onBreathing?: () => void;
  corner?: React.ReactNode;
}) {
  const [first, setFirst] = useState('');
  useEffect(() => {
    if (name) return;
    void (async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;
      const { data } = await supabase
        .from('profiles')
        .select('display_name')
        .eq('id', user.id)
        .maybeSingle();
      setFirst(
        String(data?.display_name || user.user_metadata?.display_name || '')
          .trim()
          .split(/\s+/)[0] || ''
      );
    })();
  }, [name]);
  const { goals } = useHealthGoals();
  const [open, setOpen] = useState<HealthKind | null>(null);
  const { today, baseline, loading, readings, reload } = useStress();
  const [syncing, setSyncing] = useState(false);
  const available = healthKitAvailable();
  async function sync(silent = false) {
    setSyncing(true);
    try {
      await syncNativeHealth();
      await AsyncStorage.setItem(SYNC_FLAG, '1');
      await reload();
      void enableHealthBackgroundUpdates();
      if (!silent) onHealthMood?.();
    } catch (e: any) {
      if (!silent)
        Alert.alert(
          tr('stressDashboard.healthSyncUnavailableTitle'),
          tr('stressDashboard.healthSyncUnavailableBody')
        );
    } finally {
      setSyncing(false);
    }
  }
  useEffect(() => {
    if (autoSynced || !available) return;
    autoSynced = true;
    void AsyncStorage.getItem(SYNC_FLAG).then((flag) => {
      if (flag) void sync(true);
    });
  }, [available]);
  const level = today ? STRESS_LEVELS[today.level] : null;
  const title = loading
    ? tr('stressDashboard.loading')
    : level
      ? level.label
      : readings.length
        ? tr('stressDashboard.calibrating')
        : tr('stressDashboard.connect');
  const detail = level
    ? level.summary
    : !readings.length
      ? tr('stressDashboard.connectHealthDesc')
      : !baseline.ready
        ? tr('stressDashboard.buildingBaseline', {
            samples: baseline.samples,
            totalSamples: MIN_BASELINE_SAMPLES,
            days: baseline.days,
            totalDays: MIN_BASELINE_DAYS,
          })
        : tr('stressDashboard.noHrvLast24h');
  const now = noon(new Date());
  const { readings: saved } = useSavedHealth();
  const sleep = dayValue(saved, 'sleep_minutes', now),
    move = dayValue(saved, 'active_energy_kcal', now);
  const hour = new Date().getHours(),
    who = name || first;
  const greeting =
    (hour < 12
      ? tr('stressDashboard.goodMorning')
      : hour < 18
        ? tr('stressDashboard.goodAfternoon')
        : tr('stressDashboard.goodEvening')) + (who ? ', ' + who : '');
  const line = today ? TODAY_LINE()[today.level] : tr('stressDashboard.heroIntro');
  const big: [string, number, string, string, string, HealthKind | null][] = [
    [
      'Stress',
      today ? today.score / 100 : 0,
      level?.color || '#C9C6D3',
      today ? title : '—',
      today
        ? tr('stressDashboard.stressScoreA11y', { title, score: today.score })
        : tr('stressDashboard.stressNoReading'),
      null,
    ],
    [
      tr('stressDashboard.sleep'),
      (sleep || 0) / goals.sleep,
      '#6C63E0',
      sleep !== null ? Math.round((sleep / goals.sleep) * 100) + '%' : '—',
      sleep !== null
        ? tr('stressDashboard.sleepGoalA11y', { percent: Math.round((sleep / goals.sleep) * 100) })
        : tr('stressDashboard.sleepNoDataA11y'),
      'sleep',
    ],
    [
      tr('stressDashboard.move'),
      (move || 0) / goals.move,
      '#F2685A',
      move !== null ? Math.round((move / goals.move) * 100) + '%' : '—',
      move !== null
        ? tr('stressDashboard.moveGoalA11y', { percent: Math.round((move / goals.move) * 100) })
        : tr('stressDashboard.moveNoDataA11y'),
      'fitness',
    ],
  ];
  return (
    <View style={{ gap: 12 }}>
      <HealthDetail
        kind={open}
        initialDay={now}
        readings={saved}
        onClose={() => setOpen(null)}
        onAskAI={() => onChat?.()}
        onBreathing={onBreathing}
      />
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
        <View style={{ flex: 1, gap: 3 }}>
          <MarqueeText text={greeting} style={st.greet} />
          <Text style={st.greetLine}>{line}</Text>
        </View>
        {corner}
      </View>
      <View style={[st.card, { gap: 14 }]}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          {big.map(([label, progress, color, center, a11y, kind]) => (
            <TouchableOpacity
              key={label}
              disabled={!kind}
              accessibilityRole={kind ? 'button' : undefined}
              accessibilityLabel={a11y}
              onPress={() => kind && setOpen(kind)}
              style={{ alignItems: 'center', gap: 7, flex: 1 }}
            >
              <Ring progress={Math.min(1, progress)} color={color} size={92} stroke={10}>
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  style={{
                    fontSize: label === 'Stress' ? 15 : 19,
                    fontWeight: '900',
                    color: SW.ink,
                    maxWidth: 64,
                  }}
                >
                  {center}
                </Text>
              </Ring>
              <Text style={{ fontSize: 13, fontWeight: '800', color: SW.muted }}>
                {label}
                {label === 'Stress' && today ? (
                  <Text style={{ color: level!.color }}>{' · ' + today.score}</Text>
                ) : null}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
        <View style={{ height: 1, backgroundColor: '#EFEDF3' }} />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={tr('stressDashboard.logHowYouFeel')}
            activeOpacity={0.8}
            onPress={onCheckin}
          >
            <SuperdotMascot id={mood || level?.mascot || 'calm'} size={58} />
          </TouchableOpacity>
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={{ fontSize: 14, lineHeight: 19, color: SW.ink }}>
              <Text style={{ fontWeight: '900' }}>{title}. </Text>
              {detail}
            </Text>
            {today ? (
              <Text style={st.heroUpdated}>
                {tr('stressDashboard.updatedNotMedical', { time: fmtTime(today.updated) })}
              </Text>
            ) : null}
          </View>
        </View>
        <View style={{ flexDirection: 'row', gap: 10, alignSelf: 'stretch' }}>
          <TouchableOpacity
            accessibilityRole="button"
            onPress={onCheckin}
            style={[st.heroButton, { backgroundColor: SW.ink, flex: 1 }]}
          >
            <Text style={st.heroButtonText}>{tr('stressDashboard.logHowYouFeel')}</Text>
          </TouchableOpacity>
          {available ? (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={tr('stressDashboard.updateFromHealth')}
              disabled={syncing}
              onPress={() => void sync()}
              style={[st.heroButton, { backgroundColor: '#F3F2F7', paddingHorizontal: 16 }]}
            >
              {syncing ? (
                <ActivityIndicator color={SW.ink} />
              ) : (
                <Ionicons name="sync" size={20} color={SW.ink} />
              )}
            </TouchableOpacity>
          ) : null}
        </View>
      </View>
    </View>
  );
}

type BodyBarProps = {
  label: string;
  unit: string;
  icon: any;
  color: string;
  value: string;
  fill?: number | null;
  dot?: number | null;
  note: string;
  kind?: HealthKind;
};
// Fill bars rise toward a goal; dot bars mark where today sits in your own past week.
function BodyBar({
  label,
  unit,
  icon,
  color,
  value,
  fill,
  dot,
  note,
  onPress,
  order = 0,
}: BodyBarProps & { onPress?: () => void; order?: number }) {
  const H = 96,
    p =
      fill != null
        ? Math.max(0, Math.min(1, fill))
        : dot != null
          ? Math.max(0, Math.min(1, dot))
          : null;
  const rise = React.useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (p === null) {
      rise.setValue(0);
      return;
    }
    Animated.timing(rise, {
      toValue: 34 + (H - 34) * p,
      duration: 700,
      delay: order * 80,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [p, order, rise]);
  const a11y =
    `${label} ${value} ${unit}` +
    (fill != null
      ? tr('stressDashboard.barFillA11y', { percent: Math.round((fill || 0) * 100), note })
      : dot != null
        ? tr('stressDashboard.barDotA11y', { note })
        : '') +
    (onPress ? tr('stressDashboard.openDetailsSuffix') : '');
  return (
    <TouchableOpacity
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={a11y}
      onPress={onPress}
      style={{ alignItems: 'center', gap: 6, flex: 1 }}
    >
      <View
        style={{
          width: 34,
          height: H,
          borderRadius: 17,
          backgroundColor: color + '1C',
          overflow: 'hidden',
          justifyContent: 'flex-end',
        }}
      >
        {p !== null ? (
          <Animated.View
            style={{
              height: rise,
              borderRadius: 17,
              backgroundColor: color + '8C',
              alignItems: 'center',
              paddingTop: 6,
            }}
          >
            <View
              style={{
                width: 22,
                height: 22,
                borderRadius: 11,
                backgroundColor: color,
                borderWidth: 3,
                borderColor: '#fff',
              }}
            />
          </Animated.View>
        ) : null}
      </View>
      <Text
        style={{ fontSize: 15, fontWeight: '900', color: SW.ink }}
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {value}
      </Text>
      <View style={{ alignItems: 'center', marginTop: -4, gap: 2 }}>
        <Text style={[st.muted, { fontSize: 11 }]}>{unit}</Text>
        <Ionicons name={icon} size={13} color={color} />
      </View>
    </TouchableOpacity>
  );
}

function Card({ children, style }: { children: React.ReactNode; style?: any }) {
  return <View style={[st.card, style]}>{children}</View>;
}

export const ChartScrubContext = createContext<(active: boolean) => void>(() => {});

export function HrvTrendCard() {
  const setScrubbing = useContext(ChartScrubContext);
  useEffect(() => () => setScrubbing(false), [setScrubbing]);
  const { readings, points } = useStress();
  const { width, onLayout } = useWidth();
  const [range, setRange] = useState<'day' | 'week'>('day');
  const [sel, setSel] = useState<number | null>(null);
  const now = new Date(),
    start = new Date(now);
  start.setHours(0, 0, 0, 0);
  if (range === 'week') start.setDate(start.getDate() - 6);
  const end = range === 'day' ? new Date(start.getTime() + 86400000) : now;
  const hrv = readings
    .filter((r) => r.metric === 'hrv' && new Date(r.recorded_at) >= start)
    .sort((a, b) => +new Date(a.recorded_at) - +new Date(b.recorded_at));
  const scoreAt = new Map(points.map((p) => [p.at, p]));
  const latest = (sel !== null && hrv[sel]) || hrv[hrv.length - 1];
  const latestLevel = latest && scoreAt.get(latest.recorded_at)?.level;
  const when = (iso: string) =>
    range === 'week'
      ? new Date(iso).toLocaleString(locale(), {
          weekday: 'short',
          hour: 'numeric',
          minute: '2-digit',
        })
      : fmtTime(iso);
  const H = 150,
    pad = 10,
    max = Math.max(40, ...hrv.map((r) => r.value)) * 1.1,
    min = 0;
  const x = (iso: string) =>
    pad + (width - 2 * pad) * Math.min(1, Math.max(0, (+new Date(iso) - +start) / (+end - +start)));
  const y = (v: number) => H - pad - ((H - 2 * pad) * (v - min)) / (max - min);
  const scrub = (lx: number) => {
    let best = 0;
    hrv.forEach((r, i) => {
      if (Math.abs(x(r.recorded_at) - lx) < Math.abs(x(hrv[best].recorded_at) - lx)) best = i;
    });
    setSel(best);
  };
  const path = hrv
    .map((r, i) => (i ? 'L' : 'M') + x(r.recorded_at).toFixed(1) + ' ' + y(r.value).toFixed(1))
    .join(' ');
  const labels =
    range === 'day'
      ? ['0:00', '6:00', '12:00', '18:00', '24:00']
      : Array.from({ length: 7 }, (_, i) => {
          const d = new Date(start);
          d.setDate(d.getDate() + i);
          return ['S', 'M', 'T', 'W', 'T', 'F', 'S'][d.getDay()];
        });
  return (
    <Card>
      <View style={st.cardTop}>
        <Text style={st.cardTitle}>{tr('stressDashboard.hrvTrend')}</Text>
        {latest ? (
          <View style={st.pill}>
            <View
              style={[
                st.dot,
                { backgroundColor: latestLevel ? STRESS_LEVELS[latestLevel].color : SW.muted },
              ]}
            />
            <View>
              <Text
                style={[
                  st.pillTitle,
                  { color: latestLevel ? STRESS_LEVELS[latestLevel].color : SW.muted },
                ]}
              >
                {latestLevel ? STRESS_LEVELS[latestLevel].label : tr('stressDashboard.calibrating')}
              </Text>
              <Text style={st.pillSub}>
                HRV {Math.round(latest.value)}ms · {when(latest.recorded_at)}
              </Text>
            </View>
          </View>
        ) : null}
      </View>
      <Segmented
        value={range}
        options={[
          ['day', tr('stressDashboard.rangeToday')],
          ['week', tr('stressDashboard.range7Days')],
        ]}
        onChange={(v) => {
          setSel(null);
          setRange(v as any);
        }}
      />
      <View onLayout={onLayout} style={{ height: H }}>
        {hrv.length ? (
          <Svg width={width} height={H}>
            {[0, 1, 2, 3, 4].map((i) => (
              <Line
                key={i}
                x1={pad + ((width - 2 * pad) * i) / 4}
                x2={pad + ((width - 2 * pad) * i) / 4}
                y1={pad}
                y2={H - pad}
                stroke={SW.line}
                strokeDasharray="3 4"
              />
            ))}
            <Path d={path} stroke="#C9D2D6" strokeWidth={2} fill="none" />
            {sel !== null && latest ? (
              <Line
                x1={x(latest.recorded_at)}
                x2={x(latest.recorded_at)}
                y1={pad}
                y2={H - pad}
                stroke={SW.ink}
                strokeWidth={1.5}
              />
            ) : null}
            {hrv.map((r, i) => {
              const p = scoreAt.get(r.recorded_at);
              return (
                <Circle
                  key={r.recorded_at}
                  cx={x(r.recorded_at)}
                  cy={y(r.value)}
                  r={i === sel ? 7.5 : 5.5}
                  fill="#fff"
                  stroke={p ? STRESS_LEVELS[p.level].color : '#B7C2C7'}
                  strokeWidth={3}
                />
              );
            })}
          </Svg>
        ) : (
          <View style={st.empty}>
            <Ionicons name="pulse-outline" size={26} color={SW.muted} />
            <Text style={st.muted}>
              {range === 'day'
                ? tr('stressDashboard.noHrvToday')
                : tr('stressDashboard.noHrvThisWeek')}
            </Text>
          </View>
        )}
        {hrv.length ? (
          <View
            style={StyleSheet.absoluteFill}
            accessibilityHint={tr('stressDashboard.scrubHint')}
            onStartShouldSetResponder={() => true}
            onMoveShouldSetResponder={() => true}
            onResponderTerminationRequest={() => false}
            onResponderGrant={(e) => {
              setScrubbing(true);
              scrub(e.nativeEvent.locationX);
            }}
            onResponderMove={(e) => scrub(e.nativeEvent.locationX)}
            onResponderRelease={() => {
              setSel(null);
              setScrubbing(false);
            }}
            onResponderTerminate={() => {
              setSel(null);
              setScrubbing(false);
            }}
          />
        ) : null}
      </View>
      <View style={st.axis}>
        {labels.map((l, i) => (
          <Text key={i} style={st.axisText}>
            {l}
          </Text>
        ))}
      </View>
    </Card>
  );
}

export function HeartRateCard() {
  const { readings } = useSavedHealth();
  const { width, onLayout } = useWidth();
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const hours = Array.from(
    { length: 24 },
    (_, h) =>
      readings.find(
        (r) =>
          r.metric === 'heart_rate' &&
          sameDay(new Date(r.recorded_at), start) &&
          new Date(r.recorded_at).getHours() === h
      )?.value ?? null
  );
  const values = hours.filter((v): v is number => v !== null);
  const max = Math.max(100, ...values),
    min = Math.min(40, ...values),
    H = 110;
  const rest = readings.find((r) => r.metric === 'resting_heart_rate');
  const bw = (width - 24) / 24;
  return (
    <Card>
      <View style={st.cardTop}>
        <Text style={st.cardTitle}>{tr('stressDashboard.heartRate')}</Text>
        <Text style={st.muted}>
          {values.length
            ? tr('stressDashboard.bpmTodayRange', {
                min: Math.round(Math.min(...values)),
                max: Math.round(Math.max(...values)),
              })
            : tr('stressDashboard.rangeToday')}
        </Text>
      </View>
      <View style={{ flexDirection: 'row', gap: 18 }}>
        <Stat
          label={tr('stressDashboard.average')}
          value={values.length ? String(Math.round(median(values)!)) : '—'}
          unit="bpm"
        />
        <Stat
          label={tr('stressDashboard.resting')}
          value={rest ? String(Math.round(rest.value)) : '—'}
          unit="bpm"
        />
      </View>
      <View onLayout={onLayout} style={{ height: H }}>
        {values.length ? (
          <Svg width={width} height={H}>
            {hours.map((v, i) =>
              v === null ? null : (
                <Rect
                  key={i}
                  x={12 + i * bw + bw * 0.2}
                  width={bw * 0.6}
                  y={H - ((H - 8) * (v - min)) / (max - min) - 4}
                  height={Math.max(4, ((H - 8) * (v - min)) / (max - min))}
                  rx={bw * 0.3}
                  fill={SW.hr}
                  opacity={i === new Date().getHours() ? 1 : 0.6}
                />
              )
            )}
          </Svg>
        ) : (
          <View style={st.empty}>
            <Text style={st.muted}>{tr('stressDashboard.hourlyHeartRateDesc')}</Text>
          </View>
        )}
      </View>
      <View style={st.axis}>
        {['0:00', '6:00', '12:00', '18:00', '24:00'].map((l) => (
          <Text key={l} style={st.axisText}>
            {l}
          </Text>
        ))}
      </View>
    </Card>
  );
}

function Stat({
  label,
  value,
  unit,
  color = SW.ink,
}: {
  label: string;
  value: string;
  unit?: string;
  color?: string;
}) {
  return (
    <View style={{ gap: 2 }}>
      <Text style={[st.statLabel, { color }]}>{label}</Text>
      <Text style={st.statValue}>
        {value}
        <Text style={st.statUnit}>{unit ? ' ' + unit : ''}</Text>
      </Text>
    </View>
  );
}
function Segmented({
  value,
  options,
  onChange,
}: {
  value: string;
  options: [string, string][];
  onChange: (v: string) => void;
}) {
  return (
    <View style={st.segment}>
      {options.map(([k, l]) => (
        <TouchableOpacity
          key={k}
          onPress={() => onChange(k)}
          style={[st.seg, value === k && st.segActive]}
        >
          <Text style={[st.segText, value === k && { color: SW.ink }]}>{l}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}
// Rings blend from a lighter shade into the metric color.
const RING_FROM: Record<string, string> = {
  '#6C63E0': '#A596FF',
  '#F2685A': '#FFB86B',
  '#34B37E': '#B8E35C',
  '#F4A83A': '#FFE07A',
};
function Ring({
  progress,
  color,
  size = 64,
  stroke = 8,
  children,
}: {
  progress: number;
  color: string;
  size?: number;
  stroke?: number;
  children?: React.ReactNode;
}) {
  const r = (size - stroke) / 2,
    c = 2 * Math.PI * r,
    p = Math.max(0, Math.min(1, progress)),
    id = 'ring' + color.slice(1);
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <Stop
              offset="0"
              stopColor={RING_FROM[color] || color}
              stopOpacity={RING_FROM[color] ? 1 : 0.45}
            />
            <Stop offset="1" stopColor={color} />
          </LinearGradient>
        </Defs>
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke="#ECEEF1"
          strokeWidth={stroke}
          fill="none"
        />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={`url(#${id})`}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${c * p} ${c}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      {children}
    </View>
  );
}

export function todayValue(readings: Reading[], metric: Metric) {
  return (
    readings.find((r) => r.metric === metric && sameDay(new Date(r.recorded_at), new Date()))
      ?.value ?? null
  );
}
function latestValue(readings: Reading[], metric: Metric) {
  return readings.find((r) => r.metric === metric)?.value ?? null;
}

export function HealthActionsGrid({
  day = 0,
  onMindfulness,
  onChat,
}: {
  day?: number;
  onMindfulness: () => void;
  onChat?: () => void;
}) {
  const { readings, loading } = useSavedHealth();
  const { goals } = useHealthGoals();
  const date = useMemo(() => addDays(noon(new Date()), day), [day]);
  const app = useAppMindfulness(7, readings);
  const [open, setOpen] = useState<HealthKind | null>(null);
  const v = (m: Metric) => dayValue(readings, m, date);
  const sleep = v('sleep_minutes'),
    awake = v('sleep_awake_minutes') || 0,
    sleepHr = v('sleep_heart_rate');
  const move = v('active_energy_kcal'),
    exercise = v('exercise_minutes'),
    stand = v('stand_hours');
  const daylight = v('daylight_minutes'),
    mindful = (v('mindfulness_minutes') || 0) + (app[date.toLocaleDateString(locale())] || 0),
    steps = v('steps'),
    noise = v('noise_db');
  const dash = loading ? '…' : '—';
  const sl = sleep !== null ? formatMinutes(sleep) : null;
  return (
    <View style={{ gap: 11 }}>
      <HealthDetail
        kind={open}
        initialDay={date}
        readings={readings}
        onClose={() => setOpen(null)}
        onAskAI={() => onChat?.()}
        onBreathing={onMindfulness}
      />
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={tr('stressDashboard.openSleepDetails')}
        onPress={() => setOpen('sleep')}
        style={[st.card, st.row]}
      >
        <View style={{ flex: 1, gap: 10 }}>
          <View style={st.tileHead}>
            <Ionicons name="bed" size={17} color="#6C63E0" />
            <Text style={st.tileTitle}>{tr('stressDashboard.sleep')}</Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 16 }}>
            <View>
              <Text style={[st.statLabel, { color: '#6C63E0' }]}>
                {tr('stressDashboard.duration')}
              </Text>
              <Text style={st.statValue}>
                {sl ? (
                  <>
                    {sl.h}
                    <Text style={st.statUnit}>h</Text>
                    {sl.m}
                    <Text style={st.statUnit}>m</Text>
                  </>
                ) : (
                  dash
                )}
              </Text>
            </View>
            <Stat
              label={tr('stressDashboard.quality')}
              color="#6C63E0"
              value={sleep !== null ? sleepQuality(sleep, awake) : dash}
            />
            <Stat
              label={tr('stressDashboard.avgHr')}
              value={sleepHr !== null ? String(Math.round(sleepHr)) : dash}
              unit={sleepHr !== null ? 'bpm' : ''}
            />
          </View>
        </View>
        <Ring progress={(sleep || 0) / goals.sleep} color="#6C63E0" />
      </TouchableOpacity>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={tr('stressDashboard.openFitnessDetails')}
        onPress={() => setOpen('fitness')}
        style={[st.card, st.row]}
      >
        <View style={{ flex: 1, gap: 10 }}>
          <View style={st.tileHead}>
            <Ionicons name="flame" size={17} color="#F2685A" />
            <Text style={st.tileTitle}>{tr('stressDashboard.fitness')}</Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 16 }}>
            <Stat
              label={tr('stressDashboard.move')}
              color="#F2685A"
              value={move !== null ? String(Math.round(move)) : dash}
              unit={move !== null ? 'cal' : ''}
            />
            <Stat
              label={tr('stressDashboard.exercise')}
              color="#5CC15A"
              value={exercise !== null ? String(Math.round(exercise)) : dash}
              unit={exercise !== null ? 'm' : ''}
            />
            <Stat
              label={tr('stressDashboard.stand')}
              color="#3BB5D8"
              value={stand !== null ? String(Math.round(stand)) : dash}
              unit={stand !== null ? 'h' : ''}
            />
          </View>
        </View>
        <Ring progress={(move || 0) / goals.move} color="#F2685A" size={70} stroke={7}>
          <Ring progress={(exercise || 0) / goals.exercise} color="#5CC15A" size={52} stroke={7}>
            <Ring progress={(stand || 0) / goals.stand} color="#3BB5D8" size={34} stroke={7} />
          </Ring>
        </Ring>
      </TouchableOpacity>
      <View style={st.grid}>
        <Tile
          icon="sunny"
          color="#F4A83A"
          title={tr('stressDashboard.daylight')}
          value={daylight !== null ? String(Math.round(daylight)) : dash}
          unit={daylight !== null ? 'm' : ''}
          note={tr('stressDashboard.daylightNote')}
          onPress={() => setOpen('daylight')}
        />
        <Tile
          icon="flower"
          color="#4FA9E8"
          title={tr('stressDashboard.mindfulness')}
          value={String(Math.round(mindful))}
          unit="m"
          note={tr('stressDashboard.mindfulnessNote')}
          onPress={() => setOpen('mindfulness')}
        />
        <Tile
          icon="footsteps"
          color="#34B37E"
          title={tr('stressDashboard.steps')}
          value={steps !== null ? Math.round(steps).toLocaleString() : dash}
          note={tr('stressDashboard.fromDevicesNote')}
          onPress={() => setOpen('steps')}
        />
        <Tile
          icon="ear"
          color="#E58A6C"
          title={tr('stressDashboard.noiseLevels')}
          value={noise !== null ? noiseLabel(noise) : dash}
          note={
            noise !== null
              ? tr('stressDashboard.dbAverage', { value: Math.round(noise) })
              : tr('stressDashboard.noiseAudioNote')
          }
          onPress={() => setOpen('noise')}
        />
      </View>
    </View>
  );
}
/** Today's Apple Health at a glance: four rings, then HRV, resting heart rate and energy. Each opens its detail. */
export function BodyTodayCard({
  day = 0,
  onMindfulness,
  onChat,
}: {
  day?: number;
  onMindfulness: () => void;
  onChat?: () => void;
}) {
  const { readings, loading } = useSavedHealth();
  const { readings: stressReadings, today } = useStress();
  const { goals } = useHealthGoals();
  const date = useMemo(() => addDays(noon(new Date()), day), [day]);
  const app = useAppMindfulness(7, readings);
  const [open, setOpen] = useState<HealthKind | null>(null);
  const v = (m: Metric) => dayValue(readings, m, date);
  const steps = v('steps'),
    daylight = v('daylight_minutes'),
    noise = v('noise_db');
  const mindful = (v('mindfulness_minutes') || 0) + (app[date.toLocaleDateString(locale())] || 0);
  const dash = loading ? '…' : '—';
  const hrv = latestValue(stressReadings, 'hrv'),
    rest = latestValue(readings, 'resting_heart_rate');
  const lastSleep =
    stressReadings.find(
      (r) =>
        r.metric === 'sleep_minutes' &&
        Date.now() - new Date(r.recorded_at).getTime() < 36 * 3600000
    )?.value ?? null;
  const energy = energyScore({
    sleepMinutes: lastSleep,
    stress: today?.score ?? null,
    activeKcal: todayValue(stressReadings, 'active_energy_kcal'),
  });
  const hrvV = day === 0 ? hrv : dayValue(stressReadings, 'hrv', date),
    restV = day === 0 ? rest : dayValue(readings, 'resting_heart_rate', date);
  const weekRange = (m: Metric, v: number | null) => {
    if (v === null) return null;
    const xs = readings
      .filter((r) => r.metric === m && Date.now() - Date.parse(r.recorded_at) < 7 * 864e5)
      .map((r) => r.value);
    if (xs.length < 3) return null;
    const lo = Math.min(...xs),
      hi = Math.max(...xs);
    return hi > lo ? (v - lo) / (hi - lo) : 0.5;
  };
  const short = (n: number) =>
    n >= 10000
      ? Math.round(n / 1000) + 'k'
      : n >= 1000
        ? (n / 1000).toFixed(1) + 'k'
        : String(Math.round(n));
  const bars: BodyBarProps[] = [
    {
      label: 'HRV',
      unit: 'ms',
      icon: 'pulse',
      color: '#8A6FE8',
      value: hrvV !== null ? String(Math.round(hrvV)) : dash,
      dot: weekRange('hrv', hrvV),
      note: tr('stressDashboard.pastWeekRange'),
    },
    {
      label: tr('stressDashboard.restingHeart'),
      unit: 'bpm',
      icon: 'heart',
      color: '#EE6F86',
      value: restV !== null ? String(Math.round(restV)) : dash,
      dot: weekRange('resting_heart_rate', restV),
      note: tr('stressDashboard.pastWeekRange'),
    },
    {
      label: tr('stressDashboard.steps'),
      unit: 'steps',
      icon: 'footsteps',
      color: '#34B37E',
      value: steps !== null ? short(steps) : dash,
      fill: steps !== null ? steps / goals.steps : null,
      note: tr('stressDashboard.ofGoal'),
      kind: 'steps',
    },
    {
      label: tr('stressDashboard.daylight'),
      unit: 'min',
      icon: 'sunny',
      color: '#F4A83A',
      value: daylight !== null ? String(Math.round(daylight)) : dash,
      fill: daylight !== null ? daylight / goals.daylight : null,
      note: tr('stressDashboard.ofGoal'),
      kind: 'daylight',
    },
    {
      label: tr('stressDashboard.energy'),
      unit: 'energy',
      icon: 'battery-charging',
      color: '#4FA9E8',
      value: day === 0 && energy !== null ? String(energy) : dash,
      fill: day === 0 && energy !== null ? energy / 100 : null,
      note: 'energy',
    },
  ];
  return (
    <View style={[st.card, { gap: 14 }]}>
      <HealthDetail
        kind={open}
        initialDay={date}
        readings={readings}
        onClose={() => setOpen(null)}
        onAskAI={() => onChat?.()}
        onBreathing={onMindfulness}
      />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        {bars.map((b, i) => (
          <BodyBar
            key={b.label}
            {...b}
            order={i}
            onPress={b.kind ? () => setOpen(b.kind!) : undefined}
          />
        ))}
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <TouchableOpacity
          accessibilityRole="button"
          onPress={() => setOpen('mindfulness')}
          style={[st.pill, { flex: 1 }]}
        >
          <Ionicons name="flower" size={16} color="#4FA9E8" />
          <Text style={[st.pillTitle, { fontSize: 13, color: SW.ink }]}>
            {tr('stressDashboard.mindfulMinutes', { minutes: Math.round(mindful) })}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          accessibilityRole="button"
          onPress={() => setOpen('noise')}
          style={[st.pill, { flex: 1 }]}
        >
          <Ionicons name="ear" size={16} color="#E58A6C" />
          <Text style={[st.pillTitle, { fontSize: 13, color: SW.ink }]} numberOfLines={1}>
            Noise {noise !== null ? noiseLabel(noise) : dash}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}
function Tile({
  icon,
  color,
  title,
  value,
  unit,
  note,
  onPress,
}: {
  icon: any;
  color: string;
  title: string;
  value: string;
  unit?: string;
  note: string;
  onPress?: () => void;
}) {
  return (
    <TouchableOpacity
      disabled={!onPress}
      onPress={onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      style={[st.card, st.tile]}
    >
      <View style={st.tileHead}>
        <Ionicons name={icon} size={17} color={color} />
        <Text style={st.tileTitle}>{title}</Text>
      </View>
      <Text style={st.tileValue}>
        {value}
        <Text style={st.statUnit}>{unit || ''}</Text>
      </Text>
      <View style={{ flex: 1 }} />
      <View style={[st.tileIcon, { backgroundColor: color + '22' }]}>
        <Ionicons name={icon} size={28} color={color} />
      </View>
      <Text style={st.muted}>{note}</Text>
    </TouchableOpacity>
  );
}

export function StressTrendCard({ period }: { period: 'Day' | 'Week' | 'Month' | 'Year' }) {
  const { points, loading } = useStress();
  const days = period === 'Day' ? 1 : period === 'Week' ? 7 : period === 'Month' ? 30 : 365;
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - days + 1);
  const inRange = points.filter((p) => new Date(p.at) >= start);
  const n = period === 'Day' ? 8 : period === 'Week' ? 7 : period === 'Month' ? 10 : 12;
  const span = period === 'Day' ? 86400000 : days * 86400000;
  const buckets = Array.from({ length: n }, (_, i) => {
    const a = +start + (span * i) / n,
      b = +start + (span * (i + 1)) / n;
    const vals = inRange
      .filter((p) => {
        const t = +new Date(p.at);
        return t >= a && t < b;
      })
      .map((p) => p.score);
    const d = new Date(a);
    const label =
      period === 'Day'
        ? String(d.getHours()).padStart(2, '0')
        : period === 'Week'
          ? ['S', 'M', 'T', 'W', 'T', 'F', 'S'][d.getDay()]
          : period === 'Month'
            ? String(d.getDate())
            : ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'][d.getMonth()];
    return { score: vals.length ? Math.round(median(vals)!) : null, label };
  });
  const dist = levelDistribution(inRange);
  const avg = inRange.length ? Math.round(median(inRange.map((p) => p.score))!) : null;
  return (
    <Card>
      <View style={st.cardTop}>
        <Text style={st.cardTitle}>{tr('stressDashboard.stressTrend')}</Text>
        {avg !== null ? (
          <Text style={[st.pillTitle, { color: STRESS_LEVELS[levelFor(avg)].color }]}>
            {STRESS_LEVELS[levelFor(avg)].label} · {avg}
          </Text>
        ) : null}
      </View>
      <Text style={st.muted}>
        {loading
          ? tr('stressDashboard.loading')
          : inRange.length
            ? inRange.length === 1
              ? tr('stressDashboard.scoredHrvReading', { count: inRange.length })
              : tr('stressDashboard.scoredHrvReadings', { count: inRange.length })
            : tr('stressDashboard.baselineNotReady')}
      </Text>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: 120, gap: 4 }}>
        {buckets.map((b, i) => (
          <View
            key={i}
            style={{
              flex: 1,
              alignItems: 'center',
              gap: 5,
              justifyContent: 'flex-end',
              height: 120,
            }}
          >
            <View
              style={{
                width: '62%',
                minWidth: 6,
                height: b.score === null ? 5 : Math.max(8, b.score),
                borderRadius: 8,
                backgroundColor:
                  b.score === null ? SW.line : STRESS_LEVELS[levelFor(b.score)].color,
              }}
            />
            <Text style={st.axisText}>{b.label}</Text>
          </View>
        ))}
      </View>
      {inRange.length ? (
        <View style={{ gap: 7 }}>
          <View style={{ flexDirection: 'row', height: 10, borderRadius: 6, overflow: 'hidden' }}>
            {dist
              .filter((d) => d.count)
              .map((d) => (
                <View
                  key={d.level}
                  style={{ flex: d.share, backgroundColor: STRESS_LEVELS[d.level].color }}
                />
              ))}
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
            {dist.map((d) => (
              <View key={d.level} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                <View style={[st.dot, { backgroundColor: STRESS_LEVELS[d.level].color }]} />
                <Text style={st.muted}>
                  {STRESS_LEVELS[d.level].label} {Math.round(d.share * 100)}%
                </Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}
    </Card>
  );
}

export function EnergyCard() {
  const { readings, today } = useStress();
  const now = new Date();
  const sleep =
    readings.find(
      (r) =>
        r.metric === 'sleep_minutes' &&
        now.getTime() - new Date(r.recorded_at).getTime() < 36 * 3600000
    )?.value ?? null;
  const kcal = todayValue(readings, 'active_energy_kcal');
  const score = energyScore({
    sleepMinutes: sleep,
    stress: today?.score ?? null,
    activeKcal: kcal,
  });
  const color =
    score === null
      ? SW.muted
      : score >= 75
        ? '#34B37E'
        : score >= 50
          ? '#8A9BEF'
          : score >= 30
            ? '#F2A56F'
            : '#EE6F86';
  return (
    <Card style={st.row}>
      <Ring progress={(score ?? 0) / 100} color={color} size={78} stroke={9}>
        <Ionicons name="battery-charging" size={24} color={color} />
      </Ring>
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={st.cardTitle}>
          Energy {score !== null ? <Text style={{ color }}>{score}</Text> : null}
        </Text>
        <Text style={[st.pillTitle, { color }]}>
          {score !== null ? energyLabel(score) : tr('stressDashboard.waitingForSleepOrHrv')}
        </Text>
        <Text style={st.muted}>
          {tr('stressDashboard.energyScoreDesc', {
            sleep: sleep !== null ? ` (${hm(sleep)})` : '',
            stress: today ? ` (${today.score})` : '',
            kcal: kcal !== null ? ` (${Math.round(kcal)})` : '',
          })}
        </Text>
      </View>
    </Card>
  );
}

const st = StyleSheet.create({
  hero: { borderRadius: 28, padding: 16, paddingTop: 10, alignItems: 'center', gap: 6 },
  greet: { fontSize: 24, fontWeight: '900', color: SW.ink },
  greetLine: { fontSize: 14, lineHeight: 19, color: SW.muted },
  heroGreeting: { fontSize: 15, color: SW.muted, fontWeight: '600' },
  heroLevel: { fontSize: 36, fontWeight: '900', letterSpacing: -1 },
  scoreChip: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fff',
    borderRadius: 16,
    borderWidth: 2,
    minWidth: 56,
    paddingHorizontal: 10,
    paddingTop: 3,
    paddingBottom: 4,
  },
  scoreValue: { fontSize: 24, lineHeight: 26, fontWeight: '900' },
  scoreOf: { fontSize: 9, lineHeight: 11, fontWeight: '900', letterSpacing: 0.8, color: SW.muted },
  scale: {
    flexDirection: 'row',
    gap: 6,
    width: '78%',
    height: 14,
    alignItems: 'center',
    position: 'relative',
    marginVertical: 4,
  },
  scaleSeg: { flex: 1, height: 10, borderRadius: 6 },
  scaleDot: {
    position: 'absolute',
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#fff',
    borderWidth: 5,
    marginLeft: -10,
    top: -3,
  },
  heroDetail: {
    fontSize: 13,
    lineHeight: 19,
    color: SW.ink,
    textAlign: 'center',
    paddingHorizontal: 8,
  },
  heroUpdated: { fontSize: 12, fontWeight: '600', color: SW.ink, opacity: 0.7 },
  heroButton: { minHeight: 46, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  heroButtonText: { color: '#fff', fontWeight: '800', fontSize: 15 },
  card: { backgroundColor: SW.card, borderRadius: 24, padding: 17, gap: 12, ...CARD_EDGE },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardTitle: { fontSize: 19, fontWeight: '800', color: SW.ink },
  pill: {
    flexDirection: 'row',
    gap: 7,
    alignItems: 'center',
    backgroundColor: SW.bg,
    borderRadius: 14,
    paddingVertical: 7,
    paddingHorizontal: 10,
  },
  pillTitle: { fontSize: 14, fontWeight: '800' },
  pillSub: { fontSize: 11, color: SW.muted },
  dot: { width: 10, height: 10, borderRadius: 5 },
  muted: { fontSize: 11, lineHeight: 16, color: SW.muted },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 14 },
  axis: { flexDirection: 'row', justifyContent: 'space-between' },
  axisText: { fontSize: 11, color: '#9AA7AD' },
  statLabel: { fontSize: 11, fontWeight: '700' },
  statValue: { fontSize: 21, fontWeight: '800', color: SW.ink },
  statUnit: { fontSize: 11, fontWeight: '600', color: SW.muted },
  segment: { flexDirection: 'row', backgroundColor: SW.bg, borderRadius: 12, padding: 3 },
  seg: { flex: 1, alignItems: 'center', paddingVertical: 7, borderRadius: 10 },
  segActive: { backgroundColor: '#fff' },
  segText: { fontSize: 12, fontWeight: '700', color: SW.muted },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  tileHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tileTitle: { fontSize: 15, fontWeight: '800', color: SW.ink },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 11 },
  tile: { width: '48%', minHeight: 170, gap: 6 },
  tileValue: { fontSize: 24, fontWeight: '800', color: SW.ink },
  tileIcon: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
  },
});

type HKey = 'hrv' | 'sleep' | 'heart' | 'mood';
const HMETA = (): Record<
  HKey,
  {
    pill: string;
    title: string;
    unit: string;
    color: string;
    metric?: Metric;
    up: 'good' | 'bad' | null;
  }
> => ({
  hrv: {
    pill: 'HRV',
    title: tr('stressDashboard.heartRateVariability'),
    unit: 'ms',
    color: '#8A6FE8',
    metric: 'hrv',
    up: 'good',
  },
  sleep: {
    pill: tr('stressDashboard.sleep'),
    title: tr('stressDashboard.sleep'),
    unit: '',
    color: '#6C63E0',
    metric: 'sleep_minutes',
    up: 'good',
  },
  heart: {
    pill: tr('stressDashboard.heart'),
    title: tr('stressDashboard.restingHeartRate'),
    unit: 'bpm',
    color: '#EE6F86',
    metric: 'resting_heart_rate',
    up: 'bad',
  },
  mood: {
    pill: tr('common.mood'),
    title: tr('stressDashboard.moodCheckIns'),
    unit: tr('stressDashboard.checkInsUnit'),
    color: '#E3A426',
    up: null,
  },
});
const HRANGE = (): [string, 7 | 14 | 30, string][] => [
  ['W', 7, tr('stressDashboard.lastWeekUpper')],
  ['2W', 14, tr('stressDashboard.last2WeeksUpper')],
  ['M', 30, tr('stressDashboard.lastMonthUpper')],
];
const INK = '#25145C',
  MUTE = '#8A7FA3';
const shortDate = (d: Date) => d.toLocaleDateString(locale(), { month: 'short', day: 'numeric' });
// Slides an over-wide single line left to reveal its end, pauses, then slides back.
function MarqueeText({ text, style }: { text: string; style: any }) {
  const [boxW, setBoxW] = useState(0);
  const [textW, setTextW] = useState(0);
  const x = React.useRef(new Animated.Value(0)).current;
  const over = Math.max(0, Math.ceil(textW - boxW));
  useEffect(() => {
    x.setValue(0);
    if (!boxW || over < 2) return;
    const d = Math.max(1200, over * 28),
      e = Easing.inOut(Easing.quad);
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(1800),
        Animated.timing(x, { toValue: -over, duration: d, easing: e, useNativeDriver: true }),
        Animated.delay(1800),
        Animated.timing(x, { toValue: 0, duration: d, easing: e, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [over, boxW, text]);
  return (
    <View style={{ overflow: 'hidden' }} onLayout={(e) => setBoxW(e.nativeEvent.layout.width)}>
      <Animated.View style={{ flexDirection: 'row', width: 4000, transform: [{ translateX: x }] }}>
        <Text
          accessibilityRole="header"
          accessibilityLabel={text}
          numberOfLines={1}
          style={style}
          onLayout={(e) => setTextW(e.nativeEvent.layout.width)}
        >
          {text}
        </Text>
      </Animated.View>
    </View>
  );
}
export function HealthOverview({
  onTrends,
  trendsOpen,
  onPermissions,
}: {
  onTrends: () => void;
  trendsOpen: boolean;
  onPermissions: () => void;
}) {
  const { readings, reload } = useSavedHealth();
  const { today } = useStress();
  const { goals } = useHealthGoals();
  const { isPlus, showPaywall } = usePlus();
  const { width, onLayout } = useWidth();
  const [k, setK] = useState<HKey>('hrv'),
    [days, setDays] = useState<7 | 14 | 30>(14),
    [sel, setSel] = useState<number | null>(null),
    [syncing, setSyncing] = useState(false);
  const [moods, setMoods] = useState<{ mood: string; occurred_at: string }[]>([]);
  useEffect(() => {
    let live = true;
    (async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;
      const since = new Date();
      since.setDate(since.getDate() - 31);
      const { data } = await supabase
        .from('wellness_journal')
        .select('mood,occurred_at')
        .eq('user_id', user.id)
        .not('mood', 'is', null)
        .gte('occurred_at', since.toISOString())
        .order('occurred_at', { ascending: false });
      if (live) setMoods((data || []) as any);
    })();
    return () => {
      live = false;
    };
  }, []);
  const m = HMETA()[k],
    base = noon(new Date());
  const valueFor = (d: Date): number | null => {
    if (k === 'mood') {
      const n = moods.filter((x) => sameDay(new Date(x.occurred_at), d)).length;
      return n || null;
    }
    if (k === 'hrv') {
      const xs = readings
        .filter((r) => r.metric === 'hrv' && sameDay(new Date(r.recorded_at), d))
        .map((r) => r.value);
      return xs.length ? median(xs) : null;
    }
    return dayValue(readings, m.metric!, d);
  };
  const dayList = Array.from({ length: days }, (_, i) => addDays(base, i - days + 1));
  const vals = dayList.map(valueFor);
  const avg = (from: number, to: number) => {
    const xs: number[] = [];
    for (let i = from; i < to; i++) {
      const v = valueFor(addDays(base, -i));
      if (v != null) xs.push(v);
    }
    return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
  };
  const cur = k === 'mood' ? null : avg(0, 7),
    prev = k === 'mood' ? null : avg(7, 14);
  const pct = cur != null && prev ? Math.round(((cur - prev) / prev) * 100) : null;
  const good = pct != null && pct !== 0 && pct > 0 === (m.up === 'good');
  let lastI = -1;
  vals.forEach((v, i) => {
    if (v != null) lastI = i;
  });
  const shownI = sel != null && vals[sel] != null ? sel : lastI;
  const fmt = (v: number) => {
    if (k === 'sleep') {
      const t = formatMinutes(v);
      return t.h + 'h ' + t.m + 'm';
    }
    return String(Math.round(v));
  };
  const max = Math.max(1, ...vals.map((v) => v ?? 0)),
    H = 124,
    bw = width / days;
  const rest = latestValue(readings, 'resting_heart_rate');
  const lastSleep =
    readings.find(
      (r) =>
        r.metric === 'sleep_minutes' &&
        Date.now() - new Date(r.recorded_at).getTime() < 36 * 3600000
    )?.value ?? null;
  const energy = energyScore({
    sleepMinutes: lastSleep,
    stress: today?.score ?? null,
    activeKcal: todayValue(readings, 'active_energy_kcal'),
  });
  const sl = lastSleep != null ? formatMinutes(lastSleep) : null;
  const rings: [string, any, string, number, string, HKey | null][] = [
    [
      tr('stressDashboard.restingHeart'),
      'heart',
      '#EE6F86',
      rest != null ? 1 : 0,
      rest != null ? Math.round(rest) + ' bpm' : '—',
      'heart',
    ],
    [
      tr('stressDashboard.sleep'),
      'bed',
      '#6C63E0',
      (lastSleep || 0) / goals.sleep,
      sl ? sl.h + 'h ' + sl.m + 'm' : '—',
      'sleep',
    ],
    [
      tr('stressDashboard.energy'),
      'battery-charging',
      '#34B37E',
      (energy || 0) / 100,
      energy != null ? String(energy) : '—',
      null,
    ],
  ];
  const week = (() => {
    const d = new Date(base);
    const back = (d.getDay() + 6) % 7;
    return Array.from({ length: 7 }, (_, i) => addDays(d, i - back));
  })();
  async function sync() {
    setSyncing(true);
    try {
      await syncNativeHealth();
      await reload();
    } catch {
      Alert.alert(
        tr('stressDashboard.healthSyncUnavailableTitle'),
        tr('stressDashboard.healthSyncUnavailableBody')
      );
    } finally {
      setSyncing(false);
    }
  }
  const pick = (x: HKey) => {
    setSel(null);
    setK(x);
  };
  return (
    <View style={{ gap: 14 }}>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {(Object.keys(HMETA()) as HKey[]).map((x) => {
          const on = x === k;
          return (
            <TouchableOpacity
              key={x}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              onPress={() => pick(x)}
              style={[ho.pill, on && ho.pillOn]}
            >
              <Text style={[ho.pillText, on && { color: '#fff' }]}>{HMETA()[x].pill}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      <View style={ho.card}>
        <Text style={ho.eyebrow}>
          {HRANGE().find((r) => r[1] === days)![2]} ·{' '}
          {k === 'mood' ? 'MOODPALS' : tr('stressDashboard.eyebrowHealth')}
        </Text>
        <Text style={ho.title}>{m.title}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Text style={ho.big}>
            {shownI >= 0 ? fmt(vals[shownI]!) : '—'}
            <Text style={ho.unit}>{shownI >= 0 && m.unit ? ' ' + m.unit : ''}</Text>
          </Text>
          {pct != null ? (
            <View
              style={[
                ho.delta,
                { backgroundColor: pct === 0 ? '#EFEDF4' : good ? '#E3F4EA' : '#FDEBDD' },
              ]}
            >
              <Text
                style={[ho.deltaText, { color: pct === 0 ? MUTE : good ? '#2E9E6A' : '#C2410C' }]}
              >
                {pct > 0 ? '▲ ' : pct < 0 ? '▼ ' : ''}
                {Math.abs(pct)}% vs last week
              </Text>
            </View>
          ) : null}
          <View style={{ flex: 1 }} />
          <View style={ho.seg}>
            {HRANGE().map(([l, n]) => {
              const lock = n === 30 && !isPlus,
                on = days === n;
              return (
                <TouchableOpacity
                  key={l}
                  accessibilityLabel={l + (lock ? tr('stressDashboard.plusLockedSuffix') : '')}
                  onPress={() => (lock ? showPaywall('trends') : (setSel(null), setDays(n)))}
                  style={[ho.segItem, on && ho.segOn]}
                >
                  {lock ? <Ionicons name="lock-closed" size={9} color={MUTE} /> : null}
                  <Text style={[ho.segText, on && { color: INK }]}>{l}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
        <View onLayout={onLayout} style={[ho.chart, { height: H + 16 }]}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: H }}>
            {vals.map((v, i) => (
              <TouchableOpacity
                key={i}
                disabled={v == null}
                accessibilityLabel={
                  shortDate(dayList[i]) +
                  (v != null
                    ? tr('stressDashboard.chartValueA11y', { value: fmt(v), unit: m.unit })
                    : tr('stressDashboard.chartNoDataA11y'))
                }
                onPress={() => setSel(i === sel ? null : i)}
                style={{
                  flex: 1,
                  height: H,
                  justifyContent: 'flex-end',
                  paddingHorizontal: days > 14 ? 1.5 : 3,
                }}
              >
                <View
                  style={{
                    height: v != null ? 10 + (H - 34) * (v / max) : 5,
                    borderRadius: days > 14 ? 3 : 6,
                    backgroundColor:
                      v == null ? '#E9E6F1' : i === shownI ? m.color : m.color + '55',
                  }}
                />
              </TouchableOpacity>
            ))}
          </View>
          {sel != null && vals[sel] != null ? (
            <View
              pointerEvents="none"
              style={[
                ho.tip,
                {
                  left: Math.max(0, Math.min(width - 92, (sel + 0.5) * bw - 46)),
                  bottom: 10 + (H - 34) * (vals[sel]! / max) + 12,
                },
              ]}
            >
              <Text style={ho.tipValue}>
                {fmt(vals[sel]!)}
                {m.unit && k !== 'mood' ? ' ' + m.unit : ''}
              </Text>
              <Text style={ho.tipDate}>
                {dayList[sel].toLocaleDateString(locale(), {
                  weekday: 'short',
                  month: 'short',
                  day: 'numeric',
                })}
              </Text>
            </View>
          ) : null}
          {lastI < 0 ? (
            <View
              pointerEvents="none"
              style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}
            >
              <Text style={ho.muted}>
                {k === 'mood'
                  ? tr('stressDashboard.noCheckInsYet')
                  : tr('stressDashboard.noReadingsYet', { metric: m.pill })}
              </Text>
            </View>
          ) : null}
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          {[0, Math.floor((days - 1) / 2), days - 1].map((i) => (
            <Text key={i} style={ho.muted}>
              {shortDate(dayList[i])}
            </Text>
          ))}
        </View>
      </View>
      <View
        style={[
          ho.card,
          { flexDirection: 'row', justifyContent: 'space-around', paddingVertical: 16 },
        ]}
      >
        {rings.map(([label, icon, color, p, value, target]) => (
          <TouchableOpacity
            key={label}
            disabled={!target}
            accessibilityRole={target ? 'button' : undefined}
            accessibilityLabel={label + ', ' + value}
            onPress={() => target && pick(target)}
            style={{ alignItems: 'center', gap: 6 }}
          >
            <Ring progress={p} color={color} size={72} stroke={8}>
              <Ionicons name={icon} size={22} color={color} />
            </Ring>
            <Text style={ho.ringValue}>{value}</Text>
            <Text style={ho.muted}>{label}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginTop: 4,
        }}
      >
        <Text style={ho.head} accessibilityRole="header">
          {tr('stressDashboard.moodThisWeek')}
        </Text>
        <TouchableOpacity accessibilityRole="button" hitSlop={8} onPress={onTrends}>
          <Text style={ho.link}>
            {trendsOpen ? tr('stressDashboard.hideTrends') : tr('stressDashboard.trends')}
          </Text>
        </TouchableOpacity>
      </View>
      <View
        style={[
          ho.card,
          { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 14 },
        ]}
      >
        {week.map((d, i) => {
          const mood = moods.find((x) => sameDay(new Date(x.occurred_at), d))?.mood;
          const future = d > base;
          return (
            <View
              key={i}
              style={{ alignItems: 'center', gap: 6, flex: 1 }}
              accessible
              accessibilityLabel={
                d.toLocaleDateString(locale(), { weekday: 'long' }) +
                (mood
                  ? tr('stressDashboard.dayMoodA11y', { mood })
                  : tr('stressDashboard.dayNoMoodA11y'))
              }
            >
              {mood ? (
                <MoodMascot mood={mood} size={32} />
              ) : (
                <View style={[ho.noMood, future && { opacity: 0.45 }]} />
              )}
              <Text style={[ho.muted, { fontWeight: '800' }, future && { opacity: 0.5 }]}>
                {'MTWTFSS'[i]}
              </Text>
            </View>
          );
        })}
      </View>
      <View
        style={[
          ho.card,
          { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
        ]}
      >
        <Ionicons name="heart-circle" size={36} color="#EF6491" />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={ho.ringValue}>{tr('stressDashboard.health')}</Text>
          <Text style={ho.muted} numberOfLines={1}>
            {readings.length
              ? tr('stressDashboard.lastReadingAt', {
                  date: shortDate(new Date(readings[0].recorded_at)),
                  time: fmtTime(readings[0].recorded_at),
                })
              : tr('stressDashboard.notConnectedYet')}
          </Text>
        </View>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={
            readings.length
              ? tr('stressDashboard.syncHealthReadings')
              : tr('stressDashboard.connectHealthReadings')
          }
          disabled={syncing || !healthKitAvailable()}
          onPress={() => void sync()}
          style={[ho.sync, (!healthKitAvailable() || syncing) && { opacity: 0.5 }]}
        >
          {syncing ? (
            <ActivityIndicator color="#fff" size="small" />
          ) : readings.length ? (
            <Ionicons name="sync" size={18} color="#fff" />
          ) : (
            <Text style={{ color: '#fff', fontWeight: '800', fontSize: 13 }}>
              {tr('stressDashboard.connect')}
            </Text>
          )}
        </TouchableOpacity>
      </View>
      <Text style={[ho.muted, { textAlign: 'center' }]}>
        {tr('stressDashboard.privateNotMedical')}{' '}
        <Text
          accessibilityRole="link"
          onPress={onPermissions}
          style={{ color: '#8A63D2', fontWeight: '800' }}
        >
          {tr('stressDashboard.healthPermissions')}
        </Text>
      </Text>
    </View>
  );
}
const ho = StyleSheet.create({
  pill: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 18,
    backgroundColor: '#fff',
    shadowColor: '#1E1432',
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
  pillOn: { backgroundColor: INK },
  pillText: { fontSize: 14, fontWeight: '800', color: INK },
  card: {
    backgroundColor: '#fff',
    borderRadius: 24,
    padding: 16,
    gap: 8,
    shadowColor: '#1E1432',
    shadowOpacity: 0.07,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 5 },
  },
  eyebrow: { fontSize: 11, fontWeight: '800', letterSpacing: 0.6, color: MUTE },
  title: { fontSize: 20, fontWeight: '900', color: INK, marginTop: -2 },
  big: { fontSize: 34, fontWeight: '900', color: INK },
  unit: { fontSize: 14, fontWeight: '700', color: MUTE },
  delta: { borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4 },
  deltaText: { fontSize: 12, fontWeight: '800' },
  seg: { flexDirection: 'row', backgroundColor: '#F3F1F8', borderRadius: 12, padding: 3 },
  segItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 9,
  },
  segOn: { backgroundColor: '#fff' },
  segText: { fontSize: 12, fontWeight: '800', color: MUTE },
  chart: {
    backgroundColor: '#F7F5FC',
    borderRadius: 16,
    paddingTop: 16,
    marginTop: 4,
    justifyContent: 'flex-end',
  },
  tip: {
    position: 'absolute',
    width: 92,
    alignItems: 'center',
    backgroundColor: '#fff',
    borderRadius: 10,
    paddingVertical: 5,
    shadowColor: '#1E1432',
    shadowOpacity: 0.12,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
  tipValue: { fontSize: 13, fontWeight: '900', color: INK },
  tipDate: { fontSize: 10, color: MUTE },
  muted: { fontSize: 12, color: MUTE },
  ringValue: { fontSize: 15, fontWeight: '900', color: INK },
  head: { fontSize: 20, fontWeight: '900', color: INK },
  link: { fontSize: 14, fontWeight: '800', color: '#8A63D2' },
  noMood: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: '#DDD8E8',
  },
  sync: {
    minWidth: 40,
    height: 40,
    borderRadius: 20,
    paddingHorizontal: 10,
    backgroundColor: INK,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
