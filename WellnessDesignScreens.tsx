import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { useAppMindfulness, useHealthGoals } from './HealthDetail';
import { HabitBreakCard } from './FamilyScreenBreak';
import Ionicons from '@expo/vector-icons/Ionicons';
import SuperdotMascot from './SuperdotMascot';
import { Image as RNImage } from 'react-native';
import { APP_THEME, CARD_EDGE } from './MoodMascot';
import { supabase } from './supabase';
import { usePlus } from './PlusStore';
import { useScreenTimeToday } from './SocialHrv';
import { rowAmount, useDrinkGoals } from './Drinks';
import { DrinkQuickCard, DRINK_STEP, MiniCup } from './DrinkQuickAdd';
import { useSavedHealth } from './HealthDataPanel';
import RecoveryInsights from './RecoveryInsights';
import { InviteFriendsCard, UpgradePill } from './TodayUpsell';
import HealthTrendOverview from './HealthTrendOverview';
import {
  useStress,
  StressHero,
  StressTrendCard,
  BodyTodayCard,
  HealthOverview,
} from './StressDashboard';
import { useCircle } from './CircleStore';
import { t as tr, locale, type StringKey } from './i18n';

const P = APP_THEME.primary,
  INK = APP_THEME.ink,
  MUTED = APP_THEME.muted;
export function PageHero({
  title,
  highlight,
  detail,
  accent,
  onPress,
  button,
}: {
  title: string;
  highlight: string;
  detail: string;
  companion: string;
  accent: string;
  onPress?: () => void;
  button?: string;
}) {
  const { latest, loading } = useSavedHealth();
  const hrv = latest('hrv');
  const valid =
    hrv &&
    Number.isFinite(hrv.value) &&
    hrv.value >= 0 &&
    !Number.isNaN(Date.parse(hrv.recorded_at));
  const updated = valid
    ? new Date(hrv.recorded_at).toLocaleString(locale(), {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      })
    : null;
  return (
    <View style={[s.hero, { flexDirection: 'column', alignItems: 'stretch', gap: 15 }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ flex: 1, gap: 9, zIndex: 1 }}>
          <Text style={s.heroTitle}>
            {title}
            {'\n'}
            <Text style={{ color: accent }}>{highlight}</Text>
          </Text>
          <Text style={s.heroText}>{detail}</Text>
        </View>
        <View
          style={{
            width: 118,
            alignItems: 'center',
            justifyContent: 'center',
            gap: 3,
            backgroundColor: 'rgba(255,255,255,0.7)',
            borderRadius: 22,
            paddingVertical: 14,
            paddingHorizontal: 8,
          }}
        >
          <Text style={{ fontSize: 12, fontWeight: '800', color: MUTED }}>
            {tr('wellnessDesignScreens.hrv')}
          </Text>
          <Text style={{ fontSize: 30, fontWeight: '900', color: accent }}>
            {valid ? Math.round(hrv.value) : '—'}
            <Text style={{ fontSize: 13, fontWeight: '800' }}>
              {' '}
              {tr('wellnessDesignScreens.msUnit')}
            </Text>
          </Text>
          <Text style={{ fontSize: 11, color: MUTED, textAlign: 'center' }}>
            {updated
              ? tr('wellnessDesignScreens.lastRead', { time: updated })
              : loading
                ? tr('wellnessDesignScreens.loadingAppleHealth')
                : tr('wellnessDesignScreens.noSyncedHrv')}
          </Text>
        </View>
      </View>
      {button ? (
        <TouchableOpacity
          accessibilityRole="button"
          onPress={onPress}
          style={[s.heroButton, { backgroundColor: accent }]}
        >
          <Text style={{ fontWeight: '900', fontSize: 17, color: '#fff' }}>{button} →</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}
export function BrandHead(_: { companion: string }) {
  return (
    <View style={s.brand}>
      <RNImage
        source={require('./assets/branding/moodpals-wordmark.png')}
        accessibilityRole="image"
        accessibilityLabel="MoodPals"
        style={{ height: 33, width: 150 }}
        resizeMode="contain"
      />
    </View>
  );
}
export function SectionHeading({ title, detail }: { title: string; detail?: string }) {
  return (
    <View style={s.heading}>
      <Text style={s.headingText}>{title}</Text>
      {detail ? <Text style={s.headingDetail}>{detail}</Text> : null}
    </View>
  );
}
export function PastelCard({
  title,
  detail,
  emoji,
  tint,
  onPress,
}: {
  title: string;
  detail: string;
  emoji: string;
  tint: string;
  onPress?: () => void;
}) {
  return (
    <TouchableOpacity
      disabled={!onPress}
      onPress={onPress}
      style={[s.action, { backgroundColor: tint }]}
    >
      <Text style={s.actionEmoji}>{emoji}</Text>
      <View style={{ flex: 1, gap: 5 }}>
        <Text style={s.actionTitle}>{title}</Text>
        <Text style={s.actionText}>{detail}</Text>
      </View>
      <Ionicons name="chevron-forward" color={P} size={16} />
    </TouchableOpacity>
  );
}
export function StatCard({
  title,
  value,
  detail,
  icon,
  tint,
  onPress,
}: {
  title: string;
  value: string;
  detail: string;
  icon: any;
  tint: string;
  onPress?: () => void;
}) {
  return (
    <TouchableOpacity disabled={!onPress} onPress={onPress} style={s.stat}>
      <View style={[s.statIcon, { backgroundColor: tint }]}>
        <Ionicons name={icon} size={20} color={P} />
      </View>
      <Text style={s.statTitle}>{title}</Text>
      <Text style={s.statValue}>{value}</Text>
      <Text style={s.statDetail}>{detail}</Text>
    </TouchableOpacity>
  );
}
const moodGuides = [
  { mood: 'Joy', id: 'joy', detail: tr('wellnessDesignScreens.moodDetailHappy') },
  { mood: 'Sad', id: 'sadness', detail: tr('wellnessDesignScreens.moodDetailLow') },
  { mood: 'Stressed', id: 'anger', detail: tr('wellnessDesignScreens.moodDetailUpset') },
  { mood: 'Anxious', id: 'fear', detail: tr('wellnessDesignScreens.moodDetailStressed') },
  { mood: 'Calm', id: 'disgust', detail: tr('wellnessDesignScreens.moodDetailCalm') },
] as const;
export function MeetYourMoods({ onCheckin }: { onCheckin: () => void }) {
  return (
    <View
      style={{ backgroundColor: '#FFFFFF', borderRadius: 24, padding: 17, gap: 11, ...CARD_EDGE }}
    >
      <Text style={{ fontSize: 19, fontWeight: '900', color: INK }}>
        {tr('wellnessDesignScreens.meetYourMoodPals')}
      </Text>
      <Text style={{ fontSize: 12, color: MUTED, lineHeight: 18 }}>
        {tr('wellnessDesignScreens.meetYourMoodPalsDesc')}
      </Text>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 2 }}>
        {moodGuides.map((item) => (
          <View key={item.mood} style={{ flex: 1, alignItems: 'center', gap: 5 }}>
            <SuperdotMascot id={item.id} size={55} />
            <Text style={{ fontSize: 11, fontWeight: '800', color: INK }}>{item.mood}</Text>
          </View>
        ))}
      </View>
      <TouchableOpacity
        onPress={onCheckin}
        style={{
          alignSelf: 'flex-start',
          backgroundColor: APP_THEME.primarySoft,
          paddingHorizontal: 15,
          paddingVertical: 10,
          borderRadius: 18,
        }}
      >
        <Text style={{ fontSize: 12, fontWeight: '800', color: P }}>
          {tr('wellnessDesignScreens.checkInWithMood')}
        </Text>
      </TouchableOpacity>
    </View>
  );
}
export function WellnessToday({
  healthDay,
  onHealthDay,
  activityCount = 0,
  onActivity,
  familyRow,
  companion,
  accent,
  water,
  caffeine,
  onCheckin,
  onHealthMood,
  onChat,
  onBreathing,
  onActions,
  onCaffeine,
  onAddWater,
  onAddCaffeine,
  addingWater,
  addingCaffeine,
  socialCard,
  screenCard,
  onInvite,
}: {
  healthDay?: number;
  onHealthDay?: (d: number) => void;
  activityCount?: number;
  onActivity?: () => void;
  familyRow?: React.ReactNode;
  onInvite: () => void;
  onPlans: () => void;
  socialCard?: React.ReactNode;
  screenCard?: React.ReactNode;
  dayRow?: React.ReactNode;
  companion: string;
  accent: string;
  water: number;
  caffeine: number;
  mood: string;
  onCheckin: () => void;
  onChat: () => void;
  onBreathing: () => void;
  onActions: () => void;
  onCaffeine: () => void;
  onJournal: () => void;
  onAddWater: (delta: number) => Promise<boolean>;
  onAddCaffeine: (delta: number) => Promise<boolean>;
  addingWater: boolean;
  addingCaffeine: boolean;
  onHealthMood?: () => void;
}) {
  const today = new Date();
  const { goals: drinkGoals } = useDrinkGoals(usePlus().isPlus);
  const date = today.toLocaleDateString(locale(), {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
  const { isPlus } = usePlus();
  const { today: stressToday } = useStress();
  const friendCount = useCircle().friends.length;
  const stressHigh =
    !!stressToday && (stressToday.level === 'elevated' || stressToday.level === 'overload');
  return (
    <View style={[s.page, { gap: 17 }]}>
      <StressHero
        mood={companion}
        onCheckin={onCheckin}
        onHealthMood={onHealthMood}
        onChat={onChat}
        onBreathing={onBreathing}
        corner={
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            {isPlus ? null : <UpgradePill compact />}
            {onActivity ? (
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={
                  activityCount
                    ? activityCount === 1
                      ? tr('wellnessDesignScreens.activityNewOne', { count: activityCount })
                      : tr('wellnessDesignScreens.activityNewOther', { count: activityCount })
                    : tr('wellnessDesignScreens.activity')
                }
                onPress={onActivity}
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 22,
                  backgroundColor: '#fff',
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderWidth: 2,
                  borderColor: '#E9EEF0',
                }}
              >
                <Ionicons name="notifications" size={22} color="#2B1E45" />
                {activityCount > 0 ? (
                  <View
                    style={{
                      position: 'absolute',
                      top: -4,
                      right: -4,
                      minWidth: 20,
                      height: 20,
                      borderRadius: 10,
                      paddingHorizontal: 4,
                      backgroundColor: '#D65B79',
                      borderWidth: 2,
                      borderColor: '#fff',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Text style={{ color: '#fff', fontSize: 11, fontWeight: '900' }}>
                      {activityCount > 9 ? '9+' : activityCount}
                    </Text>
                  </View>
                ) : null}
              </TouchableOpacity>
            ) : null}
          </View>
        }
      />
      <View style={{ gap: 9 }}>
        <SectionHeading
          title={tr('wellnessDesignScreens.goals')}
          detail={tr('wellnessDesignScreens.appleHealth')}
        />
        <TodayHealthDays
          accent={accent}
          onBreathing={onBreathing}
          onChat={onChat}
          day={healthDay}
          onDay={onHealthDay}
        />
      </View>
      {familyRow}
      {screenCard}
      {stressHigh ? (
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={tr('wellnessDesignScreens.breathingForCalmA11y')}
          onPress={onBreathing}
          activeOpacity={0.85}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            backgroundColor: '#FFFFFF',
            borderRadius: 24,
            padding: 17,
            ...CARD_EDGE,
          }}
        >
          <View
            style={{
              width: 56,
              height: 56,
              borderRadius: 18,
              backgroundColor: '#E3F3F1',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Ionicons name="leaf" size={26} color="#4FA39A" />
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={{ fontSize: 19, fontWeight: '800', color: INK }}>
              {tr('wellnessDesignScreens.breathing')}{' '}
              <Text style={{ color: '#3AAAB0' }}>{tr('wellnessDesignScreens.oneMin')}</Text>
            </Text>
            <Text style={{ fontSize: 14, fontWeight: '800', color: '#3AAAB0' }}>
              {tr('wellnessDesignScreens.forCalm')}
            </Text>
            <Text style={{ fontSize: 11, lineHeight: 16, color: MUTED }}>
              {tr('wellnessDesignScreens.quickResetDesc')}
            </Text>
          </View>
          <View
            style={{
              width: 46,
              height: 46,
              borderRadius: 23,
              backgroundColor: APP_THEME.primary,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Ionicons name="play" size={20} color="#fff" style={{ marginLeft: 3 }} />
          </View>
        </TouchableOpacity>
      ) : null}
      <View style={{ gap: 10 }}>
        <View
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
        >
          <Text style={{ fontWeight: '900', fontSize: 19, color: INK }}>
            {tr('wellnessDesignScreens.dailyEssentials')}
          </Text>
          <Text style={{ color: MUTED, fontSize: 12 }}>{date}</Text>
        </View>
        <View style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
          <DrinkQuickCard
            kind="water"
            label={tr('wellnessDesignScreens.water')}
            value={water}
            goal={drinkGoals.water}
            onOpen={onActions}
            onAdd={onAddWater}
            adding={addingWater}
          />
          <DrinkQuickCard
            kind="caffeine"
            label={tr('wellnessDesignScreens.caffeine')}
            value={caffeine}
            goal={drinkGoals.caffeine}
            onOpen={onCaffeine}
            onAdd={onAddCaffeine}
            adding={addingCaffeine}
          />
        </View>
      </View>
      <RecoveryInsights companion={companion} onChat={onChat} />
      {socialCard}
      {friendCount ? null : <InviteFriendsCard onInvite={onInvite} />}
    </View>
  );
}
/** Apple Health summary for today or one of the past 6 days. */
function TodayHealthDays({
  accent,
  onBreathing,
  onChat,
  day: dayProp,
  onDay,
}: {
  accent: string;
  onBreathing: () => void;
  onChat: () => void;
  day?: number;
  onDay?: (d: number) => void;
}) {
  const [own, setOwn] = React.useState(0);
  const day = dayProp ?? own;
  const setDay = onDay ?? setOwn;
  const end = day < -6 ? Math.min(0, day + 3) : 0;
  const dates = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() + end + i - 6);
    return d;
  });
  return (
    <>
      <View style={{ flexDirection: 'row', gap: 5 }}>
        {dates.map((d, i) => (
          <TouchableOpacity
            key={i}
            onPress={() => setDay(end + i - 6)}
            style={{
              flex: 1,
              alignItems: 'center',
              paddingVertical: 11,
              borderRadius: 17,
              backgroundColor: day === end + i - 6 ? APP_THEME.primarySoft : '#FFFFFF',
              gap: 4,
              borderWidth: day === end + i - 6 ? 1.5 : 1,
              borderColor: day === end + i - 6 ? accent : '#ECEAF2',
            }}
          >
            <Text style={{ fontSize: 11, fontWeight: '700', color: MUTED }}>
              {
                [
                  tr('wellnessDesignScreens.daySu'),
                  tr('wellnessDesignScreens.dayMo'),
                  tr('wellnessDesignScreens.dayTu'),
                  tr('wellnessDesignScreens.dayWe'),
                  tr('wellnessDesignScreens.dayTh'),
                  tr('wellnessDesignScreens.dayFr'),
                  tr('wellnessDesignScreens.daySa'),
                ][d.getDay()]
              }
            </Text>
            <Text
              style={{ fontWeight: '900', fontSize: 15, color: day === end + i - 6 ? accent : INK }}
            >
              {d.getDate()}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
      <BodyTodayCard day={day} onMindfulness={onBreathing} onChat={onChat} />
    </>
  );
}
export function WellnessActions({
  onOpenKid,
  onAddKid,
  checkinMood,
  checkinAt,
  water,
  onWater,
  onCaffeine,
  onMood,
  onBreathing,
  onSocial,
  caffeine,
  onAddWater,
  onAddCaffeine,
  addingWater,
  addingCaffeine,
}: {
  onOpenKid?: (childId: string, start?: boolean) => void;
  onAddKid?: () => void;
  checkinMood?: string;
  checkinAt?: string | null;
  onAddWater: (delta: number) => Promise<boolean>;
  onAddCaffeine: (delta: number) => Promise<boolean>;
  addingWater: boolean;
  addingCaffeine: boolean;
  onSocial?: () => void;
  companion: string;
  accent: string;
  water: number;
  caffeine: number;
  onWater: () => void;
  onCaffeine: () => void;
  onChat: () => void;
  onMood: () => void;
  onJournal: () => void;
  onBreathing: () => void;
}) {
  const { goals: drinkGoals } = useDrinkGoals(usePlus().isPlus);
  const { goals } = useHealthGoals();
  const screenTime = useScreenTimeToday();
  const todayKey = new Date().toLocaleDateString(locale());
  const breathe = useAppMindfulness(1, water + caffeine)[todayKey] || 0;
  type Day = { mood?: string; water: number; caffeine: number; breathe: number; any: boolean };
  const [week, setWeek] = React.useState<Record<string, Day>>({});
  const [sel, setSel] = React.useState<string | null>(null);
  React.useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user) return;
        const start = new Date();
        start.setHours(0, 0, 0, 0);
        start.setDate(start.getDate() - 6);
        const [j, h] = await Promise.all([
          supabase
            .from('wellness_journal')
            .select('occurred_at,mood')
            .eq('user_id', user.id)
            .not('mood', 'is', null)
            .gte('occurred_at', start.toISOString())
            .order('occurred_at')
            .limit(200),
          supabase
            .from('habit_entries')
            .select('habit,amount,unit,recorded_at')
            .eq('user_id', user.id)
            .gte('recorded_at', start.toISOString())
            .limit(1000),
        ]);
        if (!alive) return;
        const m: Record<string, Day> = {};
        const at = (iso: string) => {
          const k = new Date(iso).toLocaleDateString(locale());
          return m[k] || (m[k] = { water: 0, caffeine: 0, breathe: 0, any: false });
        };
        (j.data || []).forEach((r) => {
          const d = at(r.occurred_at);
          d.mood = r.mood;
          d.any = true;
        });
        (h.data || []).forEach((r) => {
          const d = at(r.recorded_at);
          d.any = true;
          if (r.habit === 'water' || r.habit === 'caffeine')
            d[r.habit as 'water' | 'caffeine'] += rowAmount(r as any);
          else if (r.habit === 'mindfulness') d.breathe += Number(r.amount) || 0;
        });
        setWeek(m);
      } catch (e) {
        console.warn('Habit week unavailable', e);
      }
    })();
    return () => {
      alive = false;
    };
  }, [water, caffeine, checkinAt, breathe]);
  const done = (k: string) => !!week[k]?.any;
  const checked = !!checkinAt && new Date(checkinAt).toLocaleDateString(locale()) === todayKey;
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() + i - 6);
    return d;
  });
  let streak = 0;
  for (let i = done(todayKey) ? 6 : 5; i >= 0 && done(days[i].toLocaleDateString(locale())); i--)
    streak++;
  const cap = (v: string) => v.charAt(0).toUpperCase() + v.slice(1);
  const past =
    sel && sel !== todayKey ? week[sel] || { water: 0, caffeine: 0, breathe: 0, any: false } : null;
  const selDate = sel ? days.find((d) => d.toLocaleDateString(locale()) === sel) : null;
  type HabitRow = {
    k: string;
    icon: any;
    color: string;
    label: string;
    value: string;
    done: boolean;
    open?: () => void;
    add?: () => void;
    busy?: boolean;
    art?: React.ReactNode;
  };
  const rows: HabitRow[] = past
    ? [
        {
          k: 'checkin',
          icon: 'partly-sunny',
          color: '#8A63D2',
          label: tr('wellnessDesignScreens.checkIn'),
          value: past.mood ? cap(past.mood) : tr('common.none'),
          done: !!past.mood,
        },
        {
          k: 'water',
          icon: 'water',
          color: '#3F8FD8',
          label: tr('wellnessDesignScreens.water'),
          value: `${past.water} oz`,
          done: past.water >= drinkGoals.water,
          art: (
            <MiniCup
              kind="water"
              progress={drinkGoals.water ? past.water / drinkGoals.water : 0}
              size={22}
            />
          ),
          open: onWater,
        },
        {
          k: 'caffeine',
          icon: 'cafe',
          color: '#A8743F',
          label: tr('wellnessDesignScreens.caffeine'),
          value: `${past.caffeine} mg`,
          done: false,
          art: (
            <MiniCup
              kind="caffeine"
              progress={drinkGoals.caffeine ? past.caffeine / drinkGoals.caffeine : 0}
              size={22}
            />
          ),
          open: onCaffeine,
        },
        {
          k: 'breathe',
          icon: 'leaf',
          color: '#2E9A6B',
          label: tr('wellnessDesignScreens.breathe'),
          value: `${Math.round(past.breathe)} min`,
          done: past.breathe >= goals.mindfulness,
        },
      ]
    : [
        {
          k: 'checkin',
          icon: 'partly-sunny',
          color: '#8A63D2',
          label: tr('wellnessDesignScreens.checkIn'),
          value: checked && checkinMood ? cap(checkinMood) : tr('wellnessDesignScreens.notYet'),
          done: checked,
          open: onMood,
          add: onMood,
        },
        {
          k: 'water',
          icon: 'water',
          color: '#3F8FD8',
          label: tr('wellnessDesignScreens.water'),
          value: `${water} / ${drinkGoals.water} oz`,
          done: water >= drinkGoals.water,
          art: (
            <MiniCup
              kind="water"
              progress={drinkGoals.water ? water / drinkGoals.water : 0}
              size={22}
            />
          ),
          open: onWater,
          add: () => void onAddWater(DRINK_STEP.water),
          busy: addingWater,
        },
        {
          k: 'caffeine',
          icon: 'cafe',
          color: '#A8743F',
          label: tr('wellnessDesignScreens.caffeine'),
          value: `${caffeine} / ${drinkGoals.caffeine} mg`,
          done: false,
          art: (
            <MiniCup
              kind="caffeine"
              progress={drinkGoals.caffeine ? caffeine / drinkGoals.caffeine : 0}
              size={22}
            />
          ),
          open: onCaffeine,
          add: () => void onAddCaffeine(DRINK_STEP.caffeine),
          busy: addingCaffeine,
        },
        ...(onSocial
          ? [
              {
                k: 'screen',
                icon: 'phone-portrait',
                color: '#5B8DEF',
                label: tr('wellnessDesignScreens.screenTime'),
                value: screenTime
                  ? screenTime.limitMin
                    ? `${screenTime.usedMin} / ${screenTime.limitMin} min`
                    : screenTime.used
                  : tr('wellnessDesignScreens.setUp'),
                done: false,
                open: onSocial,
              },
            ]
          : []),
        {
          k: 'breathe',
          icon: 'leaf',
          color: '#2E9A6B',
          label: tr('wellnessDesignScreens.breathe'),
          value: `${Math.round(breathe)} / ${goals.mindfulness} min`,
          done: breathe >= goals.mindfulness,
          open: onBreathing,
          add: onBreathing,
        },
      ];
  const dot = {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  } as const;
  return (
    <View style={[s.page, { gap: 14 }]}>
      <View style={{ gap: 8 }}>
        <View
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
        >
          <Text style={{ fontSize: 13, fontWeight: '800', color: MUTED }}>
            {tr('wellnessDesignScreens.thisWeek')}
          </Text>
          {streak ? (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 4,
                paddingHorizontal: 10,
                height: 26,
                borderRadius: 13,
                backgroundColor: '#FFF1DC',
              }}
            >
              <Ionicons name="flame" size={14} color="#E07B14" />
              <Text style={{ fontSize: 12, fontWeight: '900', color: '#B8610C' }}>
                {streak}-day streak
              </Text>
            </View>
          ) : null}
        </View>
        <View style={{ flexDirection: 'row' }}>
          {days.map((d) => {
            const k = d.toLocaleDateString(locale()),
              now = k === todayKey,
              ok = done(k),
              on = (sel || todayKey) === k;
            return (
              <TouchableOpacity
                key={k}
                onPress={() => setSel(now ? null : k)}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={
                  (now
                    ? tr('wellnessDesignScreens.today')
                    : d.toLocaleDateString(locale(), {
                        weekday: 'long',
                        month: 'long',
                        day: 'numeric',
                      })) +
                  (ok
                    ? tr('wellnessDesignScreens.habitsLogged')
                    : tr('wellnessDesignScreens.nothingLogged'))
                }
                style={{
                  flex: 1,
                  alignItems: 'center',
                  gap: 4,
                  paddingVertical: 6,
                  marginHorizontal: 2,
                  borderRadius: 16,
                  backgroundColor: on ? '#fff' : 'transparent',
                }}
              >
                <Text style={{ fontSize: 11, fontWeight: '800', color: on ? '#2E7D5B' : MUTED }}>
                  {'SMTWTFS'[d.getDay()]}
                </Text>
                <Text style={{ fontSize: 15, fontWeight: '900', color: on ? '#2E7D5B' : INK }}>
                  {d.getDate()}
                </Text>
                <View
                  style={[
                    dot,
                    {
                      backgroundColor: ok ? '#3E9B74' : 'transparent',
                      borderWidth: ok ? 0 : now ? 2 : 1.5,
                      borderColor: now ? '#3E9B74' : '#D9D6E2',
                      borderStyle: ok || now ? 'solid' : 'dashed',
                    },
                  ]}
                >
                  {ok ? <Ionicons name="checkmark" size={17} color="#fff" /> : null}
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>
      {onOpenKid && onAddKid ? <HabitBreakCard onOpenKid={onOpenKid} onAddKid={onAddKid} /> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text accessibilityRole="header" style={{ fontSize: 22, fontWeight: '900', color: INK }}>
          {selDate && past
            ? selDate.toLocaleDateString(locale(), {
                weekday: 'long',
                month: 'short',
                day: 'numeric',
              })
            : tr('wellnessDesignScreens.today')}
        </Text>
        {past ? (
          <TouchableOpacity
            accessibilityRole="button"
            onPress={() => setSel(null)}
            hitSlop={8}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}
          >
            <Text style={{ fontSize: 14, fontWeight: '800', color: '#2E7D5B' }}>
              {tr('wellnessDesignScreens.backToToday')}
            </Text>
            <Ionicons name="chevron-forward" size={15} color="#2E7D5B" />
          </TouchableOpacity>
        ) : null}
      </View>
      <View
        style={{ backgroundColor: '#fff', borderRadius: 22, paddingHorizontal: 14, ...CARD_EDGE }}
      >
        {rows.map((r, i) => (
          <TouchableOpacity
            key={r.k}
            onPress={r.open}
            disabled={!r.open}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={r.label + ', ' + r.value}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              paddingVertical: 12,
              borderTopWidth: i ? StyleSheet.hairlineWidth : 0,
              borderColor: '#E4E2EA',
            }}
          >
            <View
              style={{
                width: 36,
                height: 36,
                borderRadius: 12,
                backgroundColor: r.color + '1F',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {r.art || <Ionicons name={r.icon} size={19} color={r.color} />}
            </View>
            <Text
              style={{ flex: 1, fontSize: 15, fontWeight: '800', color: INK }}
              numberOfLines={1}
            >
              {r.label}
            </Text>
            <Text style={{ fontSize: 14, fontWeight: '800', color: r.color }} numberOfLines={1}>
              {r.value}
            </Text>
            {r.done ? (
              <View style={[dot, { backgroundColor: '#3E9B74' }]}>
                <Ionicons name="checkmark" size={17} color="#fff" />
              </View>
            ) : past ? (
              <View
                style={[dot, { borderWidth: 1.5, borderColor: '#D9D6E2', borderStyle: 'dashed' }]}
              />
            ) : (
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={
                  r.add
                    ? tr('wellnessDesignScreens.addA11y', { label: r.label })
                    : tr('wellnessDesignScreens.openA11y', { label: r.label })
                }
                hitSlop={6}
                disabled={r.busy}
                onPress={r.add || r.open}
                style={[dot, { backgroundColor: '#F1F0F5' }]}
              >
                {r.busy ? (
                  <ActivityIndicator size="small" color={MUTED} />
                ) : (
                  <Ionicons name={r.add ? 'add' : 'chevron-forward'} size={17} color={MUTED} />
                )}
              </TouchableOpacity>
            )}
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
}
export function WellnessTrends({
  accent,
  period,
  onPeriod,
  mood,
}: {
  companion: string;
  accent: string;
  period: string;
  onPeriod: (p: 'Day' | 'Week' | 'Month' | 'Year') => void;
  mood: string;
}) {
  const [entries, setEntries] = React.useState<{ mood: string; occurred_at: string }[]>([]);
  const { isPlus, showPaywall } = usePlus();
  const locked = (p: string) => !isPlus && (p === 'Month' || p === 'Year');
  const [loading, setLoading] = React.useState(true);
  React.useEffect(() => {
    let active = true;
    (async () => {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user) return;
        const { data, error } = await supabase
          .from('wellness_journal')
          .select('mood,occurred_at')
          .eq('user_id', user.id)
          .not('mood', 'is', null)
          .order('occurred_at', { ascending: false })
          .limit(365);
        if (error) throw error;
        if (active) setEntries(data || []);
      } catch (error) {
        console.warn('Mood trends unavailable', error);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [mood]);
  const days = period === 'Day' ? 1 : period === 'Week' ? 7 : period === 'Month' ? 30 : 365;
  const today = new Date();
  const start = new Date(today);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - days + 1);
  const filtered = entries.filter((e) => new Date(e.occurred_at) >= start);
  const periods = period === 'Day' ? 1 : period === 'Week' ? 7 : period === 'Month' ? 6 : 12;
  const groups = Array.from({ length: periods }, (_, i) => {
    const d = new Date(start);
    d.setDate(start.getDate() + Math.floor((i * days) / periods));
    const next = new Date(start);
    next.setDate(start.getDate() + Math.floor(((i + 1) * days) / periods));
    const bucket = filtered.filter((e) => {
      const t = new Date(e.occurred_at);
      return t >= d && t < next;
    });
    return {
      label:
        period === 'Week'
          ? d.toLocaleDateString(locale(), { weekday: 'narrow' })
          : period === 'Day'
            ? tr('wellnessDesignScreens.today')
            : String(d.getDate()),
      count: bucket.length,
    };
  });
  const maxCount = Math.max(1, ...groups.map((g) => g.count));
  return (
    <View style={s.page}>
      <SectionHeading title={tr('wellnessDesignScreens.stressTrends')} />
      <View style={s.segment}>
        {(['Day', 'Week', 'Month', 'Year'] as const).map((p) => (
          <TouchableOpacity
            key={p}
            onPress={() => (locked(p) ? showPaywall('trends') : onPeriod(p))}
            accessibilityLabel={
              tr(('wellnessDesignScreens.period' + p) as StringKey) +
              (locked(p) ? tr('wellnessDesignScreens.plusLocked') : '')
            }
            style={[
              s.seg,
              period === p && { backgroundColor: accent },
              { flexDirection: 'row', justifyContent: 'center', gap: 4 },
            ]}
          >
            {locked(p) ? <Ionicons name="lock-closed" size={10} color={MUTED} /> : null}
            <Text style={{ color: period === p ? '#fff' : MUTED, fontWeight: '800', fontSize: 12 }}>
              {tr(('wellnessDesignScreens.period' + p) as StringKey)}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
      <StressTrendCard period={period as any} />
      <SectionHeading title={tr('wellnessDesignScreens.moodTrend')} />
      <View style={s.white}>
        <Text style={s.cardTitle}>{tr('wellnessDesignScreens.howYouveBeenFeeling')}</Text>
        <Text style={s.big}>
          {loading
            ? tr('wellnessDesignScreens.loading')
            : filtered.length
              ? filtered.length === 1
                ? tr('wellnessDesignScreens.checkInsCountOne', { count: filtered.length })
                : tr('wellnessDesignScreens.checkInsCountOther', { count: filtered.length })
              : tr('wellnessDesignScreens.noCheckInsYet')}
        </Text>
        <Text style={s.body}>
          {filtered.length
            ? tr('wellnessDesignScreens.barsExplanation')
            : tr('wellnessDesignScreens.startCheckingInHint')}
        </Text>
        <View style={s.bars}>
          {groups.map((g, i) => (
            <View
              key={i}
              style={{
                flex: 1,
                alignItems: 'center',
                gap: 6,
                justifyContent: 'flex-end',
                height: 105,
              }}
            >
              <View
                style={{
                  width: '58%',
                  minWidth: 8,
                  height: g.count ? Math.max(10, Math.round((g.count / maxCount) * 75)) : 5,
                  borderRadius: 9,
                  backgroundColor: g.count ? accent : '#EDE9F4',
                }}
              />
              <Text style={{ fontSize: 11, color: MUTED }}>{g.label}</Text>
            </View>
          ))}
        </View>
      </View>
      <HealthTrendOverview period={period} />
      <View style={[s.white, { backgroundColor: '#FFF8E9' }]}>
        <Text style={s.celebrateTitle}>{tr('wellnessDesignScreens.wellnessInsightsTitle')}</Text>
        <Text style={s.body}>{tr('wellnessDesignScreens.wellnessInsightsBody')}</Text>
      </View>
    </View>
  );
}
export function WellnessHealth({
  onPermissions,
  onTrends,
  trendsOpen,
}: {
  onPermissions: () => void;
  onTrends: () => void;
  trendsOpen: boolean;
}) {
  return (
    <View style={s.page}>
      <HealthOverview onPermissions={onPermissions} onTrends={onTrends} trendsOpen={trendsOpen} />
      <Text style={[s.body, { paddingHorizontal: 6 }]}>{tr('health.wellnessEstimateNote')}</Text>
    </View>
  );
}
export function WellnessSettingsIntro({ accent }: { companion: string; accent: string }) {
  return (
    <View style={s.page}>
      <View style={[s.hero, { backgroundColor: APP_THEME.mint, minHeight: 145 }]}>
        <View style={{ flex: 1, gap: 8 }}>
          <Text style={s.heroTitle}>
            Your wellness,{'\n'}
            <Text style={{ color: accent }}>{tr('wellnessDesignScreens.heroHighlight')}</Text>
          </Text>
          <Text style={s.heroText}>{tr('wellnessDesignScreens.heroDesc')}</Text>
        </View>
      </View>
    </View>
  );
}
const s = StyleSheet.create({
  page: { gap: 14, paddingBottom: 12 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 4 },
  brandWord: { fontSize: 25, fontWeight: '900', color: INK },
  hero: {
    borderRadius: 26,
    backgroundColor: '#FFFFFF',
    borderWidth: 0,
    shadowColor: '#1E1432',
    shadowOpacity: 0.07,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 5 },
    padding: 20,
    flexDirection: 'row',
    minHeight: 202,
    alignItems: 'center',
    overflow: 'hidden',
  },
  heroTitle: { fontSize: 29, lineHeight: 34, fontWeight: '900', color: INK },
  heroText: { fontSize: 13, lineHeight: 19, color: MUTED },
  heroButton: {
    alignSelf: 'stretch',
    minHeight: 56,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 5,
  },
  headingText: { fontSize: 22, fontWeight: '900', color: INK },
  headingDetail: { fontSize: 11, color: P },
  celebrate: { borderRadius: 24, padding: 18, flexDirection: 'row', gap: 10, alignItems: 'center' },
  celebrateTitle: { fontWeight: '900', fontSize: 20, color: INK, lineHeight: 24 },
  body: { color: MUTED, fontSize: 12, lineHeight: 18 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  stat: {
    backgroundColor: '#fff',
    borderRadius: 21,
    padding: 15,
    width: '48%',
    minHeight: 137,
    gap: 6,
    ...CARD_EDGE,
  },
  statIcon: {
    width: 38,
    height: 38,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statTitle: { fontSize: 12, fontWeight: '800', color: INK },
  statValue: { fontWeight: '900', fontSize: 18, color: INK },
  statDetail: { fontSize: 11, color: MUTED },
  chat: {
    borderRadius: 23,
    padding: 16,
    backgroundColor: '#EAE6FA',
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
  },
  action: { width: '48%', minHeight: 135, borderRadius: 21, padding: 15, gap: 7 },
  actionEmoji: { fontSize: 32 },
  actionTitle: { fontSize: 16, fontWeight: '900', color: INK },
  actionText: { fontSize: 11, lineHeight: 16, color: MUTED },
  segment: { flexDirection: 'row', backgroundColor: '#EFEAFA', padding: 5, borderRadius: 25 },
  seg: { flex: 1, borderRadius: 22, padding: 11, alignItems: 'center' },
  white: { backgroundColor: '#fff', borderRadius: 22, padding: 19, gap: 9, ...CARD_EDGE },
  cardTitle: { fontSize: 15, fontWeight: '900', color: INK },
  big: { fontSize: 23, fontWeight: '900', color: P },
  bars: {
    height: 95,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-around',
  },
  bar: { width: 22, borderRadius: 10 },
  caption: { fontSize: 11, color: MUTED },
});
