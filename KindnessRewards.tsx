import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  Animated,
  Easing,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { CARD_EDGE } from './MoodMascot';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { CT, useReduceMotion, SheetGrabber } from './CircleComponents';
import { t as tr, locale } from './i18n';

// Kindness rewards: care points for Little Signals and reactions, levels and badges.
// Kept on this device only (no server data), so it never affects sending or the published app.
type Act = { k: 'signal' | 'reaction'; at: string; sig?: string; fast?: boolean; pts: number };
type Ledger = { v: 1; acts: Act[]; badges: Record<string, string>; seen: string[] };
const KEY = 'moodpals.kindness.v1';
export const POINTS = { signal: 5, reaction: 3 } as const;
const DAILY_CAP = 40;
export const LEVELS = [
  { at: 0, name: 'Kind Spark' },
  { at: 25, name: 'Gentle Glow' },
  { at: 60, name: 'Warm Glow' },
  { at: 100, name: 'Sunbeam' },
  { at: 160, name: 'Bright Light' },
  { at: 250, name: 'Guardian' },
];
const night = (iso: string) => {
  const h = new Date(iso).getHours();
  return h >= 21 || h < 5;
};
const dayOf = (iso: string) => new Date(iso).toLocaleDateString(locale());
export const care = (l: Ledger) => l.acts.reduce((n, a) => n + a.pts, 0);
export function levelOf(p: number) {
  let i = 0;
  LEVELS.forEach((l, j) => {
    if (p >= l.at) i = j;
  });
  const next = LEVELS[i + 1];
  return {
    n: i + 1,
    name: LEVELS[i].name,
    next: next?.name,
    progress: next ? (p - LEVELS[i].at) / (next.at - LEVELS[i].at) : 1,
    toGo: next ? next.at - p : 0,
    goal: next?.at,
  };
}
type Badge = {
  id: string;
  emoji: string;
  name: string;
  detail: string;
  tint: string;
  goal: number;
  count: (l: Ledger, friends: number) => number;
};
export const BADGES = (): Badge[] => [
  {
    id: 'first',
    emoji: '🤗',
    name: 'First Hug',
    detail: tr('kindnessRewards.badgeFirstHugDetail'),
    tint: '#E4F6EA',
    goal: 1,
    count: (l) => l.acts.length,
  },
  {
    id: 'sunshine',
    emoji: '☀️',
    name: 'Sunshine Sender',
    detail: tr('kindnessRewards.badgeSunshineDetail'),
    tint: '#FFF6D6',
    goal: 10,
    count: (l) => l.acts.filter((a) => a.sig === 'sunshine').length,
  },
  {
    id: 'cheer',
    emoji: '🎉',
    name: 'Cheerleader',
    detail: tr('kindnessRewards.badgeCheerDetail'),
    tint: '#F1EAFF',
    goal: 25,
    count: (l) => l.acts.filter((a) => a.k === 'reaction').length,
  },
  {
    id: 'week',
    emoji: '🔥',
    name: 'Week Pal',
    detail: tr('kindnessRewards.badgeWeekDetail'),
    tint: '#FFE9EE',
    goal: 7,
    count: (l) => new Set(l.acts.map((a) => dayOf(a.at))).size,
  },
  {
    id: 'night',
    emoji: '🌙',
    name: 'Night Helper',
    detail: tr('kindnessRewards.badgeNightDetail'),
    tint: '#E5F1FF',
    goal: 5,
    count: (l) => l.acts.filter((a) => night(a.at)).length,
  },
  {
    id: 'there',
    emoji: '🫶',
    name: 'Always There',
    detail: tr('kindnessRewards.badgeThereDetail'),
    tint: '#FFE9EE',
    goal: 5,
    count: (l) => l.acts.filter((a) => a.fast).length,
  },
  {
    id: 'builder',
    emoji: '🌱',
    name: 'Circle Builder',
    detail: tr('kindnessRewards.badgeBuilderDetail'),
    tint: '#E4F6EA',
    goal: 3,
    count: (_, f) => f,
  },
  {
    id: 'guardian',
    emoji: '🌟',
    name: 'Guardian',
    detail: tr('kindnessRewards.badgeGuardianDetail'),
    tint: '#FFF6D6',
    goal: LEVELS[LEVELS.length - 1].at,
    count: (l) => care(l),
  },
];

let snap = { l: { v: 1, acts: [], badges: {}, seen: [] } as Ledger, hold: 0 };
let friends = 0;
let loading: Promise<void> | null = null;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const set = (l: Ledger) => {
  snap = { ...snap, l };
  void AsyncStorage.setItem(KEY, JSON.stringify(l)).catch(() => {});
  emit();
};
function load() {
  return (loading ??= (async () => {
    try {
      const r = await AsyncStorage.getItem(KEY);
      const p = r && JSON.parse(r);
      if (p?.v === 1) snap = { ...snap, l: { ...snap.l, ...p } };
    } catch {}
    emit();
  })());
}
function withBadges(l: Ledger): Ledger {
  const now = new Date().toISOString();
  const b = { ...l.badges };
  BADGES().forEach((x) => {
    if (!b[x.id] && x.count(l, friends) >= x.goal) b[x.id] = now;
  });
  return { ...l, badges: b };
}

// Points per day are capped so repeating the same signal can't farm care.
export function recordKindness(k: Act['k'], o: { signal?: string; sharedAt?: string } = {}) {
  void load().then(() => {
    const l = snap.l;
    const at = new Date().toISOString();
    const used = l.acts.filter((a) => dayOf(a.at) === dayOf(at)).reduce((n, a) => n + a.pts, 0);
    const act: Act = {
      k,
      at,
      sig: o.signal,
      fast: k === 'reaction' && !!o.sharedAt && Date.now() - Date.parse(o.sharedAt) < 3600e3,
      pts: Math.max(0, Math.min(POINTS[k], DAILY_CAP - used)),
    };
    set(withBadges({ ...l, acts: [...l.acts, act].slice(-5000) }));
  });
}
export function setKindnessFriends(n: number) {
  if (n === friends) return;
  friends = n;
  void load().then(() => {
    const l = withBadges(snap.l);
    if (Object.keys(l.badges).length !== Object.keys(snap.l.badges).length) set(l);
  });
}
// While a sheet that sends kindness is open, celebrations wait until it closes.
export function holdCelebrations(on: boolean) {
  snap = { ...snap, hold: Math.max(0, snap.hold + (on ? 1 : -1)) };
  emit();
}
export function useKindness() {
  useEffect(() => {
    void load();
  }, []);
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => {
        subs.delete(f);
      };
    },
    () => snap
  );
}

function Grad({ id, from, to }: { id: string; from: string; to: string }) {
  return (
    <Svg style={StyleSheet.absoluteFill} viewBox="0 0 100 100" preserveAspectRatio="none">
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={from} />
          <Stop offset="1" stopColor={to} />
        </LinearGradient>
      </Defs>
      <Rect width="100" height="100" fill={`url(#${id})`} />
    </Svg>
  );
}
const loop = (v: Animated.Value, ms: number, ease = Easing.inOut(Easing.sin)) =>
  Animated.loop(
    Animated.timing(v, { toValue: 1, duration: ms, easing: ease, useNativeDriver: true })
  );

export function KindnessChip({ onPress }: { onPress: () => void }) {
  const { l } = useKindness();
  const p = care(l);
  const lv = levelOf(p);
  return (
    <TouchableOpacity
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={tr('kindnessRewards.buttonA11y', {
        level: lv.n,
        name: lv.name,
        points: p,
        badges: BADGES().filter((b) => l.badges[b.id]).length,
      })}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        alignSelf: 'flex-start',
        maxWidth: '100%',
        backgroundColor: '#FFF6D6',
        borderRadius: 14,
        paddingHorizontal: 10,
        paddingVertical: 5,
        shadowColor: '#EBD58A',
        shadowOpacity: 1,
        shadowRadius: 0,
        shadowOffset: { width: 0, height: 3 },
      }}
    >
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.8}
        style={{ flexShrink: 1, fontSize: 12, fontWeight: '900', color: '#9A750C' }}
      >
        {lv.name} · 💗 {p} · 🏅 {BADGES().filter((b) => l.badges[b.id]).length}
      </Text>
      <Ionicons name="chevron-forward" size={13} color="#9A750C" />
    </TouchableOpacity>
  );
}

function Medal({ emoji }: { emoji: string }) {
  const reduce = useReduceMotion();
  const spin = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduce) return;
    const a = loop(spin, 14000, Easing.linear),
      b = loop(pulse, 2200);
    a.start();
    b.start();
    return () => {
      a.stop();
      b.stop();
    };
  }, [reduce]);
  const rays = Array.from({ length: 14 }, (_, i) => {
    const a1 = (i / 14) * Math.PI * 2,
      a2 = a1 + Math.PI / 22;
    return `M110 110 L${110 + 110 * Math.cos(a1)} ${110 + 110 * Math.sin(a1)} L${110 + 110 * Math.cos(a2)} ${110 + 110 * Math.sin(a2)} Z`;
  }).join(' ');
  return (
    <View style={{ width: 220, height: 220, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          {
            transform: [
              { rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) },
            ],
          },
        ]}
      >
        <Svg width={220} height={220}>
          <Path d={rays} fill="rgba(255,194,75,.35)" />
        </Svg>
      </Animated.View>
      <Animated.View
        style={{
          transform: [
            { scale: pulse.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 1.06, 1] }) },
          ],
          width: 150,
          height: 150,
          borderRadius: 75,
          overflow: 'hidden',
          alignItems: 'center',
          justifyContent: 'center',
          borderBottomWidth: 8,
          borderColor: '#C98C00',
        }}
      >
        <Grad id="medal" from="#FFD75E" to="#FF9F6B" />
        <View
          style={{
            width: 116,
            height: 116,
            borderRadius: 58,
            backgroundColor: '#FFF6D6',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ fontSize: 60 }}>{emoji}</Text>
        </View>
      </Animated.View>
    </View>
  );
}

const CONF = ['#FF7A9A', '#FFC24B', '#34B37E', '#8A5BE0', '#3E86D6', '#FF9F6B'];
function Confetti() {
  const reduce = useReduceMotion();
  const v = useRef(Array.from({ length: 14 }, () => new Animated.Value(0))).current;
  useEffect(() => {
    if (reduce) return;
    const a = v.map((x, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(i * 180),
          Animated.timing(x, {
            toValue: 1,
            duration: 2800,
            easing: Easing.linear,
            useNativeDriver: true,
          }),
        ])
      )
    );
    a.forEach((x) => x.start());
    return () => a.forEach((x) => x.stop());
  }, [reduce]);
  if (reduce) return null;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {v.map((x, i) => (
        <Animated.View
          key={i}
          style={{
            position: 'absolute',
            top: -20,
            left: `${((i * 37) % 96) + 2}%` as any,
            width: 8,
            height: 14,
            borderRadius: 2,
            backgroundColor: CONF[i % CONF.length],
            transform: [
              { translateY: x.interpolate({ inputRange: [0, 1], outputRange: [0, 900] }) },
              {
                rotate: x.interpolate({
                  inputRange: [0, 1],
                  outputRange: ['0deg', (i % 2 ? 540 : -540) + 'deg'],
                }),
              },
            ],
          }}
        />
      ))}
    </View>
  );
}

// Level progress plus the badge shelf. With `badge` it opens as a "New badge" celebration.
export function KindnessSheet({
  visible,
  badge,
  onClose,
}: {
  visible: boolean;
  badge?: Badge;
  onClose: () => void;
}) {
  const { l } = useKindness();
  const p = care(l);
  const lv = levelOf(p);
  const got = BADGES().filter((b) => l.badges[b.id]).length;
  const left = (b: Badge) => Math.max(0, b.goal - Math.min(b.goal, b.count(l, friends)));
  // The unearned badge closest to done, as a share of its goal.
  const next = BADGES()
    .filter((b) => !l.badges[b.id])
    .sort((a, b) => left(a) / a.goal - left(b) / b.goal)[0];
  return (
    <Modal
      visible={visible}
      animationType={badge ? 'fade' : 'slide'}
      presentationStyle={badge ? 'overFullScreen' : 'pageSheet'}
      transparent={!!badge}
      onRequestClose={onClose}
    >
      <View style={{ flex: 1, backgroundColor: badge ? 'rgba(255,246,214,.97)' : '#F4FAF6' }}>
        {badge ? null : <SheetGrabber />}
        {badge ? (
          <Confetti />
        ) : (
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', padding: 16 }}>
            <TouchableOpacity
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel={tr('common.close')}
              hitSlop={10}
            >
              <Ionicons name="close" size={26} color={CT.ink} />
            </TouchableOpacity>
          </View>
        )}
        <ScrollView
          contentContainerStyle={{
            alignItems: 'center',
            paddingHorizontal: 22,
            paddingTop: badge ? 70 : 0,
            paddingBottom: 40,
            gap: 14,
          }}
        >
          <Medal emoji={badge?.emoji || '💗'} />
          <View
            style={{ alignItems: 'center', gap: 4 }}
            accessible
            accessibilityLiveRegion="polite"
          >
            <Text style={{ fontSize: 13, fontWeight: '900', letterSpacing: 1.5, color: '#C98C00' }}>
              {badge ? tr('kindnessRewards.newBadge') : tr('kindnessRewards.yourKindness')}
            </Text>
            <Text
              accessibilityRole="header"
              style={{ fontSize: 26, fontWeight: '900', color: CT.ink, textAlign: 'center' }}
            >
              {badge ? badge.name : lv.name}
            </Text>
            <Text style={{ fontSize: 14, fontWeight: '700', color: CT.muted, textAlign: 'center' }}>
              {badge
                ? badge.detail
                : tr('kindnessRewards.earnExplainer', {
                    signal: POINTS.signal,
                    reaction: POINTS.reaction,
                  })}
            </Text>
          </View>
          <View style={card}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={{ fontSize: 13, fontWeight: '900', color: CT.ink }}>
                💗 {tr('kindnessRewards.levelHeader', { level: lv.n, name: lv.name })}
              </Text>
              <Text style={{ fontSize: 12, fontWeight: '800', color: CT.muted }}>
                {lv.goal
                  ? tr('kindnessRewards.careOfGoal', { points: p, goal: lv.goal })
                  : tr('kindnessRewards.careCount', { points: p })}
              </Text>
            </View>
            <View
              style={{
                height: 12,
                borderRadius: 6,
                backgroundColor: '#EEF3F0',
                marginTop: 8,
                overflow: 'hidden',
              }}
            >
              <View
                style={{
                  height: 12,
                  width: `${Math.round(lv.progress * 100)}%` as any,
                  borderRadius: 6,
                  backgroundColor: CT.primary,
                }}
              />
            </View>
            {lv.next ? (
              <Text style={{ fontSize: 12, fontWeight: '800', color: CT.muted, marginTop: 6 }}>
                {tr('kindnessRewards.careToNext', { points: lv.toGo, next: lv.next })}
              </Text>
            ) : null}
          </View>
          {!badge && next ? (
            <View
              style={[card, { flexDirection: 'row', alignItems: 'center', gap: 12 }]}
              accessible
              accessibilityLabel={tr('kindnessRewards.nextBadgeA11y', {
                name: next.name,
                left: left(next),
                detail: next.detail,
              })}
            >
              <View
                style={{
                  width: 52,
                  height: 52,
                  borderRadius: 26,
                  backgroundColor: next.tint,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text style={{ fontSize: 26 }}>{next.emoji}</Text>
              </View>
              <View style={{ flex: 1, gap: 5 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Text style={{ fontSize: 13, fontWeight: '900', color: CT.ink }}>
                    Next: {next.name}
                  </Text>
                  <Text style={{ fontSize: 12, fontWeight: '900', color: '#C98C00' }}>
                    {left(next)} to go
                  </Text>
                </View>
                <View
                  style={{
                    height: 8,
                    borderRadius: 4,
                    backgroundColor: '#EEF3F0',
                    overflow: 'hidden',
                  }}
                >
                  <View
                    style={{
                      height: 8,
                      width: `${Math.round((1 - left(next) / next.goal) * 100)}%` as any,
                      borderRadius: 4,
                      backgroundColor: '#F2B705',
                    }}
                  />
                </View>
                <Text
                  numberOfLines={2}
                  style={{ fontSize: 12, fontWeight: '700', color: CT.muted }}
                >
                  {next.detail}
                </Text>
              </View>
            </View>
          ) : null}
          <View style={card}>
            <Text style={{ fontSize: 13, fontWeight: '900', color: CT.ink, marginBottom: 10 }}>
              {tr('kindnessRewards.badgesHeader', { got, total: BADGES().length })}
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 12 }}>
              {BADGES().map((b) => {
                const on = !!l.badges[b.id];
                return (
                  <View
                    key={b.id}
                    accessible
                    accessibilityLabel={
                      on
                        ? tr('kindnessRewards.badgeEarnedA11y', { name: b.name })
                        : tr('kindnessRewards.badgeProgressA11y', {
                            name: b.name,
                            count: Math.min(b.goal, b.count(l, friends)),
                            goal: b.goal,
                            detail: b.detail,
                          })
                    }
                    style={{ width: '25%', alignItems: 'center', gap: 4 }}
                  >
                    <View
                      style={{
                        width: 52,
                        height: 52,
                        borderRadius: 26,
                        backgroundColor: on ? b.tint : '#EEF1EF',
                        alignItems: 'center',
                        justifyContent: 'center',
                        opacity: on ? 1 : 0.5,
                      }}
                    >
                      <Text style={{ fontSize: 25, opacity: on ? 1 : 0.35 }}>{b.emoji}</Text>
                    </View>
                    <Text
                      numberOfLines={2}
                      style={{
                        fontSize: 11,
                        fontWeight: '800',
                        color: on ? CT.ink : '#A6B0B5',
                        textAlign: 'center',
                      }}
                    >
                      {b.name}
                    </Text>
                    {on ? null : (
                      <Text style={{ fontSize: 10, fontWeight: '800', color: '#A6B0B5' }}>
                        {Math.min(b.goal, b.count(l, friends))}/{b.goal}
                      </Text>
                    )}
                  </View>
                );
              })}
            </View>
          </View>
          {badge ? (
            <TouchableOpacity
              onPress={onClose}
              accessibilityRole="button"
              style={{
                alignSelf: 'stretch',
                height: 54,
                borderRadius: 18,
                backgroundColor: CT.primary,
                alignItems: 'center',
                justifyContent: 'center',
                shadowColor: '#1F7E5A',
                shadowOpacity: 1,
                shadowRadius: 0,
                shadowOffset: { width: 0, height: 5 },
              }}
            >
              <Text style={{ color: '#fff', fontSize: 17, fontWeight: '900' }}>
                {tr('kindnessRewards.yayButton')}
              </Text>
            </TouchableOpacity>
          ) : null}
        </ScrollView>
      </View>
    </Modal>
  );
}
const card = {
  alignSelf: 'stretch' as const,
  backgroundColor: '#fff',
  borderRadius: 18,
  padding: 14,
  ...CARD_EDGE,
};

// Only the most recently mounted host shows a celebration, so stacked Circle screens never show two.
const hosts: number[] = [];
let nextHost = 1;
export function KindnessCelebrationHost({ friendCount }: { friendCount: number }) {
  const { l, hold } = useKindness();
  const me = useRef(nextHost++).current;
  const [, force] = useState(0);
  useEffect(() => {
    hosts.push(me);
    force((x) => x + 1);
    return () => {
      hosts.splice(hosts.indexOf(me), 1);
    };
  }, []);
  useEffect(() => {
    setKindnessFriends(friendCount);
  }, [friendCount]);
  const next = BADGES().find((b) => l.badges[b.id] && !l.seen.includes(b.id));
  const [show, setShow] = useState<Badge | undefined>();
  useEffect(() => {
    if (show || !next || hold || hosts[hosts.length - 1] !== me) return;
    const t = setTimeout(() => {
      setShow(next);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    }, 700);
    return () => clearTimeout(t);
  }, [next?.id, hold, show]);
  return (
    <KindnessSheet
      visible={!!show}
      badge={show}
      onClose={() => {
        if (show) set({ ...snap.l, seen: [...snap.l.seen, show.id] });
        setShow(undefined);
      }}
    />
  );
}

export { Grad };

// The Little Signal call to action: warm gradient, a light sweep and a hopping chat bubble.
export function SignalCTA({
  onPress,
  label = tr('kindnessRewards.sendSignal'),
  sub,
  points,
  disabled,
  compact = false,
  inline = false,
}: {
  onPress: () => void;
  label?: string;
  sub?: string;
  points?: number;
  disabled?: boolean;
  compact?: boolean;
  inline?: boolean;
}) {
  const reduce = useReduceMotion();
  const sh = useRef(new Animated.Value(0)).current;
  const hop = useRef(new Animated.Value(0)).current;
  const [w, setW] = useState(0);
  useEffect(() => {
    if (reduce || disabled) return;
    const a = Animated.loop(
      Animated.sequence([
        Animated.timing(sh, {
          toValue: 1,
          duration: 1300,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.delay(1800),
        Animated.timing(sh, { toValue: 0, duration: 0, useNativeDriver: true }),
      ])
    );
    const b = loop(hop, 1800);
    a.start();
    b.start();
    return () => {
      a.stop();
      b.stop();
    };
  }, [reduce, disabled]);
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.85}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      accessibilityLabel={
        points ? tr('kindnessRewards.actionButtonWithPointsA11y', { label, points }) : label
      }
      onLayout={(e) => setW(e.nativeEvent.layout.width)}
      style={{
        height: compact ? 44 : sub ? 62 : 56,
        borderRadius: 22,
        flexShrink: 0,
        shadowColor: disabled ? '#C9D2CE' : '#D9546F',
        shadowOpacity: inline ? 0.18 : 1,
        shadowRadius: inline ? 5 : 0,
        shadowOffset: { width: 0, height: inline ? 2 : 5 },
      }}
    >
      <View
        style={{
          flex: 1,
          borderRadius: 22,
          overflow: 'hidden',
          flexDirection: 'row',
          alignItems: 'center',
          gap: inline ? 5 : 12,
          paddingHorizontal: inline ? 9 : 14,
          justifyContent: sub ? 'flex-start' : 'center',
        }}
      >
        {disabled ? (
          <View style={[StyleSheet.absoluteFill, { backgroundColor: '#DCE3E0' }]} />
        ) : (
          <Grad id="cta" from="#FF7A9A" to="#FFC24B" />
        )}
        {!disabled && w ? (
          <Animated.View
            style={{
              position: 'absolute',
              top: -12,
              bottom: -12,
              width: 44,
              backgroundColor: 'rgba(255,255,255,.4)',
              transform: [
                { translateX: sh.interpolate({ inputRange: [0, 1], outputRange: [-70, w + 20] }) },
                { rotate: '20deg' },
              ],
            }}
          />
        ) : null}
        {compact ? (
          <Ionicons name="chatbubble-outline" size={inline ? 15 : 19} color="#fff" />
        ) : sub ? (
          <Animated.View
            style={{
              width: 40,
              height: 40,
              borderRadius: 14,
              backgroundColor: 'rgba(255,255,255,.3)',
              alignItems: 'center',
              justifyContent: 'center',
              transform: [
                {
                  translateY: hop.interpolate({
                    inputRange: [0, 0.2, 0.4, 1],
                    outputRange: [0, -5, 0, 0],
                  }),
                },
              ],
            }}
          >
            <Ionicons name="chatbubble-outline" size={22} color="#fff" />
          </Animated.View>
        ) : null}
        <View style={{ flexShrink: 1 }}>
          <Text
            numberOfLines={1}
            style={{ color: '#fff', fontSize: inline ? 13 : compact ? 15 : 17, fontWeight: '900' }}
          >
            {label}
          </Text>
          {sub ? (
            <Text
              numberOfLines={1}
              style={{ color: '#fff', opacity: 0.92, fontSize: 12, fontWeight: '700' }}
            >
              {sub}
            </Text>
          ) : null}
        </View>
        {points && !disabled ? (
          <View
            style={{
              backgroundColor: 'rgba(255,255,255,.3)',
              borderRadius: 10,
              paddingHorizontal: 8,
              paddingVertical: 3,
            }}
          >
            <Text style={{ color: '#fff', fontSize: 12, fontWeight: '900' }}>
              {tr('kindnessRewards.plusPoints', { points })}
            </Text>
          </View>
        ) : null}
        {sub ? (
          <View
            style={{
              marginLeft: 'auto',
              width: 34,
              height: 34,
              borderRadius: 17,
              backgroundColor: '#fff',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Ionicons name="chevron-forward" size={18} color="#FF7A9A" />
          </View>
        ) : null}
      </View>
    </TouchableOpacity>
  );
}
