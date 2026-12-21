import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Animated,
  Easing,
  useWindowDimensions,
  Platform,
  Linking,
  Switch,
} from 'react-native';
import SwipeSheet from './SwipeSheet';
import Svg, { Path, Defs, LinearGradient, Stop, Rect } from 'react-native-svg';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import * as Notifications from 'expo-notifications';
import * as AppleAuthentication from 'expo-apple-authentication';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';
import { FEATURE_FLAGS } from './FeatureFlags';
import SuperdotMascot from './SuperdotMascot';
import { appleAvailable, linkApple, signInWithApple } from './AppleAuth';
import { playClip, saveVoicePal, voicePal, type VoicePalId } from './VoiceFriend';
import { Dial, useReduceMotion } from './Onboarding';
import { DEFAULT_TARGETS, setDailyCheckin, type Targets } from './Onboarding';
import { saveDrinkGoal } from './Drinks';
import { saveHealthGoals } from './HealthDetail';
import { healthKitAvailable, requestHealthAccess, syncNativeHealth } from './HealthDataPanel';
import {
  configureSocialTrack,
  getSocialState,
  socialTrackSupported,
} from './modules/watch-link/socialTrack';
import { formatMins } from './SocialHrvInsights';
import { PLAN_FEATURES, PLUS_MOCKUP, usePlus, type PlusPlan } from './PlusStore';
import { useIsGuest } from './Account';
import { t as tr, locale, useLang, type StringKey } from './i18n';

// Colors from the app icon.
const C = {
  bg: '#EAF9F1',
  deep: '#CFEFDF',
  ring: '#B5E8D0',
  teal: '#3AA9A1',
  tealDark: '#2C8A83',
  ink: '#2B1E45',
  muted: '#6E6488',
  line: '#CDEBDD',
  on: '#E3F7EE',
  mint: '#6CCBB0',
  lilac: '#9B8AE6',
  sky: '#6BB6E8',
  peach: '#F4A98A',
  pink: '#F08FA8',
};
const F = 'Fredoka_700Bold';
type Ion = React.ComponentProps<typeof Ionicons>['name'];
type Opt = { id: string; label: string; k: StringKey; icon: Ion; color: string };
const FEEL: Opt[] = [
  {
    id: 'stressed',
    label: 'I often feel stressed',
    k: 'intro.feelStressed',
    icon: 'pulse',
    color: C.pink,
  },
  {
    id: 'scroll',
    label: 'I scroll more than I want',
    k: 'intro.feelScroll',
    icon: 'phone-portrait',
    color: C.lilac,
  },
  {
    id: 'kids',
    label: 'My children are on screens too long',
    k: 'intro.feelKidsScreens',
    icon: 'people',
    color: C.sky,
  },
  { id: 'tired', label: 'I wake up tired', k: 'intro.feelTired', icon: 'bed', color: C.peach },
  {
    id: 'bottled',
    label: 'I keep things bottled up',
    k: 'intro.feelBottled',
    icon: 'cloud',
    color: C.mint,
  },
];
const WANT: Opt[] = [
  {
    id: 'stress',
    label: 'Understand my health',
    k: 'intro.wantStressSource',
    icon: 'heart',
    color: C.pink,
  },
  {
    id: 'scroll',
    label: 'Improve my screen habits',
    k: 'intro.wantLessScroll',
    icon: 'timer',
    color: C.lilac,
  },
  {
    id: 'kids',
    label: 'Manage family screen time',
    k: 'intro.wantKidsHealthyScreen',
    icon: 'people',
    color: C.teal,
  },
];
const HELPS: {
  h1: StringKey;
  h2: StringKey;
  sub: StringKey;
  fromTag: StringKey;
  from: StringKey;
  fromDesc: StringKey;
  fromPal: string;
  fromBg: string;
  toTag: StringKey;
  to: StringKey;
  toDesc: StringKey;
  toPal: string;
  icon: Ion;
  color: string;
  title: StringKey;
  line: StringKey;
}[] = [
  {
    h1: 'intro.lessStress',
    h2: 'intro.moreCalm',
    sub: 'intro.oneMinReset',
    fromTag: 'intro.withoutBreak',
    from: 'intro.fromStressed',
    fromDesc: 'intro.keepsBuilding',
    fromPal: 'fear',
    fromBg: '#FFE1E8',
    toTag: 'intro.withMoodPals',
    to: 'intro.calmAgain',
    toDesc: 'intro.oneBreathAtATime',
    toPal: 'calm',
    icon: 'heart',
    color: C.pink,
    title: 'intro.spotStressEarly',
    line: 'intro.watchBreathReset',
  },
  {
    h1: 'intro.lessScrolling',
    h2: 'intro.moreLiving',
    sub: 'intro.smallHabitsChange',
    fromTag: 'intro.withoutLimits',
    from: 'intro.fromDoomScroll',
    fromDesc: 'intro.timeSlipsAway',
    fromPal: 'tired',
    fromBg: '#EDE5FF',
    toTag: 'intro.withMoodPals',
    to: 'intro.timeReclaimed',
    toDesc: 'intro.youreInControl',
    toPal: 'joy',
    icon: 'hourglass',
    color: C.lilac,
    title: 'intro.setDailyLimit',
    line: 'intro.locksSelectedApps',
  },
  {
    h1: 'intro.lessBottlingUp',
    h2: 'intro.moreTalking',
    sub: 'intro.sayingOutLoudHelps',
    fromTag: 'intro.keepingItIn',
    from: 'intro.fromBottled',
    fromDesc: 'intro.itWeighsOnYou',
    fromPal: 'anger',
    fromBg: '#FFEBDD',
    toTag: 'intro.withMoodPals',
    to: 'intro.talkedItOut',
    toDesc: 'intro.lighterAlready',
    toPal: 'calm',
    icon: 'call',
    color: C.teal,
    title: 'intro.callYourPal',
    line: 'intro.voiceDiaryWrites',
  },
];
type Step =
  | 'splash'
  | 'welcome'
  | 'intro'
  | 'feel'
  | 'want'
  | 'cheer'
  | 'helps'
  | 'hrv'
  | 'ai'
  | 'privacy'
  | 'goals'
  | 'remind'
  | 'health'
  | 'save'
  | 'letsgo'
  | 'plans';
const ALL: Step[] = [
  'splash',
  'welcome',
  'intro',
  'feel',
  'want',
  'cheer',
  'helps',
  'hrv',
  'ai',
  'privacy',
  'goals',
  'remind',
  'health',
  'save',
  'letsgo',
  'plans',
];
// Shown after the plan is saved, so they need a signed-in account.
const AFTER: Step[] = ['letsgo', 'plans'];
type Saved = {
  step: Step;
  feel: string[];
  want: string[];
  t: Targets;
  remind: boolean;
  health: boolean;
  pending?: boolean;
};
const KEY = 'moodpals-intro-v1';
// Recorded greetings in each Pal's call voice, so the demo works before sign-in and offline. Spanish plays the pal's Spanish hello.
const demoClip = (k: number) =>
  locale() === 'es-US' ? voicePal(DEMO[k].pal).hello.es : DEMO[k].clip;
const DEMO: { pal: VoicePalId; text: StringKey; clip: number }[] = [
  { pal: 'maya', text: 'intro.demoMaya', clip: require('./assets/voice/demo/maya.m4a') },
  { pal: 'max', text: 'intro.demoMax', clip: require('./assets/voice/demo/max.m4a') },
  { pal: 'lily', text: 'intro.demoLily', clip: require('./assets/voice/demo/lily.m4a') },
];
const EMPTY: Saved = {
  step: 'splash',
  feel: [],
  want: [],
  t: DEFAULT_TARGETS,
  remind: false,
  health: false,
};
export const clearIntro = () => AsyncStorage.removeItem(KEY).catch(() => {});

function Tile({
  icon,
  color,
  size = 40,
  glyph = 22,
}: {
  icon: Ion;
  color: string;
  size?: number;
  glyph?: number;
}) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.32,
        backgroundColor: color,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Ionicons name={icon} size={glyph} color="#fff" />
    </View>
  );
}
function Tag({
  icon,
  color,
  text,
  style,
}: {
  icon: Ion;
  color: string;
  text: string;
  style?: any;
}) {
  return (
    <View style={[s.tag, style]}>
      <Tile icon={icon} color={color} size={26} glyph={15} />
      <Text style={s.tagText}>{text}</Text>
    </View>
  );
}
function Row({
  icon,
  color,
  text,
  done,
}: {
  icon: Ion;
  color: string;
  text: string;
  done?: boolean;
}) {
  return (
    <View style={s.row}>
      <Tile icon={icon} color={color} size={40} glyph={21} />
      <Text style={s.rowText}>{text}</Text>
      {done ? (
        <Ionicons name="checkmark-circle" size={26} color={C.teal} style={{ marginRight: 4 }} />
      ) : null}
    </View>
  );
}
function Choice({ o, on, onPress }: { o: Opt; on: boolean; onPress: () => void }) {
  return (
    <TouchableOpacity
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      accessibilityLabel={tr(o.k)}
      onPress={() => {
        onPress();
        void Haptics.selectionAsync().catch(() => {});
      }}
      style={[s.opt, on && s.optOn]}
    >
      <Tile icon={o.icon} color={o.color} />
      <Text style={s.optText}>{tr(o.k)}</Text>
      <Ionicons
        name={on ? 'checkmark-circle' : 'ellipse-outline'}
        size={24}
        color={on ? C.teal : '#BFD9CC'}
      />
    </TouchableOpacity>
  );
}
// The opening words, like StressWatch's "Stress Less / Sleep Better", each naming one thing MoodPals does.
const FEATURES: { a: StringKey; b: StringKey; icon: Ion; color: string }[] = [
  { a: 'intro.cardMonitor', b: 'intro.featStress', icon: 'pulse', color: C.pink },
  { a: 'intro.cardControl', b: 'intro.featScreenTime', icon: 'timer', color: C.lilac },
  { a: 'intro.cardTalk', b: 'intro.cardItOut', icon: 'mic', color: C.peach },
  { a: 'intro.cardFeel', b: 'intro.cardSupported', icon: 'people', color: C.sky },
  { a: 'intro.cardLive', b: 'intro.cardHealthier', icon: 'leaf', color: C.mint },
];
function Splash({ onDone }: { onDone: () => void }) {
  const [n, setN] = useState(0);
  const o = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    o.setValue(0);
    Animated.timing(o, {
      toValue: 1,
      duration: 260,
      easing: Easing.out(Easing.back(1.4)),
      useNativeDriver: true,
    }).start();
    const t = setTimeout(
      () => (n < FEATURES.length - 1 ? setN(n + 1) : onDone()),
      n < FEATURES.length - 1 ? 1150 : 1600
    );
    return () => clearTimeout(t);
  }, [n]);
  const f = FEATURES[n];
  return (
    <TouchableOpacity
      activeOpacity={1}
      accessibilityRole="button"
      accessibilityLabel={tr('intro.splashAccessibilityLabel')}
      onPress={onDone}
      style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 36 }}
    >
      <View
        style={{
          width: 290,
          height: 290,
          borderRadius: 145,
          backgroundColor: C.ring,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <View
          style={{
            width: 210,
            height: 210,
            borderRadius: 105,
            backgroundColor: '#fff',
            opacity: 0.55,
            position: 'absolute',
          }}
        />
        <Animated.View
          style={{
            alignItems: 'center',
            gap: 14,
            opacity: o,
            transform: [{ scale: o.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }) }],
          }}
        >
          <Tile icon={f.icon} color={f.color} size={64} glyph={34} />
          <Text style={{ fontFamily: F, fontSize: 30, color: C.ink, textAlign: 'center' }}>
            <Text style={{ color: C.teal }}>{tr(f.a)} </Text>
            {tr(f.b)}
          </Text>
        </Animated.View>
      </View>
      <View style={s.dots}>
        {FEATURES.map((_, k) => (
          <View key={k} style={[s.dot, k === n && s.dotOn]} />
        ))}
      </View>
    </TouchableOpacity>
  );
}
type GoalKey = 'water' | 'social_goal' | 'sleep' | 'steps' | 'mindfulness';
const GOALS: {
  k: GoalKey;
  label: StringKey;
  icon: Ion;
  color: string;
  min: number;
  max: number;
  step: number;
  fmt: (v: number) => string;
}[] = [
  {
    k: 'water',
    label: 'intro.goalWater',
    icon: 'water',
    color: C.sky,
    min: 4,
    max: 16,
    step: 1,
    fmt: (v) => tr('intro.cups', { n: v }),
  },
  {
    k: 'social_goal',
    label: 'intro.goalSocialMedia',
    icon: 'phone-portrait',
    color: C.lilac,
    min: 15,
    max: 240,
    step: 15,
    fmt: (v) => tr('intro.perDay', { v: formatMins(v) }),
  },
  {
    k: 'sleep',
    label: 'intro.goalSleep',
    icon: 'moon',
    color: C.lilac,
    min: 5,
    max: 10,
    step: 0.5,
    fmt: (v) => v + ' h',
  },
  {
    k: 'steps',
    label: 'intro.goalSteps',
    icon: 'walk',
    color: C.peach,
    min: 2000,
    max: 15000,
    step: 500,
    fmt: (v) => v.toLocaleString(locale()),
  },
  {
    k: 'mindfulness',
    label: 'intro.goalBreathe',
    icon: 'leaf',
    color: C.mint,
    min: 5,
    max: 30,
    step: 5,
    fmt: (v) => v + ' min',
  },
];

export default function Intro({
  signedIn,
  done,
  onLinkDevice,
  onEmail,
}: {
  signedIn: boolean;
  done?: () => void;
  onLinkDevice?: () => void;
  onEmail?: () => void;
}) {
  useLang();
  const [d, setD] = useState<Saved | null>(null),
    [busy, setBusy] = useState(false),
    [appleOk, setAppleOk] = useState(false),
    [edit, setEdit] = useState<GoalKey | null>(null),
    [page, setPage] = useState(0),
    [other, setOther] = useState(false);
  const baseSteps = signedIn
    ? ALL.filter((x) => x !== 'welcome' && x !== 'splash')
    : ALL.filter((x) => !AFTER.includes(x));
  // Request Apple Health permission only when the user chose "Understand my health".
  const steps = baseSteps.filter((x) => x !== 'health' || !!d?.want.includes('stress'));
  const fade = useRef(new Animated.Value(1)).current;
  const { width, height } = useWindowDimensions();
  const reduce = useReduceMotion();
  const prog = useRef(new Animated.Value(0)).current;
  const helpsRef = useRef<ScrollView>(null),
    touched = useRef(0);
  const [demo, setDemo] = useState(-1),
    [heard, setHeard] = useState(false),
    [myPal, setMyPal] = useState<VoicePalId | null>(null),
    demoStop = useRef(() => {}),
    demoRun = useRef(0);
  const stopDemo = () => {
    demoRun.current++;
    demoStop.current();
    demoStop.current = () => {};
    setDemo(-1);
  };
  const playDemo = async (k: number, run: number) => {
    if (run !== demoRun.current) return;
    if (k >= DEMO.length) {
      setDemo(-1);
      return;
    }
    setDemo(k);
    demoStop.current = await playClip(demoClip(k), () => {
      void playDemo(k + 1, run);
    });
  };
  useEffect(() => {
    void appleAvailable().then(setAppleOk);
  }, []);
  useEffect(() => {
    void AsyncStorage.getItem(KEY)
      .then((v) => {
        let x = EMPTY;
        try {
          if (v) x = { ...EMPTY, ...JSON.parse(v) };
        } catch {}
        const validSteps = baseSteps.filter((s) => s !== 'health' || x.want.includes('stress'));
        if (!validSteps.includes(x.step) || x.step === 'welcome') x = { ...x, step: validSteps[0] };
        setD(x);
      })
      .catch(() => setD(EMPTY));
  }, []);
  // Answers live on the phone until sign-in, so leaving the app resumes on the same screen.
  const update = (p: Partial<Saved>) =>
    setD((x) => {
      const n = { ...(x || EMPTY), ...p };
      void AsyncStorage.setItem(KEY, JSON.stringify(n)).catch(() => {});
      return n;
    });
  useEffect(() => {
    if (signedIn && d?.pending) void finish(d);
  }, [signedIn, !!d]);
  // Tapping a Pal replays its greeting and makes that voice the one used on Pal calls.
  const pickPal = async (k: number) => {
    setHeard(true);
    stopDemo();
    const run = demoRun.current;
    setDemo(k);
    setMyPal(DEMO[k].pal);
    void saveVoicePal(DEMO[k].pal);
    demoStop.current = await playClip(demoClip(k), () => {
      if (run === demoRun.current) setDemo(-1);
    });
  };
  useEffect(() => {
    if (d?.step !== 'ai' && demo >= 0) stopDemo();
  }, [d?.step]);
  useEffect(
    () => () => {
      demoRun.current++;
      demoStop.current();
    },
    []
  );
  // Habit cards slide on their own; a swipe pauses them for a few seconds.
  useEffect(() => {
    if (d?.step !== 'helps') return;
    const t = setInterval(() => {
      if (Date.now() - touched.current < 5000) return;
      setPage((p) => {
        const n = (p + 1) % HELPS.length;
        helpsRef.current?.scrollTo({ x: n * (width - 44), animated: true });
        return n;
      });
    }, 3200);
    return () => clearInterval(t);
  }, [d?.step, width]);
  useEffect(() => {
    if (!d) return;
    const f = (Math.max(0, steps.indexOf(d.step)) + 1) / steps.length;
    if (reduce) prog.setValue(f);
    else
      Animated.timing(prog, {
        toValue: f,
        duration: 350,
        easing: Easing.out(Easing.ease),
        useNativeDriver: false,
      }).start();
  }, [d?.step, steps.length, reduce]);
  if (!d)
    return (
      <View style={[s.root, { justifyContent: 'center' }]}>
        <ActivityIndicator color={C.teal} />
      </View>
    );
  const i = Math.max(0, steps.indexOf(d.step)),
    step = steps[i];
  const go = (n: number) => {
    const to = steps[Math.max(0, Math.min(steps.length - 1, n))];
    Animated.timing(fade, { toValue: 0, duration: 110, useNativeDriver: true }).start(() => {
      update({ step: to });
      Animated.timing(fade, {
        toValue: 1,
        duration: 220,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true,
      }).start();
    });
  };
  const next = () => go(i + 1);
  const toggle = (k: 'feel' | 'want', id: string) =>
    update({ [k]: d[k].includes(id) ? d[k].filter((x) => x !== id) : [...d[k], id] });

  async function finish(x: Saved) {
    setBusy(true);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) throw Error(tr('common.signInAgain'));
      const { data: p } = await supabase
        .from('profiles')
        .select('onboarding_completed_at')
        .eq('id', user.id)
        .maybeSingle();
      // A returning member who already finished setup keeps their saved goals.
      const returning = !!p?.onboarding_completed_at;
      if (!returning) {
        const goals = [
          ...(x.want.includes('stress') ? ['stress'] : []),
          ...(x.want.includes('scroll') ? ['social'] : []),
          ...(x.want.includes('kids') ? ['family'] : []),
        ];
        const { error } = await supabase
          .from('profiles')
          .update({
            health_goals: goals,
            tracking_reasons: WANT.filter((o) => x.want.includes(o.id)).map((o) => o.label),
            habit_goals: FEEL.filter((o) => x.feel.includes(o.id)).map((o) => o.label),
            baseline_preferences: x.t,
            onboarding_version: 5,
            onboarding_completed_at: new Date().toISOString(),
          })
          .eq('id', user.id);
        if (error) throw error;
        await saveDrinkGoal('water', x.t.water * 8);
        await saveHealthGoals({
          sleep: x.t.sleep * 60,
          steps: x.t.steps,
          mindfulness: x.t.mindfulness,
        });
        if (socialTrackSupported) {
          try {
            configureSocialTrack(getSocialState()?.enabled ?? false, x.t.social_goal);
          } catch {}
        }
        if (x.remind) await setDailyCheckin(user.id, true, 20);
      }
      if (myPal) void saveVoicePal(myPal).catch(() => {});
      if (x.health && healthKitAvailable()) void syncNativeHealth().catch(() => {});
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      // Answers are on the account now; drop them from the device draft so the next person never sees them.
      if (returning) {
        await clearIntro();
        done?.();
      } else {
        update({ ...EMPTY, pending: false });
        go(steps.indexOf('letsgo'));
      }
    } catch (e: any) {
      update({ pending: false });
      Alert.alert(tr('intro.couldNotSavePlan'), e?.message || tr('common.pleaseTryAgain'));
    } finally {
      setBusy(false);
    }
  }
  async function apple() {
    setBusy(true);
    update({ pending: true });
    try {
      // Without Sign in with Apple (Android), the plan is kept on a private device account.
      const ok = appleOk
        ? await signInWithApple()
        : !(await supabase.auth.signInAnonymously()).error;
      if (!ok) {
        update({ pending: false });
        setBusy(false);
      }
    } catch (e: any) {
      update({ pending: false });
      setBusy(false);
      Alert.alert(tr('intro.signInWithApple'), e?.message || tr('common.pleaseTryAgain'));
    }
  }
  // Not forced: tr('common.maybeLater') keeps the plan on a private guest account they can link to Apple later.
  async function later() {
    setBusy(true);
    update({ pending: true });
    const { error } = await supabase.auth.signInAnonymously().catch((e: any) => ({ error: e }));
    if (error) {
      update({ pending: false });
      setBusy(false);
      Alert.alert(tr('intro.couldNotContinue'), error.message || tr('common.pleaseTryAgain'));
    }
  }
  const end = async () => {
    await clearIntro();
    done?.();
  };
  async function remind() {
    const p = await Notifications.getPermissionsAsync().catch(() => null);
    const ok =
      p?.granted || (await Notifications.requestPermissionsAsync().catch(() => null))?.granted;
    update({ remind: !!ok });
    next();
  }
  async function health() {
    if (healthKitAvailable()) {
      setBusy(true);
      try {
        await requestHealthAccess();
        update({ health: true });
      } catch {
      } finally {
        setBusy(false);
      }
    }
    next();
  }
  const appleButton = (label: 'in' | 'up') =>
    appleOk ? (
      <AppleAuthentication.AppleAuthenticationButton
        buttonType={AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN}
        buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
        cornerRadius={28}
        style={{ height: 56, width: '100%', opacity: busy ? 0.6 : 1 }}
        onPress={() => {
          if (!busy) void apple();
        }}
      />
    ) : (
      <TouchableOpacity accessibilityRole="button" onPress={() => void apple()} style={s.primary}>
        <Text style={s.primaryText}>
          {label === 'in' ? tr('common.continue') : tr('intro.saveMyPlan')}
        </Text>
      </TouchableOpacity>
    );
  const title = (t: string, green?: string, _center?: boolean) => (
    <Text accessibilityRole="header" lineBreakStrategyIOS="push-out" style={s.title}>
      {t}
      {green ? <Text style={{ color: C.teal }}>{green}</Text> : null}
    </Text>
  );
  const ring = (child: React.ReactNode, size = 230, bg = C.ring) => (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: bg,
        alignItems: 'center',
        justifyContent: 'center',
        alignSelf: 'center',
      }}
    >
      {child}
    </View>
  );
  const icon = require('./assets/branding/app-icon.png');

  const body = () => {
    switch (step) {
      case 'splash':
        return null;
      case 'welcome':
        return (
          <View style={s.center}>
            {ring(
              <Image
                source={icon}
                style={{ width: 230, height: 230, borderRadius: 115 }}
                accessibilityIgnoresInvertColors
              />
            )}
            {title(tr('intro.welcomeTo'), 'MoodPals', true)}
            <Text lineBreakStrategyIOS="push-out" style={s.sub}>
              {tr('intro.welcomeSubtitle')}
            </Text>
            <View style={{ flexDirection: 'row', gap: 10, alignSelf: 'stretch', marginTop: 6 }}>
              {(
                [
                  ['pulse', C.pink, tr('intro.featStress')],
                  ['timer', C.lilac, tr('intro.featScreenTime')],
                  ['mic', C.peach, tr('intro.featVoiceDiary')],
                ] as const
              ).map(([n, c, l]) => (
                <View key={l} style={s.feat}>
                  <Tile icon={n} color={c} size={44} glyph={24} />
                  <Text style={s.featText}>{l}</Text>
                </View>
              ))}
            </View>
          </View>
        );
      case 'intro':
        return (
          <>
            <View>
              {ring(
                <View style={s.watch}>
                  <Image
                    source={require('./assets/onboarding/watch-choice.png')}
                    style={{ width: 150, height: 183, borderRadius: 30 }}
                  />
                </View>,
                250
              )}
              <Tag
                icon="pulse"
                color={C.pink}
                text={tr('intro.tagStressCalm')}
                style={{ position: 'absolute', left: 0, top: 18 }}
              />
              <Tag
                icon="phone-portrait"
                color={C.lilac}
                text={tr('intro.tagMinLeft')}
                style={{ position: 'absolute', right: 0, bottom: 22 }}
              />
            </View>
            {title(tr('intro.madeForDevices'))}
            <View style={{ gap: 10 }}>
              <Row icon="pulse" color={C.pink} text={tr('intro.rowSpotStress')} />
              <Row icon="timer" color={C.lilac} text={tr('intro.rowScrollLess')} />
              <Row icon="mic" color={C.peach} text={tr('intro.rowTalkWithPal')} />
            </View>
          </>
        );
      case 'feel':
        return (
          <>
            {title(tr('intro.feelPrompt'))}
            <View style={{ gap: 10 }}>
              {FEEL.map((o) => (
                <Choice
                  key={o.id}
                  o={o}
                  on={d.feel.includes(o.id)}
                  onPress={() => toggle('feel', o.id)}
                />
              ))}
            </View>
          </>
        );
      case 'want':
        return (
          <>
            {title(tr('intro.wantPrompt'))}
            <View style={{ gap: 10 }}>
              {WANT.map((o) => (
                <Choice
                  key={o.id}
                  o={o}
                  on={d.want.includes(o.id)}
                  onPress={() => toggle('want', o.id)}
                />
              ))}
            </View>
          </>
        );
      case 'cheer':
        return (
          <>
            <View>
              {ring(<SuperdotMascot id="joy" size={200} />, 260)}
              {(
                [
                  ['leaf', C.mint, { left: 10, top: 16 }],
                  ['water', C.sky, { right: 12, top: 30 }],
                  ['moon', C.lilac, { left: 22, bottom: 30 }],
                  ['mic', C.peach, { right: 24, bottom: 24 }],
                ] as const
              ).map(([n, c, pos]) => (
                <View key={n} style={[{ position: 'absolute' }, pos]}>
                  <Tile icon={n} color={c} size={44} />
                </View>
              ))}
            </View>
            {title(tr('intro.notAloneTitle'))}
            <Text lineBreakStrategyIOS="push-out" style={s.sub}>
              {tr('intro.cheerSubtitle')}
            </Text>
            <View style={{ gap: 8 }}>
              <View style={s.tags}>
                <Tag icon="pulse" color={C.pink} text={tr('intro.tagStressChecks')} />
                <Tag icon="timer" color={C.lilac} text={tr('intro.tagScreenLimits')} />
              </View>
              <View style={s.tags}>
                <Tag icon="mic" color={C.peach} text={tr('intro.featVoiceDiary')} />
                <Tag icon="people" color={C.sky} text={tr('intro.tagFamily')} />
              </View>
            </View>
          </>
        );
      case 'helps': {
        const w = width - 44,
          cw = (w - 12) / 2,
          ch = Math.max(250, Math.min(400, height - 520)),
          ms = Math.round(Math.min(cw * 1.1, ch - 92)),
          cur = HELPS[page] ?? HELPS[0];
        return (
          <>
            <View style={{ alignItems: 'center', gap: 6 }}>
              <Text
                accessibilityRole="header"
                style={[s.title, { textAlign: 'center', fontSize: 32, lineHeight: 37 }]}
              >
                {tr(cur.h1)}
                {'\n'}
                {tr(cur.h2)}
              </Text>
              <Text lineBreakStrategyIOS="push-out" style={s.sub}>
                {tr(cur.sub)}
              </Text>
            </View>
            <ScrollView
              ref={helpsRef}
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              onScrollBeginDrag={() => {
                touched.current = Date.now();
              }}
              onMomentumScrollEnd={(e) => {
                touched.current = Math.max(touched.current, Date.now() - 2000);
                setPage(Math.round(e.nativeEvent.contentOffset.x / w));
              }}
              style={{ width: w, flexGrow: 0 }}
            >
              {HELPS.map((h, k) => (
                <View key={h.from} style={{ width: w, gap: 14 }}>
                  <View style={{ flexDirection: 'row', gap: 12 }}>
                    <HelpCard
                      tag={tr(h.fromTag)}
                      title={tr(h.from)}
                      desc={tr(h.fromDesc)}
                      pal={h.fromPal}
                      bg={h.fromBg}
                      size={ms}
                      height={ch}
                      delay={0}
                      live={k === page}
                      reduce={reduce}
                    />
                    <HelpCard
                      tag={tr(h.toTag)}
                      title={tr(h.to)}
                      desc={tr(h.toDesc)}
                      pal={h.toPal}
                      bg={C.ring}
                      size={ms}
                      height={ch}
                      delay={140}
                      live={k === page}
                      reduce={reduce}
                    />
                  </View>
                  <View style={s.helpLine}>
                    <Tile icon={h.icon} color={h.color} size={48} glyph={26} />
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={s.helpTitle}>{tr(h.title)}</Text>
                      <Text style={s.helpText}>{tr(h.line)}</Text>
                    </View>
                  </View>
                </View>
              ))}
            </ScrollView>
            <View style={s.dots}>
              {HELPS.map((_, n) => (
                <View key={n} style={[s.dot, n === page && s.dotOn]} />
              ))}
            </View>
          </>
        );
      }
      case 'hrv':
        return (
          <>
            <View style={{ alignItems: 'center' }}>
              <Tile icon="heart" color={C.pink} size={88} glyph={48} />
            </View>
            <Svg width="100%" height={56} viewBox="0 0 250 60" preserveAspectRatio="none">
              <Path
                d="M0 34 H60 L70 34 L78 10 L88 54 L96 34 H140 L150 34 L156 18 L166 50 L174 34 H250"
                stroke={C.teal}
                strokeWidth={3}
                fill="none"
                strokeLinejoin="round"
              />
            </Svg>
            {title(tr('intro.thisIsYour'), tr('intro.moodDot'), true)}
            <Text lineBreakStrategyIOS="push-out" style={s.sub}>
              {tr('intro.hrvSub')}
            </Text>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={[s.ba, { height: 170, backgroundColor: C.ring }]}>
                <Text style={s.baText}>{tr('intro.higherHrv')}</Text>
                <SuperdotMascot id="calm" size={104} animate={false} />
                <Text style={s.baSub}>{tr('intro.calmerLabel')}</Text>
              </View>
              <View style={[s.ba, { height: 170, backgroundColor: '#FFE1E8' }]}>
                <Text style={s.baText}>{tr('intro.lowerHrv')}</Text>
                <SuperdotMascot id="fear" size={104} animate={false} />
                <Text style={s.baSub}>{tr('intro.moreStressLabel')}</Text>
              </View>
            </View>
            <View style={[s.tags, { justifyContent: 'center' }]}>
              <Tag icon="create" color={C.lilac} text={tr('intro.changeAnytime')} />
              <Tag icon="people" color={C.sky} text={tr('intro.circleSeesIt')} />
            </View>
            <Text style={s.tiny}>{tr('intro.medicalDisclaimer')}</Text>
          </>
        );
      case 'ai':
        return (
          <>
            <View style={{ gap: 10, marginTop: 4 }}>
              {DEMO.map((m, k) => {
                const p = voicePal(m.pal),
                  on = demo === k,
                  mine = myPal === m.pal;
                return (
                  <TouchableOpacity
                    key={m.pal}
                    accessibilityRole="button"
                    accessibilityLabel={tr(mine ? 'intro.voiceA11yMine' : 'intro.voiceA11y', {
                      name: p.name,
                    })}
                    onPress={() => void pickPal(k)}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'flex-end',
                      gap: 8,
                      opacity: demo < 0 || on || k < demo ? 1 : 0.45,
                    }}
                  >
                    <Image source={p.photo} style={[s.demoFace, on && { borderColor: C.teal }]} />
                    <View
                      style={[s.bubble, { flex: 1 }, on && { borderWidth: 2, borderColor: C.teal }]}
                    >
                      <Text style={s.demoName}>
                        {p.name}
                        {on ? tr('intro.speaking') : mine ? tr('intro.yourPal') : ''}
                      </Text>
                      <Text style={s.bubbleText}>{tr(m.text)}</Text>
                    </View>
                    {mine ? (
                      <Ionicons
                        name="checkmark-circle"
                        size={22}
                        color={C.teal}
                        style={{ position: 'absolute', right: -4, top: -6 }}
                      />
                    ) : null}
                  </TouchableOpacity>
                );
              })}
              <Text style={[s.tiny, { marginTop: -2 }]}>{tr('intro.pickVoiceHint')}</Text>
              <Nudge on={!heard} reduce={reduce}>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={
                    demo >= 0
                      ? tr('intro.stopVoicesAccessibility')
                      : tr('intro.hearVoicesAccessibility')
                  }
                  onPress={() => {
                    setHeard(true);
                    if (demo >= 0) stopDemo();
                    else {
                      const run = ++demoRun.current;
                      void playDemo(0, run);
                    }
                  }}
                  style={s.demoBtn}
                >
                  <Tile icon={demo >= 0 ? 'stop' : 'play'} color={C.teal} size={34} glyph={18} />
                  <Text style={s.demoBtnText}>
                    {demo >= 0 ? tr('intro.stopVoicesBtn') : tr('intro.hearPalsBtn')}
                  </Text>
                </TouchableOpacity>
              </Nudge>
            </View>
            {title(tr('intro.talkToYour'), tr('intro.palDot'))}
            <Text lineBreakStrategyIOS="push-out" style={s.sub}>
              {tr('intro.talkPalSub')}
            </Text>
            <View style={s.tags}>
              <Tag icon="chatbubbles" color={C.sky} text={tr('intro.tagChat')} />
              <Tag icon="call" color={C.mint} text={tr('intro.tagVoiceCalls')} />
              <Tag icon="book" color={C.peach} text={tr('intro.featVoiceDiary')} />
            </View>
          </>
        );
      case 'privacy':
        return (
          <>
            <View style={{ height: 190, alignItems: 'center', justifyContent: 'center' }}>
              {ring(<Tile icon="shield-checkmark" color={C.teal} size={84} glyph={44} />, 170)}
              <View style={{ position: 'absolute', left: 44, top: 18 }}>
                <Tile icon="heart" color={C.pink} size={50} glyph={26} />
              </View>
              <View style={{ position: 'absolute', right: 44, bottom: 14 }}>
                <Tile icon="cloud" color={C.sky} size={50} glyph={26} />
              </View>
            </View>
            {title(tr('intro.privacyFirstTitle'), tr('intro.firstDot'))}
            <View style={{ gap: 10 }}>
              <Row icon="lock-closed" color={C.teal} text={tr('intro.privacyAccountPrivate')} />
              <Row icon="sparkles" color={C.lilac} text={tr('intro.privacyPalReads')} />
              <Row icon="heart" color={C.pink} text={tr('intro.privacyAppleHealthConsent')} />
              <Row icon="trash" color={C.peach} text={tr('intro.privacyDeleteAnytime')} />
            </View>
            <Text
              style={[s.tiny, { textDecorationLine: 'underline' }]}
              onPress={() => void Linking.openURL('https://moodpals.com/privacy')}
            >
              {tr('intro.readPrivacyPolicy')}
            </Text>
          </>
        );
      case 'goals':
        return (
          <>
            {title(tr('intro.goalsTitle'))}
            <Text lineBreakStrategyIOS="push-out" style={s.sub}>
              {tr('intro.goalsSub')}
            </Text>
            <View style={s.grid}>
              {GOALS.map((g) => (
                <TouchableOpacity
                  key={g.k}
                  accessibilityRole="button"
                  accessibilityLabel={tr('intro.goalA11y', {
                    label: tr(g.label),
                    value: g.fmt(d.t[g.k]),
                  })}
                  onPress={() => setEdit(g.k)}
                  style={s.goal}
                >
                  <Tile icon={g.icon} color={g.color} size={44} glyph={24} />
                  <View style={{ flex: 1 }} />
                  <Text style={s.goalLabel}>{tr(g.label)}</Text>
                  <View style={s.goalRow}>
                    <Text style={s.goalValue}>{g.fmt(d.t[g.k])}</Text>
                    <Ionicons name="chevron-forward" size={18} color={C.teal} />
                  </View>
                </TouchableOpacity>
              ))}
              <View style={s.goal}>
                <Tile icon="people" color={C.teal} size={44} glyph={24} />
                <View style={{ flex: 1 }} />
                <Text style={s.goalLabel}>{tr('intro.childrenScreenTime')}</Text>
                <Text style={[s.goalValue, { fontSize: 16 }]}>{tr('intro.setInFamily')}</Text>
              </View>
            </View>
          </>
        );
      case 'remind':
        return (
          <>
            <View>
              {ring(
                <View style={s.watch}>
                  <Image
                    source={require('./assets/onboarding/watch-breathe.png')}
                    style={{ width: 150, height: 183, borderRadius: 30 }}
                  />
                </View>,
                250
              )}
              <View style={s.toast}>
                <Tile icon="notifications" color={C.teal} size={26} glyph={15} />
                <Text style={s.toastText}>{tr('intro.breathToast')}</Text>
              </View>
              <Tag
                icon="water"
                color={C.sky}
                text={tr('intro.tagDrinkWater')}
                style={{ position: 'absolute', left: 0, bottom: 20 }}
              />
            </View>
            {title(tr('intro.nudgeTitle'))}
            <Text lineBreakStrategyIOS="push-out" style={s.sub}>
              {tr('intro.remindSub')}
            </Text>
            <View style={s.tags}>
              <Tag icon="leaf" color={C.mint} text={tr('intro.goalBreathe')} />
              <Tag icon="water" color={C.sky} text={tr('intro.goalWater')} />
              <Tag icon="happy" color={C.peach} text={tr('intro.tagCheckIn')} />
            </View>
          </>
        );
      case 'health':
        return (
          <>
            <View>
              {ring(
                ring(<Tile icon="fitness" color={C.teal} size={84} glyph={40} />, 160, '#C2EBD8'),
                250
              )}
              <View style={{ position: 'absolute', left: 30, top: 20 }}>
                <Tile icon="heart" color={C.pink} size={44} />
              </View>
              <View style={{ position: 'absolute', right: 36, bottom: 24 }}>
                <Tile icon="moon" color={C.lilac} size={44} />
              </View>
            </View>
            {title(tr('intro.connectTitle'), tr('intro.appleHealthDot'))}
            <Text lineBreakStrategyIOS="push-out" style={s.sub}>
              {tr('intro.healthSub')}
            </Text>
            <View style={{ gap: 8 }}>
              <View style={s.tags}>
                <Tag icon="pulse" color={C.pink} text={tr('intro.hrvTag')} />
                <Tag icon="heart" color={C.pink} text={tr('intro.tagHeartRate')} />
              </View>
              <View style={s.tags}>
                <Tag icon="moon" color={C.lilac} text={tr('intro.goalSleep')} />
                <Tag icon="walk" color={C.peach} text={tr('intro.goalSteps')} />
              </View>
            </View>
          </>
        );
      case 'letsgo':
        return <LetsGo />;
      case 'plans':
        return null;
      case 'save':
        return (
          <>
            {ring(<Image source={icon} style={{ width: 220, height: 220, borderRadius: 110 }} />)}
            {title(
              signedIn ? tr('intro.planReadyTitle') : tr('intro.planReadyTitle'),
              undefined,
              true
            )}
            {!signedIn ? (
              <Text lineBreakStrategyIOS="push-out" style={s.sub}>
                {tr('intro.signInKeepDevices')}
              </Text>
            ) : null}
            <View style={{ gap: 10 }}>
              {(
                [
                  ['watch', C.pink, tr('intro.stressChecksWatch')],
                  ['flag', C.peach, tr('intro.sixDailyGoals')],
                  ...(d.remind ? [['notifications', C.lilac, tr('intro.remindersOn')]] : []),
                ] as [Ion, string, string][]
              ).map(([n, c, t]) => (
                <Row key={t} icon={n} color={c} text={t} done />
              ))}
            </View>
          </>
        );
    }
  };
  const g = edit ? GOALS.find((x) => x.k === edit)! : null;
  const foot = () => {
    if (busy && step !== 'health')
      return (
        <View style={[s.primary, { backgroundColor: C.tealDark }]}>
          <ActivityIndicator color="#fff" />
        </View>
      );
    switch (step) {
      case 'splash':
        return null;
      case 'welcome':
        return (
          <>
            <TouchableOpacity accessibilityRole="button" onPress={next} style={s.primary}>
              <Text style={s.primaryText}>{tr('intro.startBtn')}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              accessibilityRole="button"
              onPress={() => void apple()}
              style={s.linkRow}
            >
              <Text style={s.link}>
                {tr('intro.alreadyMember')}{' '}
                <Text style={{ color: C.teal }}>
                  {appleOk ? tr('intro.signInWithAppleSpaced') : tr('intro.signInBtn')}
                </Text>
              </Text>
            </TouchableOpacity>
            {onLinkDevice || onEmail ? (
              <TouchableOpacity
                accessibilityRole="button"
                onPress={() => setOther(true)}
                hitSlop={8}
                style={[s.alt, { alignSelf: 'center', minHeight: 30 }]}
              >
                <Text style={s.altText}>{tr('intro.otherSignInWays')}</Text>
                <Ionicons name="chevron-up" size={14} color={C.teal} />
              </TouchableOpacity>
            ) : null}
          </>
        );
      case 'remind':
        return (
          <>
            <TouchableOpacity
              accessibilityRole="button"
              onPress={() => void remind()}
              style={s.primary}
            >
              <Text style={s.primaryText}>{tr('intro.turnOnReminders')}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              accessibilityRole="button"
              onPress={() => {
                update({ remind: false });
                next();
              }}
              style={s.linkRow}
            >
              <Text style={s.link}>{tr('intro.notNow')}</Text>
            </TouchableOpacity>
          </>
        );
      // Apple requires the Health explainer to always lead to the permission sheet, so there is no Skip.
      case 'health':
        return (
          <TouchableOpacity
            accessibilityRole="button"
            disabled={busy}
            onPress={() => void health()}
            style={s.primary}
          >
            {busy ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={s.primaryText}>
                {healthKitAvailable() ? tr('intro.connectAppleHealthBtn') : tr('common.continue')}
              </Text>
            )}
          </TouchableOpacity>
        );
      case 'save':
        return signedIn ? (
          <TouchableOpacity
            accessibilityRole="button"
            onPress={() => void finish(d)}
            style={s.primary}
          >
            <Text style={s.primaryText}>{tr('intro.saveMyPlan')}</Text>
          </TouchableOpacity>
        ) : (
          <>
            {appleButton('up')}
            {appleOk ? (
              <TouchableOpacity
                accessibilityRole="button"
                onPress={() => void later()}
                style={s.linkRow}
              >
                <Text style={s.link}>{tr('common.maybeLater')}</Text>
              </TouchableOpacity>
            ) : null}
          </>
        );
      case 'helps':
        return <PressButton label={tr('common.continue')} onPress={next} />;
      case 'letsgo':
        return (
          <Pulse>
            <TouchableOpacity accessibilityRole="button" onPress={next} style={s.primary}>
              <Text style={s.primaryText}>{tr('intro.letsGoBtn')}</Text>
            </TouchableOpacity>
          </Pulse>
        );
      case 'plans':
        return null;
      default:
        return (
          <TouchableOpacity accessibilityRole="button" onPress={next} style={s.primary}>
            <Text style={s.primaryText}>
              {step === 'intro'
                ? tr('intro.learnMoreBtn')
                : step === 'cheer'
                  ? tr('intro.showMeBtn')
                  : step === 'goals'
                    ? tr('intro.looksGoodBtn')
                    : tr('common.continue')}
            </Text>
          </TouchableOpacity>
        );
    }
  };
  return (
    <View style={s.root}>
      <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
        <Defs>
          <LinearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#F7FCF9" />
            <Stop offset="1" stopColor="#DDF3E7" />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#bg)" />
      </Svg>
      {step === 'splash' ? (
        <Splash onDone={next} />
      ) : step === 'plans' ? (
        signedIn ? (
          <Plans onClose={() => void end()} />
        ) : null
      ) : (
        <>
          {step !== 'welcome' && step !== 'letsgo' ? (
            <View style={s.top}>
              {i > 0 ? (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={tr('common.back')}
                  hitSlop={10}
                  onPress={() => go(i - 1)}
                  style={s.back}
                >
                  <Ionicons name="chevron-back" size={20} color={C.ink} />
                </TouchableOpacity>
              ) : (
                <View style={{ width: 36 }} />
              )}
              <View
                style={s.bar}
                accessibilityLabel={tr('intro.stepOf', { n: i + 1, total: steps.length })}
              >
                <Animated.View
                  style={[
                    s.barFill,
                    {
                      width: prog.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }),
                    },
                  ]}
                />
              </View>
            </View>
          ) : null}
          <ScrollView
            contentContainerStyle={[
              s.content,
              step === 'welcome' && { paddingTop: 70, justifyContent: 'center' },
              step === 'letsgo' && { justifyContent: 'center' },
            ]}
            showsVerticalScrollIndicator={false}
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
            {foot()}
            {step === 'welcome' ? (
              <Text style={s.terms}>{tr('intro.termsPrivacyAgreement')}</Text>
            ) : null}
          </View>
        </>
      )}
      <Modal
        visible={other}
        transparent
        animationType="slide"
        onRequestClose={() => setOther(false)}
      >
        <TouchableOpacity activeOpacity={1} onPress={() => setOther(false)} style={s.backdrop}>
          <SwipeSheet onClose={() => setOther(false)}>
            <TouchableOpacity
              activeOpacity={1}
              style={[s.sheet, { alignItems: 'stretch', gap: 12 }]}
            >
              <Text style={[s.sheetTitle, { textAlign: 'center' }]}>
                {tr('intro.otherSignInWays')}
              </Text>
              {(
                [
                  [
                    'people',
                    C.lilac,
                    tr('intro.signInFamilyDevice'),
                    tr('intro.linkChildDevice'),
                    onLinkDevice,
                  ],
                  ['mail', C.sky, tr('intro.signInEmail'), tr('intro.forEmailMembers'), onEmail],
                ] as const
              ).map(([n, c, t, sub, fn]) =>
                fn ? (
                  <TouchableOpacity
                    key={t}
                    accessibilityRole="button"
                    onPress={() => {
                      setOther(false);
                      fn();
                    }}
                    style={s.otherRow}
                  >
                    <Tile icon={n} color={c} size={44} glyph={22} />
                    <View style={{ flex: 1 }}>
                      <Text style={s.otherTitle}>{t}</Text>
                      <Text style={s.otherSub}>{sub}</Text>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color={C.muted} />
                  </TouchableOpacity>
                ) : null
              )}
              <TouchableOpacity
                accessibilityRole="button"
                onPress={() => setOther(false)}
                style={s.linkRow}
              >
                <Text style={s.link}>{tr('common.cancel')}</Text>
              </TouchableOpacity>
            </TouchableOpacity>
          </SwipeSheet>
        </TouchableOpacity>
      </Modal>
      <Modal visible={!!g} transparent animationType="slide" onRequestClose={() => setEdit(null)}>
        <TouchableOpacity activeOpacity={1} onPress={() => setEdit(null)} style={s.backdrop}>
          <SwipeSheet onClose={() => setEdit(null)}>
            {g ? (
              <TouchableOpacity activeOpacity={1} style={s.sheet}>
                <Text style={s.sheetTitle}>{tr(g.label)}</Text>
                <Dial
                  value={d.t[g.k]}
                  min={g.min}
                  max={g.max}
                  step={g.step}
                  color={g.color}
                  label={tr('intro.goalDial', { label: tr(g.label) })}
                  format={g.fmt}
                  onChange={(v) => update({ t: { ...d.t, [g.k]: v } })}
                  onDrag={() => {}}
                >
                  <Tile icon={g.icon} color={g.color} size={72} glyph={40} />
                </Dial>
                <TouchableOpacity
                  accessibilityRole="button"
                  onPress={() => setEdit(null)}
                  style={[s.primary, { alignSelf: 'stretch' }]}
                >
                  <Text style={s.primaryText}>{tr('intro.saveBtn')}</Text>
                </TouchableOpacity>
              </TouchableOpacity>
            ) : null}
          </SwipeSheet>
        </TouchableOpacity>
      </Modal>
    </View>
  );
}

function HelpCard({
  tag,
  title,
  desc,
  pal,
  bg,
  size,
  height,
  delay,
  live,
  reduce,
}: {
  tag: string;
  title: string;
  desc: string;
  pal: string;
  bg: string;
  size: number;
  height: number;
  delay: number;
  live: boolean;
  reduce: boolean;
}) {
  const v = useRef(new Animated.Value(reduce ? 1 : 0)).current;
  useEffect(() => {
    if (reduce) {
      v.setValue(1);
      return;
    }
    Animated.timing(v, {
      toValue: 1,
      duration: 420,
      delay,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, []);
  return (
    <Animated.View
      style={[
        s.helpCard,
        {
          height,
          backgroundColor: bg,
          opacity: v,
          transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) }],
        },
      ]}
    >
      <Text style={s.helpTag}>{tag.toLocaleUpperCase(locale())}</Text>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <SuperdotMascot id={pal} size={size} animate={live && !reduce} />
      </View>
      <Text style={s.helpCardTitle}>{title}</Text>
      <Text style={s.helpCardDesc}>{desc}</Text>
    </Animated.View>
  );
}
function PressButton({ label, onPress }: { label: string; onPress: () => void }) {
  const v = useRef(new Animated.Value(1)).current;
  const to = (n: number) =>
    Animated.spring(v, { toValue: n, speed: 40, bounciness: 6, useNativeDriver: true }).start();
  return (
    <Animated.View style={{ transform: [{ scale: v }] }}>
      <TouchableOpacity
        accessibilityRole="button"
        activeOpacity={0.9}
        onPressIn={() => to(0.96)}
        onPressOut={() => to(1)}
        onPress={() => {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
          onPress();
        }}
        style={s.primary}
      >
        <Text style={s.primaryText}>{label}</Text>
      </TouchableOpacity>
    </Animated.View>
  );
}
// The button gently grows and shrinks until it's used.
function Nudge({
  on,
  reduce,
  children,
}: {
  on: boolean;
  reduce: boolean;
  children: React.ReactNode;
}) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!on || reduce) {
      v.setValue(0);
      return;
    }
    const a = Animated.loop(
      Animated.sequence([
        Animated.timing(v, {
          toValue: 1,
          duration: 650,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(v, {
          toValue: 0,
          duration: 650,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );
    a.start();
    return () => a.stop();
  }, [on, reduce]);
  return (
    <Animated.View
      style={{
        alignSelf: 'center',
        transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 1.07] }) }],
      }}
    >
      {children}
    </Animated.View>
  );
}
function Pulse({ children }: { children: React.ReactNode }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const a = Animated.loop(
      Animated.sequence([
        Animated.timing(v, {
          toValue: 1,
          duration: 700,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(v, {
          toValue: 0,
          duration: 700,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );
    a.start();
    return () => a.stop();
  }, []);
  return (
    <Animated.View
      style={{
        transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 1.04] }) }],
      }}
    >
      {children}
    </Animated.View>
  );
}
const BITS = [C.pink, C.lilac, C.sky, C.peach, C.mint, '#F7C948'];
function LetsGo() {
  const { width } = useWindowDimensions();
  const rain = useRef(new Animated.Value(0)).current,
    hop = useRef(new Animated.Value(0)).current;
  // One looping clock, offset per piece, so the confetti falls continuously.
  const fall = useRef(
    Array.from({ length: 16 }, (_, k) => Animated.modulo(Animated.add(rain, k / 16), 1))
  ).current;
  useEffect(() => {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    const a = Animated.parallel([
      Animated.loop(
        Animated.sequence([
          Animated.timing(hop, {
            toValue: 1,
            duration: 420,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.timing(hop, {
            toValue: 0,
            duration: 420,
            easing: Easing.in(Easing.quad),
            useNativeDriver: true,
          }),
        ])
      ),
      Animated.loop(
        Animated.timing(rain, {
          toValue: 1,
          duration: 3200,
          easing: Easing.linear,
          useNativeDriver: true,
        })
      ),
    ]);
    a.start();
    return () => a.stop();
  }, []);
  return (
    <View style={{ alignItems: 'center', gap: 18 }}>
      <View
        style={{
          width: 270,
          height: 270,
          borderRadius: 135,
          backgroundColor: C.ring,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Animated.View
          style={{
            transform: [
              { translateY: hop.interpolate({ inputRange: [0, 1], outputRange: [0, -22] }) },
            ],
          }}
        >
          <SuperdotMascot id="joy" size={210} />
        </Animated.View>
      </View>
      <Text accessibilityRole="header" style={[s.title, { textAlign: 'center' }]}>
        {tr('intro.allSetTitle')}
      </Text>
      <Text lineBreakStrategyIOS="push-out" style={s.sub}>
        {tr('intro.allSetSubtitle')}
      </Text>
      <View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { top: -40, height: 420, overflow: 'visible' }]}
      >
        {fall.map((f, k) => (
          <Animated.View
            key={k}
            style={{
              position: 'absolute',
              left: (k * 53) % (width - 60),
              width: 12,
              height: k % 2 ? 12 : 18,
              borderRadius: 3,
              backgroundColor: BITS[k % BITS.length],
              opacity: f.interpolate({ inputRange: [0, 0.05, 0.8, 1], outputRange: [0, 1, 1, 0] }),
              transform: [
                { translateY: f.interpolate({ inputRange: [0, 1], outputRange: [-20, 400] }) },
                {
                  rotate: f.interpolate({
                    inputRange: [0, 1],
                    outputRange: ['0deg', (k % 2 ? '-' : '') + '300deg'],
                  }),
                },
              ],
            }}
          />
        ))}
      </View>
    </View>
  );
}
const PERKS: { icon: Ion; color: string; text: StringKey }[] = [
  { icon: 'call', color: C.mint, text: 'intro.featureTalkTime' },
  { icon: 'timer', color: C.lilac, text: 'intro.featureScreenLimits' },
  { icon: 'stats-chart', color: C.sky, text: 'intro.featureTrends' },
  ...(FEATURE_FLAGS.childMoodProfiles
    ? [{ icon: 'watch' as Ion, color: C.peach, text: 'intro.featureFamilyWatches' as StringKey }]
    : []),
  { icon: 'sparkles', color: C.pink, text: 'intro.featureAiReflections' },
];
// The plans after onboarding and in the app; the X (top left) closes on the free plan.
export function Plans({
  onClose,
  top = Platform.OS === 'ios' ? 60 : 30,
}: {
  onClose: () => void;
  top?: number;
}) {
  useLang();
  const { prices, purchase, restore, isPlus, plansLoaded, available } = usePlus();
  const guest = useIsGuest();
  const [plan, setPlan] = useState<PlusPlan>('annual'),
    [busy, setBusy] = useState(false),
    [showAllPlans, setShowAllPlans] = useState(false),
    [showCompare, setShowCompare] = useState(false);
  const plans = (['annual', 'monthly', 'weekly'] as PlusPlan[]).filter(
    (p) => PLUS_MOCKUP || !plansLoaded || available.includes(p)
  );
  const primaryPlans = plans.filter((p) => p !== 'weekly');
  const displayedPrimaryPlans = primaryPlans.length > 0 ? primaryPlans : plans;
  const hasExtraWeekly = primaryPlans.length > 0 && plans.includes('weekly');
  // Only the yearly plan has a free trial.
  const trialOf = (p: PlusPlan) =>
    prices[p].trialDays ?? (PLUS_MOCKUP && p === 'annual' ? 7 : undefined);
  const x = prices[plan],
    trial = trialOf(plan);
  const trialOn = !!trial;
  const toggleTrial = (on: boolean) => {
    void Haptics.selectionAsync().catch(() => {});
    if (on && plans.includes('annual') && trialOf('annual')) setPlan('annual');
    else if (!on && plans.includes('monthly')) setPlan('monthly');
  };
  async function buy() {
    setBusy(true);
    try {
      // Purchases belong to a real account, so guests link Apple first (same user, nothing lost).
      if (guest && (await appleAvailable()) && (await linkApple()) !== 'linked') return;
      if (await purchase(plan)) onClose();
    } catch (e: any) {
      Alert.alert(tr('intro.signInWithApple'), e?.message || tr('common.pleaseTryAgain'));
    } finally {
      setBusy(false);
    }
  }
  const renderPlanCard = (p: PlusPlan, fullWidth = false) => {
    const q = prices[p],
      on = plan === p,
      pTrial = trialOf(p);
    return (
      <TouchableOpacity
        key={p}
        accessibilityRole="radio"
        accessibilityState={{ checked: on }}
        accessibilityLabel={tr('intro.planA11y', {
          label: q.label,
          price: q.price,
          period: q.period,
        })}
        onPress={() => {
          setPlan(p);
          void Haptics.selectionAsync().catch(() => {});
        }}
        style={[
          s.planCardV2,
          fullWidth ? { width: '100%' } : { flex: 1 },
          on && s.planOn,
        ]}
      >
        {p === 'annual' || p === 'weekly' ? (
          <View style={s.popular}>
            <Text style={s.popularText}>
              {p === 'annual' ? tr('intro.mostPopularSaveBadge') : tr('intro.noCommitmentBadge')}
            </Text>
          </View>
        ) : null}
        <View
          style={{
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <Text style={s.planLabel}>{q.label}</Text>
          <Ionicons
            name={on ? 'checkmark-circle' : 'ellipse-outline'}
            size={21}
            color={on ? '#2F9E8F' : '#BFD9CC'}
          />
        </View>
        <Text style={s.planPrice}>{q.price}</Text>
        <Text style={s.planSub} numberOfLines={2}>
          {p === 'weekly'
            ? tr('intro.payAsYouGo')
            : pTrial
              ? q.perMonth
                ? tr('intro.trialPerMonth', { n: pTrial, m: q.perMonth })
                : tr('intro.trialDays', { n: pTrial })
              : tr('intro.perPeriod', { period: q.period })}
        </Text>
        {q.perDay ? (
          <Text style={s.planDay}>{tr('intro.perDayPrice', { p: q.perDay })}</Text>
        ) : null}
      </TouchableOpacity>
    );
  };
  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        contentContainerStyle={{
          paddingTop: top,
          paddingBottom: 24,
          gap: 14,
          paddingHorizontal: 20,
        }}
        showsVerticalScrollIndicator={false}
      >
        <View
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
        >
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={tr('common.close')}
            hitSlop={12}
            onPress={onClose}
            style={s.back}
          >
            <Ionicons name="close" size={20} color={C.ink} />
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="button"
            onPress={() => setShowCompare((v) => !v)}
            style={s.comparePill}
          >
            <Ionicons
              name={showCompare ? 'close-circle-outline' : 'list-outline'}
              size={15}
              color="#2F9E8F"
            />
            <Text style={s.comparePillText}>
              {showCompare ? tr('intro.backToPlans') : tr('intro.compareFreeVsPlus')}
            </Text>
          </TouchableOpacity>
        </View>

        {showCompare ? (
          <View style={s.compareCard}>
            <Text style={s.compareTitle}>{tr('intro.whatYouUnlockWithPlus')}</Text>
            <Text style={s.compareSub}>{tr('intro.whatYouUnlockSub')}</Text>
            <View style={s.compareHeaderRow}>
              <Text style={[s.compareCellLabel, { flex: 1.8 }]} />
              <Text style={s.compareHead}>{tr('plusPaywall.free')}</Text>
              <Text style={[s.compareHead, { color: '#2F9E8F' }]}>Plus</Text>
            </View>
            {PLAN_FEATURES().map((f) => (
              <View key={f.label} style={s.compareRow}>
                <Text style={s.compareCellLabel}>{f.label}</Text>
                <View style={s.compareCol}>
                  {typeof f.free === 'string' ? (
                    <Text style={s.compareValMuted}>{f.free}</Text>
                  ) : (
                    <Ionicons
                      name={f.free ? 'checkmark-circle' : 'remove'}
                      size={17}
                      color={f.free ? '#6CCBB0' : '#C3CDC8'}
                    />
                  )}
                </View>
                <View style={s.compareCol}>
                  {typeof f.plus === 'string' ? (
                    <Text style={s.compareValPlus}>{f.plus}</Text>
                  ) : (
                    <Ionicons
                      name={f.plus ? 'checkmark-circle' : 'remove'}
                      size={17}
                      color={f.plus ? '#2F9E8F' : '#C3CDC8'}
                    />
                  )}
                </View>
              </View>
            ))}
          </View>
        ) : (
          <>
            <View style={{ alignItems: 'center', gap: 8 }}>
              {ringView(<SuperdotMascot id="joy" size={116} />, 142)}
              <View style={s.proofPill}>
                <Text style={s.proofText}>{tr('intro.socialProofBadge')}</Text>
              </View>
              <Text style={s.paywallHeadline}>{tr('intro.paywallHeadline')}</Text>
            </View>

            <View style={{ flexDirection: 'row', gap: 10, paddingTop: 10 }}>
              {displayedPrimaryPlans.map((p) => renderPlanCard(p))}
            </View>

            {hasExtraWeekly ? (
              showAllPlans ? (
                <View style={{ gap: 8, paddingTop: 6 }}>
                  {renderPlanCard('weekly', true)}
                  <TouchableOpacity
                    accessibilityRole="button"
                    onPress={() => {
                      setShowAllPlans(false);
                      if (plan === 'weekly' && primaryPlans.length > 0) setPlan(primaryPlans[0]);
                    }}
                    style={{ alignSelf: 'center', paddingVertical: 4 }}
                  >
                    <Text style={s.tinyLink}>{tr('intro.hideExtraPlans')}</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <TouchableOpacity
                  accessibilityRole="button"
                  onPress={() => setShowAllPlans(true)}
                  style={{ alignSelf: 'center', paddingVertical: 2 }}
                >
                  <Text style={s.tinyLink}>{tr('intro.viewAllPlans')}</Text>
                </TouchableOpacity>
              )
            ) : null}

            {plans.includes('annual') && plans.includes('monthly') && !!trialOf('annual') ? (
              <View style={s.trialToggleCard}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={s.trialToggleTitle}>{tr('intro.enableFreeTrialToggle')}</Text>
                  <Text style={s.trialToggleSub}>
                    {trialOn ? tr('intro.enableFreeTrialSub') : tr('intro.enableFreeTrialOffSub')}
                  </Text>
                </View>
                <Switch
                  value={trialOn}
                  onValueChange={toggleTrial}
                  trackColor={{ false: '#D8E3DE', true: '#2F9E8F' }}
                  thumbColor="#FFFFFF"
                  accessibilityLabel={tr('intro.enableFreeTrialToggle')}
                />
              </View>
            ) : null}

            {trialOn ? (
              <View style={s.fairTrialCard}>
                <Text style={s.fairTrialHeading}>{tr('intro.fairTrialTitle')}</Text>
                <View style={s.fairTrialStep}>
                  <View style={[s.fairTrialDot, { backgroundColor: '#2F9E8F' }]} />
                  <View style={{ flex: 1 }}>
                    <Text style={s.fairTrialStepTitle}>{tr('intro.fairTrialDay1Title')}</Text>
                    <Text style={s.fairTrialStepSub}>{tr('intro.fairTrialDay1Sub')}</Text>
                  </View>
                </View>
                <View style={s.fairTrialStep}>
                  <View style={[s.fairTrialDot, { backgroundColor: '#7C5CBF' }]} />
                  <View style={{ flex: 1 }}>
                    <Text style={s.fairTrialStepTitle}>{tr('intro.fairTrialDay5Title')}</Text>
                    <Text style={s.fairTrialStepSub}>{tr('intro.fairTrialDay5Sub')}</Text>
                  </View>
                </View>
                <View style={s.fairTrialStep}>
                  <View style={[s.fairTrialDot, { backgroundColor: '#5D556E' }]} />
                  <View style={{ flex: 1 }}>
                    <Text style={s.fairTrialStepTitle}>
                      {tr('intro.fairTrialDay7Title', { price: x.price, period: x.period })}
                    </Text>
                    <Text style={s.fairTrialStepSub}>{tr('intro.fairTrialDay7Sub')}</Text>
                  </View>
                </View>
              </View>
            ) : null}

            <View style={{ gap: 9 }}>
              {PERKS.map((b) => (
                <Row key={b.text} icon={b.icon} color={b.color} text={tr(b.text)} />
              ))}
            </View>
          </>
        )}
      </ScrollView>
      <View style={s.footer}>
        <Text style={s.familyCoverageNote}>{tr('intro.coversPersonalAndFamily')}</Text>
        <TouchableOpacity
          accessibilityRole="button"
          disabled={busy || isPlus}
          onPress={() => void buy()}
          style={[s.primaryV2, (busy || isPlus) && { opacity: 0.6 }]}
        >
          {busy ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={s.primaryText}>
              {isPlus
                ? tr('intro.youHavePlus')
                : trial
                  ? tr('intro.startSevenDayFreeTrial')
                  : tr('intro.upgradeNowBtn')}
            </Text>
          )}
        </TouchableOpacity>
        <Text style={s.terms}>
          {trial
            ? tr('intro.trialThen', { n: trial, price: x.price, period: x.period })
            : tr('intro.cancelAnytime')}
        </Text>
        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 18 }}>
          <Text
            style={s.tinyLink}
            onPress={() => {
              setBusy(true);
              void restore().then((ok) => {
                setBusy(false);
                if (ok) onClose();
                else
                  Alert.alert(tr('intro.nothingToRestoreTitle'), tr('intro.nothingToRestoreMsg'));
              });
            }}
          >
            {tr('intro.restorePurchases')}
          </Text>
          <Text
            style={s.tinyLink}
            onPress={() => void Linking.openURL('https://moodpals.com/terms')}
          >
            {tr('intro.termsLink')}
          </Text>
          <Text
            style={s.tinyLink}
            onPress={() => void Linking.openURL('https://moodpals.com/privacy')}
          >
            {tr('intro.privacyLink')}
          </Text>
        </View>
      </View>
    </View>
  );
}
const ringView = (child: React.ReactNode, size: number) => (
  <View
    style={{
      width: size,
      height: size,
      borderRadius: size / 2,
      backgroundColor: C.ring,
      alignItems: 'center',
      justifyContent: 'center',
    }}
  >
    {child}
  </View>
);

const shadow = {
  shadowColor: C.line,
  shadowOpacity: 1,
  shadowRadius: 0,
  shadowOffset: { width: 0, height: 4 },
};
const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F7FCF9' },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 22,
    paddingTop: Platform.OS === 'ios' ? 62 : 32,
  },
  back: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow,
  },
  bar: { flex: 1, height: 8, borderRadius: 4, backgroundColor: C.line, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 4, backgroundColor: C.teal },
  content: { padding: 22, paddingTop: 26, flexGrow: 1 },
  center: { alignItems: 'center', gap: 14 },
  title: { fontFamily: F, fontSize: 28, lineHeight: 33, color: C.ink, textAlign: 'center' },
  sub: { fontSize: 16, lineHeight: 23, fontWeight: '600', color: C.muted, textAlign: 'center' },
  altRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    minHeight: 30,
  },
  alt: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  altText: { fontSize: 13, fontWeight: '800', color: C.teal },
  sep: { color: '#B8B1CC', fontSize: 14, fontWeight: '900' },
  terms: { fontSize: 11, lineHeight: 15, fontWeight: '600', color: '#A39DB8', textAlign: 'center' },
  otherRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#fff',
    borderRadius: 20,
    padding: 12,
  },
  otherTitle: { fontSize: 16, fontWeight: '800', color: C.ink },
  otherSub: { fontSize: 12, fontWeight: '600', color: C.muted, marginTop: 2 },
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 6,
    paddingRight: 12,
    shadowColor: C.line,
    shadowOpacity: 1,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 3 },
  },
  tagText: { fontSize: 13, fontWeight: '800', color: C.ink },
  tags: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#fff',
    borderRadius: 18,
    padding: 10,
    shadowColor: C.line,
    shadowOpacity: 1,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 3 },
  },
  rowText: { flex: 1, fontSize: 15, lineHeight: 20, fontWeight: '700', color: C.ink },
  bubble: {
    backgroundColor: '#fff',
    borderRadius: 20,
    borderBottomLeftRadius: 6,
    padding: 12,
    shadowColor: C.line,
    shadowOpacity: 1,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 3 },
  },
  bubbleText: { fontSize: 15, lineHeight: 21, fontWeight: '600', color: C.ink },
  bubbleMe: {
    alignSelf: 'flex-end',
    backgroundColor: C.teal,
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 6,
    maxWidth: '80%',
  },
  bubbleMeText: { fontSize: 15, fontWeight: '700', color: '#fff' },
  baSub: { fontSize: 13, fontWeight: '800', color: C.muted },
  goalRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  planCard: {
    width: 164,
    backgroundColor: '#fff',
    borderRadius: 22,
    padding: 14,
    gap: 4,
    borderWidth: 2,
    borderColor: '#fff',
    shadowColor: C.line,
    shadowOpacity: 1,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 4 },
  },
  planCardV2: {
    backgroundColor: '#fff',
    borderRadius: 22,
    padding: 14,
    paddingTop: 18,
    gap: 4,
    borderWidth: 2,
    borderColor: '#E2EFE8',
    shadowColor: C.line,
    shadowOpacity: 1,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 4 },
  },
  planOn: { borderColor: '#2F9E8F', backgroundColor: C.on, shadowColor: '#9ED8C9' },
  proofPill: {
    backgroundColor: '#E3F7EE',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  proofText: { fontSize: 12, fontWeight: '800', color: '#1F7A57' },
  paywallHeadline: {
    fontFamily: F,
    fontSize: 23,
    lineHeight: 28,
    color: C.ink,
    textAlign: 'center',
    paddingHorizontal: 6,
  },
  comparePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    paddingHorizontal: 12,
    minHeight: 36,
    borderWidth: 1.5,
    borderColor: '#CDEBDD',
  },
  comparePillText: { fontSize: 12, fontWeight: '800', color: '#1F7A57' },
  compareCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 18,
    gap: 10,
    borderWidth: 1.5,
    borderColor: '#CDEBDD',
    ...shadow,
  },
  compareTitle: { fontFamily: F, fontSize: 21, color: C.ink },
  compareSub: { fontSize: 13, fontWeight: '600', color: C.muted, marginBottom: 4 },
  compareHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#E8F3ED',
  },
  compareHead: { flex: 0.7, textAlign: 'center', fontSize: 12, fontWeight: '900', color: C.muted },
  compareRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F8F5',
  },
  compareCellLabel: { flex: 1.8, fontSize: 13, fontWeight: '700', color: C.ink },
  compareCol: { flex: 0.7, alignItems: 'center' },
  compareValMuted: { fontSize: 11, fontWeight: '700', color: C.muted, textAlign: 'center' },
  compareValPlus: { fontSize: 11, fontWeight: '900', color: '#1F7A57', textAlign: 'center' },
  trialToggleCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1.5,
    borderColor: '#CDEBDD',
    ...shadow,
  },
  trialToggleTitle: { fontSize: 14, fontWeight: '900', color: C.ink },
  trialToggleSub: { fontSize: 12, fontWeight: '600', color: '#5D556E' },
  fairTrialCard: {
    backgroundColor: '#F2FBF6',
    borderRadius: 20,
    padding: 14,
    gap: 10,
    borderWidth: 1.5,
    borderColor: '#CDEBDD',
  },
  fairTrialHeading: { fontSize: 13, fontWeight: '900', color: '#1F7A57' },
  fairTrialStep: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  fairTrialDot: { width: 10, height: 10, borderRadius: 5, marginTop: 4 },
  fairTrialStepTitle: { fontSize: 13, fontWeight: '800', color: C.ink },
  fairTrialStepSub: { fontSize: 12, fontWeight: '600', color: '#5D556E' },
  familyCoverageNote: {
    fontSize: 12,
    fontWeight: '800',
    color: '#1F7A57',
    textAlign: 'center',
  },
  primaryV2: {
    backgroundColor: '#2F9E8F',
    borderRadius: 28,
    minHeight: 56,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#22756A',
    shadowOpacity: 1,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 4 },
  },
  popular: {
    position: 'absolute',
    top: -11,
    left: 12,
    backgroundColor: C.teal,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  popularText: { color: '#fff', fontSize: 11, fontWeight: '900' },
  planLabel: { fontFamily: F, fontSize: 17, color: C.ink },
  planDay: { fontSize: 13, fontWeight: '700', color: C.muted, marginTop: -2 },
  planPrice: { fontFamily: F, fontSize: 26, color: C.ink, marginTop: 6 },
  planSub: { fontSize: 12, fontWeight: '700', color: C.muted },
  tinyLink: { fontSize: 12, fontWeight: '800', color: C.teal },
  demoFace: { width: 40, height: 40, borderRadius: 20, borderWidth: 2, borderColor: '#fff' },
  demoName: { fontSize: 12, fontWeight: '900', color: C.teal, marginBottom: 2 },
  demoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    alignSelf: 'center',
    backgroundColor: '#fff',
    borderRadius: 22,
    padding: 6,
    paddingRight: 18,
    shadowColor: C.line,
    shadowOpacity: 1,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 3 },
  },
  demoBtnText: { fontSize: 15, fontWeight: '900', color: C.ink },
  tiny: { fontSize: 12, lineHeight: 17, fontWeight: '600', color: '#8E86A6', textAlign: 'center' },
  feat: {
    flex: 1,
    backgroundColor: '#fff',
    borderRadius: 20,
    paddingVertical: 14,
    alignItems: 'center',
    gap: 8,
    shadowColor: C.line,
    shadowOpacity: 1,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 4 },
  },
  featText: { fontFamily: F, fontSize: 14, color: C.ink, textAlign: 'center' },
  opt: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#fff',
    borderRadius: 20,
    padding: 10,
    paddingRight: 14,
    minHeight: 62,
    borderWidth: 2,
    borderColor: '#fff',
    ...shadow,
  },
  optOn: { borderColor: C.teal, backgroundColor: C.on },
  optText: { flex: 1, fontFamily: F, fontSize: 16, lineHeight: 20, color: C.ink },
  helpLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: '#fff',
    borderRadius: 22,
    padding: 16,
  },
  helpText: { fontSize: 14, lineHeight: 19, fontWeight: '600', color: C.muted },
  helpTitle: { fontSize: 16, fontWeight: '800', color: C.ink },
  helpCard: {
    flex: 1,
    borderRadius: 24,
    paddingVertical: 14,
    paddingHorizontal: 10,
    alignItems: 'center',
  },
  helpTag: { fontSize: 11, fontWeight: '800', letterSpacing: 0.8, color: 'rgba(43,30,69,.55)' },
  helpCardTitle: { fontSize: 16, fontWeight: '800', color: C.ink, textAlign: 'center' },
  helpCardDesc: {
    fontSize: 13,
    fontWeight: '600',
    color: C.muted,
    textAlign: 'center',
    marginTop: 2,
  },
  ba: {
    flex: 1,
    borderRadius: 22,
    padding: 12,
    height: 200,
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  baText: { alignSelf: 'flex-start', fontFamily: F, fontSize: 15, color: C.ink },
  dots: { flexDirection: 'row', gap: 6, justifyContent: 'center' },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: C.line },
  dotOn: { width: 22, backgroundColor: C.ink },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 12 },
  goal: {
    width: '48%',
    backgroundColor: '#fff',
    borderRadius: 22,
    padding: 14,
    gap: 4,
    minHeight: 150,
    ...shadow,
  },
  goalLabel: { fontFamily: F, fontSize: 15, color: C.ink },
  goalValue: { fontFamily: F, fontSize: 20, color: C.ink },
  watch: {
    borderRadius: 42,
    backgroundColor: '#1D1830',
    padding: 9,
    shadowColor: '#2B1E45',
    shadowOpacity: 0.22,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 10 },
  },
  toast: {
    position: 'absolute',
    right: 4,
    top: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 8,
    paddingRight: 12,
    ...shadow,
  },
  toastText: { fontSize: 13, fontWeight: '800', color: C.ink },
  card: { backgroundColor: '#fff', borderRadius: 20, padding: 14, gap: 10, ...shadow },
  cardText: { fontSize: 15, fontWeight: '800', color: C.ink },
  footer: { paddingHorizontal: 22, paddingBottom: 34, paddingTop: 8, gap: 8 },
  primary: {
    backgroundColor: C.teal,
    borderRadius: 28,
    minHeight: 56,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: C.tealDark,
    shadowOpacity: 1,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 4 },
  },
  primaryText: { color: '#fff', fontFamily: F, fontSize: 18 },
  linkRow: { minHeight: 40, justifyContent: 'center' },
  link: { fontSize: 15, fontWeight: '800', color: C.muted, textAlign: 'center' },
  backdrop: { flex: 1, backgroundColor: 'rgba(29,24,48,.35)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: C.bg,
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    padding: 24,
    paddingBottom: 40,
    alignItems: 'center',
    gap: 16,
  },
  sheetTitle: { fontFamily: F, fontSize: 22, color: C.ink },
  sheetValue: { fontFamily: F, fontSize: 30, color: C.ink, minWidth: 130, textAlign: 'center' },
  stepBtn: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow,
  },
});
