import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  Alert,
  PanResponder,
  Switch,
  Animated,
  Easing,
  AccessibilityInfo,
} from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import * as Notifications from 'expo-notifications';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  cancelCheckins,
  checkinKey,
  checkinMark,
  checkinOn,
  isLegacyCheckin,
  scheduleCheckins,
} from './Nudges';
import { supabase } from './supabase';
import SuperdotMascot from './SuperdotMascot';
import { openSignInNext } from './AuthScreen';
import { SW } from './StressTheme';
import { Fill } from './DrinkDetail';
import { saveDrinkGoal } from './Drinks';
import { saveHealthGoals } from './HealthDetail';
import { healthKitAvailable, syncNativeHealth } from './HealthDataPanel';
import {
  configureSocialTrack,
  getSocialState,
  socialTrackSupported,
} from './modules/watch-link/socialTrack';
import { formatMins } from './SocialHrvInsights';
import { VoicePalGrid, saveVoicePal, type VoicePalId } from './VoiceFriend';
import { t as tr, locale, moodLabel } from './i18n';
export const DOTS = [
  {
    id: 'bloop',
    name: 'Bloop',
    theme: 'grape',
    color: '#7139E9',
    light: '#EEE5FF',
    face: '●',
    description: 'Curious & cuddly',
  },
  {
    id: 'poppy',
    name: 'Poppy',
    theme: 'coral',
    color: '#E76B8A',
    light: '#FFE7EE',
    face: '✿',
    description: 'Warm & cheerful',
  },
  {
    id: 'mochi',
    name: 'Mochi',
    theme: 'sky',
    color: '#488CD9',
    light: '#E2F1FF',
    face: '✦',
    description: 'Cool & calm',
  },
  {
    id: 'zuzu',
    name: 'Zuzu',
    theme: 'sunny',
    color: '#E3A426',
    light: '#FFF4CE',
    face: '★',
    description: 'Bright & bubbly',
  },
  {
    id: 'nori',
    name: 'Nori',
    theme: 'mint',
    color: '#3BA986',
    light: '#E1F8ED',
    face: '♥',
    description: 'Soft & peaceful',
  },
] as const;

type GoalId = 'stress' | 'sleep' | 'water' | 'social' | 'move' | 'mindful';
const GOALS: { id: GoalId; label: string; pal: string }[] = [
  { id: 'stress', label: 'Feel less stressed', pal: 'calm' },
  { id: 'sleep', label: 'Sleep better', pal: 'tired' },
  { id: 'water', label: 'Drink more water', pal: 'joy' },
  { id: 'social', label: 'Less social media', pal: 'fear' },
  { id: 'move', label: 'Move more', pal: 'joy' },
  { id: 'mindful', label: 'Be more mindful', pal: 'calm' },
];
const MOODS = [
  { mood: 'Joyful', pal: 'joy' },
  { mood: 'Calm', pal: 'calm' },
  { mood: 'Sad', pal: 'sadness' },
  { mood: 'Angry', pal: 'anger' },
  { mood: 'Anxious', pal: 'fear' },
  { mood: 'Tired', pal: 'tired' },
] as const;
// Same keys as earlier onboarding versions so saved answers still load when editing.
export type Targets = {
  water: number;
  sleep: number;
  steps: number;
  mindfulness: number;
  social_now: number;
  social_goal: number;
};
export const DEFAULT_TARGETS: Targets = {
  water: 8,
  sleep: 8,
  steps: 8000,
  mindfulness: 10,
  social_now: 180,
  social_goal: 60,
};
type Step =
  | 'welcome'
  | 'goals'
  | 'water'
  | 'socialNow'
  | 'socialGoal'
  | 'sleep'
  | 'move'
  | 'mindful'
  | 'feeling'
  | 'health'
  | 'voice'
  | 'reminders'
  | 'plan';
// Same daily check-in reminder (storage key, settings columns, text) as More › Reminders, so either place can change it.
export async function setDailyCheckin(uid: string, on: boolean, hour: number) {
  const key = checkinKey(uid);
  if (on) {
    const p = await Notifications.getPermissionsAsync().catch(() => null);
    if (!p?.granted && !(await Notifications.requestPermissionsAsync().catch(() => null))?.granted)
      return;
  }
  const previous = await AsyncStorage.getItem(key).catch(() => null);
  if (on && !(await scheduleCheckins(hour))) return;
  const { error } = await supabase
    .from('user_settings')
    .update({
      daily_reminders_enabled: on,
      daily_reminder_hour: hour,
      daily_reminder_minute: 0,
      onboarding_notifications_preference: on,
    })
    .eq('user_id', uid);
  if (error) {
    if (on && !previous) await cancelCheckins();
    return;
  }
  if (previous && isLegacyCheckin(previous))
    await Notifications.cancelScheduledNotificationAsync(previous).catch(() => {});
  if (on) await AsyncStorage.setItem(key, checkinMark(hour)).catch(() => {});
  else {
    await cancelCheckins();
    await AsyncStorage.removeItem(key).catch(() => {});
  }
}

export function useReduceMotion() {
  const [r, setR] = useState(false);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setR);
    const s = AccessibilityInfo.addEventListener('reduceMotionChanged', setR);
    return () => s.remove();
  }, []);
  return r;
}

// A round dial turned with a finger; ticks once per step. Also adjustable with VoiceOver swipes.
const SWEEP = 300,
  START = -150;
function polar(cx: number, cy: number, r: number, deg: number) {
  const a = ((deg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
}
function arc(cx: number, cy: number, r: number, from: number, to: number) {
  const a = polar(cx, cy, r, from),
    b = polar(cx, cy, r, to);
  return `M${a.x} ${a.y} A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${b.x} ${b.y}`;
}
export function Dial({
  value,
  min,
  max,
  step,
  color,
  label,
  format,
  onChange,
  onDrag,
  children,
}: {
  value: number;
  min: number;
  max: number;
  step: number;
  color: string;
  label: string;
  format: (v: number) => string;
  onChange: (v: number) => void;
  onDrag: (on: boolean) => void;
  children?: React.ReactNode;
}) {
  const size = 270,
    c = size / 2,
    r = 116,
    frac = (value - min) / (max - min);
  const ref = useRef({ value, min, max, step, onChange });
  ref.current = { value, min, max, step, onChange };
  const set = (v: number) => {
    const { min, max, step, value, onChange } = ref.current;
    const n = Math.max(min, Math.min(max, Math.round((v - min) / step) * step + min));
    if (n !== value) {
      onChange(n);
      void Haptics.selectionAsync().catch(() => {});
    }
  };
  const fromTouch = (x: number, y: number) => {
    let deg = (Math.atan2(x - c, -(y - c)) * 180) / Math.PI;
    if (deg < START) deg += 360;
    const f = (deg - START) / SWEEP;
    if (f > 1) return;
    const { min, max, value } = ref.current,
      cur = (value - min) / (max - min);
    if (Math.abs(f - cur) > 0.5) return; // don't jump across the gap at the bottom
    set(min + f * (max - min));
  };
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (e) => {
          onDrag(true);
          fromTouch(e.nativeEvent.locationX, e.nativeEvent.locationY);
        },
        onPanResponderMove: (e) => fromTouch(e.nativeEvent.locationX, e.nativeEvent.locationY),
        onPanResponderRelease: () => onDrag(false),
        onPanResponderTerminate: () => onDrag(false),
      }),
    []
  );
  const knob = polar(c, c, r, START + SWEEP * frac);
  return (
    <View style={{ alignItems: 'center', gap: 6 }}>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{ text: format(value) }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) =>
          set(value + (e.nativeEvent.actionName === 'increment' ? step : -step))
        }
        style={{ width: size, height: size }}
        {...pan.panHandlers}
      >
        <Svg width={size} height={size} pointerEvents="none">
          <Path
            d={arc(c, c, r, START, START + SWEEP)}
            stroke={SW.line}
            strokeWidth={22}
            strokeLinecap="round"
            fill="none"
          />
          {frac > 0.001 ? (
            <Path
              d={arc(c, c, r, START, START + SWEEP * frac)}
              stroke={color}
              strokeWidth={22}
              strokeLinecap="round"
              fill="none"
            />
          ) : null}
          <Circle cx={knob.x} cy={knob.y} r={17} fill="#fff" stroke={color} strokeWidth={5} />
        </Svg>
        <View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}
        >
          {children}
        </View>
      </View>
      <Text style={s.dialValue} accessibilityElementsHidden>
        {format(value)}
      </Text>
      <View style={{ flexDirection: 'row', gap: 14 }}>
        <TouchableOpacity
          accessibilityLabel={tr('ob.less', { label })}
          onPress={() => set(value - step)}
          style={s.stepBtn}
        >
          <Ionicons name="remove" size={22} color={SW.ink} />
        </TouchableOpacity>
        <TouchableOpacity
          accessibilityLabel={tr('ob.more', { label })}
          onPress={() => set(value + step)}
          style={s.stepBtn}
        >
          <Ionicons name="add" size={22} color={SW.ink} />
        </TouchableOpacity>
      </View>
    </View>
  );
}

// Six pals on a track; drag or tap to pick, and the chosen pal plays.
function MoodSlider({
  value,
  onChange,
  onDrag,
}: {
  value: number | null;
  onChange: (i: number) => void;
  onDrag: (on: boolean) => void;
}) {
  const [w, setW] = useState(0);
  const ref = useRef({ w, value, onChange });
  ref.current = { w, value, onChange };
  const pick = (x: number) => {
    const { w, value, onChange } = ref.current;
    if (!w) return;
    const i = Math.max(0, Math.min(MOODS.length - 1, Math.floor(x / (w / MOODS.length))));
    if (i !== value) {
      onChange(i);
      void Haptics.selectionAsync().catch(() => {});
    }
  };
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (e) => {
          onDrag(true);
          pick(e.nativeEvent.locationX);
        },
        onPanResponderMove: (e) => pick(e.nativeEvent.locationX),
        onPanResponderRelease: () => onDrag(false),
        onPanResponderTerminate: () => onDrag(false),
      }),
    []
  );
  const m = value === null ? null : MOODS[value];
  return (
    <View style={{ alignItems: 'center', gap: 14 }}>
      <View style={s.palStage}>
        {m ? (
          <SuperdotMascot key={m.pal} id={m.pal} size={150} />
        ) : (
          <SuperdotMascot id="calm" size={150} animate={false} />
        )}
      </View>
      <Text style={s.dialValue}>{m ? moodLabel(m.mood) : tr('ob.slide')}</Text>
      <View
        onLayout={(e) => setW(e.nativeEvent.layout.width)}
        style={s.moodTrack}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={tr('common.mood')}
        accessibilityValue={{ text: m ? moodLabel(m.mood) : tr('common.none') }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => {
          const n = Math.max(
            0,
            Math.min(
              MOODS.length - 1,
              (value ?? -1) + (e.nativeEvent.actionName === 'increment' ? 1 : -1)
            )
          );
          onChange(n);
        }}
        {...pan.panHandlers}
      >
        {MOODS.map((x, i) => (
          <View
            key={x.mood}
            pointerEvents="none"
            style={[s.moodDot, value === i && { backgroundColor: SW.mint, borderColor: SW.green }]}
          >
            <SuperdotMascot id={x.pal} size={36} animate={false} />
          </View>
        ))}
      </View>
    </View>
  );
}

function GoalCard({
  g,
  on,
  onPress,
}: {
  g: (typeof GOALS)[number];
  on: boolean;
  onPress: () => void;
}) {
  const reduce = useReduceMotion();
  const pop = useRef(new Animated.Value(1)).current;
  const press = () => {
    onPress();
    void Haptics.selectionAsync().catch(() => {});
    if (!reduce)
      Animated.sequence([
        Animated.timing(pop, { toValue: 0.94, duration: 90, useNativeDriver: true }),
        Animated.spring(pop, { toValue: 1, friction: 4, useNativeDriver: true }),
      ]).start();
  };
  return (
    <Animated.View style={{ width: '48%', transform: [{ scale: pop }] }}>
      <TouchableOpacity
        accessibilityRole="checkbox"
        accessibilityState={{ checked: on }}
        accessibilityLabel={tr(`ob.goal.${g.id}`)}
        onPress={press}
        style={[s.goal, on && s.goalOn]}
      >
        <SuperdotMascot key={on ? 'on' : 'off'} id={g.pal} size={64} animate={on} />
        <Text style={s.goalText}>{tr(`ob.goal.${g.id}`)}</Text>
        <Ionicons
          name={on ? 'checkmark-circle' : 'ellipse-outline'}
          size={22}
          color={on ? SW.green : '#C9D3D0'}
          style={{ position: 'absolute', top: 10, right: 10 }}
        />
      </TouchableOpacity>
    </Animated.View>
  );
}

export default function Onboarding({
  done,
  editing = false,
  onCancel,
}: {
  done: () => void;
  editing?: boolean;
  onCancel?: () => void;
}) {
  const [i, setI] = useState(0),
    [goals, setGoals] = useState<GoalId[]>(editing ? [] : ['water', 'social']),
    [t, setT] = useState<Targets>(DEFAULT_TARGETS);
  const [voice, setVoice] = useState<VoicePalId>('maya');
  const [mood, setMood] = useState<number | null>(null),
    [checkinReminder, setCheckinReminder] = useState(false),
    [fromPlan, setFromPlan] = useState(false);
  // What was saved before an edit, so only changed answers are applied and older text answers are kept.
  const [loaded, setLoaded] = useState<{
    goals: GoalId[];
    t: Targets;
    checkin: boolean;
    hour: number;
    legacy: string[];
  } | null>(null);
  const [health, setHealth] = useState<'idle' | 'busy' | 'done'>('idle'),
    [loading, setLoading] = useState(false),
    [fetching, setFetching] = useState(editing),
    [dragging, setDragging] = useState(false);
  const reduce = useReduceMotion();
  const fade = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!editing) return;
    let active = true;
    (async () => {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user) throw new Error(tr('common.notSignedIn'));
        const [{ data: p, error: pe }, { data: settings, error: se }] = await Promise.all([
          supabase
            .from('profiles')
            .select('health_goals,baseline_preferences')
            .eq('id', user.id)
            .single(),
          supabase
            .from('user_settings')
            .select('daily_reminders_enabled,daily_reminder_hour')
            .eq('user_id', user.id)
            .single(),
        ]);
        if (pe || se) throw pe || se;
        if (!active) return;
        const raw = (p?.health_goals || []) as string[],
          isGoal = (g: string): g is GoalId => GOALS.some((x) => x.id === g);
        // Reminders live on each phone, so On means one is scheduled here (as in More › Reminders).
        const checkin = await checkinOn(
          await AsyncStorage.getItem(checkinKey(user.id)).catch(() => null)
        );
        const g = raw.filter(isGoal),
          tt = { ...DEFAULT_TARGETS, ...(p?.baseline_preferences || {}) };
        setGoals(g);
        setT(tt);
        setCheckinReminder(checkin);
        setLoaded({
          goals: g,
          t: tt,
          checkin,
          hour: Number(settings?.daily_reminder_hour ?? 9),
          legacy: raw.filter((x) => !isGoal(x)),
        });
      } catch (e: any) {
        if (active) Alert.alert(tr('ob.loadError'), e?.message || tr('common.pleaseTryAgain'));
      } finally {
        if (active) setFetching(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [editing]);

  const steps = useMemo<Step[]>(() => {
    const has = (g: GoalId) => goals.includes(g);
    // New accounts get a short setup (water, social media, Apple Health); the rest has defaults and is editable later.
    if (!editing) return ['welcome', 'water', 'socialNow', 'socialGoal', 'health', 'voice', 'plan'];
    return [
      'welcome',
      'goals',
      ...(has('water') ? ['water' as const] : []),
      ...(has('social') ? ['socialNow' as const, 'socialGoal' as const] : []),
      ...(has('sleep') ? ['sleep' as const] : []),
      ...(has('move') ? ['move' as const] : []),
      ...(has('mindful') || has('stress') ? ['mindful' as const] : []),
      ...(editing ? [] : ['feeling' as const]),
      'health',
      'voice',
      'reminders',
      'plan',
    ];
  }, [goals, editing]);
  const step = steps[Math.min(i, steps.length - 1)];
  const go = (n: number) => {
    const to = Math.max(0, Math.min(steps.length - 1, n));
    if (reduce) {
      setI(to);
      return;
    }
    Animated.timing(fade, { toValue: 0, duration: 120, useNativeDriver: true }).start(() => {
      setI(to);
      Animated.timing(fade, {
        toValue: 1,
        duration: 220,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true,
      }).start();
    });
  };
  // Edit from the plan opens one screen; Done goes straight back to the plan.
  const jump = (s: Step) => {
    setFromPlan(s !== 'goals');
    go(steps.indexOf(s));
  };
  const backToPlan = () => {
    setFromPlan(false);
    go(steps.indexOf('plan'));
  };
  const setTarget = (k: keyof Targets) => (v: number) => setT((x) => ({ ...x, [k]: v }));

  async function connectHealth() {
    setHealth('busy');
    // Errors stay quiet here; the Health tab can connect or sync later.
    try {
      await syncNativeHealth();
      setHealth('done');
    } catch {
      setHealth('idle');
    }
  }
  // Apple requires the explainer to always lead to the system permission prompt, so this step has no Skip.
  const asksHealth = step === 'health' && healthKitAvailable() && health === 'idle';
  const next = async () => {
    if (asksHealth) await connectHealth();
    if (last) void finish();
    else if (fromPlan && step !== 'welcome') backToPlan();
    else go(i + 1);
  };
  async function finish() {
    setLoading(true);
    try {
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();
      if (authError || !user) throw Error(tr('common.signInAgain'));
      const labels = GOALS.filter((g) => goals.includes(g.id)).map((g) => g.label);
      const profile =
        editing && loaded
          ? {
              health_goals: [...goals, ...loaded.legacy],
              baseline_preferences: t,
              onboarding_version: 4,
            }
          : {
              health_goals: goals,
              tracking_reasons: labels,
              habit_goals: labels,
              baseline_preferences: t,
              onboarding_version: 4,
              ...(editing ? {} : { onboarding_completed_at: new Date().toISOString() }),
            };
      const { error: e1 } = await supabase.from('profiles').update(profile).eq('id', user.id);
      if (e1) throw e1;
      // The answers become the app's settings right away. When editing, only answers that changed are applied.
      const has = (g: GoalId) => goals.includes(g);
      const fresh = (g: GoalId | GoalId[], k: keyof Targets) => {
        const gs = Array.isArray(g) ? g : [g];
        return (
          gs.some(has) &&
          (!editing || !loaded || !gs.some((x) => loaded.goals.includes(x)) || loaded.t[k] !== t[k])
        );
      };
      if (fresh('water', 'water')) await saveDrinkGoal('water', t.water * 8);
      await saveHealthGoals({
        ...(fresh('sleep', 'sleep') ? { sleep: t.sleep * 60 } : {}),
        ...(fresh('move', 'steps') ? { steps: t.steps } : {}),
        ...(fresh(['mindful', 'stress'], 'mindfulness') ? { mindfulness: t.mindfulness } : {}),
      });
      if (fresh('social', 'social_goal') && socialTrackSupported) {
        try {
          configureSocialTrack(getSocialState()?.enabled ?? false, t.social_goal);
        } catch {}
      }
      if (!editing && mood !== null) {
        await supabase.from('wellness_journal').insert({
          user_id: user.id,
          entry_type: 'reflection',
          body: 'Mood check-in',
          mood: MOODS[mood].mood,
          reflection_answers: {},
          stress_factors: [],
        });
      }
      if (!editing ? checkinReminder : loaded && checkinReminder !== loaded.checkin)
        await setDailyCheckin(user.id, checkinReminder, loaded?.hour ?? 20);
      await saveVoicePal(voice);
      if (!editing)
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      done();
    } catch (e: any) {
      Alert.alert(tr('common.couldNotSave'), e?.message || tr('common.pleaseTryAgain'));
    } finally {
      setLoading(false);
    }
  }
  if (fetching)
    return (
      <View style={[s.root, { justifyContent: 'center' }]}>
        <ActivityIndicator color={SW.green} />
      </View>
    );

  const hours = (v: number) => tr(v === 1 ? 'ob.hour' : 'ob.hours', { n: v });
  const socialPal = (m: number) => (m <= 60 ? 'calm' : m <= 150 ? 'joy' : 'fear');
  const head = (title: string, sub?: string) => (
    <View style={{ gap: 6 }}>
      <Text style={s.title} accessibilityRole="header">
        {title}
      </Text>
      {sub ? <Text style={s.sub}>{sub}</Text> : null}
    </View>
  );
  const toggleRow = (
    label: string,
    hint: string,
    on: boolean,
    set: (v: boolean) => void,
    icon: any
  ) => (
    <View style={s.row}>
      <View style={s.rowIcon}>
        <Ionicons name={icon} size={20} color={SW.green} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={s.rowLabel}>{label}</Text>
        <Text style={s.hint}>{hint}</Text>
      </View>
      <Switch
        value={on}
        onValueChange={set}
        trackColor={{ true: SW.green, false: '#D7E0DC' }}
        accessibilityLabel={label}
      />
    </View>
  );
  const planRow = (icon: any, label: string, value: string, to: Step) => (
    <TouchableOpacity
      key={label}
      onPress={() => jump(to)}
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${value}. ${tr('common.edit')}`}
      style={s.row}
    >
      <View style={s.rowIcon}>
        <Ionicons name={icon} size={20} color={SW.green} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={s.hint}>{label}</Text>
        <Text style={s.rowLabel}>{value}</Text>
      </View>
      <Text style={s.edit}>{tr('common.edit')}</Text>
    </TouchableOpacity>
  );
  async function toggleCheckin(on: boolean) {
    if (!on) {
      setCheckinReminder(false);
      return;
    }
    setCheckinReminder(true);
    const p = await Notifications.getPermissionsAsync().catch(() => null);
    if (p?.granted || (await Notifications.requestPermissionsAsync().catch(() => null))?.granted)
      return;
    setCheckinReminder(false);
    Alert.alert(tr('ob.notifOff'), tr('ob.notifOffBody'));
  }
  const has = (g: GoalId) => goals.includes(g);
  const last = i >= steps.length - 1;

  const body = () => {
    switch (step) {
      case 'welcome': {
        // What the next screens set up, so it's clear what this flow is before starting.
        const items: [any, string, string, string][] = editing
          ? [
              ['sparkles-outline', '#9B7BC8', tr('ob.w.work'), tr('ob.w.workSub')],
              ['water-outline', '#3D9BE9', tr('ob.w.targets'), tr('ob.w.targetsSub')],
              ['heart-outline', SW.pink, tr('settings.appleHealth'), tr('ob.w.healthSub')],
              ['notifications-outline', '#E3A426', tr('ob.reminders'), tr('ob.w.remindersSub')],
            ]
          : [
              ['water-outline', '#3D9BE9', tr('ob.waterGoal'), tr('ob.w.waterSub')],
              ['phone-portrait-outline', SW.green, tr('ob.w.social'), tr('ob.w.socialSub')],
              ['heart-outline', SW.pink, tr('settings.appleHealth'), tr('ob.w.healthSub')],
              ['mic-outline', '#9B7BC8', tr('ob.w.pal'), tr('ob.w.palSub')],
            ];
        return (
          <View style={{ gap: 16 }}>
            <View style={s.center}>
              <View style={[s.palStage, { width: 140, height: 140, borderRadius: 70 }]}>
                <SuperdotMascot id="joy" size={120} />
              </View>
              <Text style={s.hero} accessibilityRole="header">
                {editing ? tr('ob.updateGoals') : tr('ob.setupGoals')}
              </Text>
              <Text style={[s.sub, { textAlign: 'center' }]}>
                {editing ? tr('ob.updateSub') : tr('ob.setupSub')}
              </Text>
            </View>
            <View style={{ gap: 8 }}>
              {items.map(([icon, color, label, hint]) => (
                <View key={label} style={[s.row, { minHeight: 58, paddingVertical: 10 }]}>
                  <View style={[s.rowIcon, { backgroundColor: color + '22' }]}>
                    <Ionicons name={icon} size={20} color={color} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.rowLabel}>{label}</Text>
                    <Text style={s.hint}>{hint}</Text>
                  </View>
                </View>
              ))}
            </View>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
              }}
            >
              <Ionicons name="time-outline" size={15} color={SW.muted} />
              <Text style={s.hint}>{tr('ob.aboutMinute')}</Text>
            </View>
          </View>
        );
      }
      case 'goals':
        return (
          <>
            {head(tr('ob.goalsQ'), tr('ob.goalsSub'))}
            <View style={s.goalGrid}>
              {GOALS.map((g) => (
                <GoalCard
                  key={g.id}
                  g={g}
                  on={has(g.id)}
                  onPress={() =>
                    setGoals((x) => (x.includes(g.id) ? x.filter((y) => y !== g.id) : [...x, g.id]))
                  }
                />
              ))}
            </View>
          </>
        );
      case 'water':
        return (
          <>
            {head(tr('ob.waterQ'), tr('ob.waterSub'))}
            <Dial
              value={t.water}
              min={4}
              max={16}
              step={1}
              color="#3D9BE9"
              label={tr('ob.waterGoal')}
              format={(v) => tr('ob.cupsOz', { n: v, oz: v * 8 })}
              onChange={setTarget('water')}
              onDrag={setDragging}
            >
              <View style={{ transform: [{ scale: 0.66 }] }}>
                <Fill
                  kind="water"
                  progress={t.water / 16}
                  color="#3D9BE9"
                  duration={reduce ? 0 : 220}
                />
              </View>
            </Dial>
            <Text style={[s.hint, { textAlign: 'center' }]}>{tr('ob.waterPlus')}</Text>
          </>
        );
      case 'socialNow':
        return (
          <>
            {head(tr('ob.socialNowQ'), tr('ob.socialNowSub'))}
            <Dial
              value={t.social_now}
              min={15}
              max={480}
              step={15}
              color={SW.hr}
              label={tr('ob.socialNowLabel')}
              format={(v) => tr('ob.perDay', { v: formatMins(v) })}
              onChange={setTarget('social_now')}
              onDrag={setDragging}
            >
              <SuperdotMascot
                key={socialPal(t.social_now)}
                id={socialPal(t.social_now)}
                size={120}
              />
            </Dial>
          </>
        );
      case 'socialGoal':
        return (
          <>
            {head(tr('ob.socialGoalQ'), tr('ob.socialGoalSub'))}
            <Dial
              value={t.social_goal}
              min={15}
              max={240}
              step={15}
              color={SW.green}
              label={tr('ob.socialGoalLabel')}
              format={(v) => tr('ob.perDay', { v: formatMins(v) })}
              onChange={setTarget('social_goal')}
              onDrag={setDragging}
            >
              <SuperdotMascot
                key={socialPal(t.social_goal)}
                id={socialPal(t.social_goal)}
                size={120}
              />
            </Dial>
            {t.social_goal < t.social_now ? (
              <Text style={[s.sub, { textAlign: 'center' }]}>
                {tr('ob.backForYou', { v: formatMins(t.social_now - t.social_goal) })}
              </Text>
            ) : null}
          </>
        );
      case 'sleep':
        return (
          <>
            {head(tr('ob.sleepQ'), tr('ob.sleepSub'))}
            <Dial
              value={t.sleep}
              min={5}
              max={10}
              step={0.5}
              color="#7A6FE0"
              label={tr('ob.sleepGoal')}
              format={hours}
              onChange={setTarget('sleep')}
              onDrag={setDragging}
            >
              <SuperdotMascot
                key={t.sleep >= 7 ? 'calm' : 'tired'}
                id={t.sleep >= 7 ? 'calm' : 'tired'}
                size={120}
              />
            </Dial>
          </>
        );
      case 'move':
        return (
          <>
            {head(tr('ob.stepsQ'), tr('ob.stepsSub'))}
            <Dial
              value={t.steps}
              min={2000}
              max={15000}
              step={500}
              color="#F08A4B"
              label={tr('ob.stepGoal')}
              format={(v) => tr('ob.steps', { n: v.toLocaleString(locale()) })}
              onChange={setTarget('steps')}
              onDrag={setDragging}
            >
              <SuperdotMascot id="joy" size={120} />
            </Dial>
          </>
        );
      case 'mindful':
        return (
          <>
            {head(tr('ob.mindfulQ'), tr('ob.mindfulSub'))}
            <Dial
              value={t.mindfulness}
              min={5}
              max={30}
              step={5}
              color="#4FA9E8"
              label={tr('ob.mindfulLabel')}
              format={(v) => tr('ob.minDay', { n: v })}
              onChange={setTarget('mindfulness')}
              onDrag={setDragging}
            >
              <SuperdotMascot id="calm" size={120} />
            </Dial>
          </>
        );
      case 'feeling':
        return (
          <>
            {head(tr('ob.feelingQ'), tr('ob.feelingSub'))}
            <MoodSlider value={mood} onChange={setMood} onDrag={setDragging} />
          </>
        );
      case 'voice':
        return (
          <>
            {head(tr('ob.voiceQ'), tr('ob.voiceSub'))}
            <VoicePalGrid value={voice} onPick={setVoice} />
            <Text style={s.hint}>{tr('ob.voicePlus')}</Text>
          </>
        );
      case 'health':
        return (
          <>
            {head(tr('ob.healthQ'), tr('ob.healthSub'))}
            <View style={s.center}>
              <View style={s.palStage}>
                <SuperdotMascot id="calm" size={150} />
              </View>
            </View>
            {healthKitAvailable() ? (
              health === 'done' ? (
                <View style={[s.secondary, { backgroundColor: SW.mint }]}>
                  <Ionicons name="checkmark-circle" size={20} color={SW.green} />
                  <Text style={s.secondaryText}>{tr('common.connected')}</Text>
                </View>
              ) : null
            ) : (
              <Text style={s.hint}>{tr('ob.healthLater')}</Text>
            )}
            <Text style={s.hint}>{tr('ob.notMedical')}</Text>
          </>
        );
      case 'reminders':
        return (
          <>
            {head(tr('ob.remindersQ'), tr('ob.remindersSub'))}
            {toggleRow(
              tr('ob.dailyCheckin'),
              editing && loaded
                ? tr('ob.nudgeAt', {
                    time:
                      loaded.hour > 12
                        ? loaded.hour - 12 + ' PM'
                        : loaded.hour + (loaded.hour === 12 ? ' PM' : ' AM'),
                  })
                : tr('ob.nudge8'),
              checkinReminder,
              (v) => void toggleCheckin(v),
              'happy-outline'
            )}
          </>
        );
      case 'plan':
        return (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={s.planPal}>
                <SuperdotMascot id="joy" size={64} />
              </View>
              <View style={{ flex: 1 }}>
                {head(
                  editing ? tr('ob.yourGoals') : tr('ob.planReady'),
                  editing ? tr('ob.tapGoal') : tr('ob.planSub')
                )}
              </View>
            </View>
            <View style={{ gap: 8 }}>
              {has('water')
                ? planRow(
                    'water-outline',
                    tr('ob.waterGoal'),
                    tr('ob.cupsOzDay', { n: t.water, oz: t.water * 8 }),
                    'water'
                  )
                : null}
              {has('social')
                ? planRow(
                    'time-outline',
                    tr('ob.socialNow'),
                    tr('ob.perDay', { v: formatMins(t.social_now) }),
                    'socialNow'
                  )
                : null}
              {has('social')
                ? planRow(
                    'phone-portrait-outline',
                    tr('ob.screenLimit'),
                    formatMins(t.social_goal),
                    'socialGoal'
                  )
                : null}
              {has('sleep')
                ? planRow('moon-outline', tr('ob.sleepGoal'), hours(t.sleep), 'sleep')
                : null}
              {has('move')
                ? planRow(
                    'walk-outline',
                    tr('ob.stepGoal'),
                    tr('ob.steps', { n: t.steps.toLocaleString(locale()) }),
                    'move'
                  )
                : null}
              {has('mindful') || has('stress')
                ? planRow(
                    'leaf-outline',
                    tr('ob.mindful'),
                    tr('ob.minDay', { n: t.mindfulness }),
                    'mindful'
                  )
                : null}
              {!editing && mood !== null
                ? planRow(
                    'happy-outline',
                    tr('ob.firstCheckin'),
                    moodLabel(MOODS[mood].mood),
                    'feeling'
                  )
                : null}
              {editing
                ? planRow(
                    'notifications-outline',
                    tr('ob.reminders'),
                    checkinReminder ? tr('ob.dailyCheckin') : tr('common.off'),
                    'reminders'
                  )
                : null}
              {!goals.length
                ? planRow('sparkles-outline', tr('ob.goals'), tr('ob.noneYet'), 'goals')
                : null}
            </View>
            {has('social') ? <Text style={s.hint}>{tr('ob.screenStarts')}</Text> : null}
          </>
        );
    }
  };

  return (
    <View style={s.root}>
      <View style={s.top}>
        {i > 0 ? (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={tr('common.back')}
            hitSlop={10}
            onPress={() => (fromPlan && step !== 'plan' ? backToPlan() : go(i - 1))}
            style={s.iconBtn}
          >
            <Ionicons name="chevron-back" size={22} color={SW.ink} />
          </TouchableOpacity>
        ) : editing ? (
          <TouchableOpacity hitSlop={10} onPress={onCancel}>
            <Text style={s.link}>{tr('common.cancel')}</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={tr('ob.backSignIn')}
            disabled={loading}
            hitSlop={10}
            onPress={() => {
              openSignInNext();
              void supabase.auth.signOut();
            }}
          >
            <Text style={s.link}>{tr('ob.logIn')}</Text>
          </TouchableOpacity>
        )}
        <View
          style={s.dots}
          accessibilityLabel={tr('ob.stepOf', { n: i + 1, total: steps.length })}
        >
          {steps.map((x, n) => (
            <View
              key={x}
              style={[s.dot, n <= i && { backgroundColor: SW.green }, n === i && { width: 18 }]}
            />
          ))}
        </View>
        <View style={{ width: 44 }} />
      </View>
      <ScrollView
        scrollEnabled={!dragging}
        contentContainerStyle={s.content}
        keyboardShouldPersistTaps="handled"
      >
        <Animated.View
          style={{
            gap: 16,
            opacity: fade,
            transform: [
              { translateY: fade.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) },
            ],
          }}
        >
          {body()}
        </Animated.View>
      </ScrollView>
      <View style={s.footer}>
        <TouchableOpacity
          accessibilityRole="button"
          disabled={loading || health === 'busy'}
          onPress={() => void next()}
          style={s.primary}
        >
          {loading || health === 'busy' ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={s.primaryText}>
              {step === 'welcome'
                ? tr('ob.getStarted')
                : last
                  ? editing
                    ? tr('common.saveChanges')
                    : tr('ob.start')
                  : fromPlan
                    ? tr('common.done')
                    : tr('common.continue')}
            </Text>
          )}
        </TouchableOpacity>
        {!last && !fromPlan && step !== 'welcome' && step !== 'health' ? (
          <TouchableOpacity
            onPress={() => go(i + 1)}
            style={{ minHeight: 40, justifyContent: 'center' }}
          >
            <Text style={s.skip}>{tr('common.skip')}</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: SW.bg },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 60,
    paddingBottom: 6,
  },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#E9EEF0',
    shadowColor: '#DCE6E0',
    shadowOpacity: 1,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 4 },
  },
  link: { color: SW.green, fontWeight: '800', fontSize: 15 },
  dots: { flexDirection: 'row', gap: 5, flexShrink: 1, flexWrap: 'wrap', justifyContent: 'center' },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: SW.line },
  content: { padding: 22, paddingBottom: 24, flexGrow: 1 },
  center: { alignItems: 'center', gap: 14 },
  planPal: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: SW.mint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  palStage: {
    width: 210,
    height: 210,
    borderRadius: 105,
    backgroundColor: SW.mint,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
  },
  hero: { fontSize: 32, lineHeight: 38, fontWeight: '900', color: SW.ink, textAlign: 'center' },
  title: { fontSize: 27, lineHeight: 33, fontWeight: '900', color: SW.ink },
  sub: { fontSize: 15, lineHeight: 21, color: SW.muted },
  hint: { fontSize: 12, lineHeight: 17, color: SW.muted },
  goalGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 12 },
  goal: {
    backgroundColor: '#fff',
    borderRadius: 22,
    borderWidth: 2,
    borderColor: '#fff',
    padding: 14,
    paddingTop: 18,
    alignItems: 'center',
    gap: 8,
    minHeight: 140,
    shadowColor: '#DCE6E0',
    shadowOpacity: 1,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 4 },
  },
  goalOn: { borderColor: SW.green, backgroundColor: SW.mint },
  goalText: { fontSize: 14, fontWeight: '800', color: SW.ink, textAlign: 'center' },
  dialValue: { fontSize: 24, fontWeight: '900', color: SW.ink, textAlign: 'center' },
  stepBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: SW.line,
    shadowColor: '#DCE6E0',
    shadowOpacity: 1,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 4 },
  },
  moodTrack: {
    flexDirection: 'row',
    alignSelf: 'stretch',
    justifyContent: 'space-between',
    backgroundColor: '#fff',
    borderRadius: 30,
    padding: 6,
    borderWidth: 2,
    borderColor: '#E9EEF0',
    shadowColor: '#DCE6E0',
    shadowOpacity: 1,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 4 },
  },
  moodDot: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#fff',
    borderRadius: 18,
    padding: 14,
    minHeight: 64,
    borderWidth: 2,
    borderColor: '#E9EEF0',
    shadowColor: '#DCE6E0',
    shadowOpacity: 1,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 4 },
  },
  rowIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: SW.mint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowLabel: { fontSize: 15, fontWeight: '800', color: SW.ink },
  edit: { color: SW.green, fontWeight: '800' },
  secondary: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 52,
    borderRadius: 18,
    backgroundColor: '#fff',
    borderWidth: 2,
    borderColor: SW.green,
    shadowColor: '#DCE6E0',
    shadowOpacity: 1,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 4 },
  },
  secondaryText: { color: SW.green, fontWeight: '900', fontSize: 16 },
  footer: { paddingHorizontal: 22, paddingBottom: 34, paddingTop: 8, gap: 4 },
  primary: {
    backgroundColor: SW.green,
    borderRadius: 18,
    minHeight: 56,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: 'rgba(30,20,60,0.3)',
    shadowOpacity: 1,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 4 },
  },
  primaryText: { color: '#fff', fontWeight: '900', fontSize: 17 },
  skip: { color: SW.muted, fontWeight: '700', textAlign: 'center' },
});
