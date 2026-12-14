import { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Alert,
  AppState,
  Animated,
  Easing,
  AccessibilityInfo,
} from 'react-native';
import Svg, { Path, Circle } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from './supabase';
import { t as tr, locale } from './i18n';

// Calm: resonance breathing, about 6 breaths a minute. Sigh: cyclic sighing (two breaths in, long breath out).
// Focus: box breathing. Each rhythm has its own shape: a wave filling a circle, a peak, and a traced square.
type StepKind = 'in' | 'top' | 'hold' | 'out';
type Step = { kind: StepKind; label: string; word: string; hint: string; time: number };
type Rhythm = {
  id: 'calm' | 'sigh' | 'focus';
  name: string;
  sub: string;
  tag?: string;
  color: string;
  edge: string;
  soft: string;
  steps: Step[];
};
const IN = (time: number, hint: string): Step => ({
  kind: 'in',
  label: tr('breathingStudio.stepIn'),
  word: tr('breathingStudio.breatheIn'),
  hint,
  time,
});
const OUT = (time: number, hint: string): Step => ({
  kind: 'out',
  label: tr('breathingStudio.stepOut'),
  word: tr('breathingStudio.breatheOut'),
  hint,
  time,
});
const HOLD = (): Step => ({
  kind: 'hold',
  label: tr('breathingStudio.stepHold'),
  word: tr('breathingStudio.stepHold'),
  hint: tr('breathingStudio.holdHint'),
  time: 4,
});
const RHYTHMS = (): Rhythm[] => [
  {
    id: 'calm',
    name: tr('breathingStudio.nameCalm'),
    sub: tr('breathingStudio.calmSub'),
    color: '#34B37E',
    edge: '#23966A',
    soft: '#E3F6EC',
    steps: [
      IN(5, tr('breathingStudio.throughYourNose')),
      OUT(5, tr('breathingStudio.slowAndEasy')),
    ],
  },
  {
    id: 'sigh',
    name: tr('breathingStudio.nameSigh'),
    sub: tr('breathingStudio.sighSub'),
    tag: tr('breathingStudio.tagRelief'),
    color: '#3D8FE0',
    edge: '#2B6FB8',
    soft: '#E3EFFC',
    steps: [
      IN(2, tr('breathingStudio.deepThroughNose')),
      {
        kind: 'top',
        label: '+',
        word: tr('breathingStudio.oneMoreSip'),
        hint: tr('breathingStudio.secondBreathHint'),
        time: 1,
      },
      OUT(6, tr('breathingStudio.longAndSlow')),
    ],
  },
  {
    id: 'focus',
    name: tr('breathingStudio.nameFocus'),
    sub: tr('breathingStudio.focusSub'),
    color: '#7A55E8',
    edge: '#5A3BC2',
    soft: '#EEE8FD',
    steps: [
      IN(4, tr('breathingStudio.fillUpSlowly')),
      HOLD(),
      OUT(4, tr('breathingStudio.letItAllOut')),
      HOLD(),
    ],
  },
];
const INK = '#2E1F5E',
  TEXT = '#3C3C3C',
  GREY = '#8A8A8A',
  LINE = '#E5E5E5',
  GOLD = '#FFC531',
  GOLD_EDGE = '#E0A100';
const BOX = 220,
  STROKE = 12;
const AnimatedPath = Animated.createAnimatedComponent(Path),
  AnimatedCircle = Animated.createAnimatedComponent(Circle);

// A trace path as points, with where each point sits along it (0 to 1) and where each step's section ends.
type Trace = {
  points: [number, number][];
  at: number[];
  ends: number[];
  d: string;
  length: number;
};
function trace(points: [number, number][], ends: number[]): Trace {
  const cum = [0];
  for (let i = 1; i < points.length; i++)
    cum.push(
      cum[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1])
    );
  const length = cum[cum.length - 1];
  return {
    points,
    at: cum.map((c) => c / length),
    ends,
    length,
    d: 'M' + points.map((p) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join('L'),
  };
}
// Sigh: steep climb (In), one small step to the top (+), long slide down (Out).
const PEAK_PTS: [number, number][] = [
  [14, 176],
  [92, 74],
  [132, 44],
  [206, 176],
];
const PEAK = (() => {
  const t = trace(PEAK_PTS, []);
  const seg = (i: number) => t.at[i];
  return { ...t, ends: [seg(1), seg(2), 1] };
})();
// Focus: a rounded square traced clockwise from the top-left, one side and its corner per step.
const SQUARE = (() => {
  const x0 = STROKE,
    y0 = STROKE,
    s = BOX - 2 * STROKE,
    r = 40,
    pts: [number, number][] = [];
  const arc = (cx: number, cy: number, a0: number) => {
    for (let k = 1; k <= 10; k++) {
      const a = ((a0 + (90 * k) / 10) * Math.PI) / 180;
      pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
  };
  pts.push([x0 + r, y0]);
  pts.push([x0 + s - r, y0]);
  arc(x0 + s - r, y0 + r, -90);
  pts.push([x0 + s, y0 + s - r]);
  arc(x0 + s - r, y0 + s - r, 0);
  pts.push([x0 + r, y0 + s]);
  arc(x0 + r, y0 + s - r, 90);
  pts.push([x0, y0 + r]);
  arc(x0 + r, y0 + r, 180);
  return trace(pts, [0.25, 0.5, 0.75, 1]);
})();

function useReduceMotion() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let live = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((v) => {
      if (live) setOn(v);
    });
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setOn);
    return () => {
      live = false;
      sub.remove();
    };
  }, []);
  return on;
}

function RhythmIcon({ rhythm, size = 38 }: { rhythm: Rhythm; size?: number }) {
  const w = size * 0.58;
  return (
    <View
      style={[
        s.icon,
        { width: size, height: size, backgroundColor: rhythm.color, shadowColor: rhythm.edge },
      ]}
    >
      <Svg width={w} height={w} viewBox="0 0 22 22">
        {rhythm.id === 'calm' ? (
          <Path
            d="M2 11 Q6.5 3 11 11 T20 11"
            fill="none"
            stroke="#fff"
            strokeWidth={3.4}
            strokeLinecap="round"
          />
        ) : rhythm.id === 'sigh' ? (
          <Path
            d="M2 17 L6 9 L9 6 L20 17"
            fill="none"
            stroke="#fff"
            strokeWidth={3.4}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ) : (
          <Path
            d="M7.5 3.5 H14.5 Q18.5 3.5 18.5 7.5 V14.5 Q18.5 18.5 14.5 18.5 H7.5 Q3.5 18.5 3.5 14.5 V7.5 Q3.5 3.5 7.5 3.5 Z"
            fill="none"
            stroke="#fff"
            strokeWidth={3.4}
          />
        )}
      </Svg>
    </View>
  );
}

// Calm: water with a wavy top. fill 0 is low, 1 is nearly full.
function WaveShape({
  rhythm,
  fill,
  size,
  count,
}: {
  rhythm: Rhythm;
  fill: Animated.Value;
  size: number;
  count?: string;
}) {
  const inner = size - 12,
    top = fill.interpolate({ inputRange: [0, 1], outputRange: [inner * 0.72, inner * 0.12] });
  let wave = `M0 14`;
  for (let x = 0; x < inner * 2; x += 40) wave += ' q10 -12 20 0 t20 0';
  wave += ` V${inner + 20} H0 Z`;
  return (
    <View style={{ width: size, height: size + 5 }}>
      <View style={[s.disc, { width: size, height: size, top: 5, backgroundColor: rhythm.edge }]} />
      <View
        style={[s.disc, { width: size, height: size, backgroundColor: rhythm.color, padding: 6 }]}
      >
        <View
          style={{
            flex: 1,
            borderRadius: inner / 2,
            backgroundColor: rhythm.soft,
            overflow: 'hidden',
          }}
        >
          <Animated.View
            style={{
              position: 'absolute',
              left: 0,
              width: inner * 2,
              height: inner + 20,
              transform: [{ translateY: top }],
            }}
          >
            <Svg width={inner * 2} height={inner + 20}>
              <Path d={wave} fill={rhythm.color} />
            </Svg>
          </Animated.View>
        </View>
      </View>
      {count ? (
        <View
          style={[
            s.countDisc,
            { top: size / 2 - 30, left: size / 2 - 30, shadowColor: rhythm.edge },
          ]}
        >
          <Text style={[s.countText, { color: rhythm.edge }]}>{count}</Text>
        </View>
      ) : null}
    </View>
  );
}

// Sigh and Focus: a dot travels along the path; the travelled part fills in.
function TraceShape({
  rhythm,
  shape,
  pos,
  fill,
  count,
}: {
  rhythm: Rhythm;
  shape: Trace;
  pos: Animated.Value;
  fill: Animated.Value;
  count: string;
}) {
  const offset = pos.interpolate({ inputRange: [0, 1], outputRange: [shape.length, 0] });
  const cx = pos.interpolate({ inputRange: shape.at, outputRange: shape.points.map((p) => p[0]) });
  const cy = pos.interpolate({ inputRange: shape.at, outputRange: shape.points.map((p) => p[1]) });
  const cyEdge = pos.interpolate({
    inputRange: shape.at,
    outputRange: shape.points.map((p) => p[1] + 3),
  });
  const square = shape === SQUARE,
    scale = fill.interpolate({ inputRange: [0, 1], outputRange: [0.62, 1] });
  return (
    <View
      style={{
        width: BOX,
        height: square ? BOX : 190,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {square ? (
        <Animated.View
          style={[
            s.inner,
            { backgroundColor: rhythm.color, shadowColor: rhythm.edge, transform: [{ scale }] },
          ]}
        >
          <Text style={s.innerCount}>{count}</Text>
        </Animated.View>
      ) : (
        <Text style={[s.peakCount, { color: rhythm.edge }]}>{count}</Text>
      )}
      <Svg width={BOX} height={square ? BOX : 190} style={StyleSheet.absoluteFill}>
        <Path
          d={shape.d}
          fill="none"
          stroke={LINE}
          strokeWidth={STROKE}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <AnimatedPath
          d={shape.d}
          fill="none"
          stroke={rhythm.color}
          strokeWidth={STROKE}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray={`${shape.length} ${shape.length}`}
          strokeDashoffset={offset}
        />
        <AnimatedCircle cx={cx} cy={cyEdge} r={11} fill={rhythm.edge} />
        <AnimatedCircle cx={cx} cy={cy} r={11} fill="#fff" stroke={rhythm.edge} strokeWidth={1.5} />
        <AnimatedCircle cx={cx} cy={cy} r={4.5} fill={rhythm.color} />
      </Svg>
    </View>
  );
}

export default function BreathingStudio({
  onDone,
}: {
  accent?: string;
  tint?: string;
  onDone?: () => void;
}) {
  const [rhythm, setRhythm] = useState<Rhythm>(RHYTHMS()[0]),
    [duration, setDuration] = useState(5);
  const [elapsed, setElapsed] = useState(0),
    [running, setRunning] = useState(false),
    [intro, setIntro] = useState(0),
    [completed, setCompleted] = useState(false);
  const [saving, setSaving] = useState(false),
    [days, setDays] = useState<number | null>(null);
  const reduceMotion = useReduceMotion();
  // pos: how far along the trace (0 to 1 is one breath). fill: wave level / square size (0 empty, 1 full).
  const pos = useRef(new Animated.Value(0)).current,
    fill = useRef(new Animated.Value(0)).current;
  const total = duration * 60,
    remaining = Math.max(0, total - elapsed);
  const steps = rhythm.steps,
    cycle = steps.reduce((n, x) => n + x.time, 0);
  let t = elapsed % cycle,
    stepIndex = 0;
  for (let i = 0; i < steps.length; i++) {
    if (t < steps[i].time) {
      stepIndex = i;
      break;
    }
    t -= steps[i].time;
  }
  const step = steps[stepIndex],
    lap = Math.floor(elapsed / cycle),
    breaths = Math.floor(total / cycle);
  const shape = rhythm.id === 'sigh' ? PEAK : rhythm.id === 'focus' ? SQUARE : null;
  const started = running || intro > 0 || elapsed > 0;

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setElapsed((v) => v + 1), 1000);
    return () => clearInterval(id);
  }, [running]);
  useEffect(() => {
    if (running && elapsed >= total) {
      setRunning(false);
      setCompleted(true);
      void persist(duration);
    }
  }, [elapsed, running]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st !== 'active') {
        setRunning(false);
        setIntro(0);
      }
    });
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (!intro) return;
    const id = setTimeout(() => {
      if (intro === 1) {
        setIntro(0);
        setRunning(true);
      } else setIntro(intro - 1);
    }, 1000);
    return () => clearTimeout(id);
  }, [intro]);
  // One animation per step, started from where the step is now, so the shape stays in time with the 1 s clock.
  useEffect(() => {
    if (!running) {
      pos.stopAnimation();
      fill.stopAnimation();
      if (elapsed === 0) {
        pos.setValue(0);
        fill.setValue(0);
      }
      return;
    }
    const left = (step.time - t) * 1000;
    const target =
      step.kind === 'in'
        ? rhythm.id === 'sigh'
          ? 0.72
          : 1
        : step.kind === 'top'
          ? 1
          : step.kind === 'out'
            ? 0
            : null;
    if (target !== null) {
      if (reduceMotion) fill.setValue(target);
      else
        Animated.timing(fill, {
          toValue: target,
          duration: left,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }).start();
    }
    if (shape) {
      const from = stepIndex ? shape.ends[stepIndex - 1] : 0,
        end = shape.ends[stepIndex];
      if (reduceMotion) {
        pos.setValue(end);
        return;
      }
      pos.setValue(from + ((end - from) * t) / step.time);
      Animated.timing(pos, {
        toValue: end,
        duration: left,
        easing: Easing.linear,
        useNativeDriver: false,
      }).start();
    }
  }, [running, stepIndex, lap, reduceMotion, rhythm.id]);

  async function persist(minutes: number) {
    setSaving(true);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) throw Error(tr('breathingStudio.signInAgain'));
      const { error } = await supabase
        .from('habit_entries')
        .insert({ user_id: user.id, habit: 'mindfulness', amount: minutes, unit: 'minutes' });
      if (error) throw error;
      const monday = new Date();
      monday.setHours(0, 0, 0, 0);
      monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
      const { data } = await supabase
        .from('habit_entries')
        .select('recorded_at')
        .eq('user_id', user.id)
        .eq('habit', 'mindfulness')
        .gte('recorded_at', monday.toISOString());
      setDays(
        new Set((data || []).map((r) => new Date(r.recorded_at).toLocaleDateString(locale())))
          .size || 1
      );
    } catch (e: any) {
      Alert.alert(
        tr('breathingStudio.sessionNotSaved'),
        e?.message ?? tr('breathingStudio.checkConnection')
      );
    } finally {
      setSaving(false);
    }
  }
  function reset() {
    setRunning(false);
    setIntro(0);
    setElapsed(0);
    setCompleted(false);
    setDays(null);
    pos.stopAnimation();
    fill.stopAnimation();
    pos.setValue(0);
    fill.setValue(0);
  }
  function toggle() {
    if (intro) {
      setIntro(0);
      return;
    }
    if (running) {
      setRunning(false);
      return;
    }
    if (elapsed === 0) {
      setIntro(3);
      return;
    }
    setRunning(true);
  }

  if (completed)
    return (
      <View style={[s.wrap, { alignItems: 'center', paddingVertical: 28 }]}>
        <View style={s.medal}>
          <Ionicons name="star" size={50} color="#fff" />
        </View>
        <Text accessibilityRole="header" style={[s.doneTitle, { color: RHYTHMS()[0].edge }]}>
          {tr('breathingStudio.niceBreaths', { n: breaths })}
        </Text>
        <View style={s.tiles}>
          {[
            [tr('breathingStudio.tileBreaths'), String(breaths), RHYTHMS()[0]],
            [tr('breathingStudio.tileMinutes'), String(duration), RHYTHMS()[1]],
            [
              tr('breathingStudio.tileDays'),
              days === null ? '–' : String(days),
              { color: GOLD, edge: GOLD_EDGE },
            ],
          ].map(([label, value, c]: any) => (
            <View
              key={label}
              accessible
              accessibilityLabel={
                label === tr('breathingStudio.tileDays')
                  ? tr(
                      value === 1 ? 'breathingStudio.dayThisWeek' : 'breathingStudio.daysThisWeek',
                      { count: value }
                    )
                  : value + ' ' + label.toLowerCase()
              }
              style={[s.tile, { backgroundColor: c.color, borderColor: c.color }]}
            >
              <Text style={s.tileLabel}>{label}</Text>
              <View style={s.tileBody}>
                <Text style={[s.tileValue, { color: c.edge }]}>{value}</Text>
              </View>
            </View>
          ))}
        </View>
        <Text style={s.small}>
          {rhythm.name} · {duration} min
          {days !== null
            ? ' · ' +
              tr(days === 1 ? 'breathingStudio.dayThisWeek' : 'breathingStudio.daysThisWeek', {
                count: days,
              })
            : ''}
        </Text>
        <TouchableOpacity
          accessibilityRole="button"
          disabled={saving}
          onPress={() => {
            reset();
            onDone?.();
          }}
          style={[
            s.btn,
            { backgroundColor: RHYTHMS()[0].color, shadowColor: RHYTHMS()[0].edge, marginTop: 12 },
          ]}
        >
          <Text style={s.btnText}>
            {saving ? tr('breathingStudio.savingBtn') : tr('breathingStudio.continueBtn')}
          </Text>
        </TouchableOpacity>
      </View>
    );

  if (started) {
    const count = intro ? String(intro) : step.kind === 'top' ? '+' : String(step.time - t);
    const word = intro
      ? tr('breathingStudio.getReady')
      : running
        ? step.word
        : tr('breathingStudio.paused');
    const hint = intro
      ? tr('breathingStudio.sitComfortably')
      : running
        ? step.hint
        : tr('breathingStudio.tapResumeWhenReady');
    return (
      <View style={s.wrap}>
        <View style={s.topBar}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={tr('breathingStudio.endSession')}
            hitSlop={12}
            onPress={reset}
          >
            <Ionicons name="close" size={26} color="#AFAFAF" />
          </TouchableOpacity>
          <View style={s.track}>
            <View
              style={[
                s.trackFill,
                {
                  width: `${Math.min(100, (elapsed / total) * 100)}%`,
                  backgroundColor: rhythm.color,
                },
              ]}
            />
          </View>
          <Text style={[s.timeLeft, { color: rhythm.color }]}>
            {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')}
          </Text>
        </View>
        <View
          accessible
          accessibilityLabel={tr('breathingStudio.countdownA11y', {
            word,
            count,
            minutes: Math.floor(remaining / 60),
            seconds: remaining % 60,
          })}
          accessibilityLiveRegion="polite"
          style={s.stage}
        >
          {shape ? (
            <TraceShape rhythm={rhythm} shape={shape} pos={pos} fill={fill} count={count} />
          ) : (
            <WaveShape rhythm={rhythm} fill={fill} size={BOX} count={count} />
          )}
        </View>
        <Text style={s.word}>{word}</Text>
        <Text style={[s.small, { marginTop: -8 }]}>{hint}</Text>
        <View style={s.steps}>
          {steps.map((x, i) => {
            const now = running && i === stepIndex,
              past = running && i < stepIndex;
            return (
              <View
                key={i}
                style={[
                  s.step,
                  { flex: x.time },
                  now
                    ? {
                        backgroundColor: rhythm.color,
                        borderColor: rhythm.color,
                        borderBottomColor: rhythm.edge,
                      }
                    : past
                      ? { backgroundColor: rhythm.color + '66', borderColor: 'transparent' }
                      : null,
                ]}
              >
                <Text style={[s.stepText, (now || past) && { color: '#fff' }]}>
                  {x.label}
                  {x.kind === 'top' ? '' : ' ' + x.time}
                </Text>
              </View>
            );
          })}
        </View>
        <Text style={s.small}>
          Breath {Math.min(breaths, lap + 1)} of {breaths}
        </Text>
        <TouchableOpacity
          accessibilityRole="button"
          onPress={toggle}
          style={
            running || intro
              ? [s.ghost, { borderColor: rhythm.color, borderBottomColor: rhythm.edge }]
              : [s.btn, { backgroundColor: rhythm.color, shadowColor: rhythm.edge }]
          }
        >
          <Text style={running || intro ? [s.ghostText, { color: rhythm.edge }] : s.btnText}>
            {running
              ? tr('breathingStudio.pauseBtn')
              : intro
                ? tr('breathingStudio.notYet')
                : tr('breathingStudio.resumeBtn')}
          </Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={s.wrap}>
      <View>
        <Text accessibilityRole="header" style={s.title}>
          {tr('breathingStudio.title')}
        </Text>
        <Text style={s.sub}>{tr('breathingStudio.subtitle')}</Text>
      </View>
      <View accessibilityRole="radiogroup" style={{ gap: 10 }}>
        {RHYTHMS().map((item) => {
          const on = item.id === rhythm.id;
          return (
            <TouchableOpacity
              key={item.id}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              accessibilityLabel={item.name + ', ' + item.sub}
              onPress={() => {
                setRhythm(item);
                reset();
              }}
              style={[s.card, on && { borderColor: item.color, backgroundColor: item.soft }]}
            >
              <RhythmIcon rhythm={item} />
              <View style={{ flex: 1, gap: 1 }}>
                <Text style={[s.cardName, on && { color: item.edge }]}>{item.name}</Text>
                <Text style={s.cardSub} numberOfLines={1}>
                  {item.sub}
                </Text>
              </View>
              {item.tag ? (
                <View style={[s.tag, { backgroundColor: item.color }]}>
                  <Text style={s.tagText}>{item.tag}</Text>
                </View>
              ) : null}
            </TouchableOpacity>
          );
        })}
      </View>
      <View accessibilityRole="radiogroup" style={s.lengths}>
        {[1, 3, 5].map((n) => {
          const on = duration === n;
          return (
            <TouchableOpacity
              key={n}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              accessibilityLabel={tr(
                n === 1 ? 'breathingStudio.durationMinute' : 'breathingStudio.durationMinutes',
                { count: n }
              )}
              onPress={() => setDuration(n)}
              style={[s.length, on && { borderColor: rhythm.color, backgroundColor: rhythm.soft }]}
            >
              <Text style={[s.lengthText, on && { color: rhythm.edge }]}>{n} min</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      <Text style={[s.small, { marginTop: -4 }]}>{tr('breathingStudio.recommendation')}</Text>
      <View
        style={s.preview}
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
      >
        {shape ? (
          <View style={{ transform: [{ scale: 0.55 }], margin: -50 }}>
            <TraceShape rhythm={rhythm} shape={shape} pos={pos} fill={fill} count="" />
          </View>
        ) : (
          <WaveShape rhythm={rhythm} fill={fill} size={120} />
        )}
      </View>
      <TouchableOpacity
        accessibilityRole="button"
        onPress={toggle}
        style={[s.btn, { backgroundColor: rhythm.color, shadowColor: rhythm.edge }]}
      >
        <Text style={s.btnText}>{tr('breathingStudio.startBtn')}</Text>
      </TouchableOpacity>
      <Text style={s.note}>{tr('breathingStudio.disclaimer')}</Text>
    </View>
  );
}
const raised = (h = 5) => ({
  shadowOpacity: 1,
  shadowRadius: 0,
  shadowOffset: { width: 0, height: h },
});
const s = StyleSheet.create({
  wrap: {
    borderRadius: 24,
    padding: 16,
    gap: 12,
    backgroundColor: '#fff',
    borderWidth: 2,
    borderColor: LINE,
  },
  title: { fontSize: 26, lineHeight: 31, color: INK, fontWeight: '900' },
  sub: { fontSize: 14, color: GREY, fontWeight: '700' },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 64,
    borderRadius: 16,
    borderWidth: 2,
    borderBottomWidth: 5,
    borderColor: LINE,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: '#fff',
  },
  icon: { borderRadius: 12, alignItems: 'center', justifyContent: 'center', ...raised(3) },
  cardName: { fontSize: 16, fontWeight: '900', color: TEXT },
  cardSub: { fontSize: 12, color: GREY, fontWeight: '800' },
  tag: { borderRadius: 8, paddingHorizontal: 7, paddingVertical: 4 },
  tagText: { color: '#fff', fontSize: 10, fontWeight: '900' },
  lengths: { flexDirection: 'row', gap: 9 },
  length: {
    flex: 1,
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: LINE,
    backgroundColor: '#fff',
  },
  lengthText: { fontSize: 15, color: '#777', fontWeight: '900' },
  preview: { alignItems: 'center', justifyContent: 'center', height: 140 },
  btn: {
    minHeight: 54,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'stretch',
    ...raised(5),
  },
  btnText: { color: '#fff', fontWeight: '900', fontSize: 17, letterSpacing: 0.8 },
  ghost: {
    minHeight: 54,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'stretch',
    borderWidth: 2,
    borderBottomWidth: 5,
    borderColor: LINE,
    backgroundColor: '#fff',
  },
  ghostText: { color: '#AFAFAF', fontWeight: '900', fontSize: 17, letterSpacing: 0.8 },
  note: { color: GREY, fontSize: 11, textAlign: 'center', fontWeight: '600' },
  small: { fontSize: 13, color: GREY, fontWeight: '800', textAlign: 'center' },
  topBar: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  track: { flex: 1, height: 16, borderRadius: 8, backgroundColor: LINE, overflow: 'hidden' },
  trackFill: { height: '100%', borderRadius: 8 },
  timeLeft: {
    fontSize: 15,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
    minWidth: 40,
    textAlign: 'right',
  },
  stage: { alignItems: 'center', justifyContent: 'center', minHeight: 240, marginTop: 8 },
  disc: { position: 'absolute', left: 0, borderRadius: 999 },
  countDisc: {
    position: 'absolute',
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    ...raised(3),
  },
  countText: { fontSize: 30, fontWeight: '900', fontVariant: ['tabular-nums'] },
  inner: {
    width: 112,
    height: 112,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    ...raised(4),
  },
  innerCount: { color: '#fff', fontSize: 40, fontWeight: '900', fontVariant: ['tabular-nums'] },
  peakCount: {
    position: 'absolute',
    right: 14,
    top: 8,
    fontSize: 42,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  word: { fontSize: 28, lineHeight: 34, fontWeight: '900', color: TEXT, textAlign: 'center' },
  steps: { flexDirection: 'row', gap: 4, alignSelf: 'center', width: 240 },
  step: {
    height: 32,
    borderRadius: 10,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: LINE,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepText: { fontSize: 12, fontWeight: '900', color: '#AFAFAF' },
  medal: {
    width: 104,
    height: 104,
    borderRadius: 52,
    backgroundColor: GOLD,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: GOLD_EDGE,
    ...raised(7),
  },
  doneTitle: { fontSize: 26, fontWeight: '900', marginTop: 8 },
  tiles: { flexDirection: 'row', gap: 8, alignSelf: 'stretch' },
  tile: { flex: 1, borderRadius: 14, borderWidth: 2, overflow: 'hidden' },
  tileLabel: {
    color: '#fff',
    fontSize: 10,
    fontWeight: '900',
    textAlign: 'center',
    paddingVertical: 3,
  },
  tileBody: { backgroundColor: '#fff', borderRadius: 11, paddingVertical: 6, alignItems: 'center' },
  tileValue: { fontSize: 22, fontWeight: '900' },
});
