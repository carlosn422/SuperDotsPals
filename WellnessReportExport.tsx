import { useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  StyleSheet,
  Modal,
  ScrollView,
} from 'react-native';
import SwipeSheet from './SwipeSheet';
import Ionicons from '@expo/vector-icons/Ionicons';
import { SvgXml } from 'react-native-svg';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { supabase } from './supabase';
import { IconTile } from './IconTile';
import { MOOD_TINTS, type CircleMood } from './LittleSignalsData';
import { STRESS_LEVELS, levelFor } from './StressEngine';
import { rowAmount } from './Drinks';
import { t as tr, locale } from './i18n';

const INK = '#25145C',
  VIOLET = '#7139E9',
  MUTED = '#8276A5',
  EMPTY = '#ECEAF2';
type Metric = {
  key: string;
  title: string;
  unit: string;
  icon: string;
  color: string;
  daily: (number | null)[];
  values: (number | null)[];
  avg: number | null;
  min: number | null;
  max: number | null;
  trend: number | null;
  digits: number;
  note?: string;
  tint?: (v: number) => string;
};
type Bucket = { label: string; start: Date };
type Report = {
  name: string;
  days: number;
  from: Date;
  to: Date;
  created: Date;
  group: 'day' | 'week' | 'month';
  buckets: Bucket[];
  metrics: Metric[];
  moods: { mood: string; count: number; color: string }[];
  habits: { title: string; icon: string; color: string; value: string }[];
};
type Range = { from: Date; to: Date };

function esc(x: unknown) {
  return String(x ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
const DAY = 864e5;
const startOf = (d: Date) => {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
};
const addDays = (d: Date, n: number) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};
const dayKey = (d: Date) => d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
const shortDate = (d: Date) => d.toLocaleDateString(locale(), { month: 'short', day: 'numeric' });
const longDate = (d: Date) =>
  d.toLocaleDateString(locale(), { month: 'short', day: 'numeric', year: 'numeric' });
const rangeText = (r: Range) =>
  r.from.getFullYear() === r.to.getFullYear()
    ? shortDate(r.from) + ' – ' + longDate(r.to)
    : longDate(r.from) + ' – ' + longDate(r.to);
const fmt = (v: number | null, digits = 0) =>
  v === null
    ? '—'
    : v.toLocaleString(locale(), { maximumFractionDigits: digits, minimumFractionDigits: digits });
const stressColor = (v: number) => STRESS_LEVELS[levelFor(v)].color;
const mean = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);
const nums = (v: (number | null)[]) => v.filter((x): x is number => x !== null);
export const PRESETS = [
  { key: 'week', label: 'Week', days: 7 },
  { key: 'month', label: 'Month', days: 30 },
  { key: 'year', label: 'Year', days: 365 },
] as const;
const presetRange = (days: number): Range => {
  const to = startOf(new Date());
  return { from: addDays(to, -(days - 1)), to };
};

async function fetchAll<T>(
  page: (a: number, b: number) => PromiseLike<{ data: T[] | null; error: any }>
) {
  const out: T[] = [];
  for (let i = 0; i < 20000; i += 1000) {
    const { data, error } = await page(i, i + 999);
    if (error) throw error;
    out.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

async function loadReport(range: Range): Promise<Report> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw Error(tr('wellnessReportExport.signInToCreate'));
  const from = startOf(range.from),
    end = addDays(startOf(range.to), 1);
  const lo = from.toISOString(),
    hi = end.toISOString();
  const [readings, moods, habits, profile] = await Promise.all([
    fetchAll<{ metric: string; value: number; recorded_at: string }>((a, b) =>
      supabase
        .from('wellness_readings')
        .select('metric,value,recorded_at')
        .eq('user_id', user.id)
        .in('source', ['healthkit', 'computed'])
        .in('metric', [
          'stress_score',
          'hrv',
          'resting_heart_rate',
          'sleep_minutes',
          'steps',
          'exercise_minutes',
        ])
        .gte('recorded_at', lo)
        .lt('recorded_at', hi)
        .order('recorded_at', { ascending: false })
        .range(a, b)
    ),
    fetchAll<{ mood: string }>((a, b) =>
      supabase
        .from('wellness_journal')
        .select('mood')
        .eq('user_id', user.id)
        .not('mood', 'is', null)
        .gte('occurred_at', lo)
        .lt('occurred_at', hi)
        .range(a, b)
    ),
    fetchAll<{ habit: string; amount: number; unit: string | null; recorded_at: string }>((a, b) =>
      supabase
        .from('habit_entries')
        .select('habit,amount,unit,recorded_at')
        .eq('user_id', user.id)
        .gte('recorded_at', lo)
        .lt('recorded_at', hi)
        .order('recorded_at', { ascending: false })
        .range(a, b)
    ),
    supabase.from('profiles').select('display_name').eq('id', user.id).maybeSingle(),
  ]);
  const days = Math.round((end.getTime() - from.getTime()) / DAY);
  const dates = Array.from({ length: days }, (_, i) => addDays(from, i));
  const index = new Map(dates.map((d, i) => [dayKey(d), i]));
  const group: Report['group'] = days <= 62 ? 'day' : days <= 190 ? 'week' : 'month';
  const bucketOf = dates.map((d) =>
    group === 'day'
      ? dayKey(d)
      : group === 'week'
        ? dayKey(addDays(d, -d.getDay()))
        : d.getFullYear() + '-' + d.getMonth()
  );
  const buckets: Bucket[] = [];
  const bIndex = new Map<string, number>();
  dates.forEach((d, i) => {
    if (bIndex.has(bucketOf[i])) return;
    bIndex.set(bucketOf[i], buckets.length);
    buckets.push({
      start: d,
      label:
        group === 'day'
          ? shortDate(d)
          : group === 'week'
            ? tr('wellnessReportExport.weekOf', { date: shortDate(d) })
            : d.toLocaleDateString(locale(), { month: 'short', year: 'numeric' }),
    });
  });
  const perDay = (metric: string, how: 'avg' | 'max', scale = 1) => {
    const sums = dates.map(() => [0, 0]),
      maxes: (number | null)[] = dates.map(() => null);
    for (const r of readings) {
      if (r.metric !== metric) continue;
      const i = index.get(dayKey(new Date(r.recorded_at)));
      const v = Number(r.value);
      if (i === undefined || !Number.isFinite(v)) continue;
      sums[i][0] += v;
      sums[i][1]++;
      maxes[i] = Math.max(maxes[i] ?? -Infinity, v);
    }
    return dates.map((_, i) =>
      how === 'max'
        ? maxes[i] === null
          ? null
          : maxes[i]! * scale
        : sums[i][1]
          ? (sums[i][0] / sums[i][1]) * scale
          : null
    );
  };
  const metric = (m: Omit<Metric, 'avg' | 'min' | 'max' | 'values' | 'trend'>): Metric => {
    const v = nums(m.daily),
      half = Math.floor(m.daily.length / 2),
      first = nums(m.daily.slice(0, half)),
      last = nums(m.daily.slice(half));
    const groups = buckets.map(() => [] as number[]);
    m.daily.forEach((x, i) => {
      if (x !== null) groups[bIndex.get(bucketOf[i])!].push(x);
    });
    return {
      ...m,
      values: groups.map(mean),
      avg: mean(v),
      min: v.length ? Math.min(...v) : null,
      max: v.length ? Math.max(...v) : null,
      trend: first.length > 1 && last.length > 1 ? mean(last)! - mean(first)! : null,
    };
  };
  const metrics = [
    metric({
      key: 'stress',
      title: tr('wellnessReportExport.stress'),
      unit: '/100',
      icon: 'speedometer',
      color: '#F2A56F',
      daily: perDay('stress_score', 'avg'),
      digits: 0,
      tint: stressColor,
    }),
    metric({
      key: 'hrv',
      title: tr('wellnessReportExport.hrv'),
      unit: 'ms',
      icon: 'pulse',
      color: '#8A6FE8',
      daily: perDay('hrv', 'avg'),
      digits: 0,
    }),
    metric({
      key: 'rhr',
      title: tr('wellnessReportExport.restingHeart'),
      unit: 'bpm',
      icon: 'heart',
      color: '#EE6F86',
      daily: perDay('resting_heart_rate', 'avg'),
      digits: 0,
    }),
    metric({
      key: 'sleep',
      title: tr('wellnessReportExport.sleep'),
      unit: 'h',
      icon: 'moon',
      color: '#5B8DEF',
      daily: perDay('sleep_minutes', 'max', 1 / 60),
      digits: 1,
    }),
    metric({
      key: 'steps',
      title: tr('wellnessReportExport.steps'),
      unit: 'a day',
      icon: 'footsteps',
      color: '#34B37E',
      daily: perDay('steps', 'max'),
      digits: 0,
    }),
    metric({
      key: 'exercise',
      title: tr('wellnessReportExport.exercise'),
      unit: 'min',
      icon: 'fitness',
      color: '#E0A23B',
      daily: perDay('exercise_minutes', 'max'),
      digits: 0,
    }),
  ];
  if (metrics[0].avg !== null)
    metrics[0].note = tr('wellnessReportExport.stressLevelOnAverage', {
      level: STRESS_LEVELS[levelFor(metrics[0].avg)].label,
    });
  const counts = new Map<string, number>();
  for (const r of moods) {
    const m = String(r.mood);
    const k = m.charAt(0).toUpperCase() + m.slice(1).toLowerCase();
    counts.set(k, (counts.get(k) || 0) + 1);
  }
  const moodList = [...counts]
    .sort((a, b) => b[1] - a[1])
    .map(([mood, count]) => ({
      mood,
      count,
      color: MOOD_TINTS[mood as CircleMood]?.color || '#A9A4BA',
    }));
  const drinkTotals = (habit: string) => {
    const seen = new Set<string>();
    let sum = 0;
    for (const r of habits) {
      if (r.habit !== habit) continue;
      const k = dayKey(new Date(r.recorded_at));
      if (seen.has(k)) continue;
      seen.add(k);
      sum += rowAmount(r);
    }
    return seen.size ? sum / seen.size : null;
  };
  const breathe = habits
    .filter((r) => r.habit === 'mindfulness')
    .reduce((a, r) => a + Number(r.amount || 0), 0);
  const water = drinkTotals('water'),
    caffeine = drinkTotals('caffeine');
  return {
    name: profile.data?.display_name || '',
    days,
    from,
    to: startOf(range.to),
    created: new Date(),
    group,
    buckets,
    metrics,
    moods: moodList,
    habits: [
      {
        title: tr('wellnessReportExport.water'),
        icon: 'water',
        color: '#3F8FD8',
        value: water === null ? '—' : tr('wellnessReportExport.ozPerDay', { count: fmt(water) }),
      },
      {
        title: tr('wellnessReportExport.caffeine'),
        icon: 'cafe',
        color: '#A8743F',
        value:
          caffeine === null ? '—' : tr('wellnessReportExport.mgPerDay', { count: fmt(caffeine) }),
      },
      {
        title: tr('wellnessReportExport.breathing'),
        icon: 'leaf',
        color: '#2E9A6B',
        value: breathe ? tr('wellnessReportExport.minTotal', { count: fmt(breathe) }) : '—',
      },
    ],
  };
}

function barsSvg(m: Metric, w = 300, h = 64) {
  const n = m.values.length,
    gap = n > 40 ? 1 : n > 14 ? 2 : 4,
    bw = (w - gap * (n - 1)) / n,
    max = m.max || 1;
  const lo = m.key === 'hrv' || m.key === 'rhr' ? Math.max(0, (m.min || 0) * 0.8) : 0,
    span = Math.max(1, max - lo);
  const rects = m.values
    .map((v, i) => {
      const x = (i * (bw + gap)).toFixed(1),
        r = Math.min(bw / 2, 4).toFixed(1);
      if (v === null)
        return `<rect x="${x}" y="${h - 3}" width="${bw.toFixed(1)}" height="3" rx="1.5" fill="${EMPTY}"/>`;
      const bh = Math.max(4, ((v - lo) / span) * (h - 2));
      return `<rect x="${x}" y="${(h - bh).toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx="${r}" fill="${m.tint ? m.tint(v) : m.color}"/>`;
    })
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="${h}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">${rects}</svg>`;
}
const daysWith = (m: Metric) => nums(m.daily).length;
const unitLabel = (m: Metric) =>
  m.unit === '/100'
    ? tr('wellnessReportExport.score0To100')
    : m.unit === 'a day'
      ? tr('wellnessReportExport.stepsPerDay')
      : m.unit === 'h'
        ? tr('wellnessReportExport.hoursPerNight')
        : m.unit === 'min'
          ? tr('wellnessReportExport.minPerDay')
          : m.unit;
const trendText = (m: Metric) =>
  m.trend === null
    ? '—'
    : Math.abs(m.trend) < 0.5 * 10 ** -m.digits
      ? tr('wellnessReportExport.noChange')
      : (m.trend > 0 ? '+' : m.trend < 0 ? '−' : '') +
        fmt(Math.abs(m.trend), m.digits) +
        (m.unit === '/100' || m.unit === 'a day' ? '' : ' ' + m.unit);
const GROUP = {
  day: tr('wellnessReportExport.dailyValues'),
  week: tr('wellnessReportExport.weeklyAverages'),
  month: tr('wellnessReportExport.monthlyAverages'),
} as const;

function reportHtml(r: Report) {
  const tile = (
    m: Metric
  ) => `<div class="tile"><div class="th"><span class="dot" style="background:${m.color}"></span>${esc(m.title)} <span class="u">${esc(unitLabel(m))}</span></div>
  <div class="big" style="color:${m.color}">${fmt(m.avg, m.digits)} <small>${tr('wellnessReportExport.avg')}</small></div>
  <div class="chart">${barsSvg(m)}</div><div class="axis"><span>${esc(r.buckets[0]?.label.replace(tr('wellnessReportExport.weekOfPrefix'), ''))}</span><span>${esc(r.buckets[r.buckets.length - 1]?.label.replace(tr('wellnessReportExport.weekOfPrefix'), ''))}</span></div>
  ${
    m.tint
      ? `<div class="legend" style="font-size:9px;margin-top:4px">${Object.values(STRESS_LEVELS)
          .map(
            (l) =>
              `<span><span class="dot" style="background:${l.color}"></span> ${esc(l.label)}</span>`
          )
          .join('')}</div>`
      : ''
  }</div>`;
  const total = r.moods.reduce((a, b) => a + b.count, 0);
  const summary = r.metrics
    .map(
      (m) =>
        `<tr><td><span class="dot" style="background:${m.color}"></span> <b>${esc(m.title)}</b> <span class="u">${esc(unitLabel(m))}</span></td><td><b>${fmt(m.avg, m.digits)}</b></td><td>${fmt(m.min, m.digits)}</td><td>${fmt(m.max, m.digits)}</td><td>${esc(trendText(m))}</td><td>${daysWith(m)} / ${r.days}</td></tr>`
    )
    .join('');
  const rows = r.buckets
    .map(
      (b, i) =>
        '<tr><td>' +
        esc(b.label) +
        '</td>' +
        r.metrics
          .map((m) => '<td>' + (m.values[i] === null ? '' : fmt(m.values[i], m.digits)) + '</td>')
          .join('') +
        '</tr>'
    )
    .reverse()
    .join('');
  return `<!doctype html><html><head><meta charset="utf-8"/><style>
 body{font-family:-apple-system,"Helvetica Neue",sans-serif;color:${INK};margin:0;padding:28px}
 .hero{background:linear-gradient(135deg,#EFE7FF,#E4F6EA);border-radius:22px;padding:20px 24px;display:flex;justify-content:space-between;gap:16px}
 h1{margin:0;font-size:26px;color:${VIOLET}} .sub{color:${MUTED};font-size:11px;margin-top:4px;line-height:1.5}.who{font-size:15px;font-weight:800;margin-top:6px}
 h2{font-size:15px;margin:22px 0 10px}.u{font-size:10px;color:${MUTED};font-weight:600}
 .grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}
 .tile{border:1px solid #EEEAF6;border-radius:18px;padding:14px;break-inside:avoid}
 .th{font-size:12px;font-weight:700;color:${INK};display:flex;align-items:center;gap:6px}.dot{width:9px;height:9px;border-radius:5px;display:inline-block}
 .big{font-size:24px;font-weight:800;margin-top:4px}.big small{font-size:11px;color:${MUTED};font-weight:700}
 .chart{margin-top:8px}.axis{display:flex;justify-content:space-between;font-size:9px;color:${MUTED}}
 .bar{display:flex;height:16px;border-radius:8px;overflow:hidden}.legend{display:flex;flex-wrap:wrap;gap:12px;margin-top:8px;font-size:11px}
 .hab{display:flex;gap:12px}.hab div{flex:1;border:1px solid #EEEAF6;border-radius:14px;padding:10px;font-size:11px;color:${MUTED}}.hab b{display:block;font-size:14px;color:${INK}}
 table{border-collapse:collapse;width:100%;font-size:10px}th,td{padding:6px;border-bottom:1px solid #EEEAF6;text-align:left}th{background:#F5F1FD;font-size:9.5px}
 .sumt td{font-size:11px;padding:8px 6px}.cap{font-size:9.5px;color:${MUTED};margin-top:6px}
 .note{background:#F7F6FB;border-radius:12px;padding:12px;font-size:10px;line-height:1.5;color:${MUTED};margin-top:20px}
 .page{page-break-before:always}
 </style></head><body>
 <div class="hero"><div><h1>${tr('wellnessReportExport.title')}</h1>${r.name ? `<div class="who">${esc(r.name)}</div>` : ''}</div>
  <div class="sub" style="text-align:right"><b>${tr('wellnessReportExport.period')}</b> ${esc(rangeText(r))} (${r.days === 1 ? tr('wellnessReportExport.dayCountOne', { count: 1 }) : tr('wellnessReportExport.dayCountOther', { count: r.days })})<br/><b>${tr('wellnessReportExport.created')}</b> ${esc(longDate(r.created))}<br/><b>${tr('wellnessReportExport.sources')}</b> ${tr('wellnessReportExport.sourcesValue')}</div></div>
 <h2>${tr('wellnessReportExport.summary')}</h2>
 <table class="sumt"><thead><tr><th>${tr('wellnessReportExport.measure')}</th><th>${tr('wellnessReportExport.average')}</th><th>${tr('wellnessReportExport.low')}</th><th>${tr('wellnessReportExport.high')}</th><th>${tr('wellnessReportExport.change')}</th><th>${tr('wellnessReportExport.daysWithData')}</th></tr></thead><tbody>${summary}</tbody></table>
 <div class="cap">${tr('wellnessReportExport.tableCaption')}</div>
 <h2>${esc(tr('wellnessReportExport.trendsGroup', { group: GROUP[r.group].toLowerCase() }))}</h2><div class="grid">${r.metrics.map(tile).join('')}</div>
 <h2>Moods (${total} ${total === 1 ? 'check-in' : 'check-ins'})</h2>
 ${total ? `<div class="bar">${r.moods.map((m) => `<div style="width:${(m.count / total) * 100}%;background:${m.color}"></div>`).join('')}</div><div class="legend">${r.moods.map((m) => `<span><span class="dot" style="background:${m.color}"></span> ${esc(m.mood)} ${m.count}</span>`).join('')}</div>` : '<div class="cap">' + tr('wellnessReportExport.noCheckIns') + '</div>'}
 <h2>${tr('wellnessReportExport.habits')}</h2><div class="hab">${r.habits.map((h) => `<div>${esc(h.title)}<b>${esc(h.value)}</b></div>`).join('')}</div>
 <div class="note">${tr('wellnessReportExport.pdfDisclaimer')}</div>
 <div class="page"><h2>${GROUP[r.group]}</h2><table><thead><tr><th>${r.group === 'day' ? tr('wellnessReportExport.date') : r.group === 'week' ? tr('wellnessReportExport.presetWeek') : tr('wellnessReportExport.presetMonth')}</th>${r.metrics.map((m) => '<th>' + esc(m.title) + '<br/><span class="u">' + esc(unitLabel(m)) + '</span></th>').join('')}</tr></thead><tbody>${rows}</tbody></table></div>
 </body></html>`;
}

function RangeCalendar({ value, onChange }: { value: Range; onChange: (r: Range) => void }) {
  const today = startOf(new Date());
  const [month, setMonth] = useState(
    () => new Date(value.to.getFullYear(), value.to.getMonth(), 1)
  );
  const [picking, setPicking] = useState(false);
  const first = month.getDay(),
    count = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells = [
    ...Array(first).fill(null),
    ...Array.from(
      { length: count },
      (_, i) => new Date(month.getFullYear(), month.getMonth(), i + 1)
    ),
  ];
  const canNext = new Date(month.getFullYear(), month.getMonth() + 1, 1) <= today;
  function tap(d: Date) {
    if (!picking) {
      onChange({ from: d, to: d });
      setPicking(true);
      return;
    }
    if (d < value.from) {
      onChange({ from: d, to: value.to });
      return;
    }
    const from = d.getTime() - value.from.getTime() > 365 * DAY ? addDays(d, -365) : value.from;
    onChange({ from, to: d });
    setPicking(false);
  }
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <TouchableOpacity
          accessibilityLabel={tr('wellnessReportExport.prevMonth')}
          onPress={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}
          style={s.navBtn}
        >
          <Ionicons name="chevron-back" size={20} color={INK} />
        </TouchableOpacity>
        <Text style={{ flex: 1, textAlign: 'center', fontSize: 16, fontWeight: '900', color: INK }}>
          {month.toLocaleDateString(locale(), { month: 'long', year: 'numeric' })}
        </Text>
        <TouchableOpacity
          accessibilityLabel={tr('wellnessReportExport.nextMonth')}
          disabled={!canNext}
          onPress={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}
          style={[s.navBtn, { opacity: canNext ? 1 : 0.3 }]}
        >
          <Ionicons name="chevron-forward" size={20} color={INK} />
        </TouchableOpacity>
      </View>
      <View style={{ flexDirection: 'row' }}>
        {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
          <Text
            key={i}
            style={{
              width: '14.28%',
              textAlign: 'center',
              fontSize: 12,
              fontWeight: '800',
              color: MUTED,
            }}
          >
            {d}
          </Text>
        ))}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {cells.map((d, i) => {
          if (!d) return <View key={i} style={{ width: '14.28%', height: 42 }} />;
          const t = d.getTime(),
            end = t === value.from.getTime() || t === value.to.getTime(),
            inside = t >= value.from.getTime() && t <= value.to.getTime(),
            future = d > today;
          return (
            <TouchableOpacity
              key={i}
              disabled={future}
              onPress={() => tap(d)}
              accessibilityLabel={longDate(d)}
              style={{
                width: '14.28%',
                height: 42,
                justifyContent: 'center',
                alignItems: 'center',
                backgroundColor: inside && !end ? '#F1EAFC' : 'transparent',
              }}
            >
              <View
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 18,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: end ? VIOLET : 'transparent',
                }}
              >
                <Text
                  style={{
                    fontSize: 15,
                    fontWeight: end ? '900' : '700',
                    color: end ? '#fff' : future ? '#CFCBDB' : INK,
                  }}
                >
                  {d.getDate()}
                </Text>
              </View>
            </TouchableOpacity>
          );
        })}
      </View>
      <Text style={[s.sub, { textAlign: 'center' }]}>
        {picking
          ? tr('wellnessReportExport.tapLastDay')
          : tr('wellnessReportExport.tapFirstLastDay')}
      </Text>
    </View>
  );
}

export default function WellnessReportExport() {
  const [preset, setPreset] = useState<'week' | 'month' | 'year' | 'custom'>('month'),
    [custom, setCustom] = useState<Range>(() => presetRange(30));
  const [draft, setDraft] = useState<Range | null>(null),
    [busy, setBusy] = useState(false),
    [report, setReport] = useState<Report | null>(null),
    [sharing, setSharing] = useState(false);
  const range =
    preset === 'custom' ? custom : presetRange(PRESETS.find((p) => p.key === preset)!.days);
  async function preview() {
    setBusy(true);
    try {
      setReport(await loadReport(range));
    } catch (e: any) {
      Alert.alert(
        tr('wellnessReportExport.reportUnavailable'),
        e?.message || tr('wellnessReportExport.pleaseTryAgain')
      );
    } finally {
      setBusy(false);
    }
  }
  async function share() {
    if (!report) return;
    setSharing(true);
    try {
      if (!(await Sharing.isAvailableAsync()))
        throw Error(tr('wellnessReportExport.sharingNotAvailable'));
      const file = await Print.printToFileAsync({ html: reportHtml(report) });
      await Sharing.shareAsync(file.uri, {
        mimeType: 'application/pdf',
        UTI: 'com.adobe.pdf',
        dialogTitle: tr('wellnessReportExport.shareDialogTitle'),
      });
    } catch (e: any) {
      Alert.alert(
        tr('wellnessReportExport.reportUnavailable'),
        e?.message || tr('wellnessReportExport.pleaseTryAgain')
      );
    } finally {
      setSharing(false);
    }
  }
  const total = report ? report.moods.reduce((a, b) => a + b.count, 0) : 0;
  const chip = (key: typeof preset, label: string, onPress: () => void, icon?: string) => (
    <TouchableOpacity
      key={key}
      disabled={busy}
      onPress={onPress}
      accessibilityState={{ selected: preset === key }}
      style={[s.chip, { backgroundColor: preset === key ? VIOLET : '#F1EAFC' }]}
    >
      {icon ? (
        <Ionicons name={icon as any} size={15} color={preset === key ? '#fff' : VIOLET} />
      ) : null}
      <Text style={{ color: preset === key ? '#fff' : INK, fontWeight: '800', fontSize: 14 }}>
        {label}
      </Text>
    </TouchableOpacity>
  );
  return (
    <View style={s.panel}>
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        <IconTile icon="document-text" color={VIOLET} size={40} />
        <View style={{ flex: 1 }}>
          <Text style={s.title}>{tr('wellnessReportExport.title')}</Text>
          <Text style={s.sub}>{tr('wellnessReportExport.subtitle')}</Text>
        </View>
      </View>
      <View style={s.row}>
        {PRESETS.map((p) =>
          chip(
            p.key,
            p.key === 'week'
              ? tr('wellnessReportExport.presetWeek')
              : p.key === 'month'
                ? tr('wellnessReportExport.presetMonth')
                : tr('wellnessReportExport.presetYear'),
            () => setPreset(p.key)
          )
        )}
        {chip('custom', tr('wellnessReportExport.dates'), () => setDraft(custom), 'calendar')}
      </View>
      <TouchableOpacity
        accessibilityLabel={tr('wellnessReportExport.reportDatesRange', {
          range: rangeText(range),
        })}
        onPress={() => setDraft(range)}
        style={s.rangeRow}
      >
        <Ionicons name="calendar-outline" size={17} color={VIOLET} />
        <Text style={{ flex: 1, fontSize: 14, fontWeight: '800', color: INK }}>
          {rangeText(range)}
        </Text>
        <Text style={s.sub}>
          {Math.round((range.to.getTime() - range.from.getTime()) / DAY) + 1 === 1
            ? tr('wellnessReportExport.dayCountOne', { count: 1 })
            : tr('wellnessReportExport.dayCountOther', {
                count: Math.round((range.to.getTime() - range.from.getTime()) / DAY) + 1,
              })}
        </Text>
      </TouchableOpacity>
      <TouchableOpacity
        accessibilityRole="button"
        disabled={busy}
        onPress={() => void preview()}
        style={s.button}
      >
        {busy ? <ActivityIndicator color="#fff" /> : <Ionicons name="eye" size={19} color="#fff" />}
        <Text style={{ color: '#fff', fontWeight: '900' }}>
          {busy ? tr('wellnessReportExport.preparing') : tr('wellnessReportExport.previewReport')}
        </Text>
      </TouchableOpacity>
      <Modal
        visible={!!draft}
        transparent
        animationType="slide"
        onRequestClose={() => setDraft(null)}
      >
        <View style={s.backdrop}>
          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            onPress={() => setDraft(null)}
            accessibilityLabel={tr('wellnessReportExport.close')}
          />
          <SwipeSheet onClose={() => setDraft(null)} style={{ maxHeight: '92%' }}>
            {draft ? (
              <View style={[s.sheet, { gap: 14 }]}>
                <View style={s.grabber} />
                <Text style={{ fontSize: 20, fontWeight: '900', color: INK, textAlign: 'center' }}>
                  {tr('wellnessReportExport.chooseDates')}
                </Text>
                <RangeCalendar value={draft} onChange={setDraft} />
                <TouchableOpacity
                  accessibilityRole="button"
                  onPress={() => {
                    setCustom(draft);
                    setPreset('custom');
                    setDraft(null);
                  }}
                  style={s.button}
                >
                  <Text style={{ color: '#fff', fontWeight: '900' }}>Use {rangeText(draft)}</Text>
                </TouchableOpacity>
              </View>
            ) : null}
          </SwipeSheet>
        </View>
      </Modal>
      <Modal
        visible={!!report}
        transparent
        animationType="slide"
        onRequestClose={() => setReport(null)}
      >
        <View style={s.backdrop}>
          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            onPress={() => setReport(null)}
            accessibilityLabel={tr('wellnessReportExport.close')}
          />
          <SwipeSheet onClose={() => setReport(null)} style={{ maxHeight: '92%' }}>
            {report ? (
              <View style={s.sheet}>
                <View style={[s.grabber, { marginBottom: 10 }]} />
                <ScrollView
                  showsVerticalScrollIndicator={false}
                  contentContainerStyle={{ gap: 12, paddingBottom: 12 }}
                >
                  <View style={s.hero}>
                    <Text style={{ fontSize: 24, fontWeight: '900', color: VIOLET }}>
                      {tr('wellnessReportExport.title')}
                    </Text>
                    {report.name ? (
                      <Text style={{ fontSize: 15, fontWeight: '800', color: INK }}>
                        {report.name}
                      </Text>
                    ) : null}
                    <Text style={s.sub}>
                      {rangeText(report)} ·{' '}
                      {report.days === 1
                        ? tr('wellnessReportExport.dayCountOne', { count: 1 })
                        : tr('wellnessReportExport.dayCountOther', { count: report.days })}{' '}
                      · {GROUP[report.group]}
                    </Text>
                  </View>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                    {report.metrics.map((m) => (
                      <View key={m.key} style={s.tile}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                          <IconTile icon={m.icon} color={m.color} size={28} />
                          <Text style={{ fontSize: 13, fontWeight: '800', color: MUTED }}>
                            {m.title}
                          </Text>
                        </View>
                        <Text
                          style={{
                            fontSize: 24,
                            fontWeight: '900',
                            color: m.avg === null ? MUTED : m.color,
                          }}
                        >
                          {fmt(m.avg, m.digits)}
                          <Text style={{ fontSize: 12, color: MUTED }}> {m.unit}</Text>
                        </Text>
                        <Text style={{ fontSize: 11, color: MUTED }} numberOfLines={1}>
                          {m.avg === null
                            ? tr('wellnessReportExport.noData')
                            : tr('wellnessReportExport.rangeMinMax', {
                                min: fmt(m.min, m.digits),
                                max: fmt(m.max, m.digits),
                              })}
                        </Text>
                        <SvgXml xml={barsSvg(m, 140, 40)} width="100%" height={40} />
                      </View>
                    ))}
                  </View>
                  <View style={s.card}>
                    <Text style={s.cardTitle}>
                      Moods · {total} {total === 1 ? 'check-in' : 'check-ins'}
                    </Text>
                    {total ? (
                      <>
                        <View
                          style={{
                            flexDirection: 'row',
                            height: 14,
                            borderRadius: 7,
                            overflow: 'hidden',
                          }}
                        >
                          {report.moods.map((m) => (
                            <View
                              key={m.mood}
                              style={{ flex: m.count, backgroundColor: m.color }}
                            />
                          ))}
                        </View>
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
                          {report.moods.map((m) => (
                            <View
                              key={m.mood}
                              style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}
                            >
                              <View
                                style={{
                                  width: 9,
                                  height: 9,
                                  borderRadius: 5,
                                  backgroundColor: m.color,
                                }}
                              />
                              <Text style={{ fontSize: 12, fontWeight: '700', color: INK }}>
                                {m.mood} {m.count}
                              </Text>
                            </View>
                          ))}
                        </View>
                      </>
                    ) : (
                      <Text style={s.sub}>{tr('wellnessReportExport.noCheckIns')}</Text>
                    )}
                  </View>
                  <View style={[s.card, { gap: 10 }]}>
                    <Text style={s.cardTitle}>{tr('wellnessReportExport.habits')}</Text>
                    {report.habits.map((h) => (
                      <View
                        key={h.title}
                        style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}
                      >
                        <IconTile icon={h.icon} color={h.color} size={30} />
                        <Text style={{ flex: 1, fontSize: 14, fontWeight: '800', color: INK }}>
                          {h.title}
                        </Text>
                        <Text style={{ fontSize: 13, fontWeight: '700', color: MUTED }}>
                          {h.value}
                        </Text>
                      </View>
                    ))}
                  </View>
                  <Text style={[s.sub, { textAlign: 'center', paddingHorizontal: 8 }]}>
                    {tr('wellnessReportExport.pdfNotice', {
                      group: GROUP[report.group].toLowerCase(),
                    })}
                  </Text>
                </ScrollView>
                <TouchableOpacity
                  accessibilityRole="button"
                  disabled={sharing}
                  onPress={() => void share()}
                  style={s.button}
                >
                  {sharing ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Ionicons name="share-outline" size={20} color="#fff" />
                  )}
                  <Text style={{ color: '#fff', fontWeight: '900' }}>
                    {tr('wellnessReportExport.share')}
                  </Text>
                </TouchableOpacity>
              </View>
            ) : null}
          </SwipeSheet>
        </View>
      </Modal>
    </View>
  );
}
const s = StyleSheet.create({
  panel: {
    backgroundColor: '#fff',
    borderRadius: 23,
    padding: 17,
    gap: 14,
    shadowColor: '#1E1432',
    shadowOpacity: 0.07,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 5 },
  },
  title: { fontSize: 18, fontWeight: '900', color: INK },
  sub: { fontSize: 12, lineHeight: 18, color: MUTED },
  row: { flexDirection: 'row', gap: 7 },
  chip: {
    flex: 1,
    height: 40,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  button: {
    height: 52,
    borderRadius: 26,
    backgroundColor: VIOLET,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  rangeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    backgroundColor: '#F7F4FD',
    borderRadius: 14,
    paddingHorizontal: 13,
    height: 44,
  },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(29,43,51,0.3)' },
  grabber: {
    width: 38,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#D2DAD6',
    alignSelf: 'center',
  },
  navBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#F1EAFC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheet: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 18,
    paddingBottom: 34,
    maxHeight: '92%',
    flexShrink: 1,
  },
  hero: { backgroundColor: '#F1EAFF', borderRadius: 22, padding: 18, gap: 2 },
  tile: {
    width: '48.5%',
    backgroundColor: '#fff',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#EEEAF6',
    padding: 12,
    gap: 4,
  },
  card: {
    backgroundColor: '#fff',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#EEEAF6',
    padding: 14,
    gap: 10,
  },
  cardTitle: { fontSize: 15, fontWeight: '900', color: INK },
});
