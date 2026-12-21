import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import Svg, { Circle } from 'react-native-svg';
import { supabase } from './supabase';
import MoodMascot, { APP_THEME as T, CARD_EDGE } from './MoodMascot';
import { useStress } from './StressDashboard';
import { requestScreenTimeAccess } from './modules/watch-link/screenBreak';
import {
  SocialAppLabel,
  configureSocialTrack,
  getSocialState,
  pickTrackedApps,
  socialDaily,
  socialMarks,
  socialTrackSupported,
  type DailyUse,
  type SocialMark,
  type SocialState,
} from './modules/watch-link/socialTrack';
import { getBreakState } from './modules/watch-link/screenBreak';
import { usePlus } from './PlusStore';
import { UpgradePill } from './TodayUpsell';
import {
  CustomDurationSheet,
  startScreenTimeTrial,
  syncScreenBreak,
  type Entitlement,
} from './FamilyScreenBreak';
import {
  LOOKBACK_DAYS,
  OWNER,
  appInsights,
  appsFor,
  formatMins,
  insightLine,
  ownerMinutesOn,
  usageBuckets,
  usageByDay,
  type MoodEntry,
  type UsageBucket,
  type UsagePeriod,
} from './SocialHrvInsights';
import { t as tr, locale } from './i18n';

function useSocialData() {
  const [state, setState] = useState<SocialState | null>(() => getSocialState());
  const [marks, setMarks] = useState<SocialMark[]>([]),
    [daily, setDaily] = useState<DailyUse[]>([]);
  const refresh = useCallback(() => {
    setState(getSocialState());
    setMarks(socialMarks(Date.now() - LOOKBACK_DAYS * 864e5));
    setDaily(socialDaily());
  }, []);
  useEffect(() => {
    refresh();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') refresh();
    });
    return () => sub.remove();
  }, [refresh]);
  const byDay = useMemo(() => usageByDay(daily, marks), [daily, marks]);
  return { state, marks, byDay, refresh };
}

export function useScreenTimeToday() {
  const { state, byDay } = useSocialData();
  if (!socialTrackSupported || !state?.enabled) return null;
  const used = ownerMinutesOn(byDay),
    limit = state.limitMinutes || 0;
  return {
    usedMin: used,
    limitMin: limit,
    used: formatMins(used),
    detail: !limit
      ? tr('socialHrv.noDailyLimit')
      : used >= limit
        ? tr('socialHrv.limitReached')
        : tr('socialHrv.timeLeftOfLimit', {
            left: formatMins(Math.max(0, limit - used)),
            limit: formatMins(limit),
          }),
  };
}

function useMoods() {
  const [moods, setMoods] = useState<MoodEntry[]>([]);
  useEffect(() => {
    let alive = true;
    (async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;
      const since = new Date(Date.now() - LOOKBACK_DAYS * 864e5).toISOString();
      const { data, error } = await supabase
        .from('wellness_journal')
        .select('mood,occurred_at')
        .eq('user_id', user.id)
        .not('mood', 'is', null)
        .gte('occurred_at', since)
        .limit(500);
      if (!error && alive) setMoods((data || []) as MoodEntry[]);
    })();
    return () => {
      alive = false;
    };
  }, []);
  return moods;
}

function AppName({ app, iconOnly }: { app: number; iconOnly?: boolean }) {
  return SocialAppLabel ? (
    <SocialAppLabel
      app={app}
      iconOnly={iconOnly}
      style={iconOnly ? { height: 30, width: 30 } : { height: 24, flex: 1 }}
    />
  ) : (
    <Text style={st.rowTitle}>
      {app < 0 ? tr('socialHrv.otherAppsAndSites') : tr('socialHrv.appNumbered', { num: app + 1 })}
    </Text>
  );
}

/** Actions › Mind & reflection › Screen Time. */
export function SocialHrvScreen() {
  const { state, marks, byDay, refresh } = useSocialData();
  const { points } = useStress();
  const moods = useMoods();
  const { isPlus, showPaywall } = usePlus();
  const [busy, setBusy] = useState(''),
    [limitSheet, setLimitSheet] = useState(false),
    [error, setError] = useState('');
  const [ent, setEnt] = useState<Entitlement | null>(null);
  useEffect(() => {
    void syncScreenBreak(isPlus).then((e) => {
      if (e) setEnt(e);
      refresh();
    });
  }, [isPlus]);
  const plus = isPlus || !!ent?.has_plus;
  const insights = useMemo(() => appInsights(marks, points, moods), [marks, points, moods]);
  if (!socialTrackSupported || !state)
    return (
      <View style={st.card}>
        <Text style={st.body}>{tr('socialHrv.needsLatestBuild')}</Text>
      </View>
    );
  const chosen = state.apps.length + state.groupCount;
  async function allow() {
    setBusy('auth');
    try {
      await requestScreenTimeAccess();
    } catch {}
    refresh();
    const updated = getSocialState();
    if (updated?.authorized && updated.apps.length + updated.groupCount === 0) {
      // Keep an inline loading skeleton visible while Apple's FamilyActivityPicker loads categories.
      setBusy('pick');
      try {
        const n = await pickTrackedApps();
        if (n && !updated.enabled && (await canTrack()))
          configureSocialTrack(true, updated.limitMinutes);
      } catch {}
    }
    setBusy('');
    refresh();
  }
  /** Tracking needs Plus or the 7-day trial shared with Screen Break, which starts here if it hasn't yet. */
  async function canTrack() {
    if (plus) return true;
    setError('');
    const e = await startScreenTimeTrial(isPlus);
    if (!e) {
      setError(tr('socialHrv.checkConnection'));
      return false;
    }
    setEnt(e);
    if (e.allowed || e.has_plus) return true;
    showPaywall('screenTime');
    return false;
  }
  async function pick() {
    setBusy('pick');
    try {
      const n = await pickTrackedApps();
      if (n && !state!.enabled && (await canTrack()))
        configureSocialTrack(true, state!.limitMinutes);
    } catch {}
    setBusy('');
    refresh();
  }
  async function resume() {
    setBusy('resume');
    try {
      if (await canTrack()) configureSocialTrack(true, state!.limitMinutes);
    } catch {}
    setBusy('');
    refresh();
  }
  const set = (enabled: boolean, limit: number) => {
    try {
      configureSocialTrack(enabled, limit);
    } catch {}
    refresh();
  };
  return (
    <View style={{ gap: 12 }}>
      <View style={{ gap: 4 }}>
        <Text accessibilityRole="header" style={st.title}>
          {tr('socialHrv.screenTimeAndStress')}
        </Text>
        <Text style={st.sub}>
          {state.authorized && chosen > 0
            ? `${tr('socialHrv.today')} · ${state.enabled ? tr('socialHrv.trackingOn') : tr('socialHrv.trackingPaused')}`
            : tr('socialHrv.understandHabits')}
        </Text>
      </View>
      {!plus && ent ? <TrialNote ent={ent} onUpgrade={() => showPaywall('screenTime')} /> : null}
      {error ? <Text style={[st.sub, { color: '#C2573F' }]}>{error}</Text> : null}
      {!state.authorized ? (
        <View style={[st.card, { alignItems: 'center', paddingVertical: 22, gap: 16 }]}>
          <View style={st.mascotHalo}>
            <MoodMascot mood="disgust" size={116} />
          </View>
          <View style={{ alignItems: 'center', gap: 6, paddingHorizontal: 8 }}>
            <Text style={st.permTitle}>{tr('socialHrv.trackTitle')}</Text>
            <Text style={st.permSub}>{tr('socialHrv.trackSubtitle')}</Text>
          </View>
          <View style={{ alignSelf: 'stretch', gap: 12, paddingTop: 4 }}>
            {(
              [
                ['pulse', tr('socialHrv.featInsightsTitle'), tr('socialHrv.featInsightsDesc')],
                [
                  'happy-outline',
                  tr('socialHrv.featCorrelationTitle'),
                  tr('socialHrv.featCorrelationDesc'),
                ],
                ['timer-outline', tr('socialHrv.featBreaksTitle'), tr('socialHrv.featBreaksDesc')],
              ] as const
            ).map(([icon, title, desc]) => (
              <View key={title} style={st.featRow}>
                <View style={st.featBadge}>
                  <Ionicons name={icon} size={20} color="#7C5CBF" />
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={st.rowTitle}>{title}</Text>
                  <Text style={st.sub}>{desc}</Text>
                </View>
              </View>
            ))}
          </View>
          <TouchableOpacity
            accessibilityRole="button"
            disabled={!!busy}
            onPress={() => void allow()}
            style={[st.cta, { alignSelf: 'stretch', marginTop: 4 }]}
          >
            {busy === 'auth' ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Ionicons name="lock-closed" size={16} color="#fff" />
                <Text style={st.ctaText}>{tr('socialHrv.allowScreenTimeAccessBtn')}</Text>
              </View>
            )}
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="button"
            onPress={() =>
              Alert.alert(tr('socialHrv.privacyAlertTitle'), tr('socialHrv.privacyAlertBody'))
            }
            style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 12 }}
          >
            <Text style={[st.sub, { color: '#6D6580' }]}>{tr('socialHrv.privacyLink')}</Text>
          </TouchableOpacity>
        </View>
      ) : busy === 'pick' && !chosen ? (
        <View style={[st.card, { gap: 14, paddingVertical: 20 }]}>
          <View style={st.row}>
            <ActivityIndicator color="#7C5CBF" />
            <Text style={st.rowTitle}>{tr('socialHrv.loadingCategories')}</Text>
          </View>
          {[0.85, 0.7, 0.6].map((w, i) => (
            <View key={i} style={st.skeletonRow}>
              <View style={st.skeletonIcon} />
              <View style={{ flex: 1, gap: 6 }}>
                <View style={[st.skeletonBar, { width: `${w * 100}%` }]} />
                <View style={[st.skeletonBar, { width: `${w * 60}%`, height: 10 }]} />
              </View>
            </View>
          ))}
        </View>
      ) : !chosen ? (
        <View style={[st.card, { gap: 14 }]}>
          <Text style={st.rowTitle}>{tr('socialHrv.chooseAppsToTrack')}</Text>
          <Text style={st.sub}>{tr('socialHrv.chooseAppsHint')}</Text>
          <TouchableOpacity
            accessibilityRole="button"
            disabled={!!busy}
            onPress={() => void pick()}
            style={st.cta}
          >
            {busy === 'pick' ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={st.ctaText}>{tr('socialHrv.chooseApps')}</Text>
            )}
          </TouchableOpacity>
        </View>
      ) : (
        <>
          <View style={st.card}>
            <LimitHero
              limit={state.limitMinutes}
              used={ownerMinutesOn(byDay)}
              apps={state.apps}
              groupCount={state.groupCount}
              enabled={state.enabled}
              onSetLimit={() => setLimitSheet(true)}
            />
            <View style={st.tileCard}>
              <Tile
                icon="apps-outline"
                color="#7C5CBF"
                label={tr('socialHrv.editApps')}
                busy={busy === 'pick'}
                disabled={!!busy}
                onPress={() => void pick()}
              />
              <Tile
                icon="time-outline"
                color="#7C5CBF"
                label={tr('socialHrv.setLimit')}
                disabled={!state.enabled || !!busy}
                onPress={() => setLimitSheet(true)}
              />
              <Tile
                icon={state.enabled ? 'pause-outline' : 'play-outline'}
                color={state.enabled ? '#C95F79' : '#3E9B74'}
                label={state.enabled ? tr('socialHrv.pause') : tr('socialHrv.resume')}
                busy={busy === 'resume'}
                disabled={!!busy}
                onPress={() => (state.enabled ? set(false, state.limitMinutes) : void resume())}
              />
            </View>
          </View>
          <CustomDurationSheet
            visible={limitSheet}
            title={tr('socialHrv.dailyLimit')}
            initialMinutes={state.limitMinutes || 60}
            onClose={() => setLimitSheet(false)}
            onChoose={(n) => {
              setLimitSheet(false);
              set(true, n);
            }}
            onOff={
              state.limitMinutes
                ? () => {
                    setLimitSheet(false);
                    set(true, 0);
                  }
                : undefined
            }
          />
          <UsageChart byDay={byDay} marks={marks} points={points} />
          <TopApps
            insights={insights}
            marks={marks}
            limitMinutes={state.limitMinutes}
            onEditApps={() => void pick()}
            busy={busy === 'pick'}
          />
          <Text style={st.note}>
            {(state.limitMinutes
              ? chosen === 1
                ? tr('socialHrv.limitSharedOne', {
                    limit: formatMins(state.limitMinutes),
                    count: chosen,
                  })
                : tr('socialHrv.limitSharedOther', {
                    limit: formatMins(state.limitMinutes),
                    count: chosen,
                  })
              : '') + tr('socialHrv.limitNote')}
          </Text>
        </>
      )}
    </View>
  );
}

function TrialNote({ ent, onUpgrade }: { ent: Entitlement; onUpgrade: () => void }) {
  const days = ent.trial_ends_at
    ? Math.max(0, Math.ceil((Date.parse(ent.trial_ends_at) - Date.now()) / 864e5))
    : 0;
  const [title, sub] = ent.trial_available
    ? [tr('socialHrv.sevenDaysFree'), tr('socialHrv.startsWhenTurnOn')]
    : ent.allowed
      ? [
          days === 1
            ? tr('socialHrv.daysLeftOne', { days })
            : tr('socialHrv.daysLeftOther', { days }),
          tr('socialHrv.freeTrial'),
        ]
      : [tr('socialHrv.freeTrialEnded'), tr('socialHrv.historyStaysHere')];
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={tr('socialHrv.upgradeA11y', { title, sub })}
      activeOpacity={0.85}
      onPress={onUpgrade}
      style={st.trial}
    >
      <Ionicons name="sparkles" size={18} color="#7B5CE6" />
      <Text
        style={{ flex: 1, fontSize: 14, color: '#6B5AA6', fontWeight: '600' }}
        numberOfLines={1}
      >
        <Text style={{ fontSize: 15, fontWeight: '900', color: '#4B3A99' }}>{title}</Text>
        {'  ·  ' + sub}
      </Text>
      <UpgradePill compact />
    </TouchableOpacity>
  );
}

function LimitHero({
  limit,
  used,
  apps,
  groupCount,
  enabled,
  onSetLimit,
}: {
  limit: number;
  used: number;
  apps: number[];
  groupCount: number;
  enabled: boolean;
  onSetLimit: () => void;
}) {
  const size = 86,
    r = 36,
    c = 2 * Math.PI * r,
    p = limit ? Math.min(1, Math.max(0, used / limit)) : 0;
  const reached = enabled && limit > 0 && used >= limit;
  const selectionSummary =
    groupCount > 0 && apps.length > 0
      ? `${groupCount === 1 ? tr('socialHrv.categoryAllAppsOne') : tr('socialHrv.categoryAllAppsOther', { count: groupCount })} · ${apps.length} ${apps.length === 1 ? 'app' : 'apps'}`
      : groupCount > 0
        ? groupCount === 1
          ? tr('socialHrv.categoryAllAppsOne')
          : tr('socialHrv.categoryAllAppsOther', { count: groupCount })
        : `${apps.length} ${apps.length === 1 ? 'app' : 'apps'}`;
  return (
    <View style={{ gap: 12 }}>
      <View
        style={{ gap: 12 }}
        accessible
        accessibilityLabel={`${tr('socialHrv.dailySummary')}, ${formatMins(used)} used. ${enabled ? tr('socialHrv.trackingOn') : tr('socialHrv.trackingPaused')}. Daily limit ${limit ? formatMins(limit) : tr('socialHrv.noLimit')}. ${selectionSummary}.`}
      >
        <View style={[st.row, { justifyContent: 'space-between', flexWrap: 'wrap' }]}>
        <Text style={st.heading}>{tr('socialHrv.dailySummary')}</Text>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 5,
            borderRadius: 14,
            paddingHorizontal: 10,
            paddingVertical: 5,
            backgroundColor: enabled ? '#EFE9FA' : '#F2EFF7',
          }}
        >
          <View
            style={{
              width: 7,
              height: 7,
              borderRadius: 4,
              backgroundColor: enabled ? '#7C5CBF' : '#9A94A8',
            }}
          />
          <Text style={{ fontSize: 12, fontWeight: '800', color: enabled ? '#5B3FA0' : '#6D6580' }}>
            {enabled ? tr('socialHrv.trackingOn') : tr('socialHrv.paused')}
          </Text>
        </View>
      </View>
      <View style={st.hero}>
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <Text style={st.heroValue}>{formatMins(used)}</Text>
          <Text style={st.heroLabel}>{tr('socialHrv.screenTimeUsed')}</Text>
          <View style={[st.row, { flexWrap: 'wrap', marginTop: 4, gap: 6 }]}>
            <View style={st.selectionPill}>
              <View style={st.selectionDot} />
              <Text style={st.selectionPillText} numberOfLines={1}>
                {selectionSummary}
              </Text>
            </View>
          </View>
        </View>
        <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
          <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
            <Circle
              cx={size / 2}
              cy={size / 2}
              r={r}
              stroke="#E9E5F2"
              strokeWidth={7}
              fill="none"
            />
            {p > 0 ? (
              <Circle
                cx={size / 2}
                cy={size / 2}
                r={r}
                stroke={reached ? '#C95F79' : '#7C5CBF'}
                strokeWidth={7}
                fill="none"
                strokeLinecap="round"
                strokeDasharray={`${c * p} ${c}`}
                transform={`rotate(-90 ${size / 2} ${size / 2})`}
              />
            ) : null}
          </Svg>
          <Ionicons name="phone-portrait-outline" size={22} color="#7C5CBF" />
          <Text style={st.ringLabel}>
            {limit ? Math.round(p * 100) + '%' : tr('socialHrv.noLimit')}
          </Text>
        </View>
      </View>
      </View>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          paddingHorizontal: 2,
        }}
      >
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={st.heroLabel}>{tr('socialHrv.dailyLimit')}</Text>
          <View style={st.row}>
            {limit ? (
              <Text style={st.rowTitle}>{formatMins(limit)}</Text>
            ) : (
              <View style={st.inactivePill}>
                <Text style={st.inactivePillText}>{tr('socialHrv.notSet')}</Text>
              </View>
            )}
            {enabled && limit > 0 ? (
              <Text style={[st.sub, { color: reached ? '#B55365' : T.muted }]}>
                ·{' '}
                {reached
                  ? tr('socialHrv.limitReached')
                  : tr('socialHrv.remaining', { time: formatMins(Math.max(0, limit - used)) })}
              </Text>
            ) : null}
          </View>
        </View>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={tr('socialHrv.setDailyLimit')}
          disabled={!enabled}
          onPress={onSetLimit}
          style={[st.inlinePillBtn, !enabled && { opacity: 0.45 }]}
        >
          <Text style={st.inlinePillBtnText}>{tr('socialHrv.setDailyLimit')}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

function Tile({
  icon,
  label,
  color,
  onPress,
  disabled,
  busy,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  color: string;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
}) {
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled || !!busy, busy: !!busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={[st.tile, disabled && !busy && { opacity: 0.5 }]}
    >
      <View
        style={{
          width: 38,
          height: 38,
          borderRadius: 13,
          backgroundColor: color + '18',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {busy ? (
          <ActivityIndicator color={color} />
        ) : (
          <Ionicons name={icon} size={21} color={color} />
        )}
      </View>
      <Text style={st.tileText}>{label}</Text>
    </TouchableOpacity>
  );
}

function TopApps({
  insights,
  marks,
  limitMinutes,
  onEditApps,
  busy,
}: {
  insights: ReturnType<typeof appInsights>;
  marks: SocialMark[];
  limitMinutes: number;
  onEditApps: () => void;
  busy?: boolean;
}) {
  const [open, setOpen] = useState<number | null>(null);
  const first = marks.reduce((m, x) => Math.min(m, x.at), Date.now());
  const span = Math.min(
    LOOKBACK_DAYS,
    Math.floor((Date.now() - new Date(first).setHours(0, 0, 0, 0)) / 864e5) + 1
  );
  const rows = [...insights]
    .sort((a, b) => b.periodMinutes - a.periodMinutes)
    .map((i) => ({ i, avg: Math.round(i.periodMinutes / span) }));
  const top = Math.max(1, ...rows.map((r) => r.avg));
  return (
    <View style={st.card}>
      <View style={{ gap: 3 }}>
        <Text accessibilityRole="header" style={st.heading}>
          {tr('socialHrv.trackedAppsCategories')}
        </Text>
        <Text style={st.sub}>Last {LOOKBACK_DAYS} days</Text>
      </View>
      {!rows.length ? (
        <Text style={st.sub}>{tr('socialHrv.noAppsYet')}</Text>
      ) : (
        rows.map(({ i, avg }, n) => {
          const on = open === i.app;
          return (
            <TouchableOpacity
              key={i.app}
              accessibilityRole="button"
              accessibilityState={{ expanded: on }}
              onPress={() => setOpen(on ? null : i.app)}
              style={[st.appRow, n === 0 && { borderTopWidth: 0 }]}
            >
              <View style={st.row}>
                <View style={st.checkBadge}>
                  <Ionicons name="checkmark" size={14} color="#fff" />
                </View>
                <AppName app={i.app} />
                <Text style={st.rowTitle}>{formatMins(i.todayMinutes)}</Text>
                <Ionicons
                  name={on ? 'chevron-down' : 'chevron-forward'}
                  size={18}
                  color={T.muted}
                />
              </View>
              <Text style={st.sub}>
                {formatMins(avg)} daily avg · today {formatMins(i.todayMinutes)}
                {limitMinutes ? ` · ${formatMins(limitMinutes)} limit` : ''}
              </Text>
              <View style={st.track}>
                <View style={[st.fill, { width: `${Math.max(4, (avg / top) * 100)}%` }]} />
              </View>
              {on ? (
                <View style={{ gap: 4, paddingTop: 4 }}>
                  <Text
                    style={[st.body, i.delta !== undefined && i.delta >= 8 && { color: '#C2573F' }]}
                  >
                    {insightLine(i)}
                  </Text>
                  <Text style={st.sub}>
                    {(i.days === 1
                      ? tr('socialHrv.timeOverDaysOne', {
                          time: formatMins(i.periodMinutes),
                          days: i.days,
                        })
                      : tr('socialHrv.timeOverDaysOther', {
                          time: formatMins(i.periodMinutes),
                          days: i.days,
                        })) +
                      (i.hrvAfter && i.hrvUsual && !i.learning
                        ? tr('socialHrv.hrvComparison', {
                            after: Math.round(i.hrvAfter),
                            usual: Math.round(i.hrvUsual),
                          })
                        : '') +
                      (i.topMood
                        ? tr('socialHrv.moodLoggedAfter', { mood: i.topMood, count: i.moodCount })
                        : '')}
                  </Text>
                </View>
              ) : null}
            </TouchableOpacity>
          );
        })
      )}
      <TouchableOpacity
        accessibilityRole="button"
        disabled={busy}
        onPress={onEditApps}
        style={st.outlineBtn}
      >
        {busy ? (
          <ActivityIndicator color="#2A1E3D" />
        ) : (
          <Text style={st.outlineBtnText}>{tr('socialHrv.editAppsAndLimits')}</Text>
        )}
      </TouchableOpacity>
    </View>
  );
}

const PERSON_COLORS = ['#7C6CF2', '#F4A570', '#4FA3E0', '#E46C8F', '#C9A227'];
const PERIODS = (): { key: UsagePeriod; label: string }[] => [
  { key: 'day', label: tr('socialHrv.periodDay') },
  { key: 'week', label: tr('socialHrv.periodWeek') },
  { key: 'month', label: tr('socialHrv.periodMonth') },
  { key: 'year', label: tr('socialHrv.periodYear') },
];
type Person = { key: string; name: string; color: string };

/** You plus this account's family members, each with a colour. Usage tagged with any other id (a removed member,
 * or another account that used MoodPals on this iPhone) is never shown. */
function usePeople(): Person[] {
  const children = getBreakState()?.children ?? [];
  return [
    { key: OWNER, name: 'You', color: T.primary },
    ...children.map((c, i) => ({
      key: c.id,
      name: c.name,
      color: PERSON_COLORS[i % PERSON_COLORS.length],
    })),
  ];
}

// One chart for everyone: a stacked bar per day (or month), a colour per person. Pick a person to see only theirs.
// Tap or drag across the bars to select one; each bar is one column, so bars, tooltip and labels line up.
function UsageChart({
  byDay,
  marks,
  points,
}: {
  byDay: Map<number, Map<string, number>>;
  marks: SocialMark[];
  points: ReturnType<typeof useStress>['points'];
}) {
  const H = 150;
  const [period, setPeriod] = useState<UsagePeriod>('week');
  const [mode, setMode] = useState<'time' | 'stress'>('time'),
    [width, setWidth] = useState(0),
    [picked, setPicked] = useState<number | null>(null);
  // My Screen Time shows strictly personal metrics (no family member filter pills).
  const shown: Person[] = [{ key: OWNER, name: 'You', color: '#7C5CBF' }];
  const buckets = useMemo(() => usageBuckets(byDay, points, period), [byDay, points, period]);
  const n = buckets.length,
    sel = Math.min(n - 1, picked ?? n - 1),
    b = buckets[sel];
  const minutesOf = (x: UsageBucket) => shown.reduce((t, p) => t + (x.byWho[p.key] ?? 0), 0);
  const val = (x: UsageBucket) => (mode === 'time' ? minutesOf(x) : x.stress);
  const unit = period === 'year' ? 60 : 15;
  const step = Math.max(unit, Math.ceil(Math.max(0, ...buckets.map(minutesOf)) / 4 / unit) * unit);
  const top = mode === 'time' ? step * 4 : 100;
  const ticks = [4, 3, 2, 1, 0].map((k) => (k * top) / 4);
  const label = (v: number | null) =>
    v === null ? tr('socialHrv.noReading') : mode === 'time' ? formatMins(v) : String(v);
  const tick = (v: number) =>
    mode === 'time'
      ? v >= 60 && v % 60 === 0
        ? `${v / 60}h`
        : v >= 60
          ? `${Math.floor(v / 60)}h${v % 60}`
          : `${v}m`
      : String(v);
  const name = (x: UsageBucket, long = false) =>
    period === 'year'
      ? new Date(x.start).toLocaleDateString(
          locale(),
          long ? { month: 'long', year: 'numeric' } : { month: 'narrow' }
        )
      : period === 'month' && !long
        ? String(new Date(x.start).getDate())
        : new Date(x.start).toLocaleDateString(
            locale(),
            long ? { weekday: 'long', month: 'short', day: 'numeric' } : { weekday: 'short' }
          );
  const pick = (x: number) => {
    if (width > 0) setPicked(Math.max(0, Math.min(n - 1, Math.floor(x / (width / n)))));
  };
  const apps = appsFor(
    marks,
    shown.map((p) => p.key),
    b.start,
    b.end
  );
  const appsCovered = b.start >= Date.now() - LOOKBACK_DAYS * 864e5;
  const choose = (p: UsagePeriod) => {
    setPeriod(p);
    setPicked(null);
  };
  const total = minutesOf(b);
  return (
    <View style={st.card}>
      <View style={st.row}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text accessibilityRole="header" style={[st.heading, { fontSize: 18 }]}>
            {tr('socialHrv.trends')}
          </Text>
          <Text style={st.sub}>{tr('socialHrv.screenTimeVsStress')}</Text>
        </View>
        <View style={st.segment}>
          {(['time', 'stress'] as const).map((m) => (
            <TouchableOpacity
              key={m}
              accessibilityRole="button"
              accessibilityState={{ selected: mode === m }}
              onPress={() => setMode(m)}
              style={[st.segItem, mode === m && st.segOn]}
            >
              <Text style={[st.segText, mode === m && { color: '#2A1E3D' }]}>
                {m === 'time' ? tr('socialHrv.time') : tr('socialHrv.stress')}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>
      <View style={[st.segment, { alignSelf: 'stretch' }]}>
        {PERIODS().map((p) => (
          <TouchableOpacity
            key={p.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: period === p.key }}
            onPress={() => choose(p.key)}
            style={[
              st.segItem,
              { flex: 1, alignItems: 'center', paddingHorizontal: 4 },
              period === p.key && st.segOn,
            ]}
          >
            <Text style={[st.segText, period === p.key && { color: '#2A1E3D' }]}>{p.label}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {period === 'day' ? (
        <View style={{ gap: 10, paddingTop: 6 }}>
          {mode === 'stress' ? (
            <Text style={st.body}>
              {b.stress === null
                ? tr('socialHrv.noHrvToday')
                : tr('socialHrv.avgStressToday', { score: b.stress })}
            </Text>
          ) : (
            shown.map((p) => {
              const v = b.byWho[p.key] ?? 0,
                most = Math.max(1, ...shown.map((q) => b.byWho[q.key] ?? 0));
              return (
                <View key={p.key} style={{ gap: 4 }}>
                  <View style={st.row}>
                    <View style={[st.dot, { backgroundColor: p.color }]} />
                    <Text style={[st.rowTitle, { flex: 1 }]}>{p.name}</Text>
                    <Text style={st.minutes}>{formatMins(v)}</Text>
                  </View>
                  <View style={st.track}>
                    <View
                      style={[
                        st.fill,
                        {
                          backgroundColor: p.color,
                          width: `${v ? Math.max(4, (v / most) * 100) : 0}%`,
                        },
                      ]}
                    />
                  </View>
                </View>
              );
            })
          )}
        </View>
      ) : (
        <View style={{ flexDirection: 'row', marginTop: 30 }}>
          <View style={{ width: 34, height: H, justifyContent: 'space-between' }}>
            {ticks.map((v) => (
              <Text key={v} style={[st.axis, { marginVertical: -7 }]}>
                {tick(v)}
              </Text>
            ))}
          </View>
          <View style={{ flex: 1 }}>
            <View
              style={[StyleSheet.absoluteFill, { height: H, justifyContent: 'space-between' }]}
              pointerEvents="none"
            >
              {ticks.map((v) => (
                <View key={v} style={{ height: 1, backgroundColor: T.border }} />
              ))}
            </View>
            <View
              onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
              onStartShouldSetResponder={() => true}
              onMoveShouldSetResponder={() => true}
              onResponderTerminationRequest={() => false}
              onResponderGrant={(e) => pick(e.nativeEvent.locationX)}
              onResponderMove={(e) => pick(e.nativeEvent.locationX)}
              accessible
              accessibilityRole="adjustable"
              accessibilityLabel={
                mode === 'time' ? tr('socialHrv.timeInTrackedApps') : tr('socialHrv.avgStressScore')
              }
              accessibilityValue={{ text: `${name(b, true)}, ${label(val(b))}` }}
              accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
              onAccessibilityAction={(e) =>
                setPicked(
                  Math.max(
                    0,
                    Math.min(n - 1, sel + (e.nativeEvent.actionName === 'increment' ? 1 : -1))
                  )
                )
              }
              style={{ flexDirection: 'row' }}
            >
              {buckets.map((x, i) => {
                const v = val(x),
                  h = v ? Math.max(4, (v / top) * H) : 0,
                  on = i === sel;
                return (
                  <View
                    key={x.start}
                    pointerEvents="none"
                    style={{ flex: 1, alignItems: 'center' }}
                  >
                    <View
                      style={{
                        height: H,
                        width: '100%',
                        alignItems: 'center',
                        justifyContent: 'flex-end',
                      }}
                    >
                      {on ? (
                        <View style={[st.tip, { bottom: h + 8 }]}>
                          <Text style={st.tipText}>{label(v)}</Text>
                          <View style={st.tipArrow} />
                        </View>
                      ) : null}
                      <View
                        style={{
                          width: '72%',
                          maxWidth: 40,
                          height: h,
                          borderTopLeftRadius: n > 12 ? 2 : 6,
                          borderTopRightRadius: n > 12 ? 2 : 6,
                          overflow: 'hidden',
                          opacity: on ? 1 : 0.5,
                          backgroundColor: mode === 'stress' ? '#8A63D2' : undefined,
                          flexDirection: 'column-reverse',
                        }}
                      >
                        {mode === 'time'
                          ? shown.map((p) => {
                              const m = x.byWho[p.key] ?? 0;
                              return m ? (
                                <View
                                  key={p.key}
                                  style={{ height: (m / top) * H, backgroundColor: p.color }}
                                />
                              ) : null;
                            })
                          : null}
                      </View>
                    </View>
                    <Text style={[st.axisDay, on && { color: T.ink }, n > 12 && { fontSize: 11 }]}>
                      {period === 'month' && i % 5 !== 4 && !on ? ' ' : name(x)}
                    </Text>
                  </View>
                );
              })}
            </View>
          </View>
        </View>
      )}
      <View style={st.dayDetail}>
        <Text style={st.rowTitle}>
          {period === 'day'
            ? tr('socialHrv.today')
            : period === 'year'
              ? name(b, true)
              : sel === n - 1
                ? tr('socialHrv.today')
                : name(b, true)}
        </Text>
        <Text style={st.sub}>
          {mode === 'time'
            ? tr('socialHrv.timeInTrackedAppsDetail', { time: formatMins(total) })
            : b.stress !== null
              ? tr('socialHrv.avgStressShort', { score: b.stress })
              : tr('socialHrv.noHrvReading')}
        </Text>
        {mode === 'time' && apps.length ? (
          <Text style={[st.kickerSmall, { marginTop: 4 }]}>{tr('socialHrv.topApps')}</Text>
        ) : null}
        {mode === 'time'
          ? apps.slice(0, 5).map(([app, m]) => (
              <View key={app} style={st.row}>
                <AppName app={app} />
                <Text style={st.minutes}>{formatMins(m)}</Text>
              </View>
            ))
          : null}
        {mode === 'time' && !appsCovered ? (
          <Text style={st.sub}>{tr('socialHrv.lookbackDays', { days: LOOKBACK_DAYS })}</Text>
        ) : null}
      </View>
    </View>
  );
}

/** Today tab summary; hidden until tracking is on. */
export function SocialHrvTodayCard({ onOpen }: { onOpen: () => void }) {
  const { state, marks, byDay } = useSocialData();
  const { points } = useStress();
  const insights = useMemo(() => appInsights(marks, points, []), [marks, points]);
  if (!socialTrackSupported || !state?.enabled) return null;
  const used = ownerMinutesOn(byDay);
  const flagged = insights.find((i) => !i.learning && i.delta !== undefined && i.delta >= 8);
  const limit = state.limitMinutes || 0,
    p = limit ? Math.min(1, used / limit) : used ? 1 : 0;
  const color = !limit
    ? '#5B8DEF'
    : used >= limit
      ? '#EE6F86'
      : used >= limit * 0.75
        ? '#F2A56F'
        : '#34B37E';
  const label = !limit
    ? tr('socialHrv.noDailyLimit')
    : used >= limit
      ? tr('socialHrv.limitReached')
      : tr('socialHrv.timeLeftOfLimit', {
          left: formatMins(Math.max(0, limit - used)),
          limit: formatMins(limit),
        });
  const size = 78,
    sw = 9,
    r = (size - sw) / 2,
    c = 2 * Math.PI * r;
  const note = flagged
    ? null
    : insights.some((i) => !i.learning)
      ? tr('socialHrv.noAppStandsOut')
      : tr('socialHrv.manageScreenTime');
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={tr('socialHrv.todayCardA11y', { used: formatMins(used), label })}
      onPress={onOpen}
      activeOpacity={0.85}
      style={st.todayCard}
    >
      <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
        <Svg width={size} height={size} style={{ position: 'absolute' }}>
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            stroke={color}
            strokeOpacity={0.18}
            strokeWidth={sw}
            fill="none"
          />
          {p > 0 ? (
            <Circle
              cx={size / 2}
              cy={size / 2}
              r={r}
              stroke={color}
              strokeWidth={sw}
              fill="none"
              strokeLinecap="round"
              strokeDasharray={`${c * p} ${c}`}
              transform={`rotate(-90 ${size / 2} ${size / 2})`}
            />
          ) : null}
        </Svg>
        <Ionicons name="phone-portrait" size={28} color={color} />
      </View>
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={{ fontSize: 19, fontWeight: '800', color: T.ink }}>
          {tr('socialHrv.screenTime')} <Text style={{ color }}>{formatMins(used)}</Text>
        </Text>
        <Text style={{ fontSize: 14, fontWeight: '800', color }}>{label}</Text>
        {flagged ? (
          <View style={[st.row, { justifyContent: 'flex-start', gap: 8 }]}>
            <Text style={st.sub}>{tr('socialHrv.higherStressAfter')}</Text>
            {insights
              .filter((i) => !i.learning && i.delta !== undefined && i.delta >= 8)
              .slice(0, 4)
              .map((i) => (
                <AppName key={i.app} app={i.app} iconOnly />
              ))}
          </View>
        ) : (
          <Text style={{ fontSize: 11, lineHeight: 16, color: T.muted }}>{note}</Text>
        )}
      </View>
      <Ionicons name="chevron-forward" size={18} color={T.muted} />
    </TouchableOpacity>
  );
}

const st = StyleSheet.create({
  todayCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 17,
    ...CARD_EDGE,
  },
  title: { fontSize: 24, fontWeight: '900', color: T.ink },
  heading: { fontSize: 16, fontWeight: '900', color: T.ink },
  rowTitle: { fontSize: 15, fontWeight: '800', color: T.ink },
  body: { fontSize: 14, fontWeight: '600', color: T.ink, lineHeight: 20 },
  sub: { fontSize: 12, fontWeight: '600', color: T.muted, lineHeight: 17 },
  note: {
    fontSize: 11,
    color: T.muted,
    lineHeight: 16,
    textAlign: 'center',
    paddingHorizontal: 10,
  },
  link: { fontSize: 14, fontWeight: '800', color: T.primary },
  trial: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F1ECFF',
    borderRadius: 16,
    paddingVertical: 8,
    paddingLeft: 14,
    paddingRight: 8,
    borderWidth: 1,
    borderColor: '#D9CCFA',
  },
  plusTag: { color: T.primary, fontWeight: '900', fontSize: 12 },
  card: { backgroundColor: T.surface, borderRadius: 22, padding: 18, gap: 14, ...CARD_EDGE },
  mascotHalo: {
    width: 136,
    height: 136,
    borderRadius: 68,
    backgroundColor: '#F3EEFC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  permTitle: { fontSize: 22, fontWeight: '900', color: T.ink, textAlign: 'center' },
  permSub: { fontSize: 14, fontWeight: '500', color: T.muted, lineHeight: 20, textAlign: 'center' },
  featRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  featBadge: {
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: '#EFE9FA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  skeletonRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  skeletonIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: '#EFEBF6' },
  skeletonBar: { height: 14, borderRadius: 7, backgroundColor: '#EFEBF6' },
  selectionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#EFE9FA',
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 5,
    maxWidth: '100%',
  },
  selectionDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#7C5CBF' },
  selectionPillText: { fontSize: 12, fontWeight: '800', color: '#5B3FA0', flexShrink: 1 },
  inactivePill: {
    backgroundColor: '#F2EFF7',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  inactivePillText: { fontSize: 12, fontWeight: '800', color: '#6D6580' },
  inlinePillBtn: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: '#EFE9FA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  inlinePillBtnText: { fontSize: 13, fontWeight: '800', color: '#2A1E3D' },
  checkBadge: {
    width: 24,
    height: 24,
    borderRadius: 7,
    backgroundColor: '#2A1E3D',
    alignItems: 'center',
    justifyContent: 'center',
  },
  outlineBtn: {
    minHeight: 44,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E3DDF0',
    backgroundColor: '#FAF9FC',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    marginTop: 4,
  },
  outlineBtnText: { fontSize: 14, fontWeight: '800', color: '#2A1E3D' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  appRow: { gap: 5, paddingVertical: 10, minHeight: 44, borderTopWidth: 1, borderTopColor: T.border },
  minutes: { fontSize: 13, fontWeight: '800', color: T.muted },
  axis: { fontSize: 11, fontWeight: '700', color: T.muted },
  hero: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#F5F1FA',
    borderRadius: 19,
    padding: 14,
  },
  heroLabel: { fontSize: 13, fontWeight: '700', color: T.muted },
  heroValue: { fontSize: 32, fontWeight: '900', color: T.primary, letterSpacing: -0.6 },
  ringLabel: { fontSize: 11, fontWeight: '800', color: T.primary, marginTop: 3 },
  tileCard: {
    flexDirection: 'row',
    gap: 7,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: T.border,
  },
  tile: {
    flex: 1,
    minWidth: 0,
    minHeight: 66,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 3,
    paddingVertical: 3,
  },
  tileText: { fontSize: 12, fontWeight: '800', color: T.ink, textAlign: 'center' },
  segment: { flexDirection: 'row', backgroundColor: '#ECE8F4', borderRadius: 16, padding: 3 },
  segItem: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 13,
    minHeight: 44,
    justifyContent: 'center',
  },
  segOn: {
    backgroundColor: '#fff',
    shadowColor: T.primary,
    shadowOpacity: 0.06,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
  },
  segText: { fontSize: 13, fontWeight: '800', color: T.muted },
  axisDay: { fontSize: 13, fontWeight: '700', color: T.muted, marginTop: 8 },
  tip: {
    position: 'absolute',
    backgroundColor: T.primary,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 5,
    alignItems: 'center',
    minWidth: 56,
    zIndex: 2,
  },
  tipText: { color: '#fff', fontSize: 12, fontWeight: '900' },
  tipArrow: {
    position: 'absolute',
    bottom: -5,
    width: 10,
    height: 10,
    backgroundColor: T.primary,
    transform: [{ rotate: '45deg' }],
  },
  track: { height: 8, borderRadius: 4, backgroundColor: '#F0EDF5', overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4, backgroundColor: T.primary },
  dayDetail: { gap: 6, paddingTop: 10, borderTopWidth: 1, borderTopColor: T.border },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: T.border,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: '#fff',
    shadowColor: T.primary,
    shadowOpacity: 0.05,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
  },
  chipText: { fontSize: 13, fontWeight: '800', color: T.ink },
  dot: { width: 10, height: 10, borderRadius: 5 },
  kickerSmall: {
    fontSize: 12,
    fontWeight: '900',
    color: T.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  cta: {
    backgroundColor: '#2A1E3D',
    borderRadius: 26,
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  ctaText: { color: '#fff', fontSize: 16, fontWeight: '900' },
});
