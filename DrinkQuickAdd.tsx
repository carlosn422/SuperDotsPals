import { useEffect, useId, useRef, useState } from 'react';
import { Animated, Easing, Text, TouchableOpacity, View } from 'react-native';
import Svg, { ClipPath, Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { CUP_VIEWBOX, cupPath, wavePath } from './Drinks';
import { MugIcon } from './MugIcon';
import { useReduceMotion } from './CircleComponents';
import { CARD_EDGE } from './MoodMascot';
import { t as tr } from './i18n';

type Kind = 'water' | 'caffeine';
export const DRINK_COLORS: Record<Kind, { color: string; tint: string; dark: string }> = {
  water: { color: '#4A9BEA', tint: '#E1F0FD', dark: '#2F78C4' },
  caffeine: { color: '#C47F4E', tint: '#FAECE1', dark: '#9A5C32' },
};
export const CHOICES = (): Record<Kind, { label: string; n: number }[]> => ({
  water: [
    { label: tr('drinkQuickAdd.fourOz'), n: 4 },
    { label: tr('drinkQuickAdd.eightOz'), n: 8 },
    { label: tr('drinkQuickAdd.twelveOz'), n: 12 },
    { label: tr('drinkQuickAdd.sixteenOz'), n: 16 },
  ],
  caffeine: [
    { label: tr('drinkQuickAdd.americano'), n: 95 },
    { label: tr('drinkQuickAdd.latte'), n: 80 },
    { label: tr('drinkQuickAdd.espresso'), n: 64 },
    { label: tr('drinkQuickAdd.tea'), n: 30 },
  ],
});
export const DRINK_STEP: Record<Kind, number> = { water: 8, caffeine: 95 };
const DEFAULT = DRINK_STEP;
const unit = (k: Kind, n: number) =>
  k === 'water' ? tr('drinkQuickAdd.unitOz', { n }) : tr('drinkQuickAdd.unitMg', { n });
const CUP = cupPath();

/** The drink page's glass, small, filled to today's level. The liquid sloshes in when it rises. */
export function MiniCup({
  kind,
  progress,
  size = 44,
}: {
  kind: Kind;
  progress: number;
  size?: number;
}) {
  const c = DRINK_COLORS[kind],
    reduce = useReduceMotion();
  const id = useId().replace(/[^a-zA-Z0-9]/g, ''),
    target = Math.max(0, Math.min(1, progress));
  const anim = useRef(new Animated.Value(target)).current;
  const [level, setLevel] = useState(target);
  useEffect(() => {
    const l = anim.addListener(({ value }) => setLevel(value));
    return () => anim.removeListener(l);
  }, [anim]);
  useEffect(() => {
    if (reduce) {
      anim.setValue(target);
      return;
    }
    Animated.timing(anim, {
      toValue: target,
      duration: 700,
      easing: Easing.out(Easing.quad),
      useNativeDriver: false,
    }).start();
  }, [target, reduce, anim]);
  if (kind === 'caffeine')
    return (
      <View
        style={{ width: size, height: size * 1.1, alignItems: 'center', justifyContent: 'center' }}
      >
        <MugIcon size={size * 1.1} level={level} />
      </View>
    );
  return (
    <Svg width={size} height={size * 1.1} viewBox={CUP_VIEWBOX}>
      <Defs>
        <ClipPath id={'mc' + id}>
          <Path d={CUP} />
        </ClipPath>
        <LinearGradient id={'ml' + id} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={c.color} stopOpacity={0.7} />
          <Stop offset="1" stopColor={c.color} />
        </LinearGradient>
      </Defs>
      <Path d={CUP} fill={c.color + '1F'} />
      {level > 0 ? (
        <Path
          d={wavePath(Math.max(level, 0.06), level * 24)}
          fill={`url(#ml${id})`}
          clipPath={`url(#mc${id})`}
        />
      ) : null}
      <Path d={CUP} fill="none" stroke={c.dark} strokeWidth={14} strokeLinejoin="round" />
    </Svg>
  );
}

/** Labeled drink card: tap the cup to pour the usual amount, hold it to pick one, tap the card for the full page. */
export function DrinkQuickCard({
  kind,
  label,
  value,
  goal,
  adding,
  onOpen,
  onAdd,
}: {
  kind: Kind;
  label: string;
  value: number;
  goal: number;
  adding: boolean;
  onOpen: () => void;
  onAdd: (delta: number) => Promise<boolean> | void;
}) {
  const c = DRINK_COLORS[kind],
    reduce = useReduceMotion();
  const [picking, setPicking] = useState(false);
  const [last, setLast] = useState<number | null>(null);
  const [bubble, setBubble] = useState<string | null>(null);
  const fly = useRef(new Animated.Value(0)).current,
    pop = useRef(new Animated.Value(1)).current;
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (undoTimer.current) clearTimeout(undoTimer.current);
    },
    []
  );
  const celebrate = (text: string, big: boolean) => {
    setBubble(text);
    fly.setValue(0);
    if (reduce) {
      setTimeout(() => setBubble(null), 1200);
      return;
    }
    Animated.parallel([
      Animated.timing(fly, {
        toValue: 1,
        duration: 900,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.sequence([
        Animated.timing(pop, { toValue: big ? 1.25 : 1.12, duration: 120, useNativeDriver: true }),
        Animated.spring(pop, { toValue: 1, friction: 3, useNativeDriver: true }),
      ]),
    ]).start(() => setBubble(null));
  };
  const pour = async (n: number) => {
    if (adding) return;
    setPicking(false);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    const ok = await onAdd(n);
    if (ok === false) return;
    const reached = kind === 'water' && value < goal && value + n >= goal;
    if (reached)
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    celebrate(reached ? '🎉' : '+' + unit(kind, n), reached);
    setLast(n);
    if (undoTimer.current) clearTimeout(undoTimer.current);
    undoTimer.current = setTimeout(() => setLast(null), 5000);
  };
  const undo = async () => {
    if (last === null || adding) return;
    const n = last;
    setLast(null);
    await onAdd(-n);
  };
  const done = kind === 'water' && value >= goal,
    over = kind === 'caffeine' && value > goal;
  const frac = goal ? Math.min(1, value / goal) : 0,
    u = kind === 'water' ? 'oz' : 'mg';
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={
        kind === 'caffeine'
          ? tr('drinkQuickAdd.statusA11yCaffeine', { label, value, goal, unit: u })
          : tr('drinkQuickAdd.statusA11yWater', { label, value, goal, unit: u })
      }
      onPress={onOpen}
      activeOpacity={0.9}
      style={{
        flex: 1,
        backgroundColor: '#FFFFFF',
        borderRadius: 22,
        padding: 13,
        gap: 9,
        ...CARD_EDGE,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 5,
            paddingHorizontal: 9,
            paddingVertical: 4,
            borderRadius: 11,
            backgroundColor: c.tint,
          }}
        >
          {kind === 'water' ? (
            <Ionicons name="water" size={13} color={c.dark} />
          ) : (
            <MugIcon size={16} />
          )}
          <Text style={{ fontSize: 13, fontWeight: '900', color: c.dark }}>{label}</Text>
        </View>
        <Ionicons name="chevron-forward" size={16} color="#B5C0C6" />
      </View>
      <View style={{ alignItems: 'center' }}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={
            kind === 'water'
              ? tr('drinkQuickAdd.addWaterA11y', { amount: DEFAULT.water })
              : tr('drinkQuickAdd.addCoffeeA11y', { amount: DEFAULT.caffeine })
          }
          accessibilityHint={tr('drinkQuickAdd.holdToChooseHint')}
          disabled={adding}
          onPress={() => void pour(DEFAULT[kind])}
          onLongPress={() => {
            void Haptics.selectionAsync().catch(() => {});
            setPicking((p) => !p);
          }}
          delayLongPress={280}
          hitSlop={6}
          style={{
            width: 78,
            height: 82,
            borderRadius: 26,
            backgroundColor: c.tint,
            alignItems: 'center',
            justifyContent: 'center',
            borderBottomWidth: 5,
            borderBottomColor: c.color + '55',
            opacity: adding ? 0.6 : 1,
          }}
        >
          <Animated.View style={{ transform: [{ scale: pop }] }}>
            <MiniCup kind={kind} progress={frac} size={50} />
          </Animated.View>
          <View
            style={{
              position: 'absolute',
              right: -5,
              top: -5,
              width: 24,
              height: 24,
              borderRadius: 12,
              backgroundColor: c.color,
              borderWidth: 2,
              borderColor: '#fff',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Ionicons name="add" size={15} color="#fff" />
          </View>
          {bubble ? (
            <Animated.Text
              pointerEvents="none"
              style={{
                position: 'absolute',
                top: -8,
                fontSize: 14,
                fontWeight: '900',
                color: c.dark,
                opacity: fly.interpolate({ inputRange: [0, 0.7, 1], outputRange: [1, 1, 0] }),
                transform: [
                  { translateY: fly.interpolate({ inputRange: [0, 1], outputRange: [0, -34] }) },
                ],
              }}
            >
              {bubble}
            </Animated.Text>
          ) : null}
        </TouchableOpacity>
      </View>
      {picking ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {CHOICES()[kind].map((o) => (
            <TouchableOpacity
              key={o.label}
              accessibilityRole="button"
              accessibilityLabel={
                kind === 'water'
                  ? tr('drinkQuickAdd.addOuncesA11y', { count: o.n })
                  : tr('drinkQuickAdd.addChoiceCaffeineA11y', { label: o.label, amount: o.n })
              }
              disabled={adding}
              onPress={() => void pour(o.n)}
              style={{
                width: '48%',
                flexGrow: 1,
                alignItems: 'center',
                paddingVertical: 8,
                borderRadius: 13,
                backgroundColor: c.tint,
                borderBottomWidth: 3,
                borderBottomColor: c.color + '66',
              }}
            >
              <Text
                style={{ fontSize: 12, fontWeight: '900', color: c.dark }}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {o.label}
              </Text>
              {kind === 'caffeine' ? (
                <Text style={{ fontSize: 10, color: '#6E7D86' }}>{o.n} mg</Text>
              ) : null}
            </TouchableOpacity>
          ))}
        </View>
      ) : null}
      <View style={{ gap: 5 }}>
        <Text
          style={{ fontSize: 17, fontWeight: '900', color: '#1D2B33' }}
          numberOfLines={1}
          adjustsFontSizeToFit
        >
          {value}{' '}
          <Text style={{ fontSize: 13, fontWeight: '700', color: '#6E7D86' }}>
            / {goal} {u}
          </Text>
        </Text>
        <View style={{ height: 7, borderRadius: 4, backgroundColor: c.tint, overflow: 'hidden' }}>
          <View
            style={{
              width: `${frac * 100}%`,
              height: '100%',
              borderRadius: 4,
              backgroundColor: over ? '#E2735B' : done ? '#2E9A6B' : c.color,
            }}
          />
        </View>
        {last !== null ? (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={tr('drinkQuickAdd.undoAmountA11y', { amount: unit(kind, last) })}
            onPress={() => void undo()}
            hitSlop={6}
            style={{
              alignSelf: 'flex-start',
              flexDirection: 'row',
              alignItems: 'center',
              gap: 4,
              paddingHorizontal: 9,
              paddingVertical: 4,
              borderRadius: 11,
              backgroundColor: '#F1F3F5',
            }}
          >
            <Ionicons name="arrow-undo" size={12} color="#6E7D86" />
            <Text style={{ fontSize: 12, fontWeight: '800', color: '#6E7D86' }}>
              {tr('common.undo')}
            </Text>
          </TouchableOpacity>
        ) : (
          <Text
            style={{
              fontSize: 12,
              fontWeight: done ? '800' : '600',
              color: done ? '#2E9A6B' : over ? '#C4553E' : '#6E7D86',
            }}
            numberOfLines={1}
          >
            {done
              ? tr('drinkQuickAdd.goalReached')
              : over
                ? tr('drinkQuickAdd.overLimit')
                : kind === 'water'
                  ? tr('drinkQuickAdd.dailyGoal')
                  : tr('drinkQuickAdd.dailyLimit')}
          </Text>
        )}
      </View>
    </TouchableOpacity>
  );
}
