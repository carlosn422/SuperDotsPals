import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Easing,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import Svg, { ClipPath, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import SuperdotMascot from './SuperdotMascot';
import { supabase } from './supabase';
import { FREE_HEALTH_DAYS, PLUS_HEALTH_DAYS, usePlus } from './PlusStore';
import { PlusBadge } from './TodayUpsell';
import { MugIcon } from './MugIcon';
import { PlusPaywallSheet } from './PlusPaywall';
import { sameDay } from './StressEngine';
import { Period, TrendCard, addDays, detailStyles as st, noon } from './HealthDetail';
import {
  cupPath,
  wavePath,
  DRINK_UNIT,
  Drink,
  DrinkRow,
  WATER_REMINDER_DEFAULT,
  WaterReminder,
  dayRows,
  dayTotal,
  loadWaterReminder,
  rowAmount,
  saveWaterReminder,
  useDrinkGoals,
} from './Drinks';
import { t as tr, locale } from './i18n';

const INK = '#1D2B33',
  MUTED = '#6E7D86',
  BG = '#F4FAF6',
  LINE = '#E6EEEA';
const CONF = (): Record<
  Drink,
  {
    title: string;
    color: string;
    tint: string;
    icon: React.ComponentProps<typeof Ionicons>['name'];
  }
> => ({
  water: { title: tr('drinkDetail.hydration'), color: '#4A9BEA', tint: '#E1F0FD', icon: 'water' },
  caffeine: { title: tr('drinkDetail.caffeine'), color: '#C47F4E', tint: '#FAECE1', icon: 'cafe' },
});
const WATER_SIZES = [4, 8, 12, 16];
// Typical caffeine per cup (espresso: one shot) and the water it adds.
const DRINKS = [
  { name: 'Americano', mg: 95, oz: 8 },
  { name: 'Latte', mg: 80, oz: 8 },
  { name: 'Flat White', mg: 130, oz: 6 },
  { name: 'Milk Tea', mg: 40, oz: 8 },
  { name: 'Green Tea', mg: 30, oz: 8 },
  { name: 'Espresso', mg: 64, oz: 1 },
];
const fmt = (k: Drink, v: number) => `${Math.round(v)} ${DRINK_UNIT[k]}`;
const hourLabel = (h: number) => `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`;

export default function DrinkDetail({
  kind,
  onClose,
  onSaved,
  onAskAI,
}: {
  kind: Drink | null;
  onClose: () => void;
  onSaved: (k: Drink, todayTotal: number) => void;
  onAskAI: () => void;
}) {
  return (
    <Modal
      visible={!!kind}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      {kind ? <Body kind={kind} onClose={onClose} onSaved={onSaved} onAskAI={onAskAI} /> : null}
      {kind ? <PlusPaywallSheet nested /> : null}
    </Modal>
  );
}

function Body({
  kind,
  onClose,
  onSaved,
  onAskAI,
}: {
  kind: Drink;
  onClose: () => void;
  onSaved: (k: Drink, todayTotal: number) => void;
  onAskAI: () => void;
}) {
  const { isPlus, plusKnown, showPaywall } = usePlus();
  const { goals, setGoal } = useDrinkGoals(isPlus);
  const insets = useSafeAreaInsets();
  const k = CONF()[kind];
  const today = noon(new Date());
  const limit = isPlus ? PLUS_HEALTH_DAYS : FREE_HEALTH_DAYS;
  const minDay = addDays(today, -(limit - 1));
  const [rows, setRows] = useState<DrinkRow[]>([]);
  const [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false);
  const [day, setDay] = useState(today);
  const [period, setPeriod] = useState<Period>('D');
  const [page, setPage] = useState<'main' | 'settings'>('main');
  const [picker, setPicker] = useState(false);
  const [manual, setManual] = useState<string | null>(null);
  const [prompt, setPrompt] = useState<{ name: string; oz: number } | null>(null);
  const [reminder, setReminder] = useState<WaterReminder>(WATER_REMINDER_DEFAULT);
  const [tap, setTap] = useState<Record<Drink, number>>({ water: 8, caffeine: 95 });

  const load = useCallback(async () => {
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) throw Error(tr('drinkDetail.pleaseSignIn'));
      const since = addDays(new Date(), -(PLUS_HEALTH_DAYS + 1));
      since.setHours(0, 0, 0, 0);
      const { data, error } = await supabase
        .from('habit_entries')
        .select('habit,amount,unit,recorded_at')
        .eq('user_id', user.id)
        .in('habit', ['water', 'caffeine'])
        .gte('recorded_at', since.toISOString())
        .order('recorded_at', { ascending: false })
        .limit(2000);
      if (error) throw error;
      setRows((data || []) as DrinkRow[]);
    } catch (e: any) {
      Alert.alert(
        tr('drinkDetail.unableToLoadKind', { kind: k.title.toLowerCase() }),
        e?.message || tr('drinkDetail.pleaseRetry')
      );
    } finally {
      setLoading(false);
    }
  }, [k.title]);
  useEffect(() => {
    void load();
    void loadWaterReminder().then(setReminder);
  }, [load]);
  useEffect(() => {
    void (async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;
      const { data } = await supabase
        .from('user_settings')
        .select('water_tap_oz,caffeine_tap_mg')
        .eq('user_id', user.id)
        .maybeSingle();
      if (data)
        setTap({
          water: Number(data.water_tap_oz) || 8,
          caffeine: Number(data.caffeine_tap_mg) || 95,
        });
    })();
  }, []);
  // Amount the Apple Watch buttons and watch-face shortcuts log per tap.
  const changeTap = async (v: number) => {
    const prev = tap[kind];
    setTap((t) => ({ ...t, [kind]: v }));
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) throw Error(tr('drinkDetail.pleaseSignIn'));
      const { error } = await supabase
        .from('user_settings')
        .update(kind === 'water' ? { water_tap_oz: v } : { caffeine_tap_mg: v })
        .eq('user_id', user.id);
      if (error) throw error;
    } catch (e: any) {
      setTap((t) => ({ ...t, [kind]: prev }));
      Alert.alert(tr('common.couldNotSave'), e?.message || tr('drinkDetail.pleaseRetry'));
    }
  };
  // Reminders are Plus; turn them off if Plus has ended.
  useEffect(() => {
    if (plusKnown && !isPlus && reminder.enabled) {
      const off = { ...reminder, enabled: false };
      setReminder(off);
      void saveWaterReminder(off).catch(() => {});
    }
  }, [plusKnown, isPlus, reminder]);

  const span = period === 'D' ? 1 : period === 'W' ? 7 : 30;
  const choosePeriod = (p: Period) => {
    if (!isPlus && p !== 'D') {
      showPaywall('trends');
      return;
    }
    setPicker(false);
    setPeriod(p);
  };
  const days = Array.from({ length: span }, (_, i) => addDays(day, i - (span - 1))).filter(
    (d) => d >= minDay
  );
  const series = days.map((d) => dayTotal(rows, kind, d));
  const have = series.filter((v): v is number => v !== null);
  const value =
    period === 'D'
      ? dayTotal(rows, kind, day)
      : have.length
        ? have.reduce((a, b) => a + b, 0) / have.length
        : null;
  const goal = goals[kind];
  const canBack = addDays(day, -span) >= minDay,
    canForward = day < today;
  const back = () => {
    if (canBack) setDay(addDays(day, -span));
    else if (!isPlus) showPaywall('health');
  };
  const forward = () => {
    if (canForward) {
      const n = addDays(day, span);
      setDay(n > today ? today : n);
    }
  };
  const dateLabel =
    period === 'D'
      ? day.toLocaleDateString(locale(), { month: 'short', day: 'numeric', year: 'numeric' })
      : `${days[0].toLocaleDateString(locale(), { month: 'short', day: 'numeric' })} – ${day.toLocaleDateString(locale(), { month: 'short', day: 'numeric' })}`;
  const ask = () => {
    if (!isPlus) {
      showPaywall('reflections');
      return;
    }
    onClose();
    onAskAI();
  };
  const plusOnly = (go: () => void) => () => {
    if (!isPlus) {
      showPaywall('hydration');
      return;
    }
    go();
  };

  // Re-read the day's entries so totals logged from the watch or Today since opening aren't overwritten.
  async function freshDayRows(habit: Drink) {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) throw Error(tr('drinkDetail.pleaseSignIn'));
    const start = new Date(day);
    start.setHours(0, 0, 0, 0);
    const { data, error } = await supabase
      .from('habit_entries')
      .select('habit,amount,unit,recorded_at')
      .eq('user_id', user.id)
      .eq('habit', habit)
      .gte('recorded_at', start.toISOString())
      .lt('recorded_at', addDays(start, 1).toISOString())
      .order('recorded_at', { ascending: false });
    if (error) throw error;
    const fresh = (data || []) as DrinkRow[];
    setRows((r) => [
      ...fresh,
      ...r.filter((x) => !(x.habit === habit && sameDay(new Date(x.recorded_at), day))),
    ]);
    return fresh;
  }
  async function setTotal(habit: Drink, next: number, current?: DrinkRow[]) {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) throw Error(tr('drinkDetail.pleaseSignIn'));
    const prev = (current ?? dayRows(rows, habit, day))[0];
    const prevAt = prev ? new Date(prev.recorded_at).getTime() : 0;
    // Past days: just after that day's last entry so it becomes the day's total.
    const at = sameDay(day, today)
      ? new Date(Math.max(Date.now(), prevAt + 1))
      : new Date(prev ? prevAt + 1 : noon(day).getTime());
    const { data, error } = await supabase
      .from('habit_entries')
      .insert({
        user_id: user.id,
        habit,
        amount: Math.max(0, Math.round(next * 10) / 10),
        unit: DRINK_UNIT[habit],
        recorded_at: at.toISOString(),
      })
      .select('habit,amount,unit,recorded_at')
      .single();
    if (error) throw error;
    setRows((r) => [data as DrinkRow, ...r]);
    if (sameDay(day, today)) onSaved(habit, rowAmount(data as DrinkRow));
  }
  async function run(task: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    try {
      await task();
    } catch (e: any) {
      Alert.alert(tr('drinkDetail.unableToSave'), e?.message || tr('drinkDetail.pleaseRetry'));
    } finally {
      setBusy(false);
    }
  }
  const reachGoal = async () => {
    const r = await freshDayRows('water'),
      cur = r[0] ? rowAmount(r[0]) : 0;
    if (cur < goals.water) await setTotal('water', goals.water, r);
  };
  const add = async (habit: Drink, n: number) => {
    const r = await freshDayRows(habit);
    await setTotal(habit, (r[0] ? rowAmount(r[0]) : 0) + n, r);
  };
  // Step back to the newest earlier total below the current one, so repeated undos keep going back.
  const undo = () =>
    run(async () => {
      const r = await freshDayRows(kind),
        cur = r[0] ? rowAmount(r[0]) : 0;
      const prev = r.find((x) => rowAmount(x) < cur);
      await setTotal(kind, prev ? rowAmount(prev) : 0, r);
    });
  const addDrink = (d: { name: string; mg: number; oz: number }) =>
    run(async () => {
      await add('caffeine', d.mg);
      setPrompt({ name: d.name, oz: d.oz });
    });
  const saveManual = () => {
    const n = Number((manual || '').replace(',', '.'));
    setManual(null);
    if (n > 0 && n <= (kind === 'water' ? 200 : 1000)) void run(() => add(kind, n));
  };
  const updateReminder = async (r: WaterReminder) => {
    const prev = reminder;
    setReminder(r);
    try {
      if (!(await saveWaterReminder(r))) {
        setReminder(prev);
        Alert.alert(tr('drinkDetail.notificationsOff'), tr('drinkDetail.allowNotificationsDesc'));
      }
    } catch (e: any) {
      setReminder(prev);
      Alert.alert(
        tr('drinkDetail.couldNotUpdateReminders'),
        e?.message || tr('drinkDetail.pleaseRetry')
      );
    }
  };

  if (page === 'settings')
    return (
      <View style={{ flex: 1, backgroundColor: BG, paddingTop: insets.top + 8 }}>
        <View style={st.goalHead}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={tr('common.back')}
            onPress={() => setPage('main')}
            style={st.round}
          >
            <Ionicons name="arrow-back" size={22} color={k.color} />
          </TouchableOpacity>
          <Text style={st.goalTitle}>{k.title}</Text>
          <View style={{ width: 46 }} />
        </View>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          contentContainerStyle={{
            paddingHorizontal: 18,
            gap: 12,
            paddingBottom: insets.bottom + 30,
          }}
        >
          {kind === 'water' ? (
            <View style={[st.card, { gap: 12 }]}>
              <TouchableOpacity
                accessibilityRole="button"
                onPress={plusOnly(
                  () => void updateReminder({ ...reminder, enabled: !reminder.enabled })
                )}
                style={s.row}
              >
                <Ionicons name="notifications-outline" size={20} color={k.color} />
                <Text style={s.rowLabel}>{tr('drinkDetail.waterReminder')}</Text>
                {isPlus ? null : <PlusBadge />}
                <Text style={s.rowValue}>
                  {reminder.enabled ? tr('drinkDetail.on') : tr('common.off')}
                </Text>
              </TouchableOpacity>
              {isPlus && reminder.enabled ? (
                <View style={{ gap: 10 }}>
                  <Choice
                    label={tr('drinkDetail.every')}
                    options={[1, 2, 3]}
                    value={reminder.every}
                    text={(v) =>
                      v === 1
                        ? tr('drinkDetail.oneHour')
                        : tr('drinkDetail.hoursCount', { count: v })
                    }
                    color={k.color}
                    onPick={(v) => void updateReminder({ ...reminder, every: v })}
                  />
                  <Choice
                    label={tr('drinkDetail.from')}
                    options={[7, 8, 9, 10]}
                    value={reminder.start}
                    text={hourLabel}
                    color={k.color}
                    onPick={(v) => void updateReminder({ ...reminder, start: v })}
                  />
                  <Choice
                    label={tr('drinkDetail.until')}
                    options={[18, 20, 21, 22]}
                    value={reminder.end}
                    text={hourLabel}
                    color={k.color}
                    onPick={(v) => void updateReminder({ ...reminder, end: v })}
                  />
                </View>
              ) : null}
            </View>
          ) : null}
          <View style={st.card}>
            <View style={s.row}>
              {kind === 'water' ? (
                <Ionicons name="water-outline" size={20} color={k.color} />
              ) : (
                <MugIcon size={24} />
              )}
              <Text style={s.rowLabel}>
                {kind === 'water' ? tr('drinkDetail.dailyGoal') : tr('drinkDetail.dailyLimit')}
              </Text>
              {isPlus ? null : <PlusBadge />}
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={tr('drinkDetail.lower')}
                onPress={plusOnly(() =>
                  setGoal(
                    kind,
                    Math.max(kind === 'water' ? 32 : 100, goal - (kind === 'water' ? 4 : 25))
                  )
                )}
                style={st.step}
              >
                <Ionicons name="remove" size={18} color={INK} />
              </TouchableOpacity>
              <Text
                style={{
                  fontSize: 15,
                  fontWeight: '700',
                  color: INK,
                  minWidth: 62,
                  textAlign: 'center',
                }}
              >
                {fmt(kind, goal)}
              </Text>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={tr('drinkDetail.raise')}
                onPress={plusOnly(() =>
                  setGoal(
                    kind,
                    Math.min(kind === 'water' ? 160 : 600, goal + (kind === 'water' ? 4 : 25))
                  )
                )}
                style={st.step}
              >
                <Ionicons name="add" size={18} color={INK} />
              </TouchableOpacity>
            </View>
          </View>
          <View style={[st.card, { gap: 8 }]}>
            <View style={s.row}>
              <Ionicons name="watch-outline" size={20} color={k.color} />
              <Text style={s.rowLabel}>{tr('drinkDetail.appleWatchPerTap')}</Text>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={tr('drinkDetail.lowerPerTap')}
                onPress={() =>
                  void changeTap(
                    Math.max(kind === 'water' ? 1 : 5, tap[kind] - (kind === 'water' ? 1 : 5))
                  )
                }
                style={st.step}
              >
                <Ionicons name="remove" size={18} color={INK} />
              </TouchableOpacity>
              <Text
                style={{
                  fontSize: 15,
                  fontWeight: '700',
                  color: INK,
                  minWidth: 62,
                  textAlign: 'center',
                }}
              >
                {fmt(kind, tap[kind])}
              </Text>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={tr('drinkDetail.raisePerTap')}
                onPress={() =>
                  void changeTap(
                    Math.min(kind === 'water' ? 32 : 300, tap[kind] + (kind === 'water' ? 1 : 5))
                  )
                }
                style={st.step}
              >
                <Ionicons name="add" size={18} color={INK} />
              </TouchableOpacity>
            </View>
            <Text style={st.muted}>
              Tapping the {kind === 'water' ? tr('drinkDetail.waterDrop') : 'cup'} on your Apple
              Watch or watch face logs this amount.
            </Text>
          </View>
          <Text style={[st.muted, { marginHorizontal: 6 }]}>
            {kind === 'water'
              ? tr('drinkDetail.waterUnitExpl')
              : tr('drinkDetail.caffeineUpperGuide')}{' '}
            Goals are only used inside MoodPals and are not medical advice.
          </Text>
        </ScrollView>
      </View>
    );

  const noData = value === null;
  const pct = value === null ? 0 : value / goal;
  const status = noData
    ? tr('drinkDetail.noData')
    : kind === 'water'
      ? pct >= 1
        ? tr('drinkDetail.goalReached')
        : tr('drinkDetail.pctOfGoal', { pct: Math.round(pct * 100) })
      : pct > 1
        ? tr('drinkDetail.aboveLimit')
        : tr('drinkDetail.withinLimit');
  const when =
    period === 'D'
      ? sameDay(day, today)
        ? tr('drinkDetail.whenToday')
        : tr('drinkDetail.whenThatDay')
      : tr('drinkDetail.whenAverage');
  const insight =
    kind === 'water'
      ? noData
        ? tr('drinkDetail.noWaterLogged')
        : value! >= goal
          ? tr('drinkDetail.waterGoalReachedSummary', { amount: fmt(kind, value!), when })
          : tr('drinkDetail.waterUnderGoalSummary', { amount: fmt(kind, value!), when })
      : noData
        ? tr('drinkDetail.noCaffeineLogged')
        : value! > goal
          ? tr('drinkDetail.caffeineAboveLimitSummary')
          : tr('drinkDetail.caffeineWithinLimitSummary', {
              amount: fmt(kind, value!),
              when,
              limit: fmt(kind, goal),
            });
  const mascot = noData
    ? 'calm'
    : kind === 'water'
      ? pct >= 1
        ? 'joy'
        : 'calm'
      : pct > 1
        ? 'anxious'
        : 'calm';
  const editable = period === 'D' && !loading;

  return (
    <View style={{ flex: 1, backgroundColor: BG }}>
      <Svg width="100%" height={560} style={StyleSheet.absoluteFill as any}>
        <Defs>
          <LinearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={k.tint} />
            <Stop offset="1" stopColor={BG} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height={560} fill="url(#bg)" />
      </Svg>
      <View style={[st.top, { paddingTop: insets.top + 6 }]}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={tr('drinkDetail.closeKind', { kind: k.title })}
          onPress={onClose}
          style={st.round}
        >
          <Ionicons name="close" size={24} color={k.color} />
        </TouchableOpacity>
        <View style={st.periods}>
          {(['D', 'W', 'M'] as Period[]).map((p) => {
            const locked = !isPlus && p !== 'D';
            return (
              <TouchableOpacity
                key={p}
                accessibilityRole="button"
                accessibilityState={{ selected: period === p }}
                accessibilityLabel={
                  (p === 'D'
                    ? tr('drinkDetail.day')
                    : p === 'W'
                      ? tr('drinkDetail.week')
                      : tr('drinkDetail.month')) + (locked ? tr('common.plusLocked') : '')
                }
                onPress={() => choosePeriod(p)}
                style={[st.period, period === p && { backgroundColor: '#fff' }]}
              >
                <Text style={[st.periodText, period === p && { color: INK }]}>{p}</Text>
                {locked ? <Ionicons name="lock-closed" size={11} color={MUTED} /> : null}
              </TouchableOpacity>
            );
          })}
        </View>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={tr('drinkDetail.kindSettings', { kind: k.title })}
          onPress={() => setPage('settings')}
          style={st.round}
        >
          <Ionicons name="options-outline" size={22} color={k.color} />
        </TouchableOpacity>
      </View>
      <ScrollView
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={{
          padding: 18,
          paddingTop: 6,
          gap: 16,
          paddingBottom: insets.bottom + 40,
        }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={st.dateRow}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={tr('drinkDetail.previous')}
            onPress={back}
            style={[
              st.arrow,
              { backgroundColor: k.color + '22', opacity: canBack || !isPlus ? 1 : 0.35 },
            ]}
          >
            <Ionicons name="chevron-back" size={18} color={k.color} />
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={tr('drinkDetail.chooseDayWithDate', { date: dateLabel })}
            onPress={() => setPicker((p) => !p)}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
          >
            <Text style={[st.date, { color: k.color }]}>{dateLabel}</Text>
            <Ionicons name={picker ? 'chevron-up' : 'chevron-down'} size={16} color={k.color} />
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={tr('drinkDetail.next')}
            disabled={!canForward}
            onPress={forward}
            style={[st.arrow, { backgroundColor: k.color + '22', opacity: canForward ? 1 : 0 }]}
          >
            <Ionicons name="chevron-forward" size={18} color={k.color} />
          </TouchableOpacity>
        </View>
        {picker ? (
          <View style={[st.card, { gap: 10 }]}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {Array.from({ length: limit }, (_, i) => addDays(today, -i)).map((d) => {
                const on = sameDay(d, day);
                return (
                  <TouchableOpacity
                    key={d.toLocaleDateString(locale())}
                    accessibilityRole="button"
                    accessibilityLabel={d.toLocaleDateString(locale())}
                    onPress={() => {
                      setDay(d);
                      setPicker(false);
                    }}
                    style={[st.chip, on && { backgroundColor: k.color }]}
                  >
                    <Text style={{ fontSize: 11, fontWeight: '700', color: on ? '#fff' : MUTED }}>
                      {
                        [
                          tr('drinkDetail.daySu'),
                          tr('drinkDetail.dayMo'),
                          tr('drinkDetail.dayTu'),
                          tr('drinkDetail.dayWe'),
                          tr('drinkDetail.dayTh'),
                          tr('drinkDetail.dayFr'),
                          tr('drinkDetail.daySa'),
                        ][d.getDay()]
                      }
                    </Text>
                    <Text style={{ fontSize: 15, fontWeight: '800', color: on ? '#fff' : INK }}>
                      {d.getDate()}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            {isPlus ? null : (
              <TouchableOpacity
                accessibilityRole="button"
                onPress={() => showPaywall('health')}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}
              >
                <Ionicons name="lock-closed" size={12} color={k.color} />
                <Text style={{ color: k.color, fontWeight: '800', fontSize: 12 }}>
                  Free shows the last {FREE_HEALTH_DAYS} days. See {PLUS_HEALTH_DAYS} with Plus
                </Text>
              </TouchableOpacity>
            )}
          </View>
        ) : null}

        <View style={{ alignItems: 'center', gap: 8, marginTop: 4 }}>
          <Fill kind={kind} progress={pct} color={k.color} />
          {loading ? (
            <ActivityIndicator color={k.color} />
          ) : (
            <View style={s.total}>
              <Text style={s.big}>{value === null ? '0' : Math.round(value)}</Text>
              <Text style={s.of}>/ {fmt(kind, goal)}</Text>
            </View>
          )}
          <Text style={st.muted}>
            {kind === 'caffeine'
              ? tr('drinkDetail.dailyLimitLabel')
              : value !== null && value < goal
                ? tr('drinkDetail.amountToGo', { amount: fmt(kind, goal - value) })
                : tr('drinkDetail.dailyGoalLabel')}
          </Text>
          <Text style={st.status}>{status}</Text>
        </View>

        {editable ? (
          <View style={{ gap: 10 }}>
            <View style={s.buttons}>
              {kind === 'water'
                ? WATER_SIZES.map((n) => (
                    <Btn
                      key={n}
                      color={k.color}
                      label={tr('drinkDetail.addOz', { n })}
                      disabled={busy}
                      onPress={() => void run(() => add('water', n))}
                    />
                  ))
                : DRINKS.map((d) => (
                    <Btn
                      key={d.name}
                      color={k.color}
                      label={`+ ${d.name}`}
                      disabled={busy}
                      onPress={() => void addDrink(d)}
                    />
                  ))}
              {(kind === 'water' && value !== null && value < goal) ||
              (kind === 'water' && value === null) ? (
                <Btn
                  color={k.color}
                  label={tr('drinkDetail.reachGoal')}
                  disabled={busy}
                  onPress={() => void run(reachGoal)}
                />
              ) : null}
              <Btn
                color={k.color}
                label={tr('drinkDetail.enterManually')}
                disabled={busy}
                onPress={() => setManual('')}
              />
            </View>
            {kind === 'caffeine' ? (
              <Text style={[st.muted, { textAlign: 'center' }]}>
                {tr('drinkDetail.amountsTypicalNote')}
              </Text>
            ) : null}
            {dayRows(rows, kind, day).length ? (
              <TouchableOpacity
                accessibilityRole="button"
                disabled={busy}
                onPress={() => void undo()}
                style={{
                  alignSelf: 'center',
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 5,
                  padding: 6,
                }}
              >
                <Ionicons name="arrow-undo" size={14} color={MUTED} />
                <Text style={{ color: MUTED, fontWeight: '700', fontSize: 13 }}>
                  {tr('drinkDetail.undoLast')}
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}

        {kind === 'water' && period === 'D' && !reminder.enabled ? (
          <TouchableOpacity
            accessibilityRole="button"
            onPress={plusOnly(() => setPage('settings'))}
            style={[st.card, { flexDirection: 'row', alignItems: 'center', gap: 12 }]}
          >
            <View style={{ flex: 1, gap: 4 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text style={st.cardTitle}>{tr('drinkDetail.waterReminder')}</Text>
                {isPlus ? null : <PlusBadge />}
              </View>
              <Text style={st.body}>{tr('drinkDetail.waterReminderPromo')}</Text>
            </View>
            <SuperdotMascot id="joy" size={58} animate={false} />
          </TouchableOpacity>
        ) : null}

        <View style={st.card}>
          <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
            <SuperdotMascot id={mascot} size={34} animate={false} />
            <Text style={[st.body, { flex: 1 }]}>{insight}</Text>
          </View>
          <View style={{ height: 1, backgroundColor: LINE }} />
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={tr('drinkDetail.askAiAboutKind', { kind: k.title.toLowerCase() })}
            onPress={ask}
            style={{
              flexDirection: 'row',
              justifyContent: 'center',
              alignItems: 'center',
              gap: 6,
              paddingVertical: 4,
            }}
          >
            <Text style={{ color: k.color, fontWeight: '800', fontSize: 15 }}>
              {tr('drinkDetail.askAi')}
            </Text>
            {isPlus ? null : <PlusBadge />}
          </TouchableOpacity>
        </View>

        {period !== 'D' ? (
          <TrendCard
            title={tr('drinkDetail.dailyTrend')}
            days={days}
            values={series}
            goal={goal}
            color={k.color}
            fmt={(v) => fmt(kind, v)}
            lowerIsBetter={kind === 'caffeine'}
          />
        ) : null}
        <Text style={[st.muted, { textAlign: 'center' }]}>
          {tr('drinkDetail.loggedDisclaimer')}
        </Text>
      </ScrollView>

      {manual !== null ? (
        <View style={s.overlay}>
          <View style={s.dialog}>
            <Text style={s.dialogTitle}>
              Enter {kind === 'water' ? tr('drinkDetail.waterOz') : tr('drinkDetail.caffeineMg')}
            </Text>
            <TextInput
              autoFocus
              value={manual}
              onChangeText={setManual}
              keyboardType="decimal-pad"
              placeholder={kind === 'water' ? '8' : '95'}
              style={s.input}
              onSubmitEditing={saveManual}
            />
            <TouchableOpacity
              accessibilityRole="button"
              onPress={saveManual}
              style={[s.dialogBtn, { backgroundColor: k.color }]}
            >
              <Text style={s.dialogBtnText}>{tr('drinkDetail.add')}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              accessibilityRole="button"
              onPress={() => setManual(null)}
              style={{ padding: 8 }}
            >
              <Text style={{ color: k.color, fontWeight: '800', fontSize: 16 }}>
                {tr('common.cancel')}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : null}
      {prompt ? (
        <View style={s.overlay}>
          <View style={s.dialog}>
            <Text style={s.dialogTitle}>{tr('drinkDetail.addHydrationData')}</Text>
            <Text style={[st.body, { textAlign: 'center' }]}>
              Would you like to add the {prompt.name} you just logged, about {prompt.oz} oz of
              water, to your hydration?
            </Text>
            <TouchableOpacity
              accessibilityRole="button"
              disabled={busy}
              onPress={() => {
                const oz = prompt.oz;
                setPrompt(null);
                void run(() => add('water', oz));
              }}
              style={[s.dialogBtn, { backgroundColor: CONF().water.color }]}
            >
              <Text style={s.dialogBtnText}>{tr('drinkDetail.add')}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              accessibilityRole="button"
              onPress={() => setPrompt(null)}
              style={{ padding: 8 }}
            >
              <Text style={{ color: CONF().water.color, fontWeight: '800', fontSize: 16 }}>
                {tr('drinkDetail.no')}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : null}
    </View>
  );
}

function Btn({
  label,
  color,
  onPress,
  disabled,
}: {
  label: string;
  color: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <TouchableOpacity
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={[s.btn, { backgroundColor: color, opacity: disabled ? 0.6 : 1 }]}
    >
      <Text style={s.btnText}>{label}</Text>
    </TouchableOpacity>
  );
}
function Choice({
  label,
  options,
  value,
  text,
  color,
  onPick,
}: {
  label: string;
  options: number[];
  value: number;
  text: (v: number) => string;
  color: string;
  onPick: (v: number) => void;
}) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={st.muted}>{label}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {options.map((o) => (
          <TouchableOpacity
            key={o}
            accessibilityRole="button"
            accessibilityState={{ selected: o === value }}
            onPress={() => onPick(o)}
            style={[s.choice, o === value && { backgroundColor: color, borderColor: color }]}
          >
            <Text style={{ fontWeight: '700', color: o === value ? '#fff' : INK }}>{text(o)}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
}
// A drop (water) or cup (caffeine) that fills toward the goal.
// Same tapered cup and rising wave as the Apple Watch drinks screen.
export function Fill({
  kind,
  progress,
  color,
  duration = 900,
}: {
  kind: Drink;
  progress: number;
  color: string;
  duration?: number;
}) {
  const target = Math.max(0, Math.min(1, progress));
  const anim = useRef(new Animated.Value(0)).current;
  const [level, setLevel] = useState(0);
  useEffect(() => {
    const id = anim.addListener(({ value }) => setLevel(value));
    return () => anim.removeListener(id);
  }, [anim]);
  useEffect(() => {
    Animated.timing(anim, {
      toValue: target,
      duration,
      easing: Easing.out(Easing.ease),
      useNativeDriver: false,
    }).start();
  }, [target, anim, duration]);
  const cup = cupPath();
  if (kind === 'caffeine')
    return (
      <View style={{ width: 200, height: 220, alignItems: 'center', justifyContent: 'center' }}>
        <MugIcon size={210} level={level} />
      </View>
    );
  return (
    <View style={{ width: 200, height: 220, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={200} height={220} viewBox="0 0 200 220" style={StyleSheet.absoluteFill}>
        <Defs>
          <ClipPath id={'cup-' + kind}>
            <Path d={cup} />
          </ClipPath>
          <LinearGradient id={'liquid-' + kind} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={color} stopOpacity={0.75} />
            <Stop offset="1" stopColor={color} stopOpacity={1} />
          </LinearGradient>
        </Defs>
        <Path d={cup} fill={color + '14'} />
        <Path
          d={wavePath(level, level * 12)}
          fill={`url(#liquid-${kind})`}
          clipPath={`url(#cup-${kind})`}
        />
        <Path
          d={cup}
          fill="none"
          stroke={color}
          strokeOpacity={0.9}
          strokeWidth={4}
          strokeLinejoin="round"
        />
      </Svg>
      <Ionicons
        name="water"
        size={34}
        color="#fff"
        style={{ textShadowColor: 'rgba(0,0,0,0.3)', textShadowRadius: 4, marginTop: 20 }}
      />
    </View>
  );
}

const s = StyleSheet.create({
  total: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  big: { fontSize: 52, fontWeight: '900', color: INK },
  of: { fontSize: 20, fontWeight: '700', color: MUTED },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10 },
  btn: {
    minWidth: 96,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 22,
    alignItems: 'center',
  },
  btnText: { color: '#fff', fontWeight: '800', fontSize: 15 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 40 },
  rowLabel: { flex: 1, fontSize: 16, color: INK },
  rowValue: { fontSize: 15, color: MUTED, marginLeft: 6 },
  choice: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: LINE,
    backgroundColor: BG,
  },
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 30,
  },
  dialog: {
    width: '100%',
    backgroundColor: '#fff',
    borderRadius: 28,
    padding: 24,
    gap: 14,
    alignItems: 'center',
    borderWidth: 0,
    shadowColor: '#1E1432',
    shadowOpacity: 0.07,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 5 },
  },
  dialogTitle: { fontSize: 20, fontWeight: '800', color: INK },
  input: {
    alignSelf: 'stretch',
    borderWidth: 1,
    borderColor: LINE,
    borderRadius: 14,
    padding: 14,
    fontSize: 20,
    textAlign: 'center',
    color: INK,
  },
  dialogBtn: {
    alignSelf: 'stretch',
    minHeight: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dialogBtnText: { color: '#fff', fontWeight: '800', fontSize: 17 },
});
