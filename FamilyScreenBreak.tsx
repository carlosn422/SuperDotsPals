import { IconTile } from './IconTile';
import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ChartScrubContext } from './StressDashboard';
import {
  ActivityIndicator,
  Alert,
  Animated,
  AppState,
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import SwipeSheet from './SwipeSheet';
import Svg, { Circle } from 'react-native-svg';
import Ionicons from '@expo/vector-icons/Ionicons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import { supabase } from './supabase';
import { FEATURE_FLAGS } from './FeatureFlags';
import { APP_THEME as T, CARD_EDGE } from './MoodMascot';
import SuperdotMascot from './SuperdotMascot';
import { useReduceMotion } from './CircleComponents';
import { usePlus } from './PlusStore';
import { UpgradePill } from './TodayUpsell';
import { SocialAppLabel, socialMarks } from './modules/watch-link/socialTrack';
import { AccountRequired, useIsGuest } from './Account';
import {
  FamilyLocation,
  KidMoodCard,
  ManageFamilyProfile,
  PalFace,
  familyCall,
  familyProfilesChanged,
  markFamilyMoodSeen,
  shortProfileName,
  useFamilyMoodSeen,
  useFamilyProfiles,
  type FamilyProfile,
} from './FamilyWatches';
import {
  WatchColorGrid,
  WatchColorSheet,
  WatchImage,
  colorName,
  isWatchColor,
  type WatchColor,
} from './WatchArt';
import {
  ackBreakSync,
  getBreakState,
  onBreakState,
  pendingBreakSync,
  pickBreakApps,
  requestScreenTimeAccess,
  screenBreakSupported,
  sendBreakCommand,
  setBreakChildren,
  setBreakEntitlement,
  type BreakAction,
  type BreakSession,
  type BreakState,
  type BreakSyncRow,
} from './modules/watch-link/screenBreak';
import { configureSocialTrack, getSocialState } from './modules/watch-link/socialTrack';
import {
  DeviceDock,
  FamilyDevicesScreen,
  PHONE,
  cancelDeviceCommand,
  deviceCommand,
  deviceStatus,
  useDeviceNames,
  useFamilyDevices,
  type DeviceCommand,
  type FamilyDevice,
  type RemoteSession,
} from './FamilyDevices';
import { BreakMedals, DeviceArt, WatchArt } from './ScreenBreakPath';
import {
  comparison,
  formatDuration,
  observations,
  periodRange,
  periodStats,
  type BreakPeriod,
  type Bucket,
  type SessionRow,
} from './ScreenBreakInsights';
import { t as tr, locale } from './i18n';

export type FamilyChild = {
  id: string;
  name: string;
  profile_user_id: string | null;
  watch_only?: boolean;
};
export type Entitlement = {
  has_plus: boolean;
  trial_started_at: string | null;
  trial_ends_at: string | null;
  trial_available: boolean;
  allowed: boolean;
};
const LAST_MINUTES_KEY = 'screenBreak.lastMinutes';
const red = '#D65B79';

// ---------- Sync: children, sessions and the trial (runs whenever MoodPals is open) ----------

const listeners = new Set<() => void>();
export function familyChildrenChanged() {
  listeners.forEach((l) => l());
}
export function onFamilyChildrenChanged(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

async function loadChildren(): Promise<FamilyChild[]> {
  const { data, error } = await supabase
    .from('family_children')
    .select('id,name,profile_user_id,watch_only')
    .order('created_at');
  if (error) throw error;
  return (data as FamilyChild[]) || [];
}

const toSec = (iso: string | null) => (iso ? Math.floor(Date.parse(iso) / 1000) : undefined);

/** Saves sessions recorded on this iPhone and refreshes the cached entitlement the native timer checks offline. */
export async function syncScreenBreak(isPlus: boolean): Promise<Entitlement | null> {
  if (!screenBreakSupported) return null;
  const children = await loadChildren().catch(() => null);
  // Watches parked without a member (watch_only) aren't timer targets.
  if (children)
    setBreakChildren(
      children.filter((c) => !c.watch_only).map((c) => ({ id: c.id, name: c.name }))
    );
  const rows = pendingBreakSync();
  const { data, error } = rows.length
    ? await supabase.rpc('screen_break_sync', { p_sessions: rows })
    : await supabase.rpc('screen_break_entitlement');
  if (error || !data) return null;
  if (rows.length) ackBreakSync(Object.fromEntries(rows.map((r) => [r.id, r.version])));
  let e = data as Entitlement;
  // Screen Time & Stress shares the trial: tracking that is on counts as started, and stops when the trial ends.
  const social = getSocialState();
  if (social?.enabled && !isPlus && !e.has_plus) {
    if (e.trial_available) {
      const r = await supabase.rpc('screen_time_trial_start');
      if (!r.error && r.data) e = r.data as Entitlement;
    } else if (!e.allowed) {
      try {
        configureSocialTrack(false, social.limitMinutes);
      } catch {}
    }
  }
  cacheEntitlement(e, isPlus);
  return e;
}

function cacheEntitlement(e: Entitlement, isPlus: boolean) {
  setBreakEntitlement({
    hasPlus: isPlus || e.has_plus,
    trialAvailable: e.trial_available,
    trialStartedAt: toSec(e.trial_started_at),
    trialEndsAt: toSec(e.trial_ends_at),
  });
}

/** Starts the shared 7-day trial when Screen Time & Stress tracking is turned on. Null when offline. */
export async function startScreenTimeTrial(isPlus: boolean): Promise<Entitlement | null> {
  const { data, error } = await supabase.rpc('screen_time_trial_start');
  if (error || !data) return null;
  const e = data as Entitlement;
  cacheEntitlement(e, isPlus);
  return e;
}

export function useScreenBreakSync(enabled: boolean) {
  const { isPlus } = usePlus();
  useEffect(() => {
    if (!enabled || !screenBreakSupported) return;
    let busy = false;
    const run = () => {
      if (busy) return;
      busy = true;
      void syncScreenBreak(isPlus).finally(() => {
        busy = false;
      });
    };
    run();
    const app = AppState.addEventListener('change', (st) => {
      if (st === 'active') run();
    });
    // New sessions or changes recorded natively (also from the Watch) are saved right away.
    const sub = onBreakState(() => {
      if (pendingBreakSync().length) run();
    });
    listeners.add(run);
    return () => {
      app.remove();
      sub.remove();
      listeners.delete(run);
    };
  }, [enabled, isPlus]);
}

function useBreakState() {
  const [state, setState] = useState<BreakState | null>(() => getBreakState());
  useEffect(() => {
    setState(getBreakState());
    const sub = onBreakState(setState);
    const app = AppState.addEventListener('change', (st) => {
      if (st === 'active') setState(getBreakState());
    });
    return () => {
      sub.remove();
      app.remove();
    };
  }, []);
  return [state, setState] as const;
}

function useNow(active: boolean) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [active]);
  return now;
}

const clock = (sec: number) =>
  new Date(sec * 1000).toLocaleTimeString(locale(), { hour: 'numeric', minute: '2-digit' });
function countdown(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000)),
    h = Math.floor(s / 3600),
    m = Math.floor((s % 3600) / 60),
    r = s % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : String(m)) + ':' + String(r).padStart(2, '0');
}

// Red while apps on this iPhone are locked (watch lock or a timer that ran out), green otherwise.
// Tap red to unlock, whether the watch locked it or a timer ran out (that timer is already in the member's history).
function HeaderLock() {
  const [state, setState] = useBreakState();
  const [busy, setBusy] = useState(false);
  const now = useNow(state?.session?.status === 'active');
  if (!state?.authorized) return null;
  const s = state.session;
  const ended =
    s && (s.status === 'restricted' || (s.status === 'active' && s.deadline * 1000 <= now))
      ? s
      : undefined;
  const locked = !!ended || !!state.manualLock;
  function tap() {
    setBusy(true);
    const reply = sendBreakCommand('unlock');
    setBusy(false);
    if (reply.state) setState(reply.state);
    if (!reply.ok)
      Alert.alert(
        tr('familyScreenBreak.unableToUnlock'),
        reply.error || tr('common.pleaseTryAgain')
      );
  }
  const icon = (
    <Ionicons
      name={locked ? 'lock-closed' : 'lock-open'}
      size={22}
      color={locked ? red : T.primary}
    />
  );
  return locked ? (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={
        ended
          ? tr('familyScreenBreak.appsLockedChildTimeUp', { name: ended.childName })
          : tr('familyScreenBreak.appsLockedUnlock')
      }
      disabled={busy}
      onPress={tap}
      hitSlop={12}
      style={[st.headerLock, { backgroundColor: '#FBE7EC' }]}
    >
      {busy ? <ActivityIndicator color={red} /> : icon}
    </TouchableOpacity>
  ) : (
    <View
      accessible
      accessibilityLabel={tr('familyScreenBreak.appsUnlocked')}
      style={[st.headerLock, { backgroundColor: T.primarySoft }]}
    >
      {icon}
    </View>
  );
}

// ---------- Screens ----------

type Route =
  | { name: 'list' }
  | { name: 'child'; id: string }
  | { name: 'insights'; id: string }
  | { name: 'devices'; id?: string };

export default function FamilyScreenBreak({
  onBack,
  backLabel = tr('familyScreenBreak.settings'),
  target,
  onAddWatch,
  embedded,
  footer,
  onDock,
  onTimerStart,
  onCreateAccount,
  onChat,
  onSignal,
  onScrollTo,
  focused = true,
}: {
  focused?: boolean;
  onChat?: (profileId: string) => void;
  onSignal?: (profileId: string) => void;
  onScrollTo?: (windowY: number) => void;
  onCreateAccount?: () => void;
  onDock?: (node: React.ReactNode) => void;
  onTimerStart?: () => void;
  onBack?: () => void;
  backLabel?: string;
  target?: {
    childId?: string;
    profileId?: string;
    add?: boolean;
    start?: boolean;
    at: number;
  } | null;
  onAddWatch?: () => void;
  embedded?: boolean;
  footer?: React.ReactNode;
}) {
  const guest = useIsGuest();
  const [children, setChildren] = useState<FamilyChild[]>([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState('');
  const { width: screenW } = useWindowDimensions();
  const [route, setRoute] = useState<Route>({ name: 'list' }),
    [adding, setAdding] = useState(false),
    [selected, setSelected] = useState<string | null>(null);
  const select = (id: string) => {
    setSelected(id);
    setRoute({ name: 'list' });
  };
  const [startOn, setStartOn] = useState<FamilyDevice | null>(null);
  const family = useFamilyDevices(screenBreakSupported && !guest && route.name === 'list');
  const load = useCallback(async () => {
    try {
      const list = await loadChildren();
      setChildren(list);
      setError('');
      if (screenBreakSupported)
        setBreakChildren(
          list.filter((c) => !c.watch_only).map((c) => ({ id: c.id, name: c.name }))
        );
    } catch {
      setError(tr('familyScreenBreak.unableToLoadFamilyMembersCheckConnection'));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    if (guest) {
      setLoading(false);
      return;
    }
    void load();
    listeners.add(load);
    return () => {
      listeners.delete(load);
    };
  }, [load, guest]);
  useEffect(() => {
    if (!target || loading) return;
    if (target.add) {
      setRoute({ name: 'list' });
      tryAdd(true);
      return;
    }
    const child = children.find(
      (c) =>
        c.id === target.childId || (!!target.profileId && c.profile_user_id === target.profileId)
    );
    if (child) {
      select(child.id);
      if (target.start) setStartFor({ id: child.id, at: target.at });
    }
  }, [target, loading, children]);
  const [startFor, setStartFor] = useState<{ id: string; at: number } | null>(null);
  const child =
    route.name === 'child' || route.name === 'insights'
      ? children.find((c) => c.id === route.id)
      : undefined;
  const members = children.filter((c) => !c.watch_only);
  const { isPlus, showPaywall } = usePlus(),
    memberCap = isPlus ? 4 : 1;
  const tryAdd = (open?: boolean) => {
    if (members.length < memberCap) {
      setAdding((a) => open || !a);
      return;
    }
    setAdding(false);
    if (!isPlus) showPaywall('family');
    else
      Alert.alert(
        tr('familyScreenBreak.familyIsFull'),
        tr('familyScreenBreak.plusIncludesFamilyMembers')
      );
  };
  const [section] = useState<'family' | 'devices'>('family'),
    [insightsId, setInsightsId] = useState<string | null>(null);
  const current = members.find((c) => c.id === selected) || members[0];
  const { profiles: watchProfiles } = useFamilyProfiles(!guest);
  const isNewMood = useFamilyMoodSeen();
  const currentProfile = watchProfiles.find((p) => p.id === current?.profile_user_id);
  useEffect(() => {
    if (focused && section === 'family' && currentProfile)
      markFamilyMoodSeen(currentProfile.id, currentProfile.moodAt);
  }, [focused, section, currentProfile?.id, currentProfile?.moodAt]);
  const pager = useRef<ScrollView>(null),
    reduce = useReduceMotion();
  const insightsChild = insightsId ? children.find((c) => c.id === insightsId) : undefined;
  // The timer ring locks this pager while it's dragged, as well as the page behind it.
  const parentScrub = useContext(ChartScrubContext),
    [scrub, setScrub] = useState(false);
  const scrubCtx = useCallback(
    (v: boolean) => {
      setScrub(v);
      parentScrub(v);
    },
    [parentScrub]
  );
  const index = Math.max(
    0,
    members.findIndex((c) => c.id === current?.id)
  );
  // Swipes already land on the page; taps jump there and fade the new profile in instead of sliding past blank pages.
  const tapped = useRef(false),
    fade = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    pager.current?.scrollTo({ x: index * screenW, animated: false });
    if (!tapped.current) return;
    tapped.current = false;
    if (reduce) return;
    fade.setValue(0);
    Animated.timing(fade, { toValue: 1, duration: 260, useNativeDriver: true }).start();
  }, [index, screenW]);
  // The member cards stay pinned above the tab bar (drawn by the host, outside this scroll view).
  const [devSel, setDevSel] = useState<string | null>(null),
    [addingDevice, setAddingDevice] = useState(false),
    [watchesOpen, setWatchesOpen] = useState(false),
    [devicesOpen, setDevicesOpen] = useState(false);
  const showDock = !guest && route.name === 'list' && !loading && !error && section === 'devices';
  const dockRow =
    section === 'devices' ? (
      <DeviceDock
        devices={family.devices}
        defaultId={family.defaultId}
        sessions={family.sessions}
        selected={devSel}
        adding={addingDevice}
        onSelect={(id) => {
          void Haptics.selectionAsync();
          setAddingDevice(false);
          setDevSel(id);
        }}
        onAdd={() => setAddingDevice((a) => !a)}
      />
    ) : (
      <ProfileRow
        members={members}
        selected={current?.id}
        adding={adding}
        onSelect={(id) => {
          setAdding(false);
          if (id !== current?.id) tapped.current = true;
          setSelected(id);
        }}
        onAdd={() => tryAdd()}
        sessions={family.sessions}
        profiles={watchProfiles}
        isNew={isNewMood}
      />
    );
  const dock = (
    <View style={st.dockShell}>
      <View style={st.dockInner}>{dockRow}</View>
    </View>
  );
  const dockKey =
    section +
    '|' +
    devSel +
    '|' +
    addingDevice +
    '|' +
    family.defaultId +
    '|' +
    family.devices.map((d) => d.id + d.name + d.device_type).join() +
    '|' +
    members.map((c) => c.id + c.name).join() +
    '|' +
    current?.id +
    '|' +
    adding +
    '|' +
    family.sessions.map((x) => x.id + x.deadline_at + x.granted_seconds).join();
  useEffect(() => {
    onDock?.(showDock ? dock : null);
  }, [onDock, showDock, dockKey]);
  useEffect(() => () => onDock?.(null), [onDock]);
  const [breakState] = useBreakState();
  const activeIds = [
    breakState?.session?.status === 'active' ? breakState.session.id : '',
    ...family.sessions.filter((x) => Date.parse(x.deadline_at) > Date.now()).map((x) => x.id),
  ].filter(Boolean);
  const activeKey = activeIds.join(),
    seenActive = useRef<string[] | null>(null);
  useEffect(() => {
    const prev = seenActive.current;
    seenActive.current = activeIds;
    if (prev && activeIds.some((id) => !prev.includes(id))) onTimerStart?.();
  }, [activeKey]);
  if (route.name === 'devices')
    return (
      <>
        <FamilyDevicesScreen
          childName={(id) =>
            children.find((c) => c.id === id)?.name || tr('familyScreenBreak.someoneFallback')
          }
          onStart={members.length ? setStartOn : undefined}
        />
        <StartTimerSheet device={startOn} members={members} onClose={() => setStartOn(null)} />
      </>
    );
  if (route.name === 'insights' && child)
    return <InsightsScreen child={child} onBack={() => select(child.id)} />;
  if (route.name === 'child' && child)
    return (
      <ChildScreen
        child={child}
        children={children}
        onBack={() => setRoute({ name: 'list' })}
        onInsights={() => setRoute({ name: 'insights', id: child.id })}
        onChanged={() => {
          void load();
          familyChildrenChanged();
        }}
        onRemoved={() => {
          setRoute({ name: 'list' });
          void load();
        }}
        onAddWatch={onAddWatch}
        onOpen={(id) => setRoute({ name: 'child', id })}
      />
    );
  return (
    <View style={{ gap: 14 }}>
      {!embedded && onBack ? <Back label={backLabel} onPress={onBack} /> : null}
      <View style={[st.row, { paddingVertical: 0 }]}>
        <Text style={st.title} accessibilityRole="header">
          {tr('familyScreenBreak.familyTitle')}
        </Text>
        {screenBreakSupported && !guest ? <HeaderLock /> : null}
      </View>
      {guest ? (
        <AccountRequired
          accent={T.primary}
          icon="people"
          title={tr('familyScreenBreak.familyNeedsAnAccount')}
          body={tr('familyScreenBreak.familyAccountPitch')}
          onCreate={() => onCreateAccount?.()}
        />
      ) : (
        <>
          {error ? <Text style={[st.sub, { color: red }]}>{error}</Text> : null}
          {loading ? <ActivityIndicator color={T.primary} /> : null}
          {!loading && !error ? <TrialBanner /> : null}
          {section === 'devices' && !loading && !error ? (
            <FamilyDevicesScreen
              childName={(id) =>
                children.find((c) => c.id === id)?.name || tr('familyScreenBreak.someoneFallback')
              }
              onStart={members.length ? setStartOn : undefined}
              selectedId={devSel}
              adding={addingDevice}
              onAddDone={() => setAddingDevice(false)}
            />
          ) : (
            <>
              {!loading && !error && members.length ? dockRow : null}
              {adding || (!loading && !error && !members.length) ? (
                <AddChild
                  onAdded={(id) => {
                    setAdding(false);
                    void load().then(() => {
                      if (id) setSelected(id);
                    });
                    familyChildrenChanged();
                  }}
                />
              ) : null}
              {current && !adding ? (
                <ChartScrubContext.Provider value={scrubCtx}>
                  <Animated.View
                    style={{
                      opacity: fade,
                      transform: [
                        {
                          translateY: fade.interpolate({
                            inputRange: [0, 1],
                            outputRange: [10, 0],
                          }),
                        },
                      ],
                    }}
                  >
                    <ScrollView
                      ref={pager}
                      horizontal
                      pagingEnabled
                      scrollEnabled={!scrub}
                      showsHorizontalScrollIndicator={false}
                      contentOffset={{ x: index * screenW, y: 0 }}
                      onMomentumScrollEnd={(e) => {
                        const c = members[Math.round(e.nativeEvent.contentOffset.x / screenW)];
                        if (c && c.id !== current.id) {
                          void Haptics.selectionAsync();
                          setSelected(c.id);
                        }
                      }}
                      style={{ marginHorizontal: -20 }}
                    >
                      {members.map((c, i) => (
                        <View
                          key={c.id}
                          style={{ width: screenW, paddingHorizontal: 20, paddingBottom: 8 }}
                        >
                          {Math.abs(i - index) <= 1 ? (
                            <ChildScreen
                              inline
                              startAt={startFor?.id === c.id ? startFor.at : undefined}
                              active={focused && i === index}
                              onScrollTo={onScrollTo}
                              onChat={onChat}
                              onSignal={onSignal}
                              onSwitch={(id) => {
                                tapped.current = true;
                                setSelected(id);
                              }}
                              child={c}
                              children={children}
                              onBack={() => {}}
                              onInsights={() => setInsightsId(c.id)}
                              onChanged={() => {
                                void load();
                                familyChildrenChanged();
                              }}
                              onRemoved={() => {
                                setSelected(null);
                                void load();
                              }}
                              onAddWatch={onAddWatch}
                              onOpen={select}
                              onDevices={() => setDevicesOpen(true)}
                              onAddDevice={() => {
                                setAddingDevice(true);
                                setDevicesOpen(true);
                              }}
                            />
                          ) : (
                            <View style={{ minHeight: 420 }} />
                          )}
                        </View>
                      ))}
                    </ScrollView>
                  </Animated.View>
                </ChartScrubContext.Provider>
              ) : null}
            </>
          )}
        </>
      )}
      {footer && section === 'devices' ? (
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={tr('familyScreenBreak.appleWatches')}
          accessibilityHint={tr('familyScreenBreak.opensYourLinkedWatches')}
          activeOpacity={0.85}
          onPress={() => {
            void Haptics.selectionAsync();
            setWatchesOpen(true);
          }}
          style={st.watchBtn}
        >
          <View
            style={{
              width: 54,
              height: 54,
              borderRadius: 27,
              backgroundColor: '#F1EAFF',
              borderWidth: 3,
              borderColor: '#8A5BE0',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <WatchArt height={36} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={[st.rowTitle, { fontSize: 17, fontWeight: '900' }]}>
              {tr('familyScreenBreak.appleWatches')}
            </Text>
            <Text style={{ fontSize: 12, fontWeight: '700', color: '#7A4FE0' }}>
              {tr('familyScreenBreak.seeAndLinkWatches')}
            </Text>
          </View>
          <View
            style={{
              width: 34,
              height: 34,
              borderRadius: 17,
              backgroundColor: '#8A5BE0',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Ionicons name="chevron-up" size={18} color="#fff" />
          </View>
        </TouchableOpacity>
      ) : null}
      <Modal
        visible={watchesOpen && !!footer}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setWatchesOpen(false)}
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          style={{ flex: 1, backgroundColor: T.background }}
          contentContainerStyle={{ padding: 20, paddingBottom: 48, gap: 14 }}
          showsVerticalScrollIndicator={false}
        >
          <View
            style={{
              width: 38,
              height: 5,
              borderRadius: 3,
              backgroundColor: '#D2DAD6',
              alignSelf: 'center',
            }}
          />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Text style={[st.title, { flex: 1 }]} accessibilityRole="header">
              {tr('familyScreenBreak.appleWatches')}
            </Text>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={tr('common.close')}
              onPress={() => setWatchesOpen(false)}
              style={st.sheetClose}
            >
              <Ionicons name="close" size={22} color={T.ink} />
            </TouchableOpacity>
          </View>
          {footer}
        </ScrollView>
      </Modal>
      <Modal
        visible={devicesOpen}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => {
          setDevicesOpen(false);
          setAddingDevice(false);
        }}
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          style={{ flex: 1, backgroundColor: T.background }}
          contentContainerStyle={{ padding: 20, paddingBottom: 48, gap: 14 }}
          showsVerticalScrollIndicator={false}
        >
          <View
            style={{
              width: 38,
              height: 5,
              borderRadius: 3,
              backgroundColor: '#D2DAD6',
              alignSelf: 'center',
            }}
          />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Text style={[st.title, { flex: 1 }]} accessibilityRole="header">
              {tr('familyScreenBreak.devices')}
            </Text>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={tr('common.close')}
              onPress={() => {
                setDevicesOpen(false);
                setAddingDevice(false);
              }}
              style={st.sheetClose}
            >
              <Ionicons name="close" size={22} color={T.ink} />
            </TouchableOpacity>
          </View>
          <DeviceDock
            devices={family.devices}
            defaultId={family.defaultId}
            sessions={family.sessions}
            selected={devSel}
            adding={addingDevice}
            onSelect={(id) => {
              void Haptics.selectionAsync();
              setAddingDevice(false);
              setDevSel(id);
            }}
            onAdd={() => setAddingDevice((a) => !a)}
          />
          <FamilyDevicesScreen
            childName={(id) =>
              children.find((c) => c.id === id)?.name || tr('familyScreenBreak.someoneFallback')
            }
            onStart={
              members.length
                ? (d) => {
                    setDevicesOpen(false);
                    setTimeout(() => setStartOn(d), 350);
                  }
                : undefined
            }
            selectedId={devSel}
            adding={addingDevice}
            onAddDone={() => setAddingDevice(false)}
          />
          {footer ? <View style={{ marginTop: 8 }}>{footer}</View> : null}
        </ScrollView>
      </Modal>
      <StartTimerSheet device={startOn} members={members} onClose={() => setStartOn(null)} />
      <Modal
        visible={!!insightsChild}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setInsightsId(null)}
      >
        {insightsChild ? (
          <ChartScrubContext.Provider value={scrubCtx}>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              automaticallyAdjustKeyboardInsets
              style={{ flex: 1, backgroundColor: T.background }}
              contentContainerStyle={{ padding: 20, paddingBottom: 48 }}
              showsVerticalScrollIndicator={false}
            >
              <InsightsScreen sheet child={insightsChild} onBack={() => setInsightsId(null)} />
            </ScrollView>
          </ChartScrubContext.Provider>
        ) : null}
      </Modal>
    </View>
  );
}

const heroColor = (frac: number, ms: number) =>
  ms <= 5 * 60000 || frac <= 0.2 ? '#E5484D' : frac <= 0.5 ? '#F2A93B' : T.primary;
/** Running timer: full-color card with the countdown, then who/where with a progress bar. */

const SB = '#5B8DEF';
// Habits: running screen breaks (this iPhone and linked devices) with +5/End, and a row per child to start one.
export function HabitBreakCard({
  onOpenKid,
  onAddKid,
}: {
  onOpenKid: (childId: string, start?: boolean) => void;
  onAddKid: () => void;
}) {
  const [state, setState] = useBreakState();
  const { isPlus, showPaywall } = usePlus();
  const family = useFamilyDevices();
  const [kids, setKids] = useState<FamilyChild[] | null>(null);
  useEffect(() => {
    const f = () => {
      loadChildren().then(setKids, () => setKids([]));
    };
    f();
    return onFamilyChildrenChanged(f);
  }, []);
  const local = state?.session && state.session.status === 'active' ? state.session : null;
  const [devicesOpen, setDevicesOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const now = useNow(true);
  const nameOf = (id: string) =>
    kids?.find((k) => k.id === id)?.name || tr('familyScreenBreak.someoneFallback');
  type Row = {
    key: string;
    childId: string;
    name: string;
    device: string;
    deadline: number;
    granted: number;
    add: () => void;
    end: () => void;
  };
  const rows: Row[] = [];
  if (local && local.deadline * 1000 > now) {
    const step = state?.addTimeOptions?.includes(5) ? 5 : state?.addTimeOptions?.[0] || 5;
    const run = (a: BreakAction) => {
      setBusy('phone');
      try {
        const r = sendBreakCommand(a, {
          childId: local.childId,
          minutes: a === 'addTime' ? step : undefined,
          session: local,
        });
        if (r.state) setState(r.state);
        if (!r.ok) {
          if (r.code === 'plus') showPaywall('screenBreak');
          else
            Alert.alert(
              tr('familyScreenBreak.screenBreakTitle'),
              r.error || tr('familyScreenBreak.somethingWentWrongTryAgain')
            );
        } else void syncScreenBreak(isPlus);
      } finally {
        setBusy(null);
      }
    };
    rows.push({
      key: 'phone',
      childId: local.childId,
      name: local.childName,
      device: tr('familyScreenBreak.thisIPhone'),
      deadline: local.deadline * 1000,
      granted: local.grantedSeconds,
      add: () => run('addTime'),
      end: () => run('cancel'),
    });
  }
  family.sessions.forEach((x) => {
    const dl = Date.parse(x.deadline_at);
    if (dl <= now) return;
    const d = family.devices.find((v) => v.id === x.family_device_id);
    if (!d) return;
    const cmd = async (type: string, opts: { minutes?: number } = {}) => {
      setBusy(x.id);
      try {
        await deviceCommand(d.id, type, opts);
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      } catch (e: any) {
        if (/trial|Plus/i.test(e.message)) showPaywall('screenBreak');
        else Alert.alert(tr('familyScreenBreak.screenBreakTitle'), e.message);
      } finally {
        setBusy(null);
      }
    };
    rows.push({
      key: x.id,
      childId: x.child_id,
      name: nameOf(x.child_id),
      device: d.name,
      deadline: dl,
      granted: x.granted_seconds,
      add: () => void cmd('EXTEND_SESSION', { minutes: 5 }),
      end: () => void cmd('END_SESSION'),
    });
  });
  rows.sort((a, b) => a.deadline - b.deadline);
  if (!kids) return null;
  const idle = kids.filter((k) => !k.watch_only && !rows.some((r) => r.childId === k.id));
  const R = 19,
    C = 2 * Math.PI * R,
    round = {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
    } as const;
  return (
    <View style={{ backgroundColor: '#fff', borderRadius: 22, padding: 14, gap: 12, ...CARD_EDGE }}>
      {rows.length || kids.length ? null : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View
            style={{
              width: 40,
              height: 40,
              borderRadius: 12,
              backgroundColor: SB + '1F',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Ionicons name="timer" size={21} color={SB} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 16, fontWeight: '900', color: T.ink }}>
              {tr('familyScreenBreak.screenBreakTitle')}
            </Text>
            <Text style={{ fontSize: 12, color: T.muted }}>
              {tr('familyScreenBreak.pauseChildAppsDesc')}
            </Text>
          </View>
        </View>
      )}
      {rows.map((r) => {
        const ms = r.deadline - now,
          frac = Math.max(0, Math.min(1, ms / 1000 / Math.max(1, r.granted))),
          color = heroColor(frac, ms),
          b = busy === r.key;
        return (
          <View key={r.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={tr('familyScreenBreak.remoteCardA11y', {
                name: r.name,
                device: r.device,
                time: countdown(ms),
              })}
              onPress={() => onOpenKid(r.childId)}
              style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 }}
            >
              <View
                style={{ width: 46, height: 46, alignItems: 'center', justifyContent: 'center' }}
              >
                <Svg width={46} height={46} style={{ position: 'absolute' }}>
                  <Circle cx={23} cy={23} r={R} stroke="#ECEAF2" strokeWidth={4} fill="none" />
                  <Circle
                    cx={23}
                    cy={23}
                    r={R}
                    stroke={color}
                    strokeWidth={4}
                    fill="none"
                    strokeLinecap="round"
                    strokeDasharray={`${C * frac} ${C}`}
                    transform="rotate(-90 23 23)"
                  />
                </Svg>
                <Text style={{ fontSize: 16, fontWeight: '900', color }}>
                  {r.name.slice(0, 1).toUpperCase()}
                </Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 15, fontWeight: '900', color: T.ink }} numberOfLines={1}>
                  {r.name} · {r.device}
                </Text>
                <Text
                  style={{ fontSize: 12, color: T.muted }}
                  accessibilityRole="timer"
                  numberOfLines={1}
                >
                  <Text style={{ fontWeight: '800', color }}>{countdown(ms)}</Text> left · ends{' '}
                  {clock(r.deadline / 1000)}
                </Text>
              </View>
            </TouchableOpacity>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={tr('familyScreenBreak.addFiveMinutesFor', { name: r.name })}
              disabled={b}
              onPress={r.add}
              style={[
                round,
                { width: 58, flexDirection: 'row', gap: 2, backgroundColor: SB + '1F' },
              ]}
            >
              <Ionicons name="add" size={15} color={SB} />
              <Text style={{ fontSize: 13, fontWeight: '800', color: SB }}>5</Text>
            </TouchableOpacity>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={tr('familyScreenBreak.endScreenBreakNowFor', { name: r.name })}
              disabled={b}
              onPress={r.end}
              style={[round, { backgroundColor: SB }]}
            >
              {b ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Ionicons name="stop" size={14} color="#fff" />
              )}
            </TouchableOpacity>
          </View>
        );
      })}
      {idle.map((k) => (
        <TouchableOpacity
          key={k.id}
          accessibilityRole="button"
          accessibilityLabel={tr('familyScreenBreak.startScreenBreakFor', { name: k.name })}
          onPress={() => onOpenKid(k.id, true)}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}
        >
          <View
            style={{
              width: 46,
              height: 46,
              borderRadius: 23,
              borderWidth: 4,
              borderColor: '#ECEAF2',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text style={{ fontSize: 16, fontWeight: '900', color: SB }}>
              {k.name.slice(0, 1).toUpperCase()}
            </Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 15, fontWeight: '900', color: T.ink }} numberOfLines={1}>
              {k.name}
            </Text>
            <Text style={{ fontSize: 12, color: T.muted }}>{tr('familyScreenBreak.noTimer')}</Text>
          </View>
          <View
            style={{
              height: 40,
              paddingHorizontal: 16,
              borderRadius: 20,
              backgroundColor: SB + '1F',
              flexDirection: 'row',
              alignItems: 'center',
              gap: 5,
            }}
          >
            <Ionicons name="play" size={13} color={SB} />
            <Text style={{ fontSize: 13, fontWeight: '800', color: SB }}>
              {tr('familyScreenBreak.start')}
            </Text>
          </View>
        </TouchableOpacity>
      ))}
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={tr('familyScreenBreak.devicesLockOrUnlock')}
        onPress={() => {
          void Haptics.selectionAsync();
          setDevicesOpen(true);
        }}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 6,
          height: 40,
          borderRadius: 20,
          backgroundColor: SB + '1F',
        }}
      >
        <Ionicons name="phone-portrait" size={14} color={SB} />
        <Text style={{ fontSize: 13, fontWeight: '800', color: SB }}>
          {tr('familyScreenBreak.devices')}
        </Text>
      </TouchableOpacity>
      <DevicesSheet
        open={devicesOpen}
        onClose={() => setDevicesOpen(false)}
        family={family}
        state={state}
        setState={setState}
        now={now}
      />
      {kids.length ? null : (
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={tr('familyScreenBreak.addChild')}
          onPress={onAddKid}
          style={{
            alignSelf: 'flex-start',
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            height: 36,
            paddingHorizontal: 12,
            borderRadius: 18,
            backgroundColor: SB + '1F',
          }}
        >
          <Ionicons name="person-add" size={14} color={SB} />
          <Text style={{ fontSize: 13, fontWeight: '800', color: SB }}>
            {tr('familyScreenBreak.addChild')}
          </Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

// Lock or unlock a device's paused apps right away, without a timer.
async function toggleLock(id: string, lock: boolean, setState: (s: BreakState) => void) {
  if (id === PHONE) {
    const r = sendBreakCommand(lock ? 'lock' : 'unlock');
    if (r.state) setState(r.state);
    if (!r.ok)
      throw Object.assign(
        new Error(r.error || tr('familyScreenBreak.somethingWentWrongTryAgain')),
        { plus: r.code === 'plus' }
      );
  } else await deviceCommand(id, lock ? 'LOCK_APPS' : 'UNLOCK_APPS');
  void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
}

// Its own sheet, same card style as the screen break sheet: swipe to a device, then Lock or Unlock it.
function DevicesSheet({
  open,
  onClose,
  family,
  state,
  setState,
  now,
}: {
  open: boolean;
  onClose: () => void;
  family: FamilyDevicesData;
  state: BreakState | null;
  setState: (s: BreakState) => void;
  now: number;
}) {
  const { showPaywall } = usePlus();
  const [sending, setSending] = useState(false),
    [idx, setIdx] = useState(0);
  const { width: winW } = useWindowDimensions();
  const CARD_W = 184,
    GAP = 12,
    SIDE = (winW - CARD_W) / 2;
  const ref = useRef<ScrollView>(null);
  const devs = [
    {
      id: PHONE,
      name: tr('familyScreenBreak.thisIPhone'),
      tablet: false,
      locked: !!state?.manualLock,
      timer: state?.session?.status === 'active' && state.session.deadline * 1000 > now,
      ready: !!state?.authorized && (state?.selectionCount || 0) > 0,
      pending: false,
      offline: false,
    },
    ...family.devices
      .filter((d) => d.status === 'active')
      .map((d) => ({
        id: d.id,
        name: d.name,
        tablet: d.device_type === 'ipad',
        locked: d.restricted,
        timer: family.sessions.some(
          (x) => x.family_device_id === d.id && Date.parse(x.deadline_at) > now
        ),
        ready: d.auth_status === 'approved' && d.selection_count > 0,
        offline: family.offline.includes(d.id),
        pending: family.commands.some(
          (c) =>
            c.device_id === d.id &&
            (c.type === 'LOCK_APPS' || c.type === 'UNLOCK_APPS') &&
            (c.status === 'pending' || c.status === 'delivered')
        ),
      })),
  ];
  const i = Math.min(idx, devs.length - 1),
    sel = devs[i],
    lock = !sel.locked;
  const why = sel.pending
    ? tr('familyScreenBreak.updating')
    : lock && sel.timer
      ? tr('familyScreenBreak.timerRunning')
      : lock && !sel.ready
        ? tr('familyScreenBreak.finishSetup')
        : '';
  const go = async () => {
    setSending(true);
    try {
      await toggleLock(sel.id, lock, setState);
    } catch (e: any) {
      if (e.plus || /trial|Plus/i.test(e.message)) showPaywall('screenBreak');
      else Alert.alert(sel.name, e.message);
    } finally {
      setSending(false);
    }
  };
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(29,43,51,0.3)' }}>
        <TouchableOpacity
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityLabel={tr('common.close')}
        />
        <SwipeSheet onClose={onClose}>
          <View style={st.sheet}>
            <View
              style={{
                width: 38,
                height: 5,
                borderRadius: 3,
                backgroundColor: '#D2DAD6',
                alignSelf: 'center',
              }}
            />
            <Text style={[st.sheetTitle, { textAlign: 'center' }]} accessibilityRole="header">
              {tr('familyScreenBreak.devices')}
            </Text>
            <ScrollView
              ref={ref}
              horizontal
              showsHorizontalScrollIndicator={false}
              decelerationRate="fast"
              snapToOffsets={devs.map((_, j) => j * (CARD_W + GAP))}
              onMomentumScrollEnd={(e) => {
                const j = Math.min(
                  devs.length - 1,
                  Math.round(e.nativeEvent.contentOffset.x / (CARD_W + GAP))
                );
                if (j !== i) {
                  void Haptics.selectionAsync();
                  setIdx(j);
                }
              }}
              style={{ marginHorizontal: -22 }}
              contentContainerStyle={{ paddingHorizontal: SIDE, paddingVertical: 6 }}
            >
              {devs.map((d, j) => {
                const on = j === i,
                  note = d.offline
                    ? tr('familyScreenBreak.deviceOffline')
                    : d.pending
                      ? tr('familyScreenBreak.updating')
                      : d.locked
                        ? tr('familyScreenBreak.locked')
                        : d.timer
                          ? tr('familyScreenBreak.timerRunning')
                          : !d.ready
                            ? tr('familyScreenBreak.finishSetup')
                            : tr('familyScreenBreak.openStatus');
                return (
                  <TouchableOpacity
                    key={d.id}
                    activeOpacity={0.9}
                    onPress={() => {
                      ref.current?.scrollTo({ x: j * (CARD_W + GAP) });
                      setIdx(j);
                    }}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    accessibilityLabel={d.name + ', ' + note}
                    style={{
                      width: CARD_W,
                      height: 168,
                      marginRight: j < devs.length - 1 ? GAP : 0,
                      borderRadius: 22,
                      backgroundColor: '#fff',
                      borderWidth: on ? 3 : 1.5,
                      borderColor: on ? SB : '#ECEAF2',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 4,
                      padding: 10,
                      opacity: on ? 1 : 0.55,
                    }}
                  >
                    {d.locked ? (
                      <View
                        style={{
                          position: 'absolute',
                          top: 8,
                          right: 8,
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 3,
                          backgroundColor: '#8A63D2',
                          borderRadius: 10,
                          paddingHorizontal: 7,
                          paddingVertical: 3,
                        }}
                      >
                        <Ionicons name="lock-closed" size={11} color="#fff" />
                        <Text style={{ color: '#fff', fontSize: 12, fontWeight: '900' }}>
                          {tr('familyScreenBreak.locked')}
                        </Text>
                      </View>
                    ) : null}
                    <DeviceArt tablet={d.tablet} height={58} />
                    <Text
                      style={{ fontSize: 16, fontWeight: '900', color: T.ink }}
                      numberOfLines={1}
                    >
                      {d.name}
                    </Text>
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: '700',
                        color: d.offline
                          ? '#E5484D'
                          : d.locked
                            ? '#8A63D2'
                            : note === tr('familyScreenBreak.openStatus')
                              ? T.muted
                              : '#B7791F',
                      }}
                      numberOfLines={1}
                    >
                      {note}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
            {devs.length > 1 ? (
              <View
                style={{ flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: -6 }}
              >
                {devs.map((d, j) => (
                  <View
                    key={d.id}
                    style={{
                      width: j === i ? 18 : 7,
                      height: 7,
                      borderRadius: 4,
                      backgroundColor: j === i ? SB : '#DCD8E6',
                    }}
                  />
                ))}
              </View>
            ) : null}
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={
                lock
                  ? tr('familyScreenBreak.lockDeviceAction', { name: sel.name })
                  : tr('familyScreenBreak.unlockDeviceAction', { name: sel.name })
              }
              disabled={!!why || sending}
              onPress={() => void go()}
              style={[
                st.cta,
                {
                  backgroundColor: why ? '#E6E3EC' : lock ? '#8A63D2' : '#34B37E',
                  flexDirection: 'row',
                  gap: 8,
                },
              ]}
            >
              {sending ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <>
                  <Ionicons
                    name={lock ? 'lock-closed' : 'lock-open'}
                    size={17}
                    color={why ? '#9A95A8' : '#fff'}
                  />
                  <Text style={[st.ctaText, !!why && { color: '#9A95A8' }]}>
                    {why || (lock ? tr('familyScreenBreak.lock') : tr('familyScreenBreak.unlock'))}
                  </Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        </SwipeSheet>
      </View>
    </Modal>
  );
}

function TimerHero({
  remainingMs,
  grantedSec,
  endsAt,
  name,
  device,
  disabled,
  onAdd,
  onEnd,
}: {
  remainingMs: number;
  grantedSec: number;
  endsAt: number;
  name: string;
  device: string;
  disabled: boolean;
  onAdd: () => void;
  onEnd: () => void;
}) {
  const frac = Math.max(0, Math.min(1, remainingMs / 1000 / Math.max(1, grantedSec))),
    color = heroColor(frac, remainingMs);
  return (
    <View style={{ gap: 12 }}>
      <View style={{ alignItems: 'center', paddingTop: 0 }}>
        <View style={st.frost}>
          <Text style={st.heroTime} accessibilityRole="timer">
            {countdown(remainingMs)}
          </Text>
          <Text style={st.heroSub}>Ends {clock(endsAt)}</Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 24, marginTop: 10 }}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={tr('familyScreenBreak.addTime')}
            disabled={disabled}
            onPress={onAdd}
            style={[st.heroRound, disabled && { opacity: 0.5 }]}
          >
            <Ionicons name="add" size={24} color={T.primary} />
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={tr('familyScreenBreak.endTimer')}
            disabled={disabled}
            onPress={onEnd}
            style={[
              st.heroMain,
              { backgroundColor: color, shadowColor: color },
              disabled && { opacity: 0.5 },
            ]}
          >
            <Ionicons name="stop" size={26} color="#fff" />
          </TouchableOpacity>
        </View>
      </View>
      <View style={st.heroInfo}>
        <Text style={st.heading} numberOfLines={1}>
          {name}
        </Text>
        <Text style={st.sub} numberOfLines={1}>
          {device} · {formatDuration(grantedSec)}
        </Text>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 }}>
          <Text style={{ fontSize: 13, fontWeight: '800', color }}>
            {formatDuration(Math.ceil(remainingMs / 60000) * 60)} left
          </Text>
          <Text style={st.sub}>Ends {clock(endsAt)}</Text>
        </View>
        <View style={st.barTrack}>
          <View style={[st.barFill, { width: `${frac * 100}%`, backgroundColor: color }]} />
        </View>
      </View>
    </View>
  );
}

/** Apps this child used on this iPhone in the period (MoodPals tracking, 15-minute steps). */
function ChildApps({ childId, start, end }: { childId: string; start: number; end: number }) {
  const rows = useMemo(() => {
    const by = new Map<number, number>();
    for (const m of socialMarks(start))
      if (m.member === childId && m.at < end) by.set(m.app, (by.get(m.app) || 0) + m.minutes);
    return [...by]
      .map(([app, minutes]) => ({ app, minutes }))
      .sort((a, b) => b.minutes - a.minutes);
  }, [childId, start, end]);
  if (!rows.length) return null;
  const top = Math.max(1, ...rows.map((r) => r.minutes));
  return (
    <View style={st.card}>
      <Text style={st.kicker}>{tr('familyScreenBreak.apps')}</Text>
      {!rows.length ? (
        <Text style={st.sub}>{tr('familyScreenBreak.noTrackedAppTimeYet')}</Text>
      ) : (
        rows.map((r, i) => {
          const c = SERIES_COLORS[i % SERIES_COLORS.length];
          return (
            <View key={r.app} style={{ gap: 6 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                {SocialAppLabel ? (
                  <SocialAppLabel app={r.app} style={{ height: 26, flex: 1 }} />
                ) : (
                  <Text style={[st.rowTitle, { flex: 1 }]}>
                    {r.app < 0
                      ? tr('familyScreenBreak.otherAppsAndSites')
                      : tr('familyScreenBreak.appNumber', { number: r.app + 1 })}
                  </Text>
                )}
                <Text style={[st.rowTitle, { color: c }]}>{formatDuration(r.minutes * 60)}</Text>
              </View>
              <View style={st.barTrack}>
                <View
                  style={[
                    st.barFill,
                    { width: `${Math.max(4, (r.minutes / top) * 100)}%`, backgroundColor: c },
                  ]}
                />
              </View>
            </View>
          );
        })
      )}
    </View>
  );
}

/** Family members as cards; a running timer shows as a ring of the time left. */
function ProfileRow({
  members,
  selected,
  adding,
  onSelect,
  onAdd,
  sessions,
  profiles = [],
  isNew,
}: {
  members: FamilyChild[];
  selected?: string;
  adding: boolean;
  onSelect: (id: string) => void;
  onAdd: () => void;
  sessions: RemoteSession[];
  profiles?: FamilyProfile[];
  isNew?: (id: string | null | undefined, at: string | null | undefined) => boolean;
}) {
  const [state] = useBreakState();
  const left = (id: string): number | null => {
    const now = Date.now(),
      s = state?.session;
    if (s?.status === 'active' && s.childId === id && s.deadline * 1000 > now)
      return Math.min(1, (s.deadline * 1000 - now) / 1000 / Math.max(1, s.grantedSeconds));
    const r = sessions.find((x) => x.child_id === id && Date.parse(x.deadline_at) > now);
    return r
      ? Math.min(1, (Date.parse(r.deadline_at) - now) / 1000 / Math.max(1, r.granted_seconds))
      : null;
  };
  useNow(members.some((c) => left(c.id) !== null));
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={{ marginTop: 4 }}
      contentContainerStyle={{ gap: 10, paddingVertical: 4, paddingHorizontal: 2 }}
    >
      {members.map((c, i) => {
        const p = profiles.find((x) => x.id === c.profile_user_id);
        return (
          <ProfileCard
            key={c.id}
            name={c.name}
            index={i}
            on={!adding && c.id === selected}
            frac={left(c.id)}
            mood={p?.mood}
            fresh={!!isNew?.(p?.id, p?.moodAt) && c.id !== selected}
            onPress={() => {
              if (c.id !== selected || adding) {
                void Haptics.selectionAsync();
                onSelect(c.id);
              }
            }}
          />
        );
      })}
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={
          adding ? tr('familyScreenBreak.closeAddMember') : tr('familyScreenBreak.addFamilyMember')
        }
        onPress={onAdd}
        style={st.bubble}
      >
        <View style={{ width: 66, height: 66, alignItems: 'center', justifyContent: 'center' }}>
          <View
            style={{
              width: 58,
              height: 58,
              borderRadius: 29,
              borderWidth: 2,
              borderStyle: 'dashed',
              borderColor: adding ? T.primary : '#B9CCC2',
              backgroundColor: '#F3FAF6',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Ionicons name={adding ? 'close' : 'add'} size={28} color={T.primary} />
          </View>
        </View>
        <Text style={[st.profileName, { color: T.ink }]}>
          {adding ? tr('common.close') : tr('familyScreenBreak.addShort')}
        </Text>
      </TouchableOpacity>
    </ScrollView>
  );
}
function ProfileCard({
  name,
  index,
  on,
  frac,
  mood,
  fresh,
  onPress,
}: {
  name: string;
  index: number;
  on: boolean;
  frac: number | null;
  mood?: string | null;
  fresh?: boolean;
  onPress: () => void;
}) {
  const k = index % TINTS.length,
    r = 31,
    cc = 2 * Math.PI * r,
    color = frac === null ? T.primary : heroColor(frac, Infinity);
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={
        name +
        (mood
          ? tr('familyScreenBreak.commaFeelsMood', {
              mood: mood.toLowerCase() === 'angry' ? tr('familyScreenBreak.stressedMood') : mood,
            })
          : '') +
        (frac !== null ? tr('familyScreenBreak.commaTimerRunning') : '') +
        (fresh ? tr('familyScreenBreak.commaNewMood') : '')
      }
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={st.bubble}
    >
      <View style={{ width: 66, height: 66, alignItems: 'center', justifyContent: 'center' }}>
        <Svg width={66} height={66} style={StyleSheet.absoluteFill}>
          {frac !== null ? (
            <>
              <Circle cx={33} cy={33} r={r} stroke={color + '33'} strokeWidth={4} fill="none" />
              <Circle
                cx={33}
                cy={33}
                r={r}
                stroke={color}
                strokeWidth={4}
                fill="none"
                strokeLinecap="round"
                strokeDasharray={cc + ' ' + cc}
                strokeDashoffset={cc * (1 - frac)}
                transform="rotate(-90 33 33)"
              />
            </>
          ) : on ? (
            <Circle cx={33} cy={33} r={r} stroke={T.primary} strokeWidth={3} fill="none" />
          ) : null}
        </Svg>
        <View
          style={{
            width: 54,
            height: 54,
            borderRadius: 27,
            backgroundColor: TINTS[k],
            alignItems: 'center',
            justifyContent: 'center',
            overflow: 'hidden',
          }}
        >
          {mood ? (
            <PalFace mood={mood} size={48} />
          ) : (
            <Text style={{ fontSize: 22, fontWeight: '900', color: TINT_INK[k] }}>
              {name.slice(0, 1).toUpperCase()}
            </Text>
          )}
        </View>
        {fresh ? (
          <View
            style={{
              position: 'absolute',
              right: 4,
              top: 4,
              width: 15,
              height: 15,
              borderRadius: 8,
              backgroundColor: '#E5484D',
              borderWidth: 2,
              borderColor: '#fff',
            }}
          />
        ) : null}
      </View>
      <Text
        style={[st.profileName, { color: on ? T.primary : T.ink, fontWeight: on ? '900' : '700' }]}
        numberOfLines={1}
      >
        {shortProfileName(name)}
      </Text>
    </TouchableOpacity>
  );
}

const BREAK_PRESETS: {
  id: 'homework' | 'bedtime' | 'metime';
  labelKey:
    | 'familyScreenBreak.presetHomework'
    | 'familyScreenBreak.presetBedtime'
    | 'familyScreenBreak.presetMeTime';
  minutes: number;
  icon: React.ComponentProps<typeof Ionicons>['name'];
}[] = [
  {
    id: 'homework',
    labelKey: 'familyScreenBreak.presetHomework',
    minutes: 30,
    icon: 'book-outline',
  },
  { id: 'bedtime', labelKey: 'familyScreenBreak.presetBedtime', minutes: 60, icon: 'moon-outline' },
  { id: 'metime', labelKey: 'familyScreenBreak.presetMeTime', minutes: 45, icon: 'leaf-outline' },
];
const ROUTINE_STORAGE_KEY = 'moodpals.savedBreakRoutines.v1';
const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
type SavedBreakRoutine = {
  id: string;
  deviceId?: string;
  deviceName: string;
  presetId?: 'homework' | 'bedtime' | 'metime' | null;
  presetLabel: string;
  minutes: number;
  days: string[];
  savedAt: string;
};

/** Starting a timer from a device card: tactile device cards, visual presets, circular dial, and optional routine nudge. */
function StartTimerSheet({
  device,
  members,
  onClose,
  inline = false,
  onChangeDevice,
}: {
  device: FamilyDevice | null;
  members: FamilyChild[];
  onClose: () => void;
  inline?: boolean;
  onChangeDevice?: () => void;
}) {
  const { height: winHeight } = useWindowDimensions();
  const family = useFamilyDevices(!!device);
  const [state] = useBreakState();
  const { isPlus, showPaywall } = usePlus();
  const [pickedDeviceId, setPickedDeviceId] = useState<string | null>(null);
  const [child, setChild] = useState<string | null>(null),
    [minutes, setMinutes] = useState(30),
    [preset, setPreset] = useState<'homework' | 'bedtime' | 'metime' | null>('homework'),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [routinePrompt, setRoutinePrompt] = useState<{
      deviceId: string;
      deviceName: string;
      presetId: 'homework' | 'bedtime' | 'metime' | null;
      presetLabel: string;
      minutes: number;
    } | null>(null),
    [routineDays, setRoutineDays] = useState<string[]>(['Mon', 'Tue', 'Wed', 'Thu', 'Fri']),
    [savedRoutines, setSavedRoutines] = useState<SavedBreakRoutine[]>([]),
    [routineStorageKey, setRoutineStorageKey] = useState<string | null>(null);
  useEffect(() => {
    if (!device) return;
    let active = true;
    setPickedDeviceId(device.id);
    setChild(null);
    setError('');
    setRoutinePrompt(null);
    void AsyncStorage.getItem(LAST_MINUTES_KEY).then((v) => {
      const n = Number(v);
      if (active && n >= 5 && n <= 180) {
        const rounded = Math.round(n / 5) * 5;
        setMinutes(rounded);
        const match = BREAK_PRESETS.find((p) => p.minutes === rounded);
        setPreset(match ? match.id : null);
      }
    });
    void supabase.auth
      .getSession()
      .then(async ({ data }) => {
        const uid = data?.session?.user?.id;
        if (!active) return;
        if (!uid) {
          setRoutineStorageKey(null);
          setSavedRoutines([]);
          return;
        }
        const key = `${ROUTINE_STORAGE_KEY}.${uid}`;
        setRoutineStorageKey(key);
        const raw = await AsyncStorage.getItem(key);
        if (!active) return;
        if (!raw) return setSavedRoutines([]);
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setSavedRoutines(
            parsed.map((item: any, idx: number) => ({
              ...item,
              id:
                typeof item?.id === 'string' && item.id
                  ? item.id
                  : typeof item?.savedAt === 'string' && item.savedAt
                    ? `legacy-${item.savedAt}-${idx}`
                    : `legacy-${idx}`,
            }))
          );
        }
      })
      .catch(() => {
        if (active) setSavedRoutines([]);
      });
    return () => {
      active = false;
    };
  }, [device?.id]);
  if (!device) return null;
  const phoneDevice: FamilyDevice = {
    id: PHONE,
    name: tr('familyScreenBreak.thisIPhone'),
    device_type: 'iphone',
    status: 'active',
    auth_status: state?.authorized ? 'approved' : 'unknown',
    auth_kind: null,
    selection_count: state?.selectionCount || 0,
    restricted: !!state?.manualLock,
    last_sync_at: null,
    recovery_code: '',
    created_at: '',
  };
  const allDevices = [phoneDevice, ...family.devices.filter((d) => d.status === 'active')];
  const switchableDevices = allDevices.filter(
    (d) =>
      d.id === device.id ||
      (d.auth_status === 'approved' && d.selection_count > 0 && !family.offline.includes(d.id))
  );
  const pickedAvailable = switchableDevices.find((d) => d.id === pickedDeviceId);
  const pickedUnavailable = !!pickedDeviceId && pickedDeviceId !== device.id && !pickedAvailable;
  const activeDevice =
    pickedAvailable ||
    (pickedUnavailable ? allDevices.find((d) => d.id === pickedDeviceId) || device : device);
  const now = Date.now(),
    phone = state?.session?.status === 'active' ? state.session.childId : undefined;
  const onPhone = activeDevice.id === PHONE,
    phoneRun = onPhone && state?.session?.status === 'active' ? state.session : undefined;
  const session = onPhone
    ? phoneRun
      ? { child_id: phoneRun.childId, deadline_at: new Date(phoneRun.deadline).toISOString() }
      : undefined
    : family.sessions.find(
        (x) => x.family_device_id === activeDevice.id && Date.parse(x.deadline_at) > now
      );
  const busyElsewhere = (id: string) => id === phone || !!deviceInUse(id, family, now);
  const sel =
    child && !busyElsewhere(child) ? child : members.find((c) => !busyElsewhere(c.id))?.id;
  const who = (id: string) =>
    members.find((c) => c.id === id)?.name || tr('familyScreenBreak.someoneFallback');
  const activePresetObj = BREAK_PRESETS.find((p) => p.id === preset);
  const saveRoutine = async () => {
    if (!routinePrompt) {
      onClose();
      return;
    }
    try {
      let key = routineStorageKey;
      if (!key) {
        const { data } = await supabase.auth.getSession();
        const uid = data?.session?.user?.id;
        if (uid) {
          key = `${ROUTINE_STORAGE_KEY}.${uid}`;
          setRoutineStorageKey(key);
        }
      }
      if (!key) {
        onClose();
        return;
      }
      const entry: SavedBreakRoutine = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        deviceId: routinePrompt.deviceId,
        deviceName: routinePrompt.deviceName,
        presetId: routinePrompt.presetId,
        presetLabel: routinePrompt.presetLabel,
        minutes: routinePrompt.minutes,
        days: routineDays,
        savedAt: new Date().toISOString(),
      };
      const existingRaw = await AsyncStorage.getItem(key);
      const existing: SavedBreakRoutine[] = existingRaw ? JSON.parse(existingRaw) : [];
      const next = [entry, ...existing];
      await AsyncStorage.setItem(key, JSON.stringify(next));
      setSavedRoutines(next);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch {}
    onClose();
  };
  const removeRoutine = (id: string) => {
    if (!id || !routineStorageKey) return;
    const next = savedRoutines.filter((r) => r.id !== id);
    setSavedRoutines(next);
    void AsyncStorage.setItem(routineStorageKey, JSON.stringify(next)).catch(() => {});
  };
  const applyRoutine = (r: SavedBreakRoutine) => {
    setMinutes(r.minutes);
    const match = BREAK_PRESETS.find((p) => p.id === r.presetId || p.minutes === r.minutes);
    setPreset(match ? match.id : null);
    if (r.deviceId) {
      if (switchableDevices.some((d) => d.id === r.deviceId)) {
        setPickedDeviceId(r.deviceId);
        setError('');
      } else {
        setPickedDeviceId(r.deviceId);
        setError(tr('familyScreenBreak.routineDeviceUnavailable', { device: r.deviceName }));
      }
    }
    void Haptics.selectionAsync().catch(() => {});
  };
  const start = async () => {
    if (!sel || busy || pickedUnavailable) return;
    setBusy(true);
    setError('');
    try {
      if (onPhone) {
        const reply = sendBreakCommand('start', { childId: sel, minutes, replace: !!session });
        if (!reply.ok) {
          if (reply.code === 'plus') showPaywall('screenBreak');
          throw new Error(reply.error || tr('familyScreenBreak.somethingWentWrongTryAgain'));
        }
        void syncScreenBreak(isPlus);
      } else
        await deviceCommand(activeDevice.id, 'START_SESSION', {
          minutes,
          child: sel,
          replace: !!session,
        });
      void AsyncStorage.setItem(LAST_MINUTES_KEY, String(minutes));
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      setRoutinePrompt({
        deviceId: activeDevice.id,
        deviceName: activeDevice.name,
        presetId: preset,
        presetLabel: activePresetObj
          ? tr(activePresetObj.labelKey)
          : tr('familyScreenBreak.screenBreakLabel'),
        minutes,
      });
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const routineContent = routinePrompt ? (
    <View style={{ alignSelf: 'stretch', alignItems: 'center', gap: 14, paddingTop: 4 }}>
      <View style={st.hubHalo}>
        <SuperdotMascot id="joy" size={62} />
      </View>
      <View style={{ alignItems: 'center', gap: 4 }}>
        <Text style={st.sheetTitle} numberOfLines={2}>
          {tr('familyScreenBreak.makeRoutineTitle', { name: routinePrompt.presetLabel })}
        </Text>
        <Text style={[st.sub, { textAlign: 'center', paddingHorizontal: 10 }]}>
          {tr('familyScreenBreak.makeRoutineSub')}
        </Text>
      </View>
      <View style={st.hubRoutineCard}>
        <View style={st.hubRoutineRow}>
          <Ionicons name="tablet-portrait-outline" size={18} color="#2F9E8F" />
          <Text style={st.hubRoutineText}>
            {routinePrompt.deviceName} · {formatDuration(routinePrompt.minutes * 60)}
          </Text>
        </View>
        <View style={st.hubDayRow}>
          {WEEKDAY_LABELS.map((day) => {
            const on = routineDays.includes(day);
            return (
              <TouchableOpacity
                key={day}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                onPress={() =>
                  setRoutineDays((prev) =>
                    prev.includes(day)
                      ? prev.length > 1
                        ? prev.filter((d) => d !== day)
                        : prev
                      : [...prev, day]
                  )
                }
                style={[st.hubDayPill, on && st.hubDayPillOn]}
              >
                <Text style={[st.hubDayText, on && st.hubDayTextOn]}>{day}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>
      <TouchableOpacity
        accessibilityRole="button"
        onPress={() => void saveRoutine()}
        style={[st.hubPrimaryCta, { alignSelf: 'stretch' }]}
      >
        <Text style={st.ctaText}>{tr('familyScreenBreak.saveDailyRoutine')}</Text>
      </TouchableOpacity>
      <TouchableOpacity
        accessibilityRole="button"
        onPress={onClose}
        style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 14 }}
      >
        <Text style={st.hubSecondaryLink}>{tr('familyScreenBreak.keepOneTimeBreak')}</Text>
      </TouchableOpacity>
    </View>
  ) : null;
  const content = routineContent || (
    <>
      <View style={st.hubHalo}>
        <SuperdotMascot id="calm" size={58} />
      </View>
      <Text style={st.sheetTitle} numberOfLines={1}>
        {tr('familyScreenBreak.pickDeviceAndBreak')}
      </Text>
      {switchableDevices.length > 1 || pickedUnavailable ? (
        <View style={st.hubDeviceGrid}>
          {switchableDevices.map((d) => {
            const on = !pickedUnavailable && d.id === activeDevice.id;
            return (
              <TouchableOpacity
                key={d.id}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                disabled={busy}
                onPress={() => {
                  setPickedDeviceId(d.id);
                  setError('');
                  void Haptics.selectionAsync().catch(() => {});
                }}
                style={[st.hubDeviceCard, on && st.hubDeviceCardOn]}
              >
                <View style={st.hubDeviceCardTop}>
                  <View style={[st.hubDeviceIcon, on && st.hubDeviceIconOn]}>
                    <Ionicons
                      name={
                        d.device_type === 'ipad'
                          ? 'tablet-portrait-outline'
                          : 'phone-portrait-outline'
                      }
                      size={20}
                      color={on ? '#fff' : '#2F9E8F'}
                    />
                  </View>
                  <View style={[st.hubStatusBadge, on && st.hubStatusBadgeOn]}>
                    <Text style={[st.hubStatusText, on && st.hubStatusTextOn]}>
                      {tr('familyScreenBreak.readyStatus')}
                    </Text>
                  </View>
                </View>
                <Text style={st.hubDeviceName} numberOfLines={1}>
                  {d.name}
                </Text>
                <Ionicons
                  name={on ? 'checkmark-circle' : 'ellipse-outline'}
                  size={18}
                  color={on ? '#2F9E8F' : '#BFD9CC'}
                  style={st.hubDeviceCheck}
                />
              </TouchableOpacity>
            );
          })}
        </View>
      ) : inline && onChangeDevice ? (
        <TouchableOpacity
          accessibilityRole="button"
          disabled={busy}
          onPress={onChangeDevice}
          style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 12 }}
        >
          <Text style={{ color: '#2F9E8F', fontWeight: '800' }}>
            {tr('familyScreenBreak.changeDevice')}
          </Text>
        </TouchableOpacity>
      ) : null}
      <View style={st.chips}>
        {members.map((c) => (
          <Chip
            key={c.id}
            label={c.name}
            on={c.id === sel}
            disabled={busyElsewhere(c.id)}
            onPress={() => setChild(c.id)}
          />
        ))}
      </View>
      {savedRoutines.length > 0 ? (
        <View style={{ alignSelf: 'stretch', gap: 6 }}>
          <Text style={{ fontSize: 11, fontWeight: '800', color: '#5D556E' }}>
            {tr('familyScreenBreak.savedRoutines')}
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 8 }}
          >
            {savedRoutines.map((r) => (
              <View
                key={r.id || r.savedAt}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  backgroundColor: '#EBF9F3',
                  borderRadius: 14,
                  borderWidth: 1,
                  borderColor: '#CDEBDD',
                  paddingLeft: 10,
                  paddingRight: 4,
                  minHeight: 36,
                  gap: 6,
                }}
              >
                <TouchableOpacity
                  accessibilityRole="button"
                  onPress={() => applyRoutine(r)}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 6 }}
                >
                  <Ionicons name="repeat" size={14} color="#2F9E8F" />
                  <Text style={{ fontSize: 12, fontWeight: '800', color: '#2A1E3D' }}>
                    {r.presetLabel} · {r.minutes}m
                  </Text>
                  <Text style={{ fontSize: 11, fontWeight: '700', color: '#5D556E' }}>
                    ({r.days.slice(0, 3).join('/')})
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={tr('common.close')}
                  onPress={() => removeRoutine(r.id)}
                  hitSlop={8}
                  style={{ padding: 4 }}
                >
                  <Ionicons name="close" size={14} color="#5D556E" />
                </TouchableOpacity>
              </View>
            ))}
          </ScrollView>
        </View>
      ) : null}
      <View style={st.hubPresetRow}>
        {BREAK_PRESETS.map((p) => {
          const on = preset === p.id && minutes === p.minutes;
          return (
            <TouchableOpacity
              key={p.id}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              onPress={() => {
                setPreset(p.id);
                setMinutes(p.minutes);
                void Haptics.selectionAsync().catch(() => {});
              }}
              style={[st.hubPresetCard, on && st.hubPresetCardOn]}
            >
              <Ionicons name={p.icon} size={17} color={on ? '#fff' : '#2A1E3D'} />
              <Text style={[st.hubPresetTitle, on && { color: '#fff' }]} numberOfLines={1}>
                {tr(p.labelKey)}
              </Text>
              <Text style={[st.hubPresetMins, on && { color: '#D7F3EC' }]}>{p.minutes}m</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      {session ? (
        <ReplaceNote name={who(session.child_id)} ms={Date.parse(session.deadline_at) - now} />
      ) : null}
      <DurationRing
        minutes={minutes}
        onChange={(m) => {
          setMinutes(m);
          const match = BREAK_PRESETS.find((p) => p.minutes === m);
          setPreset(match ? match.id : null);
        }}
        min={5}
        max={180}
      />
      <TouchableOpacity
        accessibilityRole="button"
        disabled={busy || !sel || pickedUnavailable}
        onPress={() => void start()}
        style={[
          st.hubPrimaryCta,
          { alignSelf: 'stretch' },
          (busy || !sel || pickedUnavailable) && { opacity: 0.5 },
        ]}
      >
        {busy ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={st.ctaText} numberOfLines={1}>
            {tr('familyScreenBreak.startBreakOnDevice', {
              duration: formatDuration(minutes * 60),
              device: activeDevice.name,
            })}
          </Text>
        )}
      </TouchableOpacity>
      {error ? <Text style={[st.sub, { color: red, textAlign: 'center' }]}>{error}</Text> : null}
    </>
  );
  if (inline) return <View style={{ alignItems: 'center', gap: 14, padding: 8 }}>{content}</View>;
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(29,43,51,0.3)' }}>
        <TouchableOpacity
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityLabel={tr('common.close')}
        />
        <SwipeSheet onClose={onClose}>
          <View style={[st.sheet, { alignItems: 'center', maxHeight: winHeight * 0.88 }]}>
            <View style={{ width: 38, height: 5, borderRadius: 3, backgroundColor: '#D2DAD6' }} />
            <ScrollView
              style={{ alignSelf: 'stretch' }}
              contentContainerStyle={{ alignItems: 'center', gap: 14, paddingBottom: 8 }}
              showsVerticalScrollIndicator={false}
              bounces={false}
            >
              {content}
            </ScrollView>
          </View>
        </SwipeSheet>
      </View>
    </Modal>
  );
}

// Global quick action: use the existing timer form and native/device command
// workflow, without changing the underlying tab or creating another timer API.
export function QuickFamilyBreak({ onDone, onSetup }: { onDone: () => void; onSetup: () => void }) {
  const [members, setMembers] = useState<FamilyChild[] | null>(null);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const family = useFamilyDevices(screenBreakSupported);
  const [state] = useBreakState();
  const guest = useIsGuest();
  useEffect(() => {
    if (guest || !screenBreakSupported) return;
    let live = true;
    void loadChildren()
      .then((list) => {
        if (live) {
          const m = list.filter((c) => !c.watch_only);
          setMembers(m);
          setBreakChildren(m.map((c) => ({ id: c.id, name: c.name })));
        }
      })
      .catch(() => {
        if (live) setError(tr('familyScreenBreak.unableToLoadFamilyMembers'));
      });
    return () => {
      live = false;
    };
  }, [guest]);
  const phone: FamilyDevice = {
    id: PHONE,
    name: tr('familyScreenBreak.thisIPhone'),
    device_type: 'iphone',
    status: 'active',
    auth_status: state?.authorized ? 'approved' : 'unknown',
    auth_kind: null,
    selection_count: state?.selectionCount || 0,
    restricted: !!state?.manualLock,
    last_sync_at: null,
    recovery_code: '',
    created_at: '',
  };
  const devices = [phone, ...family.devices.filter((d) => d.status === 'active')];
  const ready = (d: FamilyDevice) =>
    d.auth_status === 'approved' && d.selection_count > 0 && !family.offline.includes(d.id);
  const device = devices.find((d) => d.id === selected && ready(d));
  const setup = (detail: string) => (
    <View style={{ gap: 14, padding: 10 }}>
      <Text style={st.body}>{detail}</Text>
      <TouchableOpacity accessibilityRole="button" onPress={onSetup} style={st.cta}>
        <Text style={st.ctaText}>{tr('familyScreenBreak.openFamily')}</Text>
      </TouchableOpacity>
    </View>
  );
  if (guest) return setup(tr('familyScreenBreak.createAccountScreenBreaksPitch'));
  if (!screenBreakSupported) return setup(tr('familyScreenBreak.needsLatestBuild'));
  if (error) return setup(error);
  if (!members || !family.loaded)
    return <ActivityIndicator color={T.primary} style={{ padding: 30 }} />;
  if (!members.length) return setup(tr('familyScreenBreak.addMemberBeforeBreak'));
  if (device)
    return (
      <StartTimerSheet
        key={device.id}
        device={device}
        members={members}
        inline
        onChangeDevice={() => setSelected(null)}
        onClose={onDone}
      />
    );
  return (
    <View style={{ gap: 14, alignItems: 'center' }}>
      <View style={st.hubHalo}>
        <SuperdotMascot id="calm" size={62} />
      </View>
      <View style={{ alignItems: 'center', gap: 4 }}>
        <Text style={st.sheetTitle}>{tr('familyScreenBreak.pickDeviceAndBreak')}</Text>
        <Text style={[st.sub, { textAlign: 'center' }]}>
          {tr('familyScreenBreak.chooseDeviceThenBreak')}
        </Text>
      </View>
      <View style={st.hubDeviceGrid}>
        {[...devices]
          .sort((a, b) => Number(b.id === family.defaultId) - Number(a.id === family.defaultId))
          .map((d) => {
            const isReady = ready(d);
            const isOffline = family.offline.includes(d.id);
            const isDefault = d.id === family.defaultId && isReady;
            return (
              <TouchableOpacity
                key={d.id}
                accessibilityRole="button"
                accessibilityLabel={
                  d.name + (isReady ? '' : tr('familyScreenBreak.commaSetupNeeded'))
                }
                onPress={() => {
                  void Haptics.selectionAsync().catch(() => {});
                  if (isReady) setSelected(d.id);
                  else onSetup();
                }}
                style={[st.hubDeviceCard, isDefault && st.hubDeviceCardOn]}
              >
                <View style={st.hubDeviceCardTop}>
                  <View style={[st.hubDeviceIcon, isDefault && st.hubDeviceIconOn]}>
                    <Ionicons
                      name={
                        d.device_type === 'ipad'
                          ? 'tablet-portrait-outline'
                          : 'phone-portrait-outline'
                      }
                      size={21}
                      color={isDefault ? '#fff' : '#2F9E8F'}
                    />
                  </View>
                  <View
                    style={[
                      st.hubStatusBadge,
                      isOffline
                        ? st.hubStatusOffline
                        : !isReady
                          ? st.hubStatusSetup
                          : isDefault
                            ? st.hubStatusBadgeOn
                            : null,
                    ]}
                  >
                    <Text
                      style={[
                        st.hubStatusText,
                        isOffline
                          ? { color: '#9F2B46' }
                          : !isReady
                            ? { color: '#5D459B' }
                            : isDefault
                              ? st.hubStatusTextOn
                              : null,
                      ]}
                    >
                      {isOffline
                        ? tr('familyScreenBreak.offlineBadge')
                        : isReady
                          ? isDefault
                            ? tr('familyScreenBreak.defaultDevice')
                            : tr('familyScreenBreak.readyStatus')
                          : tr('familyScreenBreak.setupBadge')}
                    </Text>
                  </View>
                </View>
                <Text style={st.hubDeviceName} numberOfLines={1}>
                  {d.name}
                </Text>
                <Text style={st.hubDeviceSub} numberOfLines={1}>
                  {isReady
                    ? tr('familyScreenBreak.tapToStartBreak')
                    : tr('socialHrv.finishSetupCta')}
                </Text>
              </TouchableOpacity>
            );
          })}
        <TouchableOpacity
          accessibilityRole="button"
          onPress={onSetup}
          style={[st.hubDeviceCard, st.hubPairCard]}
        >
          <View style={st.hubPairIcon}>
            <Ionicons name="add" size={22} color="#2F9E8F" />
          </View>
          <Text style={st.hubDeviceName}>{tr('familyScreenBreak.pairDeviceCard')}</Text>
          <Text style={st.hubDeviceSub} numberOfLines={1}>
            {tr('familyScreenBreak.pairDeviceSub')}
          </Text>
        </TouchableOpacity>
      </View>
      <View style={st.hubFallbackNote}>
        <Ionicons name="phone-portrait-outline" size={16} color="#2F9E8F" />
        <Text style={st.hubFallbackText}>{tr('familyScreenBreak.phoneOnlyFallback')}</Text>
      </View>
    </View>
  );
}

/** The family device a member's timer runs or is starting on. */
function deviceInUse(
  childId: string,
  family: { sessions: RemoteSession[]; commands: DeviceCommand[] },
  now = Date.now()
) {
  return (
    family.sessions.find((x) => x.child_id === childId && Date.parse(x.deadline_at) > now)
      ?.family_device_id ||
    family.commands.find(
      (c) =>
        c.type === 'START_SESSION' &&
        (c.status === 'pending' || c.status === 'delivered') &&
        c.child_id === childId
    )?.device_id
  );
}

const minLeft = (ms: number) =>
  tr('familyScreenBreak.minLeft', { count: Math.max(1, Math.ceil(ms / 60000)) });
/** Shown above Start when another member's timer runs on the chosen device: starting ends it. */
function ReplaceNote({ name, ms }: { name: string; ms: number }) {
  return (
    <View
      style={st.replaceNote}
      accessible
      accessibilityLabel={tr('familyScreenBreak.timerRunningStartingEndsItA11y', {
        name,
        time: minLeft(ms),
      })}
    >
      <Ionicons name="timer-outline" size={22} color="#B7791F" />
      <View style={{ flex: 1 }}>
        <Text style={st.rowTitle}>{tr('familyScreenBreak.timerIsRunningTitle', { name })}</Text>
        <Text style={st.sub}>
          {tr('familyScreenBreak.minLeftStartingEndsIt', { time: minLeft(ms) })}
        </Text>
      </View>
    </View>
  );
}

function AddChild({ onAdded }: { onAdded: (id?: string) => void }) {
  const [name, setName] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  async function add() {
    const clean = name.replace(/\s+/g, ' ').trim();
    if (!clean || busy) return;
    setBusy(true);
    setError('');
    const { data, error: e } = await supabase.rpc('family_add_child', { p_name: clean });
    setBusy(false);
    if (e) {
      setError(e.code === 'P0001' ? e.message : tr('familyScreenBreak.unableToAddCheckConnection'));
      return;
    }
    setName('');
    onAdded((data as { id?: string } | null)?.id);
  }
  const first = name.trim().slice(0, 1).toUpperCase(),
    k = (first.charCodeAt(0) || 0) % TINTS.length,
    ok = !!name.trim() && !busy;
  return (
    <View
      style={{
        gap: 14,
        backgroundColor: '#DDF3E6',
        borderRadius: 30,
        padding: 18,
        borderWidth: 2,
        borderColor: '#fff',
      }}
    >
      <View style={{ alignItems: 'center', gap: 8 }}>
        <View
          style={{
            width: 96,
            height: 96,
            borderRadius: 48,
            borderWidth: 5,
            borderColor: first ? TINT_INK[k] : T.primary,
            backgroundColor: first ? TINTS[k] : '#fff',
            alignItems: 'center',
            justifyContent: 'center',
            shadowColor: first ? TINT_INK[k] : '#1F7E5A',
            shadowOpacity: 0.45,
            shadowRadius: 0,
            shadowOffset: { width: 0, height: 6 },
          }}
        >
          {first ? (
            <Text style={{ fontSize: 40, fontWeight: '900', color: TINT_INK[k] }}>{first}</Text>
          ) : (
            <Ionicons name="person-add" size={38} color={T.primary} />
          )}
        </View>
        <Text
          accessibilityRole="header"
          style={{ fontSize: 22, fontWeight: '900', color: '#0F4D3A' }}
        >
          {tr('familyScreenBreak.addFamilyMemberX')}
        </Text>
        <Text style={{ fontSize: 13, fontWeight: '700', color: '#3B6B58', textAlign: 'center' }}>
          {tr('familyScreenBreak.justNameAddWatchLater')}
        </Text>
      </View>
      <TextInput
        value={name}
        onChangeText={setName}
        placeholder={tr('familyScreenBreak.theirNamePlaceholder')}
        placeholderTextColor="#9DB3A8"
        maxLength={40}
        autoCapitalize="words"
        returnKeyType="done"
        onSubmitEditing={() => void add()}
        editable={!busy}
        accessibilityLabel={tr('familyScreenBreak.memberNameLabel')}
        style={{
          minHeight: 58,
          borderRadius: 18,
          borderWidth: 2,
          borderColor: name.trim() ? T.primary : '#CFE3D8',
          backgroundColor: '#fff',
          paddingHorizontal: 18,
          fontSize: 19,
          fontWeight: '800',
          color: T.ink,
        }}
      />
      {error ? <Text style={[st.sub, { color: red, fontWeight: '700' }]}>{error}</Text> : null}
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityState={{ disabled: !ok }}
        disabled={!ok}
        onPress={() => {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
          void add();
        }}
        style={{
          minHeight: 58,
          borderRadius: 20,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          backgroundColor: ok ? T.primary : '#BFDCCD',
          shadowColor: ok ? '#1F7E5A' : '#A9C9B8',
          shadowOpacity: 1,
          shadowRadius: 0,
          shadowOffset: { width: 0, height: 5 },
        }}
      >
        {busy ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <>
            <Ionicons name="add-circle" size={22} color="#fff" />
            <Text style={{ color: '#fff', fontSize: 18, fontWeight: '900' }}>
              {tr('familyScreenBreak.addMemberBtn')}
            </Text>
          </>
        )}
      </TouchableOpacity>
    </View>
  );
}

function ChildScreen({
  child,
  children,
  onBack,
  onInsights,
  onChanged,
  onRemoved,
  onOpen,
  inline,
  onChat,
  onSignal,
  onDevices,
  onAddDevice,
  startAt,
}: {
  startAt?: number;
  onDevices?: () => void;
  onAddDevice?: () => void;
  active?: boolean;
  onChat?: (profileId: string) => void;
  onSignal?: (profileId: string) => void;
  onScrollTo?: (windowY: number) => void;
  onSwitch?: (id: string) => void;
  inline?: boolean;
  child: FamilyChild;
  children: FamilyChild[];
  onBack: () => void;
  onInsights: () => void;
  onChanged: () => void;
  onRemoved: () => void;
  onAddWatch?: () => void;
  onOpen?: (id: string) => void;
}) {
  const [watchOpen, setWatchOpen] = useState(false);
  const breakRef = useRef<View>(null);
  const [state, setState] = useBreakState();
  const { isPlus, showPaywall } = usePlus();
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState<string | null>(null),
    [error, setError] = useState(''),
    [minutes, setMinutes] = useState(30),
    [adding, setAdding] = useState(false),
    [extra, setExtra] = useState(15);
  useEffect(() => {
    void AsyncStorage.getItem(LAST_MINUTES_KEY).then((v) => {
      const n = Number(v);
      if (n >= 5 && n <= 180) setMinutes(Math.round(n / 5) * 5);
    });
  }, []);
  const family = useFamilyDevices(screenBreakSupported);
  // The default device is preselected; picking another only applies to this timer.
  const [picked, setPicked] = useState<string | null>(null);
  const session = state?.session;
  // A session whose member record was replaced (same name, old id) is still controllable from that member.
  const orphan =
    !!session &&
    !children.some((c) => c.id === session.childId) &&
    session.childName === child.name;
  // A timer that ran out is just a lock now (the Family header lock); the member goes back to Start.
  const now = useNow(session?.status === 'active');
  const running =
    session && session.status === 'active' && session.deadline * 1000 > now ? session : null;
  const mine = running && (running.childId === child.id || orphan) ? running : null;
  const other = running && running.childId !== child.id && !orphan ? running : null;
  // One device per member: a running (or starting) timer pins the member to its device.
  const busyOn = deviceInUse(child.id, family);
  const inUse = mine ? PHONE : family.devices.some((d) => d.id === busyOn) ? busyOn : undefined;
  const [menuOpen, setMenuOpen] = useState(false),
    [startOpen, setStartOpen] = useState(false),
    [historyOpen, setHistoryOpen] = useState(false),
    [locOpen, setLocOpen] = useState(false);
  useEffect(() => {
    if (inUse) setStartOpen(false);
  }, [!!inUse]);
  const usable = (id: string) =>
    id === PHONE || family.devices.some((d) => d.id === id && d.status === 'active');
  const target =
    inUse ||
    (picked && usable(picked) ? picked : usable(family.defaultId) ? family.defaultId : PHONE);
  const remote = target !== PHONE ? family.devices.find((d) => d.id === target) : undefined;
  const t = Date.now(),
    nameOf = (id: string) =>
      children.find((c) => c.id === id)?.name || tr('familyScreenBreak.someoneFallback');
  const deviceOptions = [
    {
      id: PHONE,
      name: tr('familyScreenBreak.thisIPhone'),
      busy: other ? other.childName + ' · ' + minLeft(other.deadline * 1000 - t) : undefined,
    },
    ...family.devices
      .filter((d) => d.status === 'active')
      .map((d) => {
        const x = family.sessions.find(
          (y) => y.family_device_id === d.id && Date.parse(y.deadline_at) > t
        );
        return {
          id: d.id,
          name: d.name,
          tablet: d.device_type === 'ipad',
          busy: x ? nameOf(x.child_id) + ' · ' + minLeft(Date.parse(x.deadline_at) - t) : undefined,
          note:
            d.auth_status !== 'approved' || !d.selection_count
              ? tr('familyScreenBreak.finishSetupOnDevice')
              : undefined,
        };
      }),
  ];
  const lock = useRef(false);
  const refresh = () => setState(getBreakState());
  useEffect(() => {
    void syncScreenBreak(isPlus).then(refresh);
  }, [child.id]);

  function run(action: BreakAction, extra: { minutes?: number; replace?: boolean } = {}) {
    if (lock.current) return;
    lock.current = true;
    setBusy(action);
    setError('');
    try {
      const reply = sendBreakCommand(action, {
        childId: child.id,
        minutes: extra.minutes,
        replace: extra.replace,
        session: action === 'start' ? undefined : mine || undefined,
      });
      if (reply.state) setState(reply.state);
      if (!reply.ok) {
        if (reply.code === 'plus') showPaywall('screenBreak');
        else if (reply.code === 'entitlement') void syncScreenBreak(isPlus).then(refresh);
        setError(reply.error || tr('familyScreenBreak.somethingWentWrongTryAgain'));
      } else void syncScreenBreak(isPlus);
    } finally {
      lock.current = false;
      setBusy(null);
    }
  }
  async function authorize() {
    setBusy('auth');
    setError('');
    try {
      await requestScreenTimeAccess();
    } catch (e: any) {
      setError(
        e?.message?.includes('cancel') ? '' : tr('familyScreenBreak.screenTimeAccessNotAllowed')
      );
    }
    setBusy(null);
    refresh();
  }
  async function pick() {
    setBusy('pick');
    try {
      await pickBreakApps();
    } catch {
      setError(tr('familyScreenBreak.unableToOpenAppPicker'));
    }
    setBusy(null);
    refresh();
  }
  useEffect(() => {
    if (startAt && !inUse) setStartOpen(true);
  }, [startAt]);
  const { width: winW } = useWindowDimensions();
  const CARD_W = 184,
    GAP = 12,
    SIDE = (winW - CARD_W) / 2;
  const carRef = useRef<ScrollView>(null);
  type DevCard = {
    id: string;
    name: string;
    tablet: boolean;
    busyName?: string;
    busyMs?: number;
    stop?: () => void;
    setup?: boolean;
    apps: number;
    locked: boolean;
    pending?: boolean;
    offline?: boolean;
  };
  const devCards: DevCard[] = [
    {
      id: PHONE,
      name: tr('familyScreenBreak.thisIPhone'),
      tablet: false,
      apps: state?.selectionCount || 0,
      locked: !!state?.manualLock,
      setup: !state?.authorized || !state?.selectionCount,
      ...(other
        ? {
            busyName: other.childName,
            busyMs: other.deadline * 1000 - t,
            stop: () => {
              const r = sendBreakCommand('cancel', { childId: other.childId, session: other });
              if (r.state) setState(r.state);
              if (!r.ok) setError(r.error || tr('familyScreenBreak.somethingWentWrongTryAgain'));
              else void syncScreenBreak(isPlus);
            },
          }
        : {}),
    },
    ...family.devices
      .filter((d) => d.status === 'active')
      .map((d) => {
        const x = family.sessions.find(
          (y) => y.family_device_id === d.id && Date.parse(y.deadline_at) > t
        );
        return {
          id: d.id,
          name: d.name,
          tablet: d.device_type === 'ipad',
          apps: d.selection_count || 0,
          setup: d.auth_status !== 'approved' || !d.selection_count,
          locked: d.restricted,
          offline: family.offline.includes(d.id),
          pending: family.commands.some(
            (c) =>
              c.device_id === d.id &&
              (c.type === 'LOCK_APPS' || c.type === 'UNLOCK_APPS') &&
              (c.status === 'pending' || c.status === 'delivered')
          ),
          ...(x && x.child_id !== child.id
            ? {
                busyName: nameOf(x.child_id),
                busyMs: Date.parse(x.deadline_at) - t,
                stop: () => {
                  void deviceCommand(d.id, 'END_SESSION').catch((e: any) => setError(e.message));
                },
              }
            : {}),
        };
      }),
  ];
  const selIdx = Math.max(
    0,
    devCards.findIndex((c) => c.id === target)
  );
  const sel = devCards[selIdx];
  async function startRemote(id: string) {
    setBusy('remote');
    setError('');
    try {
      void AsyncStorage.setItem(LAST_MINUTES_KEY, String(minutes));
      await deviceCommand(id, 'START_SESSION', { minutes, child: child.id });
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    } catch (e: any) {
      if (/trial|Plus/i.test(e.message)) showPaywall('screenBreak');
      setError(e.message);
    } finally {
      setBusy(null);
    }
  }
  const startNow = () => {
    if (sel.busyName) return;
    if (sel.id !== PHONE) {
      void startRemote(sel.id);
      return;
    }
    if (!state?.authorized) {
      void authorize();
      return;
    }
    if (!(state?.selectionCount || 0)) {
      void pick();
      return;
    }
    void AsyncStorage.setItem(LAST_MINUTES_KEY, String(minutes));
    run('start', { minutes });
  };
  const chosen = minutes;
  const validMinutes = Number.isFinite(chosen) && chosen >= 1 && chosen <= 720;

  const startRow = (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={tr('familyScreenBreak.startScreenBreakFor', { name: child.name })}
      accessibilityHint={tr('familyScreenBreak.pickDurationAndDeviceHint')}
      onPress={() => {
        void Haptics.selectionAsync();
        setStartOpen(true);
      }}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}
    >
      <View
        style={{
          width: 40,
          height: 40,
          borderRadius: 12,
          backgroundColor: SB + '1F',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Ionicons name="timer" size={21} color={SB} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 15, fontWeight: '900', color: T.ink }}>
          {tr('familyScreenBreak.screenBreakTitle')}
        </Text>
        <Text style={{ fontSize: 12, color: T.muted }} numberOfLines={1}>
          {formatDuration(minutes * 60)} ·{' '}
          {deviceOptions.find((d) => d.id === target)?.name || tr('familyScreenBreak.thisIPhone')}
        </Text>
      </View>
      <View
        style={{
          height: 40,
          paddingHorizontal: 16,
          borderRadius: 20,
          backgroundColor: SB + '1F',
          flexDirection: 'row',
          alignItems: 'center',
          gap: 5,
        }}
      >
        <Ionicons name="play" size={13} color={SB} />
        <Text style={{ fontSize: 13, fontWeight: '800', color: SB }}>
          {tr('familyScreenBreak.start')}
        </Text>
      </View>
    </TouchableOpacity>
  );
  return (
    <View style={{ gap: 14 }}>
      {inline ? null : <Back label={tr('familyScreenBreak.familyTitle')} onPress={onBack} />}
      {inline ? (
        <View style={{ alignItems: 'center', gap: 8, paddingTop: 0 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch' }}>
            <View style={{ width: 44 }} />
            <Text
              style={[
                st.heroTitle,
                { flex: 1, textAlign: 'center', fontSize: 26, lineHeight: 32, color: T.ink },
              ]}
              numberOfLines={1}
              accessibilityRole="header"
            >
              {child.name}
            </Text>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={tr('familyScreenBreak.moreForChild', { name: child.name })}
              onPress={() => {
                void Haptics.selectionAsync();
                setMenuOpen(true);
              }}
              style={st.roundBtn}
            >
              <Ionicons name="ellipsis-horizontal" size={20} color={T.primary} />
            </TouchableOpacity>
          </View>
        </View>
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={[st.avatar, { width: 52, height: 52, borderRadius: 26 }]}>
            <Text style={[st.avatarText, { fontSize: 22 }]}>
              {child.name.slice(0, 1).toUpperCase()}
            </Text>
          </View>
          <Text style={[st.title, { flex: 1 }]} numberOfLines={1}>
            {child.name}
          </Text>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={tr('familyScreenBreak.editChildA11y', { name: child.name })}
            onPress={() => setEditing(true)}
            style={st.editBtn}
          >
            <Text style={st.editBtnText}>{tr('common.edit')}</Text>
          </TouchableOpacity>
        </View>
      )}
      <EditMemberSheet
        visible={editing}
        child={child}
        children={children}
        onClose={() => setEditing(false)}
        onChanged={onChanged}
        onRemoved={() => {
          setEditing(false);
          onRemoved();
        }}
      />
      {FEATURE_FLAGS.childMoodProfiles && inline && child.profile_user_id ? (
        <KidMoodCard
          profileId={child.profile_user_id}
          name={shortProfileName(child.name)}
          onSignal={onSignal ? () => onSignal(child.profile_user_id!) : undefined}
          onChat={onChat ? () => onChat(child.profile_user_id!) : undefined}
          onLocation={FEATURE_FLAGS.childLocationTracking ? () => setLocOpen(true) : undefined}
        />
      ) : null}
      <View ref={breakRef} collapsable={false} />
      {!screenBreakSupported ? (
        <View style={st.card}>
          <Text style={st.body}>{tr('familyScreenBreak.needsLatestBuild')}</Text>
        </View>
      ) : inUse ? (
        remote ? (
          <RemoteTimer
            hideRing={!inUse}
            child={child}
            children={children}
            device={remote}
            family={family}
            minutes={minutes}
            setMinutes={setMinutes}
            onOpen={onOpen}
            onPlan={() => showPaywall('screenBreak')}
          />
        ) : mine ? (
          <View>
            <TimerHero
              remainingMs={mine.deadline * 1000 - now}
              grantedSec={mine.grantedSeconds}
              endsAt={mine.deadline}
              name={child.name}
              device={tr('familyScreenBreak.thisIPhone')}
              disabled={!!busy}
              onAdd={() => {
                setExtra(15);
                setAdding(true);
              }}
              onEnd={() => run('cancel')}
            />
            <Modal
              visible={adding}
              transparent
              animationType="slide"
              onRequestClose={() => setAdding(false)}
            >
              <View
                style={{
                  flex: 1,
                  justifyContent: 'flex-end',
                  backgroundColor: 'rgba(29,43,51,0.3)',
                }}
              >
                <TouchableOpacity
                  style={StyleSheet.absoluteFill}
                  onPress={() => setAdding(false)}
                  accessibilityLabel={tr('common.close')}
                />
                <SwipeSheet onClose={() => setAdding(false)}>
                  <View style={[st.sheet, { alignItems: 'center' }]}>
                    <View
                      style={{ width: 38, height: 5, borderRadius: 3, backgroundColor: '#D2DAD6' }}
                    />
                    <Text style={st.sheetTitle}>Add time for {child.name}</Text>
                    <DurationRing
                      minutes={extra}
                      onChange={setExtra}
                      min={5}
                      max={120}
                      prefix="+"
                    />
                    <TouchableOpacity
                      accessibilityRole="button"
                      disabled={!!busy}
                      onPress={() => {
                        setAdding(false);
                        run('addTime', { minutes: extra });
                      }}
                      style={[st.cta, { alignSelf: 'stretch' }]}
                    >
                      <Text style={st.ctaText}>Add {formatDuration(extra * 60)}</Text>
                    </TouchableOpacity>
                  </View>
                </SwipeSheet>
              </View>
            </Modal>
          </View>
        ) : null
      ) : (
        <>
          {inline ? null : startRow}
          <Modal
            visible={startOpen}
            transparent
            animationType="slide"
            onRequestClose={() => setStartOpen(false)}
          >
            <View
              style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(29,43,51,0.3)' }}
            >
              <TouchableOpacity
                style={StyleSheet.absoluteFill}
                onPress={() => setStartOpen(false)}
                accessibilityLabel={tr('common.close')}
              />
              <SwipeSheet onClose={() => setStartOpen(false)}>
                <View style={st.sheet}>
                  <View
                    style={{
                      width: 38,
                      height: 5,
                      borderRadius: 3,
                      backgroundColor: '#D2DAD6',
                      alignSelf: 'center',
                    }}
                  />
                  <Text style={[st.sheetTitle, { textAlign: 'center' }]} accessibilityRole="header">
                    {child.name}
                  </Text>
                  <View style={{ alignItems: 'center' }}>
                    <DurationRing minutes={minutes} onChange={setMinutes} min={5} max={180} />
                  </View>
                  <ScrollView
                    ref={carRef}
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    decelerationRate="fast"
                    snapToOffsets={devCards.map((_, i) => i * (CARD_W + GAP))}
                    onLayout={() =>
                      carRef.current?.scrollTo({ x: selIdx * (CARD_W + GAP), animated: false })
                    }
                    onMomentumScrollEnd={(e) => {
                      const i = Math.round(e.nativeEvent.contentOffset.x / (CARD_W + GAP));
                      const c = devCards[Math.min(devCards.length - 1, i)];
                      if (c && c.id !== target) {
                        void Haptics.selectionAsync();
                        setPicked(c.id);
                      }
                    }}
                    style={{ marginHorizontal: -22 }}
                    contentContainerStyle={{
                      paddingLeft: SIDE,
                      paddingRight: onAddDevice ? Math.max(0, SIDE - GAP - 64) : SIDE,
                      paddingVertical: 6,
                    }}
                  >
                    {devCards.map((c, i) => {
                      const on = i === selIdx,
                        busy = !!c.busyName;
                      return (
                        <TouchableOpacity
                          key={c.id}
                          activeOpacity={0.9}
                          onPress={() => {
                            carRef.current?.scrollTo({ x: i * (CARD_W + GAP) });
                            setPicked(c.id);
                          }}
                          accessibilityRole="button"
                          accessibilityState={{ selected: on }}
                          accessibilityLabel={
                            c.name +
                            (busy
                              ? tr('familyScreenBreak.commaInUseByWithTime', {
                                  name: c.busyName ?? '',
                                  time: minLeft(c.busyMs!),
                                })
                              : c.locked
                                ? tr('familyScreenBreak.commaLocked')
                                : c.setup
                                  ? tr('familyScreenBreak.commaFinishSetup')
                                  : '')
                          }
                          style={{
                            width: CARD_W,
                            height: 168,
                            marginRight: i < devCards.length - 1 || onAddDevice ? GAP : 0,
                            borderRadius: 22,
                            backgroundColor: busy ? '#F4F3F7' : '#fff',
                            borderWidth: on ? 3 : 1.5,
                            borderColor: busy ? '#C9C5D3' : on ? SB : '#ECEAF2',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 4,
                            padding: 10,
                            opacity: on ? 1 : 0.55,
                          }}
                        >
                          <View style={{ opacity: busy ? 0.45 : 1 }}>
                            <DeviceArt tablet={c.tablet} height={58} />
                          </View>
                          {busy ? (
                            <>
                              <View
                                style={{
                                  position: 'absolute',
                                  top: 8,
                                  right: 8,
                                  flexDirection: 'row',
                                  alignItems: 'center',
                                  gap: 3,
                                  backgroundColor: '#E5484D',
                                  borderRadius: 10,
                                  paddingHorizontal: 7,
                                  paddingVertical: 3,
                                }}
                              >
                                <Ionicons name="timer" size={12} color="#fff" />
                                <Text style={{ color: '#fff', fontSize: 12, fontWeight: '900' }}>
                                  {Math.max(1, Math.ceil(c.busyMs! / 60000))}m
                                </Text>
                              </View>
                              <View
                                style={{
                                  position: 'absolute',
                                  top: 8,
                                  left: 8,
                                  maxWidth: CARD_W / 2 - 14,
                                  backgroundColor: '#fff',
                                  borderRadius: 10,
                                  paddingHorizontal: 8,
                                  paddingVertical: 3,
                                  borderWidth: 1,
                                  borderColor: '#DCD8E6',
                                }}
                              >
                                <Text
                                  style={{ fontSize: 12, fontWeight: '900', color: T.ink }}
                                  numberOfLines={1}
                                >
                                  {shortProfileName(c.busyName!)}
                                </Text>
                              </View>
                              <Text
                                style={{ fontSize: 16, fontWeight: '900', color: T.muted }}
                                numberOfLines={1}
                              >
                                {c.name}
                              </Text>
                              <Text
                                style={{ fontSize: 12, fontWeight: '700', color: T.muted }}
                                numberOfLines={1}
                              >
                                {tr('familyScreenBreak.inUseStatus')}
                              </Text>
                              <TouchableOpacity
                                accessibilityRole="button"
                                accessibilityLabel={tr('familyScreenBreak.stopTimerOnDeviceA11y', {
                                  device: c.name,
                                })}
                                onPress={c.stop}
                                style={{
                                  marginTop: 4,
                                  flexDirection: 'row',
                                  alignItems: 'center',
                                  gap: 6,
                                  backgroundColor: '#FDECF1',
                                  borderRadius: 12,
                                  paddingHorizontal: 12,
                                  paddingVertical: 7,
                                }}
                              >
                                <Ionicons name="stop" size={12} color="#D6456A" />
                                <Text style={{ fontSize: 13, fontWeight: '900', color: '#D6456A' }}>
                                  {tr('familyScreenBreak.stopTimerBtn')}
                                </Text>
                              </TouchableOpacity>
                            </>
                          ) : (
                            <>
                              <Text
                                style={{ fontSize: 16, fontWeight: '900', color: T.ink }}
                                numberOfLines={1}
                              >
                                {c.name}
                              </Text>
                              <Text
                                style={{
                                  fontSize: 12,
                                  fontWeight: '700',
                                  color: c.offline
                                    ? '#E5484D'
                                    : c.locked
                                      ? '#8A63D2'
                                      : c.setup
                                        ? '#B7791F'
                                        : T.muted,
                                }}
                                numberOfLines={1}
                              >
                                {c.offline
                                  ? tr('familyScreenBreak.deviceOffline')
                                  : c.locked
                                    ? tr('familyScreenBreak.locked')
                                    : c.setup
                                      ? c.id === PHONE
                                        ? tr('familyScreenBreak.chooseAppsToPause')
                                        : tr('familyScreenBreak.finishSetupOnDevice')
                                      : tr('familyScreenBreak.readyStatus')}
                              </Text>
                            </>
                          )}
                        </TouchableOpacity>
                      );
                    })}
                    {onAddDevice ? (
                      <TouchableOpacity
                        accessibilityRole="button"
                        accessibilityLabel={tr('familyScreenBreak.addDeviceLabel')}
                        onPress={() => {
                          setStartOpen(false);
                          setTimeout(onAddDevice, 350);
                        }}
                        style={{
                          width: 64,
                          height: 168,
                          borderRadius: 22,
                          borderWidth: 2,
                          borderStyle: 'dashed',
                          borderColor: '#A9BDF0',
                          backgroundColor: '#F5F8FF',
                          justifyContent: 'center',
                          alignItems: 'center',
                        }}
                      >
                        <View
                          style={{
                            width: 34,
                            height: 34,
                            borderRadius: 17,
                            backgroundColor: '#E8EFFD',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          <Ionicons name="add" size={22} color={SB} />
                        </View>
                      </TouchableOpacity>
                    ) : null}
                  </ScrollView>
                  {devCards.length > 1 ? (
                    <View
                      style={{
                        flexDirection: 'row',
                        justifyContent: 'center',
                        gap: 6,
                        marginTop: -6,
                      }}
                    >
                      {devCards.map((c, i) => (
                        <View
                          key={c.id}
                          style={{
                            width: i === selIdx ? 18 : 7,
                            height: 7,
                            borderRadius: 4,
                            backgroundColor: i === selIdx ? SB : '#DCD8E6',
                          }}
                        />
                      ))}
                    </View>
                  ) : null}
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 8,
                      backgroundColor: '#F7F6FB',
                      borderRadius: 16,
                      paddingVertical: 9,
                      paddingHorizontal: 12,
                    }}
                  >
                    {sel.id === PHONE ? (
                      <TouchableOpacity
                        accessibilityRole="button"
                        disabled={busy === 'pick' || busy === 'auth'}
                        onPress={() => void (state?.authorized ? pick() : authorize())}
                        style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 }}
                      >
                        <IconTile
                          icon={state?.authorized ? 'pause' : 'shield-checkmark'}
                          color="#8A63D2"
                          size={32}
                        />
                        <Text style={{ flex: 1, fontSize: 15, fontWeight: '900', color: T.ink }}>
                          {state?.authorized
                            ? tr('familyScreenBreak.appsToPause')
                            : tr('familyScreenBreak.allowScreenTimeAccess')}
                        </Text>
                        {busy === 'pick' || busy === 'auth' ? (
                          <ActivityIndicator color={T.muted} />
                        ) : (
                          <Text style={{ fontSize: 14, fontWeight: '800', color: T.muted }}>
                            {state?.authorized
                              ? (sel.apps
                                  ? sel.apps === 1
                                    ? tr('familyScreenBreak.oneApp')
                                    : tr('familyScreenBreak.numApps', { count: sel.apps })
                                  : tr('familyScreenBreak.chooseOption')) + ' ›'
                              : '›'}
                          </Text>
                        )}
                      </TouchableOpacity>
                    ) : (
                      <View
                        accessible
                        style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 }}
                      >
                        <IconTile icon="pause" color="#8A63D2" size={32} />
                        <Text style={{ flex: 1, fontSize: 15, fontWeight: '900', color: T.ink }}>
                          {tr('familyScreenBreak.appsToPause')}
                        </Text>
                        <Text style={{ fontSize: 14, fontWeight: '800', color: T.muted }}>
                          {sel.setup
                            ? tr('familyScreenBreak.setUpOnDevice', { device: sel.name })
                            : sel.apps === 1
                              ? tr('familyScreenBreak.oneApp')
                              : tr('familyScreenBreak.numApps', { count: sel.apps })}
                        </Text>
                      </View>
                    )}
                  </View>
                  <TouchableOpacity
                    accessibilityRole="button"
                    disabled={
                      !!sel.busyName || (sel.id !== PHONE && !!sel.setup) || !validMinutes || !!busy
                    }
                    onPress={startNow}
                    style={[
                      st.cta,
                      {
                        backgroundColor:
                          sel.busyName || (sel.id !== PHONE && sel.setup) ? '#E6E3EC' : SB,
                      },
                      !!busy && { opacity: 0.6 },
                    ]}
                  >
                    {busy === 'remote' || busy === 'start' ? (
                      <ActivityIndicator color="#fff" />
                    ) : (
                      <Text
                        style={[
                          st.ctaText,
                          (sel.busyName || (sel.id !== PHONE && sel.setup)) && { color: '#9A95A8' },
                        ]}
                      >
                        {sel.busyName
                          ? tr('familyScreenBreak.deviceIsInUse', { device: sel.name })
                          : tr('familyScreenBreak.start')}
                      </Text>
                    )}
                  </TouchableOpacity>
                  {sel.busyName ? (
                    <Text style={[st.sub, { textAlign: 'center', marginTop: -6 }]}>
                      {tr('familyScreenBreak.stopTimerOrSwipePrompt')}
                    </Text>
                  ) : null}
                  {sel.id === PHONE &&
                  state?.entitlementKnown &&
                  !state.allowed &&
                  !state.hasPlus &&
                  !isPlus ? (
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel={tr('familyScreenBreak.freeTrialEndedSeePlus')}
                      onPress={() => showPaywall('screenBreak')}
                      style={st.gate}
                    >
                      <View style={st.gatePill}>
                        <Ionicons name="lock-closed" size={16} color="#fff" />
                        <Text style={st.ctaText}>{tr('familyScreenBreak.getMoodPalsPlus')}</Text>
                      </View>
                    </TouchableOpacity>
                  ) : null}
                  {error ? (
                    <Text style={[st.sub, { color: red, textAlign: 'center' }]}>{error}</Text>
                  ) : null}
                  {remote ? null : (
                    <>
                      {state && !state.authorized && mine ? (
                        <Text style={[st.sub, { color: red }]}>
                          {tr('familyScreenBreak.screenTimeTurnedOffNotice')}
                        </Text>
                      ) : null}
                    </>
                  )}
                </View>
              </SwipeSheet>
            </View>
          </Modal>
        </>
      )}
      {screenBreakSupported && !inline ? (
        <ChildMedals child={child} devices={family.devices} />
      ) : null}
      {inline ? (
        <Modal
          visible={menuOpen}
          transparent
          animationType="slide"
          onRequestClose={() => setMenuOpen(false)}
        >
          <TouchableOpacity
            activeOpacity={1}
            accessibilityLabel={tr('common.close')}
            onPress={() => setMenuOpen(false)}
            style={{ flex: 1, backgroundColor: 'rgba(20,14,40,0.35)', justifyContent: 'flex-end' }}
          >
            <SwipeSheet onClose={() => setMenuOpen(false)}>
              <TouchableOpacity
                activeOpacity={1}
                style={{
                  backgroundColor: '#fff',
                  borderTopLeftRadius: 28,
                  borderTopRightRadius: 28,
                  paddingHorizontal: 18,
                  paddingTop: 10,
                  paddingBottom: 38,
                }}
              >
                <View
                  style={{
                    alignSelf: 'center',
                    width: 40,
                    height: 5,
                    borderRadius: 3,
                    backgroundColor: '#E2DFEA',
                    marginBottom: 8,
                  }}
                />
                <Text style={[st.sheetTitle, { marginBottom: 4 }]} accessibilityRole="header">
                  {child.name}
                </Text>
                {(
                  [
                    ['bar-chart', '#4A8CFF', tr('familyScreenBreak.insightsMenu'), onInsights],
                    [
                      'trophy',
                      '#F2A93B',
                      tr('familyScreenBreak.historyMenu'),
                      () => setHistoryOpen(true),
                    ],
                    ...(state?.selectionCount
                      ? [
                          [
                            'apps',
                            '#5B8DEF',
                            tr('familyScreenBreak.appsToPause'),
                            () => void pick(),
                          ],
                        ]
                      : []),
                    ...(FEATURE_FLAGS.childMoodProfiles
                      ? [
                          [
                            'watch',
                            '#8A63D2',
                            tr('familyScreenBreak.appleWatch'),
                            () => setWatchOpen(true),
                          ],
                        ]
                      : []),
                    [
                      'create',
                      '#2E9A6B',
                      tr('familyScreenBreak.editChild', { name: child.name }),
                      () => setEditing(true),
                    ],
                    ...(onDevices
                      ? [['tablet-portrait', '#5B8DEF', tr('familyScreenBreak.devices'), onDevices]]
                      : []),
                  ] as [any, string, string, () => void][]
                ).map(([icon, color, label, fn], i) => (
                  <TouchableOpacity
                    key={label}
                    accessibilityRole="button"
                    onPress={() => {
                      setMenuOpen(false);
                      setTimeout(fn, 350);
                    }}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 14,
                      paddingVertical: 12,
                      borderTopWidth: i ? 1 : 0,
                      borderTopColor: '#F1EFF6',
                    }}
                  >
                    <IconTile icon={icon} color={color} size={38} />
                    <Text style={{ flex: 1, fontSize: 17, fontWeight: '700', color: T.ink }}>
                      {label}
                    </Text>
                    <Ionicons name="chevron-forward" size={18} color={T.muted} />
                  </TouchableOpacity>
                ))}
              </TouchableOpacity>
            </SwipeSheet>
          </TouchableOpacity>
        </Modal>
      ) : null}
      {inline ? (
        <Modal
          visible={historyOpen}
          animationType="slide"
          presentationStyle="pageSheet"
          onRequestClose={() => setHistoryOpen(false)}
        >
          <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }}>
            <TouchableOpacity
              accessibilityRole="button"
              onPress={() => setHistoryOpen(false)}
              style={{ alignSelf: 'flex-end', minHeight: 44, justifyContent: 'center' }}
            >
              <Text style={st.link}>{tr('common.done')}</Text>
            </TouchableOpacity>
            <ChildMedals child={child} devices={family.devices} />
          </ScrollView>
        </Modal>
      ) : null}
      {FEATURE_FLAGS.childLocationTracking && inline && child.profile_user_id ? (
        <Modal
          visible={locOpen}
          animationType="slide"
          presentationStyle="pageSheet"
          onRequestClose={() => setLocOpen(false)}
        >
          <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={[st.sheetTitle, { flex: 1 }]} accessibilityRole="header">
                Where's {shortProfileName(child.name)}?
              </Text>
              <TouchableOpacity
                accessibilityRole="button"
                onPress={() => setLocOpen(false)}
                style={{ minHeight: 44, justifyContent: 'center' }}
              >
                <Text style={st.link}>{tr('common.done')}</Text>
              </TouchableOpacity>
            </View>
            {locOpen ? (
              <FamilyLocation
                profileId={child.profile_user_id}
                name={shortProfileName(child.name)}
                tick={0}
                requestFresh
              />
            ) : null}
          </ScrollView>
        </Modal>
      ) : null}
      {FEATURE_FLAGS.childMoodProfiles && inline ? (
        <Modal
          visible={watchOpen}
          animationType="slide"
          presentationStyle="pageSheet"
          onRequestClose={() => setWatchOpen(false)}
        >
          <ScrollView
            keyboardShouldPersistTaps="handled"
            automaticallyAdjustKeyboardInsets
            contentContainerStyle={{ padding: 20, gap: 14 }}
          >
            <TouchableOpacity
              accessibilityRole="button"
              onPress={() => setWatchOpen(false)}
              style={{ alignSelf: 'flex-end', minHeight: 44, justifyContent: 'center' }}
            >
              <Text style={st.link}>{tr('common.done')}</Text>
            </TouchableOpacity>
            <MemberWatch
              child={child}
              children={children}
              onChanged={onChanged}
              onRemoved={onRemoved}
            />
          </ScrollView>
        </Modal>
      ) : (
        <>
          <TouchableOpacity accessibilityRole="button" onPress={onInsights} style={st.linkRow}>
            <IconTile icon="bar-chart" color={TINT_INK[2]} />
            <Text style={[st.rowTitle, { flex: 1 }]}>
              {tr('familyScreenBreak.screenTimeInsightsRow')}
            </Text>
            <Ionicons name="chevron-forward" size={18} color={T.muted} />
          </TouchableOpacity>
          {FEATURE_FLAGS.childMoodProfiles ? (
            <MemberWatch
              child={child}
              children={children}
              onChanged={onChanged}
              onRemoved={onRemoved}
            />
          ) : null}
        </>
      )}
      {inline ? (
        <ChildStats
          child={child}
          onPress={onInsights}
          footer={screenBreakSupported && !inUse ? startRow : undefined}
        />
      ) : null}
    </View>
  );
}

type FamilyDevicesData = ReturnType<typeof useFamilyDevices>;
/** Timer for a family device (iPad / spare iPhone). Shows a session only once the device acknowledged it. */
function RemoteTimer({
  child,
  children,
  device,
  family,
  minutes,
  setMinutes,
  onPlan,
  hideRing,
}: {
  hideRing?: boolean;
  child: FamilyChild;
  children: FamilyChild[];
  device: FamilyDevice;
  family: FamilyDevicesData;
  minutes: number;
  setMinutes: (n: number) => void;
  onOpen?: (id: string) => void;
  onPlan: () => void;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [extra, setExtra] = useState(15),
    [adding, setAdding] = useState(false);
  const now = useNow(true);
  const session = family.sessions.find(
    (x) => x.family_device_id === device.id && Date.parse(x.deadline_at) > now
  );
  const status = deviceStatus(device, family.commands, family.sessions, now);
  const failed = family.commands.find(
    (c) =>
      c.device_id === device.id &&
      (c.status === 'rejected' || c.status === 'expired') &&
      now - Date.parse(c.updated_at || c.created_at) < 120000
  );
  const who = (id: string) =>
    children.find((c) => c.id === id)?.name || tr('familyScreenBreak.someoneFallback');
  const act = async (
    type: string,
    opts: { minutes?: number; child?: string; replace?: boolean } = {}
  ) => {
    setBusy(true);
    setError('');
    try {
      await deviceCommand(device.id, type, opts);
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    } catch (e: any) {
      if (/trial|Plus/i.test(e.message)) onPlan();
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const extendSheet = session ? (
    <Modal
      visible={adding}
      transparent
      animationType="slide"
      onRequestClose={() => setAdding(false)}
    >
      <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(29,43,51,0.3)' }}>
        <TouchableOpacity
          style={StyleSheet.absoluteFill}
          onPress={() => setAdding(false)}
          accessibilityLabel={tr('common.close')}
        />
        <SwipeSheet onClose={() => setAdding(false)}>
          <View style={[st.sheet, { alignItems: 'center' }]}>
            <View style={{ width: 38, height: 5, borderRadius: 3, backgroundColor: '#D2DAD6' }} />
            <Text style={st.sheetTitle}>Add time for {who(session.child_id)}</Text>
            <DurationRing minutes={extra} onChange={setExtra} min={5} max={120} prefix="+" />
            <TouchableOpacity
              accessibilityRole="button"
              disabled={busy}
              onPress={() => {
                setAdding(false);
                void act('EXTEND_SESSION', { minutes: extra });
              }}
              style={[st.cta, { alignSelf: 'stretch' }]}
            >
              <Text style={st.ctaText}>Add {formatDuration(extra * 60)}</Text>
            </TouchableOpacity>
          </View>
        </SwipeSheet>
      </View>
    </Modal>
  ) : null;
  const pendingStart = status.pending?.type === 'START_SESSION' ? status.pending : undefined;
  return (
    <View style={[st.card, { alignItems: 'stretch' }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text style={[st.heading, { flex: 1 }]} numberOfLines={1}>
          {device.name}
        </Text>
        <Text
          style={[
            st.sub,
            {
              color: family.offline.includes(device.id)
                ? '#E5484D'
                : status.tone === 'warn'
                  ? '#B7791F'
                  : T.primary,
              fontWeight: '800',
            },
          ]}
        >
          {family.offline.includes(device.id)
            ? tr('familyScreenBreak.deviceOffline')
            : status.label}
        </Text>
      </View>
      {session && session.child_id === child.id ? (
        <>
          <TimerHero
            remainingMs={Date.parse(session.deadline_at) - now}
            grantedSec={session.granted_seconds}
            endsAt={Date.parse(session.deadline_at) / 1000}
            name={child.name}
            device={device.name}
            disabled={busy || !!status.pending}
            onAdd={() => {
              setExtra(15);
              setAdding(true);
            }}
            onEnd={() => void act('END_SESSION')}
          />
          {extendSheet}
        </>
      ) : pendingStart ? (
        <View style={{ alignItems: 'center', gap: 10 }}>
          <ActivityIndicator color={T.primary} />
          <Text style={[st.body, { textAlign: 'center' }]}>
            {status.label === tr('familyScreenBreak.waitingForDeviceConnectionStatus')
              ? tr('familyScreenBreak.waitingForDeviceToConnect', { device: device.name })
              : tr('familyScreenBreak.startingMinForChild', {
                  minutes: pendingStart.minutes || 0,
                  name: who(pendingStart.child_id || ''),
                })}
          </Text>
          <TouchableOpacity
            accessibilityRole="button"
            disabled={busy}
            onPress={() => {
              setBusy(true);
              void cancelDeviceCommand(pendingStart.id)
                .catch((e) => setError(e.message))
                .finally(() => setBusy(false));
            }}
            style={[st.ghost, { alignSelf: 'stretch' }]}
          >
            <Text style={st.ghostText}>{tr('common.cancel')}</Text>
          </TouchableOpacity>
        </View>
      ) : device.auth_status !== 'approved' || !device.selection_count ? (
        <Text style={st.body}>
          {tr('familyScreenBreak.finishSetupOnDeviceDesc', { device: device.name })}
        </Text>
      ) : (
        <>
          {session ? (
            <ReplaceNote name={who(session.child_id)} ms={Date.parse(session.deadline_at) - now} />
          ) : null}
          {hideRing ? null : (
            <DurationRing minutes={minutes} onChange={setMinutes} min={5} max={180} />
          )}
          <TouchableOpacity
            accessibilityRole="button"
            disabled={busy || !!status.pending}
            onPress={() => {
              void AsyncStorage.setItem(LAST_MINUTES_KEY, String(minutes));
              void act('START_SESSION', { minutes, child: child.id, replace: !!session });
            }}
            style={[st.cta, (busy || !!status.pending) && { opacity: 0.5 }]}
          >
            {busy ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={st.ctaText}>{tr('familyScreenBreak.start')}</Text>
            )}
          </TouchableOpacity>
        </>
      )}
      {status.pending && !pendingStart ? (
        <Text style={[st.sub, { textAlign: 'center' }]}>{status.label}…</Text>
      ) : null}
      {failed ? (
        <Text style={[st.sub, { color: red, textAlign: 'center' }]}>
          {failed.error || tr('familyScreenBreak.deviceCouldNotDoThat')}
        </Text>
      ) : null}
      {error ? <Text style={[st.sub, { color: red, textAlign: 'center' }]}>{error}</Text> : null}
    </View>
  );
}

// Circular duration dial, same as the Apple Watch: drag around the ring in 5-minute steps.
// Ring color by time given: green while it's a modest amount, then amber, then red.
const TIME_STOPS: [number, [number, number, number]][] = [
  [45, [52, 179, 126]],
  [90, [242, 179, 61]],
  [150, [229, 72, 77]],
];
function timeColor(minutes: number) {
  const i = TIME_STOPS.findIndex(([m]) => minutes <= m);
  const mix =
    i <= 0
      ? TIME_STOPS[i < 0 ? TIME_STOPS.length - 1 : 0][1]
      : (() => {
          const [m0, a] = TIME_STOPS[i - 1],
            [m1, b] = TIME_STOPS[i],
            t = (minutes - m0) / (m1 - m0);
          return a.map((v, k) => v + (b[k] - v) * t);
        })();
  return '#' + mix.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
}
const PRESETS = [15, 30, 45, 60, 90];
export function DurationRing({
  minutes,
  onChange,
  min,
  max,
  step = 5,
  prefix = '',
}: {
  minutes: number;
  onChange: (n: number) => void;
  min: number;
  max: number;
  step?: number;
  prefix?: string;
}) {
  // The knob is wider than the ring, so the ring is inset by the knob's radius to keep it inside the view.
  const SIZE = 230,
    LINE = 18,
    KNOB = LINE * 0.75,
    R = SIZE / 2 - KNOB - 3,
    C = SIZE / 2,
    CIRC = 2 * Math.PI * R;
  const frac = (minutes - min) / (max - min);
  const last = useRef(minutes);
  last.current = minutes;
  // Holding the ring locks the page (and the tab pager) so dragging only changes the time.
  const setScrubbing = useContext(ChartScrubContext);
  const set = (v: number) => {
    const snapped = Math.min(max, Math.max(min, Math.round(v / step) * step));
    if (snapped === last.current) return;
    last.current = snapped;
    onChange(snapped);
    void Haptics.selectionAsync();
  };
  const fromTouch = (x: number, y: number) => {
    let a = Math.atan2(x - C, C - y);
    if (a < 0) a += 2 * Math.PI;
    let f = a / (2 * Math.PI);
    // Don't jump across the top between the shortest and longest time.
    const cur = (last.current - min) / (max - min);
    if (cur > 0.85 && f < 0.15) f = 1;
    else if (cur < 0.15 && f > 0.85) f = 0;
    set(min + f * (max - min));
  };
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (e) => {
          setScrubbing(true);
          fromTouch(e.nativeEvent.locationX, e.nativeEvent.locationY);
        },
        onPanResponderMove: (e) => fromTouch(e.nativeEvent.locationX, e.nativeEvent.locationY),
        onPanResponderRelease: () => setScrubbing(false),
        onPanResponderTerminate: () => setScrubbing(false),
      }),
    [min, max, step, setScrubbing]
  );
  const ring = timeColor(minutes),
    angle = frac * 2 * Math.PI,
    kx = C + R * Math.sin(angle),
    ky = C - R * Math.cos(angle);
  const h = Math.floor(minutes / 60),
    m = minutes % 60;
  return (
    <View style={{ alignSelf: 'stretch', alignItems: 'center', gap: 12 }}>
      <View
        style={{ width: SIZE, height: SIZE, alignSelf: 'center', marginVertical: 6 }}
        {...pan.panHandlers}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={tr('familyScreenBreak.durationLabel')}
        accessibilityValue={{ text: prefix + formatDuration(minutes * 60) }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) =>
          set(minutes + (e.nativeEvent.actionName === 'increment' ? step : -step))
        }
      >
        <Svg width={SIZE} height={SIZE} pointerEvents="none">
          <Circle cx={C} cy={C} r={R} stroke={ring + '2E'} strokeWidth={LINE} fill="none" />
          <Circle
            cx={C}
            cy={C}
            r={R}
            stroke={ring}
            strokeWidth={LINE}
            fill="none"
            strokeLinecap="round"
            strokeDasharray={frac * CIRC + ' ' + CIRC}
            transform={'rotate(-90 ' + C + ' ' + C + ')'}
          />
          <Circle cx={kx} cy={ky} r={KNOB} fill="#fff" stroke={ring} strokeWidth={3} />
        </Svg>
        <View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}
        >
          <Text style={{ fontSize: 52, fontWeight: '900', color: T.ink }}>
            {prefix}
            {minutes}
          </Text>
          <Text style={st.sub}>{h ? h + ' hr' + (m ? ' ' + m + ' min' : '') : 'min'}</Text>
        </View>
      </View>
      <View style={st.presets}>
        {PRESETS.filter((n) => n >= min && n <= max).map((n) => {
          const on = n === minutes,
            c = timeColor(n),
            r = 13,
            cc = 2 * Math.PI * r;
          return (
            <TouchableOpacity
              key={n}
              accessibilityRole="button"
              accessibilityLabel={prefix + formatDuration(n * 60)}
              accessibilityState={{ selected: on }}
              onPress={() => set(n)}
              style={[st.preset, on && { backgroundColor: c, borderColor: c }]}
            >
              <Svg width={34} height={34}>
                <Circle
                  cx={17}
                  cy={17}
                  r={r}
                  stroke={on ? 'rgba(255,255,255,.35)' : c + '33'}
                  strokeWidth={4}
                  fill="none"
                />
                <Circle
                  cx={17}
                  cy={17}
                  r={r}
                  stroke={on ? '#fff' : c}
                  strokeWidth={4}
                  fill="none"
                  strokeLinecap="round"
                  strokeDasharray={cc + ' ' + cc}
                  strokeDashoffset={cc * (1 - (n - min) / (max - min))}
                  transform="rotate(-90 17 17)"
                />
              </Svg>
              <Text style={[st.presetText, { color: on ? '#fff' : T.ink }]}>
                {prefix}
                {n < 60 ? n + 'm' : n / 60 + 'h'}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

/** Trial status above the Family / Devices tabs, with the Upgrade pill. */
function TrialBanner() {
  const [state] = useBreakState(),
    { isPlus, showPaywall } = usePlus();
  if (!state?.entitlementKnown || state.hasPlus || isPlus) return null;
  const days = state.trialEndsAt
    ? Math.max(0, Math.ceil((state.trialEndsAt * 1000 - Date.now()) / 864e5))
    : null;
  const [title, sub] = state.trialAvailable
    ? [tr('familyScreenBreak.sevenDaysFree'), tr('familyScreenBreak.startsWithYourFirstTimer')]
    : state.allowed && days !== null
      ? [
          days === 1
            ? tr('familyScreenBreak.oneDayLeft')
            : tr('familyScreenBreak.daysLeft', { count: days }),
          tr('familyScreenBreak.freeTrial'),
        ]
      : [tr('familyScreenBreak.freeTrialEnded'), tr('familyScreenBreak.timersCanStillBeStopped')];
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={title + '. ' + sub + tr('familyScreenBreak.upgradeToMoodPalsPlusHint')}
      activeOpacity={0.85}
      onPress={() => showPaywall('screenBreak')}
      style={st.trialBanner}
    >
      <Ionicons name="sparkles" size={18} color="#7B5CE6" />
      <Text
        style={{ flex: 1, fontSize: 14, color: '#6B5AA6', fontWeight: '600' }}
        numberOfLines={1}
      >
        <Text style={st.trialTitle}>{title}</Text>
        {'  ·  ' + sub}
      </Text>
      <UpgradePill compact />
    </TouchableOpacity>
  );
}

const WHEEL_ROW = 44;
// Snapping wheel: the highlighted middle row is the value. Explicit width and height so the rows always draw.
function DurationWheel({
  values,
  value,
  onChange,
  format,
  label,
}: {
  values: number[];
  value: number;
  onChange: (n: number) => void;
  format: (n: number) => string;
  label: string;
}) {
  const ref = useRef<ScrollView>(null);
  const index = Math.max(0, values.indexOf(value));
  useEffect(() => {
    const t = setTimeout(() => ref.current?.scrollTo({ y: index * WHEEL_ROW, animated: false }), 0);
    return () => clearTimeout(t);
  }, []);
  const at = (y: number) =>
    values[Math.max(0, Math.min(values.length - 1, Math.round(y / WHEEL_ROW)))];
  return (
    <View
      style={{ alignSelf: 'stretch', height: WHEEL_ROW * 3, overflow: 'hidden' }}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ text: format(value) }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => {
        const i = index + (e.nativeEvent.actionName === 'increment' ? 1 : -1);
        if (i >= 0 && i < values.length) {
          onChange(values[i]);
          ref.current?.scrollTo({ y: i * WHEEL_ROW, animated: true });
        }
      }}
    >
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          top: WHEEL_ROW,
          left: 0,
          right: 0,
          height: WHEEL_ROW,
          borderRadius: 12,
          backgroundColor: T.primarySoft,
        }}
      />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        ref={ref}
        style={{ flex: 1 }}
        showsVerticalScrollIndicator={false}
        nestedScrollEnabled
        snapToInterval={WHEEL_ROW}
        decelerationRate="fast"
        contentContainerStyle={{ paddingVertical: WHEEL_ROW }}
        scrollEventThrottle={16}
        onScroll={(e) => {
          const v = at(e.nativeEvent.contentOffset.y);
          if (v !== value) onChange(v);
        }}
        onMomentumScrollEnd={(e) => onChange(at(e.nativeEvent.contentOffset.y))}
      >
        {values.map((n, i) => (
          <TouchableOpacity
            key={n}
            activeOpacity={0.6}
            onPress={() => {
              onChange(n);
              ref.current?.scrollTo({ y: i * WHEEL_ROW, animated: true });
            }}
            style={{ height: WHEEL_ROW, alignItems: 'center', justifyContent: 'center' }}
          >
            <Text style={n === value ? st.wheelOn : st.wheelOff}>{format(n)}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
    </View>
  );
}

const WHEEL_HOURS = Array.from({ length: 13 }, (_, i) => i),
  WHEEL_MINUTES = [0, 15, 30, 45];

export function CustomDurationSheet({
  visible,
  initialMinutes,
  onClose,
  onChoose,
  title = tr('familyScreenBreak.setCustomDurationTitle'),
  onOff,
}: {
  visible: boolean;
  initialMinutes: number;
  onClose: () => void;
  onChoose: (n: number) => void;
  title?: string;
  onOff?: () => void;
}) {
  const snap = (m: number) => ({
    h: Math.min(12, Math.floor(m / 60)),
    m: Math.min(45, Math.round((m % 60) / 15) * 15),
  });
  const [hours, setHours] = useState(snap(initialMinutes).h),
    [mins, setMins] = useState(snap(initialMinutes).m);
  useEffect(() => {
    if (visible) {
      const x = snap(initialMinutes);
      setHours(x.h);
      setMins(x.m);
    }
  }, [visible, initialMinutes]);
  const total = hours * 60 + mins,
    valid = total >= 1 && total <= 720;
  const fmt = (h: number, m: number) =>
    [h ? h + ' hr' : '', m ? m + ' min' : ''].filter(Boolean).join(' ') ||
    tr('familyScreenBreak.zeroMin');
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(29,43,51,0.25)' }}>
        <TouchableOpacity
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityLabel={tr('familyScreenBreak.closeCustomTime')}
          accessibilityRole="button"
        />
        <SwipeSheet onClose={onClose}>
          <View style={st.durationSheet}>
            <View
              style={{
                width: 38,
                height: 5,
                borderRadius: 3,
                backgroundColor: '#D2DAD6',
                alignSelf: 'center',
              }}
            />
            <Text style={[st.heading, { textAlign: 'center' }]}>{title}</Text>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <View style={{ flex: 1, gap: 6 }}>
                <Text style={st.wheelLabel}>{tr('familyScreenBreak.hours')}</Text>
                {visible ? (
                  <DurationWheel
                    label={tr('familyScreenBreak.hours')}
                    values={WHEEL_HOURS}
                    value={hours}
                    onChange={setHours}
                    format={(n) => n + ' hr'}
                  />
                ) : null}
              </View>
              <View style={{ flex: 1, gap: 6 }}>
                <Text style={st.wheelLabel}>{tr('familyScreenBreak.minutes')}</Text>
                {visible ? (
                  <DurationWheel
                    label={tr('familyScreenBreak.minutes')}
                    values={WHEEL_MINUTES}
                    value={mins}
                    onChange={setMins}
                    format={(n) => n + ' min'}
                  />
                ) : null}
              </View>
            </View>
            {hours === 12 && mins > 0 ? (
              <Text style={[st.sub, { textAlign: 'center', color: red }]}>
                {tr('familyScreenBreak.upToTwelveHours')}
              </Text>
            ) : null}
            <TouchableOpacity
              accessibilityRole="button"
              disabled={!valid}
              onPress={() => onChoose(total)}
              style={[st.cta, !valid && { opacity: 0.5 }]}
            >
              <Text style={st.ctaText}>
                {valid
                  ? tr('familyScreenBreak.useFormattedDuration', { duration: fmt(hours, mins) })
                  : tr('familyScreenBreak.chooseATime')}
              </Text>
            </TouchableOpacity>
            {onOff ? (
              <TouchableOpacity accessibilityRole="button" onPress={onOff} style={st.ghost}>
                <Text style={st.ghostText}>{tr('familyScreenBreak.turnOffBtn')}</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </SwipeSheet>
      </View>
    </Modal>
  );
}

function Chip({
  label,
  on,
  onPress,
  disabled,
}: {
  label: string;
  on?: boolean;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityState={{ selected: !!on }}
      disabled={disabled}
      onPress={onPress}
      style={[st.chip, on && st.chipOn, disabled && { opacity: 0.5 }]}
    >
      <Text style={[st.chipText, on && { color: '#fff' }]}>{label}</Text>
    </TouchableOpacity>
  );
}

async function linkWatch(child: FamilyChild, profile: string) {
  const { error: e } = await supabase.rpc('family_link_child_watch', {
    p_child: child.id,
    p_profile: profile,
  });
  if (e) throw Error(e.code === 'P0001' ? e.message : tr('familyScreenBreak.unableToAssignWatch'));
}

// Watch card for one member, used on Today; loads the member by id, or by the family watch profile id.
export function MemberWatchCard({ childId, profileId }: { childId?: string; profileId?: string }) {
  const [children, setChildren] = useState<FamilyChild[]>([]);
  const load = useCallback(() => {
    void loadChildren()
      .then(setChildren)
      .catch(() => {});
  }, []);
  useEffect(() => {
    load();
    listeners.add(load);
    return () => {
      listeners.delete(load);
    };
  }, [load]);
  const child = children.find(
    (c) => !c.watch_only && (childId ? c.id === childId : c.profile_user_id === profileId)
  );
  if (!child) return null;
  return (
    <MemberWatch
      child={child}
      children={children}
      onChanged={familyChildrenChanged}
      onRemoved={familyChildrenChanged}
    />
  );
}

// Summary of the member's watch; editing happens in the shared Edit sheet.
function MemberWatch({
  child,
  children,
  onChanged,
  onRemoved,
}: {
  child: FamilyChild;
  children: FamilyChild[];
  onChanged: () => void;
  onRemoved: () => void;
}) {
  const { profiles } = useFamilyProfiles(!!child.profile_user_id);
  const [editing, setEditing] = useState(false),
    [assigning, setAssigning] = useState(false);
  const watch = child.profile_user_id
    ? profiles.find((p) => p.id === child.profile_user_id)
    : undefined;
  const color = watch && isWatchColor(watch.watchColor) ? watch.watchColor : null;
  const spare = children.filter((c) => c.watch_only && c.profile_user_id);
  return (
    <View style={[st.card, { gap: 12 }]}>
      {child.profile_user_id ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <WatchImage color={color} name={shortProfileName(child.name)} width={64} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={st.rowTitle}>
              {tr('familyScreenBreak.childAppleWatch', { name: child.name })}
            </Text>
            <Text style={st.sub}>
              {tr('familyScreenBreak.moodOnlyWatch')}
              {watch
                ? watch.connected
                  ? tr('familyScreenBreak.dotLinked')
                  : tr('familyScreenBreak.dotNotLinked')
                : ''}
            </Text>
          </View>
        </View>
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Ionicons name="watch-outline" size={26} color={T.primary} />
          <View style={{ flex: 1 }}>
            <Text style={st.rowTitle}>{tr('familyScreenBreak.appleWatch')}</Text>
            <Text style={st.sub}>
              {tr('familyScreenBreak.watchOptional', { name: child.name })}
            </Text>
          </View>
        </View>
      )}
      {child.profile_user_id ? (
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={tr('familyScreenBreak.editChildAndWatchA11y', { name: child.name })}
          onPress={() => setEditing(true)}
          style={st.ghost}
        >
          <Text style={st.ghostText}>{tr('common.edit')}</Text>
        </TouchableOpacity>
      ) : (
        <TouchableOpacity
          accessibilityRole="button"
          onPress={() => setAssigning(true)}
          style={st.ghost}
        >
          <Text style={st.ghostText}>{tr('familyScreenBreak.assignWatchBtn')}</Text>
        </TouchableOpacity>
      )}
      <EditMemberSheet
        visible={editing}
        child={child}
        children={children}
        onClose={() => setEditing(false)}
        onChanged={onChanged}
        onRemoved={() => {
          setEditing(false);
          onRemoved();
        }}
      />
      <AssignWatchSheet
        visible={assigning}
        child={child}
        spare={spare}
        link={(p) => linkWatch(child, p)}
        onClose={() => setAssigning(false)}
        onAssigned={() => {
          familyProfilesChanged();
          onChanged();
        }}
      />
    </View>
  );
}

// A family watch from Family › Watches: its member's Edit sheet, or the watch's own page if no member has it.
export function FamilyWatchEditor({
  profile,
  onClose,
  onDeleted,
}: {
  profile: FamilyProfile;
  onClose: () => void;
  onDeleted: () => void | Promise<void>;
}) {
  const [children, setChildren] = useState<FamilyChild[] | null>(null);
  const load = useCallback(() => {
    void loadChildren()
      .then(setChildren)
      .catch(() => setChildren([]));
  }, []);
  useEffect(load, [load]);
  if (!children) return null;
  const member = children.find((c) => !c.watch_only && c.profile_user_id === profile.id);
  if (!member)
    return <ManageFamilyProfile profile={profile} onClose={onClose} onDeleted={onDeleted} />;
  return (
    <EditMemberSheet
      visible
      child={member}
      children={children}
      onClose={onClose}
      onChanged={() => {
        load();
        familyChildrenChanged();
      }}
      onRemoved={() => {
        familyChildrenChanged();
        onClose();
      }}
    />
  );
}

type EditStage = 'edit' | 'assign' | 'color' | 'manage';

// One bottom sheet for a member and their watch, which share a name: rename both, watch colour, assign or
// unassign the watch, and remove the member. Sub-sheets open after this one has slid away (iOS shows one at a time).
function EditMemberSheet({
  visible,
  child,
  children,
  onClose,
  onChanged,
  onRemoved,
}: {
  visible: boolean;
  child: FamilyChild;
  children: FamilyChild[];
  onClose: () => void;
  onChanged: () => void;
  onRemoved: () => void;
}) {
  const { profiles, load } = useFamilyProfiles(visible && !!child.profile_user_id);
  const [state] = useBreakState();
  const [draft, setDraft] = useState(child.name),
    [busy, setBusy] = useState(''),
    [error, setError] = useState('');
  const [stage, setStage] = useState<EditStage>('edit'),
    [leaving, setLeaving] = useState<EditStage | null>(null);
  useEffect(() => {
    if (visible) {
      setDraft(child.name);
      setError('');
      setStage('edit');
      setLeaving(null);
    }
  }, [visible]);
  useEffect(() => {
    setDraft(child.name);
  }, [child.name]);
  const watch = child.profile_user_id
    ? profiles.find((p) => p.id === child.profile_user_id)
    : undefined;
  const color = watch && isWatchColor(watch.watchColor) ? watch.watchColor : null;
  const s = state?.session;
  const locked =
    !!s && s.childId === child.id && s.status === 'active' && s.deadline * 1000 > Date.now();
  const spare = children.filter((c) => c.watch_only && c.profile_user_id);
  const name = draft.replace(/\s+/g, ' ').trim();
  const open = (next: EditStage) => setLeaving(next);
  async function save() {
    if (!name || name === child.name || busy) return;
    setBusy('name');
    setError('');
    try {
      // A watch's name is the member's name (the server copies it to the member).
      if (child.profile_user_id) {
        await familyCall('rename', { profileId: child.profile_user_id, name });
        familyProfilesChanged();
      } else {
        const { error: e } = await supabase
          .from('family_children')
          .update({ name, updated_at: new Date().toISOString() })
          .eq('id', child.id);
        if (e) throw Error(tr('familyScreenBreak.unableToSaveName'));
      }
      onChanged();
    } catch (e: any) {
      setError(e?.message || tr('familyScreenBreak.unableToSaveName'));
    } finally {
      setBusy('');
    }
  }
  function unassign() {
    Alert.alert(
      tr('familyScreenBreak.unassignWatchPrompt'),
      tr('familyScreenBreak.unassignWatchMessage', { name: child.name }),
      [
        { text: tr('familyScreenBreak.keepBtn') },
        {
          text: tr('familyScreenBreak.unassignBtn'),
          style: 'destructive',
          onPress: async () => {
            setBusy('unassign');
            setError('');
            const { error: e } = await supabase.rpc('family_unassign_child_watch', {
              p_child: child.id,
            });
            setBusy('');
            if (e) setError(tr('familyScreenBreak.unableToUnassignWatchTryAgain'));
            else {
              familyProfilesChanged();
              onChanged();
            }
          },
        },
      ]
    );
  }
  function remove() {
    Alert.alert(
      tr('familyScreenBreak.removeChildTitle', { name: child.name }),
      child.profile_user_id
        ? tr('familyScreenBreak.removeChildWithWatchExplanation')
        : tr('familyScreenBreak.removeChildHistoryDeletedNotice'),
      [
        { text: tr('familyScreenBreak.keepBtn') },
        {
          text: tr('familyScreenBreak.removeBtn'),
          style: 'destructive',
          onPress: async () => {
            setBusy('remove');
            setError('');
            // Park the watch first, so it can still be assigned to another member.
            if (child.profile_user_id) {
              const { error: ue } = await supabase.rpc('family_unassign_child_watch', {
                p_child: child.id,
              });
              if (ue) {
                setBusy('');
                setError(tr('familyScreenBreak.unableToRemoveTryAgain'));
                return;
              }
              familyProfilesChanged();
            }
            const { error: e } = await supabase.from('family_children').delete().eq('id', child.id);
            setBusy('');
            if (e) setError(tr('familyScreenBreak.unableToRemove'));
            else onRemoved();
          },
        },
      ]
    );
  }
  const row = (
    icon: keyof typeof Ionicons.glyphMap,
    label: string,
    value: string,
    onPress: () => void
  ) => (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={label + ', ' + value}
      onPress={onPress}
      style={st.option}
    >
      <Ionicons name={icon} size={20} color={T.primary} />
      <Text style={[st.rowTitle, { flex: 1 }]}>{label}</Text>
      <Text style={st.sub}>{value}</Text>
      <Ionicons name="chevron-forward" size={17} color={T.muted} />
    </TouchableOpacity>
  );
  return (
    <>
      <Modal
        visible={visible && stage === 'edit' && !leaving}
        transparent
        animationType="slide"
        onRequestClose={busy ? undefined : onClose}
        onDismiss={() => {
          if (leaving) {
            setStage(leaving);
            setLeaving(null);
          }
        }}
      >
        <KeyboardAvoidingView
          behavior="padding"
          style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(29,43,51,0.3)' }}
        >
          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            disabled={!!busy}
            onPress={onClose}
            accessibilityLabel={tr('common.close')}
          />
          <SwipeSheet onClose={busy ? undefined : onClose} style={{ maxHeight: '88%' }}>
            <ScrollView
              automaticallyAdjustKeyboardInsets
              style={{ flexGrow: 0 }}
              contentContainerStyle={st.sheet}
              keyboardShouldPersistTaps="handled"
            >
              <View
                style={{
                  width: 38,
                  height: 5,
                  borderRadius: 3,
                  backgroundColor: '#D2DAD6',
                  alignSelf: 'center',
                }}
              />
              <Text style={st.sheetTitle}>
                {tr('familyScreenBreak.editChild', { name: child.name })}
              </Text>
              <Text style={st.kicker}>{tr('familyScreenBreak.nameKicker')}</Text>
              <TextInput
                value={draft}
                onChangeText={setDraft}
                maxLength={40}
                autoCapitalize="words"
                returnKeyType="done"
                editable={busy !== 'name'}
                style={st.input}
                accessibilityLabel={tr('familyScreenBreak.memberNameLabel')}
                onSubmitEditing={() => void save()}
              />
              {child.profile_user_id ? (
                <Text style={st.sub}>
                  Also renames {child.name}'s watch, and what your Circle sees.
                </Text>
              ) : null}
              <TouchableOpacity
                accessibilityRole="button"
                disabled={!name || name === child.name || !!busy}
                onPress={() => void save()}
                style={[st.cta, (!name || name === child.name || !!busy) && { opacity: 0.5 }]}
              >
                {busy === 'name' ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={st.ctaText}>{tr('familyScreenBreak.saveBtn')}</Text>
                )}
              </TouchableOpacity>
              <Text style={[st.kicker, { marginTop: 6 }]}>
                {tr('familyScreenBreak.appleWatch')}
              </Text>
              {child.profile_user_id ? (
                <>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                    <WatchImage color={color} name={shortProfileName(child.name)} width={56} />
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={st.rowTitle}>
                        {tr('familyScreenBreak.childAppleWatch', { name: child.name })}
                      </Text>
                      <Text style={st.sub}>
                        {tr('familyScreenBreak.moodOnlyWatch')}
                        {watch
                          ? watch.connected
                            ? tr('familyScreenBreak.dotLinked')
                            : tr('familyScreenBreak.dotNotLinked')
                          : ''}
                      </Text>
                    </View>
                    {!watch ? <ActivityIndicator color={T.primary} /> : null}
                  </View>
                  {watch
                    ? row(
                        'color-palette-outline',
                        tr('familyScreenBreak.watchColor'),
                        color ? colorName(color) : tr('familyScreenBreak.chooseOption'),
                        () => open('color')
                      )
                    : null}
                  {watch
                    ? row(
                        'options-outline',
                        tr('familyScreenBreak.moreWatchOptions'),
                        tr('familyScreenBreak.sharingRemoveSubtext'),
                        () => open('manage')
                      )
                    : null}
                  <TouchableOpacity
                    accessibilityRole="button"
                    disabled={!!busy}
                    onPress={unassign}
                    style={{ alignItems: 'center', justifyContent: 'center', minHeight: 44 }}
                  >
                    {busy === 'unassign' ? (
                      <ActivityIndicator color={T.primary} />
                    ) : (
                      <Text style={[st.link, { color: red }]}>
                        {tr('familyScreenBreak.unassignWatchAction')}
                      </Text>
                    )}
                  </TouchableOpacity>
                </>
              ) : (
                <>
                  <Text style={st.sub}>
                    {tr('familyScreenBreak.watchOptional', { name: child.name })}
                  </Text>
                  <TouchableOpacity
                    accessibilityRole="button"
                    disabled={!!busy}
                    onPress={() => open('assign')}
                    style={st.ghost}
                  >
                    <Text style={st.ghostText}>{tr('familyScreenBreak.assignWatchBtn')}</Text>
                  </TouchableOpacity>
                </>
              )}
              <TouchableOpacity
                accessibilityRole="button"
                disabled={locked || !!busy}
                onPress={remove}
                style={[st.ghost, { marginTop: 6 }, (locked || !!busy) && { opacity: 0.5 }]}
              >
                <Text style={[st.ghostText, { color: red }]}>
                  {tr('familyScreenBreak.removeMemberAction')}
                </Text>
              </TouchableOpacity>
              {locked ? (
                <Text style={[st.sub, { textAlign: 'center' }]}>
                  Stop {child.name}'s timer before removing them.
                </Text>
              ) : null}
              {error ? (
                <Text style={[st.sub, { color: red, textAlign: 'center' }]}>{error}</Text>
              ) : null}
            </ScrollView>
          </SwipeSheet>
        </KeyboardAvoidingView>
      </Modal>
      <AssignWatchSheet
        visible={visible && stage === 'assign'}
        child={child}
        spare={spare}
        link={(p) => linkWatch(child, p)}
        onClose={() => setStage('edit')}
        onAssigned={() => {
          familyProfilesChanged();
          onChanged();
        }}
      />
      {watch ? (
        <WatchColorSheet
          visible={visible && stage === 'color'}
          name={shortProfileName(child.name)}
          initial={color}
          onSave={async (c) => {
            await familyCall('set_color', { profileId: watch.id, color: c });
            familyProfilesChanged();
            void load();
          }}
          onClose={() => setStage('edit')}
        />
      ) : null}
      {visible && stage === 'manage' && watch ? (
        <ManageFamilyProfile
          profile={watch}
          onClose={() => {
            setStage('edit');
            void load();
          }}
          onDeleted={() => {
            setStage('edit');
            familyProfilesChanged();
            onChanged();
          }}
        />
      ) : null}
    </>
  );
}

// Bottom sheet that walks through adding a family watch and assigning it to this member.
function AssignWatchSheet({
  visible,
  child,
  spare,
  onClose,
  onAssigned,
}: {
  visible: boolean;
  child: FamilyChild;
  spare: FamilyChild[];
  link: (profile: string) => Promise<void>;
  onClose: () => void;
  onAssigned: () => void;
}) {
  const { isPlus, showPaywall } = usePlus();
  const [step, setStep] = useState<'start' | 'code' | 'color' | 'done'>('start'),
    [code, setCode] = useState(''),
    [color, setColor] = useState<WatchColor | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  useEffect(() => {
    if (visible) {
      setStep(spare.length ? 'start' : 'code');
      setCode('');
      setColor(null);
      setError('');
    }
  }, [visible]);
  const name = child.name;
  async function finish() {
    if (!color || busy) return;
    setBusy(true);
    setError('');
    try {
      const { data, error: e } = await supabase.functions.invoke('watch-pairing', {
        body: { action: 'approve_code', code, color, family: true },
      });
      let msg: string | undefined = data?.error;
      if (e && !msg && 'context' in e) {
        try {
          msg = (await (e as any).context.json())?.error;
        } catch {}
      }
      if (e || msg || !data?.profileId)
        throw Error(msg || tr('familyScreenBreak.unableToSetUpWatchCheckCode'));
      const { error: le } = await supabase.rpc('family_link_child_watch', {
        p_child: child.id,
        p_profile: data.profileId,
      });
      if (le)
        throw Error(
          le.code === 'P0001' ? le.message : tr('familyScreenBreak.watchAddedCouldNotAssign')
        );
      onAssigned();
      setStep('done');
    } catch (err: any) {
      const m = err?.message || tr('familyScreenBreak.somethingWentWrong');
      if (/Family watch limit/.test(m) && !isPlus) {
        setError(tr('familyScreenBreak.freeIncludesOneWatchPitch'));
        showPaywall('family');
      } else {
        setError(m);
        if (/code/i.test(m)) setStep('code');
      }
    } finally {
      setBusy(false);
    }
  }
  async function useExisting(profile: string) {
    setBusy(true);
    setError('');
    const { error: e } = await supabase.rpc('family_link_child_watch', {
      p_child: child.id,
      p_profile: profile,
    });
    setBusy(false);
    if (e) {
      setError(e.code === 'P0001' ? e.message : tr('familyScreenBreak.unableToAssignWatch'));
      return;
    }
    onAssigned();
    setStep('done');
  }
  const digits = code.replace(/\D/g, '');
  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={busy ? undefined : onClose}
    >
      <KeyboardAvoidingView
        behavior="padding"
        style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(29,43,51,0.3)' }}
      >
        <TouchableOpacity
          style={StyleSheet.absoluteFill}
          disabled={busy}
          onPress={onClose}
          accessibilityLabel={tr('common.close')}
        />
        <SwipeSheet onClose={busy ? undefined : onClose} style={{ maxHeight: '88%' }}>
          <ScrollView
            automaticallyAdjustKeyboardInsets
            style={{ flexGrow: 0 }}
            contentContainerStyle={st.sheet}
            keyboardShouldPersistTaps="handled"
          >
            <View
              style={{
                width: 38,
                height: 5,
                borderRadius: 3,
                backgroundColor: '#D2DAD6',
                alignSelf: 'center',
              }}
            />
            {step === 'start' ? (
              <>
                <Text style={st.sheetTitle}>Assign a watch to {name}</Text>
                <Text style={st.sub}>{tr('familyScreenBreak.useUnassignedOrSetUpNewWatch')}</Text>
                {spare.map((w) => (
                  <TouchableOpacity
                    key={w.id}
                    accessibilityRole="button"
                    disabled={busy}
                    onPress={() => void useExisting(w.profile_user_id!)}
                    style={st.option}
                  >
                    <Ionicons name="watch" size={22} color={T.primary} />
                    <Text style={[st.rowTitle, { flex: 1 }]}>{w.name}</Text>
                    <Ionicons name="chevron-forward" size={18} color={T.muted} />
                  </TouchableOpacity>
                ))}
                <TouchableOpacity
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={() => setStep('code')}
                  style={st.cta}
                >
                  <Text style={st.ctaText}>{tr('familyScreenBreak.setUpNewWatchBtn')}</Text>
                </TouchableOpacity>
              </>
            ) : step === 'code' ? (
              <>
                <Text style={st.kicker}>{tr('familyScreenBreak.stepOneOfTwo')}</Text>
                <Text style={st.sheetTitle}>{tr('familyScreenBreak.enterWatchCode')}</Text>
                <Text style={st.body}>
                  On {name}'s Apple Watch, open MoodPals. It shows a 6-digit code.
                </Text>
                <TextInput
                  value={code}
                  onChangeText={(t) => setCode(t.replace(/\D/g, '').slice(0, 6))}
                  placeholder="000000"
                  placeholderTextColor="#C3CDC8"
                  keyboardType="number-pad"
                  textContentType="oneTimeCode"
                  maxLength={6}
                  autoFocus
                  accessibilityLabel={tr('familyScreenBreak.watchCodeLabel')}
                  style={st.codeInput}
                  onSubmitEditing={() => {
                    if (digits.length === 6) setStep('color');
                  }}
                />
                <TouchableOpacity
                  accessibilityRole="button"
                  disabled={digits.length !== 6}
                  onPress={() => {
                    setError('');
                    setStep('color');
                  }}
                  style={[st.cta, digits.length !== 6 && { opacity: 0.5 }]}
                >
                  <Text style={st.ctaText}>{tr('familyScreenBreak.nextBtn')}</Text>
                </TouchableOpacity>
              </>
            ) : step === 'color' ? (
              <>
                <Text style={st.kicker}>{tr('familyScreenBreak.stepTwoOfTwo')}</Text>
                <Text style={st.sheetTitle}>{tr('familyScreenBreak.chooseWatchColorTitle')}</Text>
                <Text style={st.sub}>So you can tell {name}'s watch apart in MoodPals.</Text>
                <View style={{ alignItems: 'center' }}>
                  <WatchImage color={color} name={shortProfileName(name)} width={100} />
                </View>
                <WatchColorGrid value={color} onChange={setColor} name={shortProfileName(name)} />
                <TouchableOpacity
                  accessibilityRole="button"
                  disabled={!color || busy}
                  onPress={() => void finish()}
                  style={[st.cta, (!color || busy) && { opacity: 0.5 }]}
                >
                  {busy ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={st.ctaText}>
                      {color
                        ? tr('familyScreenBreak.assignWatchAction')
                        : tr('familyScreenBreak.chooseAColour')}
                    </Text>
                  )}
                </TouchableOpacity>
                <TouchableOpacity
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={() => setStep('code')}
                  style={{ alignItems: 'center', minHeight: 44, justifyContent: 'center' }}
                >
                  <Text style={st.link}>{tr('common.back')}</Text>
                </TouchableOpacity>
              </>
            ) : (
              <View style={{ alignItems: 'center', gap: 10 }}>
                <Ionicons name="checkmark-circle" size={64} color={T.primary} />
                <Text style={[st.sheetTitle, { textAlign: 'center' }]}>
                  {name}'s watch is set up
                </Text>
                <Text style={[st.body, { textAlign: 'center' }]}>
                  {name} can pick moods on the watch. You'll see them on Today.
                </Text>
                <TouchableOpacity
                  accessibilityRole="button"
                  onPress={onClose}
                  style={[st.cta, { alignSelf: 'stretch' }]}
                >
                  <Text style={st.ctaText}>{tr('common.done')}</Text>
                </TouchableOpacity>
              </View>
            )}
            {error ? (
              <Text style={[st.sub, { color: red, textAlign: 'center' }]}>{error}</Text>
            ) : null}
          </ScrollView>
        </SwipeSheet>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// ---------- Insights ----------

const PERIODS = (): { key: BreakPeriod; label: string }[] => [
  { key: 'day', label: tr('familyScreenBreak.periodDay') },
  { key: 'week', label: tr('familyScreenBreak.periodWeek') },
  { key: 'month', label: tr('familyScreenBreak.periodMonth') },
  { key: 'year', label: tr('familyScreenBreak.periodYear') },
];

function periodTitle(period: BreakPeriod, anchor: Date) {
  const r = periodRange(period, anchor);
  if (period === 'day')
    return r.start.toLocaleDateString(locale(), {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    });
  if (period === 'week') {
    const last = new Date(r.end.getFullYear(), r.end.getMonth(), r.end.getDate() - 1);
    return (
      r.start.toLocaleDateString(locale(), { month: 'short', day: 'numeric' }) +
      ' – ' +
      last.toLocaleDateString(locale(), { month: 'short', day: 'numeric' })
    );
  }
  if (period === 'month')
    return r.start.toLocaleDateString(locale(), { month: 'long', year: 'numeric' });
  return String(r.start.getFullYear());
}

function fromSync(r: BreakSyncRow): SessionRow {
  return {
    id: r.id,
    child_id: r.child_id,
    started_at: r.started_at,
    deadline_at: r.deadline_at,
    ended_at: r.ended_at || null,
    granted_seconds: r.granted_seconds,
    status: r.status,
    version: r.version,
  };
}
function fromNative(s: BreakSession): SessionRow {
  return {
    id: s.id,
    child_id: s.childId,
    started_at: new Date(s.startedAt * 1000).toISOString(),
    deadline_at: new Date(s.deadline * 1000).toISOString(),
    ended_at: s.endedAt ? new Date(s.endedAt * 1000).toISOString() : null,
    granted_seconds: s.grantedSeconds,
    status: s.status,
    version: s.version,
  };
}

function ChildMedals({ child, devices }: { child: FamilyChild; devices: FamilyDevice[] }) {
  const [rows, setRows] = useState<SessionRow[]>([]);
  const [state] = useBreakState();
  const deviceName = useDeviceNames(devices);
  useEffect(() => {
    let live = true;
    const since = new Date(Date.now() - 30 * 864e5).toISOString();
    void supabase
      .from('screen_break_sessions')
      .select(
        'id,child_id,family_device_id,started_at,deadline_at,ended_at,granted_seconds,status,version'
      )
      .eq('child_id', child.id)
      .gte('started_at', since)
      .order('started_at')
      .limit(500)
      .then(({ data }) => {
        if (live) setRows((data as SessionRow[]) || []);
      });
    return () => {
      live = false;
    };
  }, [child.id, state?.session?.version, state?.session?.status]);
  const all = useMemo(() => {
    const m = new Map<string, SessionRow>();
    [
      ...rows,
      ...pendingBreakSync()
        .filter((r) => r.child_id === child.id)
        .map(fromSync),
      ...(state?.session && state.session.childId === child.id ? [fromNative(state.session)] : []),
    ].forEach((r) => {
      const p = m.get(r.id);
      if (!p || r.version >= p.version) m.set(r.id, r);
    });
    return [...m.values()];
  }, [rows, state, child.id]);
  return (
    <BreakMedals
      name={child.name}
      rows={all}
      deviceName={deviceName}
      isTablet={(id) => !!id && devices.find((d) => d.id === id)?.device_type === 'ipad'}
    />
  );
}

function InsightsScreen({
  child,
  onBack,
  sheet,
}: {
  child: FamilyChild;
  onBack: () => void;
  sheet?: boolean;
}) {
  const [period, setPeriod] = useState<BreakPeriod>('week');
  const [anchor, setAnchor] = useState(() => new Date());
  const [rows, setRows] = useState<SessionRow[]>([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState('');
  const [state] = useBreakState();
  const { isPlus } = usePlus();
  const allowed = isPlus || !!state?.allowed || !state?.entitlementKnown;
  const active =
    state?.session && state.session.childId === child.id && state.session.status === 'active'
      ? state.session
      : null;
  const now = useNow(!!active);
  const range = periodRange(period, anchor),
    previous = periodRange(period, anchor, -1);
  const isCurrent = range.start <= new Date() && new Date() < range.end;
  useEffect(() => {
    let live = true;
    setLoading(true);
    setError('');
    void supabase
      .from('screen_break_sessions')
      .select(
        'id,child_id,family_device_id,started_at,deadline_at,ended_at,granted_seconds,status,version'
      )
      .eq('child_id', child.id)
      .lt('started_at', range.end.toISOString())
      .gte('deadline_at', previous.start.toISOString())
      .order('started_at')
      .limit(2000)
      .then(({ data, error: e }) => {
        if (!live) return;
        setLoading(false);
        if (e) setError(tr('familyScreenBreak.unableToLoadHistoryShowingLocal'));
        setRows((data as SessionRow[]) || []);
      });
    return () => {
      live = false;
    };
  }, [child.id, period, range.start.getTime(), state?.session?.version]);
  // Sessions recorded on this iPhone that haven't reached the server yet count too (each id once, newest version).
  const all = useMemo(() => {
    const local = pendingBreakSync()
      .filter((r) => r.child_id === child.id)
      .map(fromSync);
    if (state?.session && state.session.childId === child.id) local.push(fromNative(state.session));
    return [...rows, ...local];
  }, [rows, state, child.id]);
  const family = useFamilyDevices();
  const deviceName = useDeviceNames(family.devices);
  const [device, setDevice] = useState<string>('all');
  const deviceKey = (r: SessionRow) => r.family_device_id || PHONE;
  const shown = useMemo(
    () => (device === 'all' ? all : all.filter((r) => deviceKey(r) === device)),
    [all, device]
  );
  const stats = useMemo(
    () => periodStats(shown, period, anchor, new Date(now)),
    [shown, period, anchor, Math.floor(now / 60000)]
  );
  const byDevice = useMemo(() => {
    const keys = [...new Set(all.map(deviceKey))];
    return keys
      .map((k) => {
        const p = periodStats(
          all.filter((r) => deviceKey(r) === k),
          period,
          anchor,
          new Date(now)
        );
        return {
          key: k,
          name: k === PHONE ? tr('familyScreenBreak.thisIPhone') : deviceName(k),
          seconds: p.seconds,
          sessions: p.sessions,
          buckets: p.buckets,
        };
      })
      .filter((x) => x.seconds > 0 || x.sessions > 0)
      .sort((a, b) => b.seconds - a.seconds);
  }, [all, period, anchor, deviceName, Math.floor(now / 60000)]);
  const deviceTotal = useMemo(
    () =>
      byDevice.reduce(
        (t, d) => ({ seconds: t.seconds + d.seconds, sessions: t.sessions + d.sessions }),
        { seconds: 0, sessions: 0 }
      ),
    [byDevice]
  );
  const compare = comparison(stats);
  const notes = observations(stats, period);
  return (
    <View style={{ gap: 14 }}>
      {sheet ? (
        <View style={{ gap: 10 }}>
          <View
            style={{
              width: 38,
              height: 5,
              borderRadius: 3,
              backgroundColor: '#D2DAD6',
              alignSelf: 'center',
            }}
          />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <IconTile icon="bar-chart" color={TINT_INK[2]} />
            <Text style={[st.title, { flex: 1 }]} numberOfLines={1}>
              {child.name}
            </Text>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={tr('common.close')}
              onPress={onBack}
              style={st.moreBtn}
            >
              <Ionicons name="close" size={22} color={T.ink} />
            </TouchableOpacity>
          </View>
        </View>
      ) : (
        <>
          <Back label={child.name} onPress={onBack} />
          <Text style={st.title}>{tr('familyScreenBreak.screenTimeInsightsRow')}</Text>
        </>
      )}
      <View style={st.segment}>
        {PERIODS().map((p) => (
          <TouchableOpacity
            key={p.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: period === p.key }}
            onPress={() => {
              setPeriod(p.key);
              setAnchor(new Date());
            }}
            style={[st.segBtn, period === p.key && st.segOn]}
          >
            <Text style={[st.segText, period === p.key && { color: '#fff' }]}>{p.label}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <PeriodPicker period={period} anchor={anchor} onPick={setAnchor} />
      {family.devices.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {[
            { id: 'all', name: 'All devices' },
            { id: PHONE, name: tr('familyScreenBreak.thisIPhone') },
            ...family.devices.map((d) => ({ id: d.id, name: d.name })),
          ].map((o) => (
            <Chip key={o.id} label={o.name} on={device === o.id} onPress={() => setDevice(o.id)} />
          ))}
        </View>
      ) : null}
      {error ? <Text style={[st.sub, { color: red }]}>{error}</Text> : null}
      {loading ? <ActivityIndicator color={T.primary} /> : null}
      <ChildApps childId={child.id} start={range.start.getTime()} end={range.end.getTime()} />
      <View style={st.grid}>
        <Stat
          label={tr('familyScreenBreak.screenBreakTimeStat')}
          value={formatDuration(stats.seconds)}
          sub={tr('familyScreenBreak.recordedSessionsForChild', { name: child.name })}
        />
        <Stat
          label={tr('familyScreenBreak.dailyAverageStat')}
          value={formatDuration(stats.dailyAverage)}
          sub={
            stats.days === 1
              ? tr('familyScreenBreak.overOneDay')
              : tr('familyScreenBreak.overDaysCount', { count: stats.days })
          }
        />
        <Stat
          label={tr('familyScreenBreak.sessionsStat')}
          value={String(stats.sessions)}
          sub={tr('familyScreenBreak.completedSessions', { count: stats.completed })}
        />
        <Stat
          label={tr('familyScreenBreak.timeGrantedStat')}
          value={formatDuration(stats.grantedSeconds)}
          sub={tr('familyScreenBreak.allowedByYouSub')}
        />
      </View>
      {active && period === 'day' && isCurrent ? (
        <View style={st.note}>
          <Ionicons name="time-outline" size={18} color={T.primary} />
          <Text style={[st.sub, { color: T.ink, flex: 1 }]}>
            Active now: {countdown(active.deadline * 1000 - now)} left, ends{' '}
            {clock(active.deadline)}
          </Text>
        </View>
      ) : null}
      <View style={st.card}>
        <Text style={st.kicker}>
          Compared to{' '}
          {
            (
              {
                day: tr('familyScreenBreak.previousDay'),
                week: tr('familyScreenBreak.previousWeek'),
                month: tr('familyScreenBreak.previousMonth'),
                year: tr('familyScreenBreak.previousYear'),
              } as const
            )[period]
          }
        </Text>
        {allowed ? (
          <Text style={st.body}>
            {compare
              ? tr('familyScreenBreak.compareScreenBreakTime', { comparison: compare.text })
              : tr('familyScreenBreak.notEnoughHistoryToCompare')}
          </Text>
        ) : (
          <Text style={st.body}>{tr('familyScreenBreak.comparisonsPlusPitch')}</Text>
        )}
      </View>
      <View style={st.card}>
        <Text style={st.kicker}>
          {
            (
              {
                day: tr('familyScreenBreak.sessionsByHour'),
                week: tr('familyScreenBreak.sessionsByDay'),
                month: tr('familyScreenBreak.sessionsByWeek'),
                year: tr('familyScreenBreak.sessionsByMonth'),
              } as const
            )[period]
          }
        </Text>
        {stats.hasData ? (
          <StackedBars
            period={period}
            series={
              device === 'all' && byDevice.length > 1
                ? byDevice
                : [{ key: 'one', name: child.name, buckets: stats.buckets }]
            }
          />
        ) : (
          <Text style={st.body}>
            {tr('familyScreenBreak.noScreenBreakSessionsInPeriod', { name: child.name })}
          </Text>
        )}
        {stats.highest && period !== 'day' ? (
          <Text style={st.sub}>
            {tr('familyScreenBreak.longestSession', {
              period:
                period === 'week'
                  ? stats.highest.start.toLocaleDateString(locale(), { weekday: 'long' })
                  : period === 'month'
                    ? tr('familyScreenBreak.weekNumberLabel', {
                        number: stats.highest.label.replace('Wk ', ''),
                      })
                    : stats.highest.start.toLocaleDateString(locale(), { month: 'long' }),
              duration: formatDuration(stats.highest.seconds),
            })}
          </Text>
        ) : null}
      </View>
      {device === 'all' &&
      (family.devices.length > 0 || byDevice.some((d) => d.key !== PHONE)) &&
      byDevice.length > 0 ? (
        <View style={st.card}>
          <Text style={st.kicker}>{tr('familyScreenBreak.byDeviceHeader')}</Text>
          {[
            ...byDevice,
            {
              key: 'total',
              name: tr('familyScreenBreak.totalLabel'),
              seconds: deviceTotal.seconds,
              sessions: deviceTotal.sessions,
            },
          ].map((d) => (
            <View
              key={d.key}
              style={[
                { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
                d.key === 'total'
                  ? { borderTopWidth: 1, borderTopColor: T.border, paddingTop: 8 }
                  : null,
              ]}
            >
              <View style={{ flex: 1 }}>
                <Text style={[st.body, d.key === 'total' ? { fontWeight: '800' } : null]}>
                  {d.name}
                </Text>
                <Text style={st.sub}>
                  {d.sessions} session{d.sessions === 1 ? '' : 's'}
                </Text>
              </View>
              <Text style={[st.body, { fontWeight: '800' }]}>{formatDuration(d.seconds)}</Text>
            </View>
          ))}
          {deviceTotal.seconds > stats.seconds ? (
            <Text style={st.sub}>{tr('familyScreenBreak.overlappingSessionsNote')}</Text>
          ) : null}
        </View>
      ) : null}
      {allowed && notes.length ? (
        <View style={st.card}>
          {notes.map((n) => (
            <Text key={n} style={st.body}>
              • {n}
            </Text>
          ))}
        </View>
      ) : null}
      <Text style={st.sub}>
        {tr('familyScreenBreak.screenBreakTimeExplanation', { name: child.name })}
      </Text>
    </View>
  );
}

function bucketName(period: BreakPeriod, b: Bucket) {
  if (period === 'day') return b.start.toLocaleTimeString(locale(), { hour: 'numeric' });
  if (period === 'week')
    return b.start.toLocaleDateString(locale(), {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    });
  if (period === 'month')
    return tr('familyScreenBreak.weekStartingFrom', {
      week: b.label.replace('Wk', tr('familyScreenBreak.periodWeek')),
      date: b.start.toLocaleDateString(locale(), { month: 'short', day: 'numeric' }),
    });
  return b.start.toLocaleDateString(locale(), { month: 'long' });
}

// Line graph of recorded Screen Break time. Press and drag along it to read the time at each point.
const SERIES_COLORS = [T.primary, '#4A8CFF', '#F2A93B', '#E5484D', '#9B7BC8', '#2A9DA8'];
/** Colored stacked bars, one color per device; tap a bar for its time. */
/** This week and today for one child, Actions-card style. */
function ChildStats({
  child,
  onPress,
  footer,
}: {
  child: FamilyChild;
  onPress: () => void;
  footer?: React.ReactNode;
}) {
  const [state] = useBreakState();
  const [rows, setRows] = useState<SessionRow[]>([]);
  const week = periodRange('week', new Date()),
    ws = week.start.getTime();
  useEffect(() => {
    let live = true;
    void supabase
      .from('screen_break_sessions')
      .select(
        'id,child_id,family_device_id,started_at,deadline_at,ended_at,granted_seconds,status,version'
      )
      .eq('child_id', child.id)
      .gte('deadline_at', new Date(ws).toISOString())
      .order('started_at')
      .limit(500)
      .then(({ data }) => {
        if (live) setRows((data as SessionRow[]) || []);
      });
    return () => {
      live = false;
    };
  }, [child.id, ws, state?.session?.version]);
  const all = useMemo(() => {
    const local = pendingBreakSync()
      .filter((r) => r.child_id === child.id)
      .map(fromSync);
    if (state?.session && state.session.childId === child.id) local.push(fromNative(state.session));
    return [...rows, ...local];
  }, [rows, state, child.id]);
  const now = new Date(),
    day = periodStats(all, 'day', now, now),
    wk = periodStats(all, 'week', now, now);
  const top = useMemo(() => {
    const by = new Map<number, number>();
    for (const m of socialMarks(ws))
      if (m.member === child.id) by.set(m.app, (by.get(m.app) || 0) + m.minutes);
    return [...by].sort((a, b) => b[1] - a[1])[0];
  }, [child.id, ws]);
  const peak = Math.max(60, ...wk.buckets.map((b) => b.seconds));
  const val = (label: string, value: string, color: string) => (
    <View style={{ gap: 2 }}>
      <Text style={{ fontSize: 12, fontWeight: '800', color }}>{label}</Text>
      <Text style={st.statNum}>{value}</Text>
    </View>
  );
  const head = (icon: any, color: string, title: string) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
      <Ionicons name={icon} size={18} color={color} />
      <Text style={st.statHead}>{title}</Text>
    </View>
  );
  return (
    <View style={[st.statBox, { flexDirection: 'column', alignItems: 'stretch', gap: 12 }]}>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={tr('familyScreenBreak.openScreenTimeHistoryLabel')}
        onPress={onPress}
        activeOpacity={0.7}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}
      >
        <View style={{ flex: 1, gap: 10 }}>
          {head('calendar', '#4A8CFF', tr('familyScreenBreak.screenTimeHeader'))}
          <View style={{ flexDirection: 'row', gap: 18 }}>
            {val(tr('familyScreenBreak.todayStat'), formatDuration(day.seconds), '#F2A93B')}
            {val(tr('familyScreenBreak.thisWeekStat'), formatDuration(wk.seconds), T.primary)}
            {val(tr('familyScreenBreak.dailyAvgStat'), formatDuration(wk.dailyAverage), '#4A8CFF')}
          </View>
          {top ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={{ fontSize: 12, fontWeight: '800', color: '#9B7BC8' }}>
                {tr('familyScreenBreak.topAppLabel')}
              </Text>
              <View style={{ height: 22, flex: 1 }}>
                {SocialAppLabel ? (
                  <SocialAppLabel app={top[0]} style={{ height: 22, flex: 1 }} />
                ) : null}
              </View>
              <Text style={{ fontSize: 13, fontWeight: '900', color: T.ink }}>
                {formatDuration(top[1] * 60)}
              </Text>
            </View>
          ) : null}
        </View>
        <View
          style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 4, height: 56 }}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          {wk.buckets.map((b, i) => (
            <View
              key={i}
              style={{
                width: 7,
                height: Math.max(5, (56 * b.seconds) / peak),
                borderRadius: 4,
                backgroundColor: b.seconds ? T.primary : '#E3EEE8',
              }}
            />
          ))}
        </View>
      </TouchableOpacity>
      {footer ? (
        <View style={{ borderTopWidth: 1, borderTopColor: '#F0EEF4', paddingTop: 12 }}>
          {footer}
        </View>
      ) : null}
    </View>
  );
}

function StackedBars({
  period,
  series,
}: {
  period: BreakPeriod;
  series: { key: string; name: string; buckets: Bucket[] }[];
}) {
  const [picked, setPicked] = useState<number | null>(null),
    [width, setWidth] = useState(0);
  const H = 140,
    n = series[0]?.buckets.length || 0;
  const totals = Array.from({ length: n }, (_, i) =>
    series.reduce((t, x) => t + (x.buckets[i]?.seconds || 0), 0)
  );
  const peak = Math.max(60, ...totals),
    total = totals.reduce((a, b) => a + b, 0);
  const gap = n > 12 ? 3 : 6,
    bw = n ? Math.max(4, (width - gap * (n - 1)) / n) : 0;
  const sel = picked !== null ? picked : null;
  return (
    <View style={{ gap: 10 }}>
      <View>
        <Text style={st.statValue}>{formatDuration(sel !== null ? totals[sel] : total)}</Text>
        <Text style={st.sub}>
          {sel !== null
            ? bucketName(period, series[0].buckets[sel])
            : tr('familyScreenBreak.totalLabel')}
        </Text>
      </View>
      <View
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        style={{ height: H, flexDirection: 'row', alignItems: 'flex-end', gap }}
      >
        {width
          ? totals.map((t, i) => (
              <TouchableOpacity
                key={i}
                accessibilityRole="button"
                accessibilityLabel={
                  bucketName(period, series[0].buckets[i]) + ', ' + formatDuration(t)
                }
                onPress={() => {
                  void Haptics.selectionAsync();
                  setPicked((p) => (p === i ? null : i));
                }}
                style={{ width: bw, height: H, justifyContent: 'flex-end' }}
              >
                <View
                  style={{
                    height: Math.max(4, (H * t) / peak),
                    borderRadius: Math.min(6, bw / 2),
                    overflow: 'hidden',
                    backgroundColor: t ? undefined : '#EEF2F0',
                    opacity: sel === null || sel === i ? 1 : 0.35,
                    flexDirection: 'column-reverse',
                  }}
                >
                  {t
                    ? series.map((x, k) => {
                        const v = x.buckets[i]?.seconds || 0;
                        return v ? (
                          <View
                            key={x.key}
                            style={{
                              flex: v,
                              backgroundColor: SERIES_COLORS[k % SERIES_COLORS.length],
                            }}
                          />
                        ) : null;
                      })
                    : null}
                </View>
              </TouchableOpacity>
            ))
          : null}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        {[0, Math.floor((n - 1) / 2), n - 1]
          .filter((v, i, a) => n && a.indexOf(v) === i)
          .map((i) => (
            <Text key={i} style={st.axis}>
              {series[0].buckets[i].label}
            </Text>
          ))}
      </View>
      {series.length > 1 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
          {series.map((x, k) => (
            <View key={x.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <View
                style={{
                  width: 10,
                  height: 10,
                  borderRadius: 5,
                  backgroundColor: SERIES_COLORS[k % SERIES_COLORS.length],
                }}
              />
              <Text style={[st.sub, { fontWeight: '700' }]}>{x.name}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

// Same date header as the Health detail screens: ‹ title ˄ › with a card of tiles, newest first.
function PeriodPicker({
  period,
  anchor,
  onPick,
}: {
  period: BreakPeriod;
  anchor: Date;
  onPick: (d: Date) => void;
}) {
  const [open, setOpen] = useState(false);
  const today = new Date(),
    current = periodRange(period, anchor),
    latest = periodRange(period, today);
  const canForward = current.start < latest.start;
  const tiles: { key: string; top: string; bottom: string; date: Date }[] = [];
  const count = period === 'day' ? 14 : period === 'week' ? 8 : period === 'month' ? 12 : 4;
  for (let i = 0; i < count; i++) {
    const d = periodRange(period, today, -i).start;
    const top =
      period === 'day'
        ? [
            tr('familyScreenBreak.shortSun'),
            tr('familyScreenBreak.shortMon'),
            tr('familyScreenBreak.shortTue'),
            tr('familyScreenBreak.shortWed'),
            tr('familyScreenBreak.shortThu'),
            tr('familyScreenBreak.shortFri'),
            tr('familyScreenBreak.shortSat'),
          ][d.getDay()]
        : period === 'week'
          ? d.toLocaleDateString(locale(), { month: 'short' })
          : period === 'month'
            ? String(d.getFullYear()).slice(2)
            : tr('familyScreenBreak.periodYear');
    const bottom =
      period === 'day' || period === 'week'
        ? String(d.getDate())
        : period === 'month'
          ? d.toLocaleDateString(locale(), { month: 'short' })
          : String(d.getFullYear());
    tiles.push({ key: period + i, top, bottom, date: d });
  }
  return (
    <View style={{ gap: 12 }}>
      <View style={st.dateRow}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={tr('familyScreenBreak.previousLabel')}
          onPress={() => onPick(periodRange(period, anchor, -1).start)}
          style={st.arrow}
        >
          <Ionicons name="chevron-back" size={18} color={T.primary} />
        </TouchableOpacity>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={tr('familyScreenBreak.choosePeriodA11y', {
            period,
            title: periodTitle(period, anchor),
          })}
          onPress={() => setOpen((o) => !o)}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
        >
          <Text style={st.dateText}>{periodTitle(period, anchor)}</Text>
          <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={T.primary} />
        </TouchableOpacity>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={tr('familyScreenBreak.nextBtn')}
          disabled={!canForward}
          onPress={() => onPick(periodRange(period, anchor, 1).start)}
          style={[st.arrow, { opacity: canForward ? 1 : 0 }]}
        >
          <Ionicons name="chevron-forward" size={18} color={T.primary} />
        </TouchableOpacity>
      </View>
      {open ? (
        <View style={[st.card, { gap: 10 }]}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {tiles.map((t) => {
              const on = periodRange(period, t.date).start.getTime() === current.start.getTime();
              return (
                <TouchableOpacity
                  key={t.key}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={periodTitle(period, t.date)}
                  onPress={() => {
                    onPick(t.date);
                    setOpen(false);
                  }}
                  style={[
                    st.dateChip,
                    period === 'year' && { width: 64 },
                    on && { backgroundColor: T.primary },
                  ]}
                >
                  <Text style={{ fontSize: 11, fontWeight: '700', color: on ? '#fff' : T.muted }}>
                    {t.top}
                  </Text>
                  <Text style={{ fontSize: 15, fontWeight: '800', color: on ? '#fff' : T.ink }}>
                    {t.bottom}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      ) : null}
    </View>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <View style={st.stat}>
      <Text style={st.statLabel}>{label}</Text>
      <Text style={st.statValue}>{value}</Text>
      <Text style={st.sub}>{sub}</Text>
    </View>
  );
}

function Back({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <TouchableOpacity accessibilityRole="button" onPress={onPress} style={st.back}>
      <Ionicons name="chevron-back" size={18} color={T.primary} />
      <Text style={{ color: T.primary, fontWeight: '800' }}>{label}</Text>
    </TouchableOpacity>
  );
}

const TINTS = ['#E4F6EA', '#EAF1FF', '#F4EBFF', '#FFF7E8', '#FDECE8'],
  TINT_INK = ['#23966A', '#4A8CFF', '#9B7BC8', '#C98A0B', '#DA4B31'];
const st = StyleSheet.create({
  hero: {
    borderRadius: 23,
    backgroundColor: '#E8F5EF',
    padding: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  heroKicker: { fontSize: 11, letterSpacing: 1, fontWeight: '900', color: '#3B8A6A' },
  heroTitle: { fontSize: 22, lineHeight: 27, fontWeight: '900', color: T.ink },
  heroCard: { backgroundColor: '#E8F5EF', borderColor: '#E8F5EF' },
  famSegment: { flexDirection: 'row', backgroundColor: '#E6EEEA', borderRadius: 14, padding: 3 },
  segmentItem: {
    flex: 1,
    minHeight: 40,
    borderRadius: 11,
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentOn: {
    backgroundColor: '#fff',
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
  },
  segmentText: { fontSize: 15, fontWeight: '800', color: T.muted },
  moreBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: T.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bubble: { width: 74, alignItems: 'center', gap: 4 },
  memberCard: {
    width: 80,
    minHeight: 86,
    paddingVertical: 8,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#fff',
    borderWidth: 0,
    shadowColor: '#DCE8E1',
    shadowOpacity: 1,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 4 },
  },
  watchBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#fff',
    borderRadius: 24,
    borderWidth: 2,
    borderColor: '#E3D6FF',
    padding: 12,
    minHeight: 74,
    shadowColor: '#C9B4F5',
    shadowOpacity: 1,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 5 },
  },
  sheetClose: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dockShell: { paddingTop: 10, paddingHorizontal: 20, paddingBottom: 4, gap: 8 },
  dockHead: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 4 },
  dockLabel: { color: '#0F4D3A', fontSize: 17, fontWeight: '900' },
  dockInner: {},
  roundBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#fff',
    borderWidth: 2,
    borderColor: '#D5EEDF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  roundLabel: { fontSize: 12, fontWeight: '800', color: T.ink },
  statBox: {
    backgroundColor: '#fff',
    borderRadius: 24,
    padding: 16,
    gap: 10,
    flexDirection: 'row',
    alignItems: 'center',
    ...CARD_EDGE,
  },
  statHead: { fontSize: 17, fontWeight: '900', color: T.ink },
  statNum: { fontSize: 20, fontWeight: '900', color: T.ink },
  statBig: { fontSize: 26, fontWeight: '900', color: T.ink },
  statOrb: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
  },
  profile: {
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileName: { fontSize: 12, fontWeight: '800', color: T.muted, maxWidth: 72 },
  profileTimer: {
    position: 'absolute',
    right: 2,
    bottom: 2,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: T.primary,
    borderWidth: 2,
    borderColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tile: { width: 43, height: 43, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  presets: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 },
  preset: {
    width: 58,
    paddingVertical: 9,
    borderRadius: 16,
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#E6EEEA',
  },
  presetText: { fontSize: 13, fontWeight: '800' },
  timerHero: {
    borderRadius: 28,
    paddingTop: 34,
    paddingBottom: 44,
    alignItems: 'center',
    overflow: 'hidden',
  },
  blob: {
    position: 'absolute',
    top: 16,
    width: 250,
    height: 150,
    borderRadius: 110,
    backgroundColor: 'rgba(255,255,255,.16)',
    transform: [{ rotate: '-8deg' }],
  },
  heroTime: {
    fontSize: 54,
    fontWeight: '900',
    color: '#0F4D3A',
    fontVariant: ['tabular-nums'],
    letterSpacing: -1,
  },
  heroSub: { fontSize: 15, fontWeight: '700', color: '#5E7F70' },
  heroRound: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 2,
    borderColor: '#9ED9BC',
    backgroundColor: 'rgba(255,255,255,.6)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroMain: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: '#fff',
    shadowOpacity: 0.35,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 5 },
  },
  frost: {
    paddingHorizontal: 40,
    paddingVertical: 14,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,.55)',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,.95)',
    alignItems: 'center',
    shadowColor: '#34B37E',
    shadowOpacity: 0.16,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 8 },
  },
  heroInfo: { backgroundColor: '#fff', borderRadius: 22, padding: 16, gap: 6, ...CARD_EDGE },
  barTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: '#EEF2F0',
    overflow: 'hidden',
    marginTop: 4,
  },
  barFill: { height: 8, borderRadius: 4 },
  back: { flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 4 },
  title: { fontSize: 28, fontWeight: '900', color: T.ink },
  gate: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 20,
    backgroundColor: 'rgba(244,247,245,0.72)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  gatePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: T.primary,
    borderRadius: 24,
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  headerLock: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heading: { fontSize: 17, fontWeight: '900', color: T.ink },
  kicker: {
    fontSize: 12,
    fontWeight: '900',
    color: T.muted,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  body: { fontSize: 14, lineHeight: 20, color: T.ink },
  sub: { fontSize: 12, lineHeight: 17, color: T.muted },
  card: { backgroundColor: T.surface, borderRadius: 20, padding: 16, gap: 10, ...CARD_EDGE },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  rowLine: { borderTopWidth: 1, borderTopColor: T.border },
  rowTitle: { fontSize: 15, fontWeight: '800', color: T.ink },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: T.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 16, fontWeight: '900', color: T.primary },
  badge: {
    backgroundColor: T.primarySoft,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  badgeText: { fontSize: 11, fontWeight: '800', color: T.primary },
  input: {
    borderWidth: 1,
    borderColor: T.border,
    borderRadius: 14,
    padding: 12,
    fontSize: 15,
    fontWeight: '700',
    color: T.ink,
    backgroundColor: '#fff',
  },
  cta: {
    backgroundColor: '#2A1E3D',
    borderRadius: 26,
    minHeight: 52,
    paddingVertical: 14,
    paddingHorizontal: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaText: { color: '#fff', fontSize: 17, fontWeight: '900' },
  ghost: {
    borderRadius: 26,
    minHeight: 54,
    paddingVertical: 15,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: T.border,
    backgroundColor: '#fff',
  },
  ghostText: { fontSize: 17, fontWeight: '800', color: T.ink },
  timer: { fontSize: 52, fontWeight: '900', color: T.ink, fontVariant: ['tabular-nums'] },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  devChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E3DDF0',
    backgroundColor: '#fff',
    paddingHorizontal: 14,
    minHeight: 44,
    maxWidth: '100%',
  },
  startBig: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: SB,
    borderRadius: 22,
    padding: 16,
    minHeight: 76,
  },
  startIcon: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: 'rgba(255,255,255,0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  startTitle: { fontSize: 18, fontWeight: '900', color: '#fff' },
  startSub: { fontSize: 13, fontWeight: '700', color: 'rgba(255,255,255,0.85)' },
  chip: {
    borderRadius: 18,
    paddingHorizontal: 14,
    minHeight: 44,
    justifyContent: 'center',
    backgroundColor: '#EFE9FA',
  },
  chipOn: { backgroundColor: '#2A1E3D' },
  chipText: { fontSize: 14, fontWeight: '800', color: '#2A1E3D' },
  step: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  setupStatus: {
    gap: 12,
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: T.border,
  },
  durationRow: { flexDirection: 'row', gap: 7, justifyContent: 'space-between' },
  durationPreset: {
    flex: 1,
    alignItems: 'center',
    borderRadius: 16,
    paddingVertical: 10,
    backgroundColor: T.primarySoft,
    gap: 1,
  },
  durationText: { fontSize: 15, fontWeight: '900', color: T.primary },
  durationUnit: { fontSize: 11, fontWeight: '700', color: T.primary },
  customRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 16,
    minHeight: 52,
    paddingHorizontal: 16,
    backgroundColor: T.primarySoft,
  },
  customText: { fontSize: 16, fontWeight: '900', color: T.primary },
  wheelLabel: { fontSize: 13, fontWeight: '700', color: T.muted, textAlign: 'center' },
  wheelOn: { fontSize: 20, fontWeight: '900', color: T.ink },
  wheelOff: { fontSize: 16, fontWeight: '500', color: '#9AA7A0' },
  durationSheet: {
    backgroundColor: T.surface,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 38,
    gap: 16,
    borderWidth: 1,
    borderColor: T.border,
  },

  small: {
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 10,
    minHeight: 44,
    justifyContent: 'center',
    backgroundColor: T.primarySoft,
    alignItems: 'center',
  },
  smallText: { fontSize: 13, fontWeight: '800', color: T.primary },
  trialBanner: {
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
  trialTitle: { fontSize: 15, fontWeight: '900', color: '#4B3A99' },
  note: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: T.primarySoft,
    borderRadius: 16,
    padding: 12,
  },
  link: { color: T.primary, fontWeight: '800', fontSize: 14 },
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: T.surface,
    borderRadius: 18,
    padding: 16,
    ...CARD_EDGE,
  },
  segment: {
    flexDirection: 'row',
    backgroundColor: T.surface,
    borderRadius: 18,
    padding: 4,
    borderWidth: 1,
    borderColor: T.border,
  },
  segBtn: { flex: 1, alignItems: 'center', paddingVertical: 9, borderRadius: 14 },
  segOn: { backgroundColor: T.primary },
  segText: { fontSize: 14, fontWeight: '800', color: T.ink },
  dateRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  arrow: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: T.primary + '22',
  },
  dateText: { fontSize: 16, fontWeight: '800', color: T.primary },
  dateChip: {
    width: 42,
    alignItems: 'center',
    paddingVertical: 7,
    borderRadius: 13,
    backgroundColor: T.background,
    gap: 2,
  },
  calTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 4,
  },
  calStrip: { flexDirection: 'row', gap: 6 },
  calItem: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
    paddingVertical: 8,
    borderRadius: 14,
    backgroundColor: T.surface,
    borderWidth: 1,
    borderColor: T.border,
  },
  calNum: { fontSize: 15, fontWeight: '900', color: T.ink },
  calDay: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: T.primary,
    paddingHorizontal: 18,
    minHeight: 44,
    borderRadius: 22,
  },
  addBtnText: { color: '#fff', fontWeight: '900', fontSize: 15 },
  replaceNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FDF3E1',
    borderRadius: 16,
    padding: 14,
  },
  sheet: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 22,
    paddingBottom: 40,
    gap: 14,
  },
  sheetTitle: { fontSize: 22, fontWeight: '900', color: T.ink },
  codeInput: {
    borderWidth: 1.5,
    borderColor: T.border,
    borderRadius: 18,
    minHeight: 64,
    fontSize: 30,
    fontWeight: '900',
    letterSpacing: 10,
    textAlign: 'center',
    color: T.ink,
    backgroundColor: '#fff',
  },
  editBtn: {
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: 22,
    justifyContent: 'center',
    backgroundColor: T.primarySoft,
  },
  editBtnText: { color: T.primary, fontWeight: '900', fontSize: 15 },
  setupDone: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 52,
    paddingHorizontal: 14,
    borderRadius: 16,
    backgroundColor: T.primarySoft,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 56,
    paddingHorizontal: 14,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: T.border,
    backgroundColor: '#fff',
  },
  navRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  navBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: T.surface,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: T.border,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  stat: {
    flexBasis: '47%',
    flexGrow: 1,
    backgroundColor: T.surface,
    borderRadius: 18,
    padding: 14,
    gap: 3,
    ...CARD_EDGE,
  },
  statLabel: { fontSize: 12, fontWeight: '800', color: T.muted },
  statValue: { fontSize: 24, fontWeight: '900', color: T.ink },
  chart: { flexDirection: 'row', alignItems: 'flex-end', gap: 2 },
  axis: { fontSize: 11, fontWeight: '700', color: T.muted },
  hubHalo: {
    width: 78,
    height: 78,
    borderRadius: 39,
    backgroundColor: '#DDF3E7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hubDeviceGrid: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  hubDeviceCard: {
    width: '48.2%',
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 13,
    gap: 6,
    borderWidth: 2,
    borderColor: '#E2EFE8',
    shadowColor: '#D5E8DE',
    shadowOpacity: 1,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 3 },
  },
  hubDeviceCardOn: {
    borderColor: '#2F9E8F',
    backgroundColor: '#EBF9F3',
    shadowColor: '#A8DEC9',
  },
  hubDeviceCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  hubDeviceIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: '#E3F7EE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hubDeviceIconOn: {
    backgroundColor: '#2F9E8F',
  },
  hubStatusBadge: {
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
    backgroundColor: '#E3F7EE',
  },
  hubStatusBadgeOn: {
    backgroundColor: '#2F9E8F',
  },
  hubStatusSetup: {
    backgroundColor: '#EFE9FA',
  },
  hubStatusOffline: {
    backgroundColor: '#FCE8EE',
  },
  hubStatusText: {
    fontSize: 10,
    fontWeight: '900',
    color: '#1F7A57',
  },
  hubStatusTextOn: {
    color: '#FFFFFF',
  },
  hubDeviceName: {
    fontSize: 15,
    fontWeight: '900',
    color: '#2A1E3D',
    marginTop: 2,
  },
  hubDeviceSub: {
    fontSize: 12,
    fontWeight: '600',
    color: '#5D556E',
  },
  hubDeviceCheck: {
    position: 'absolute',
    right: 11,
    bottom: 11,
  },
  hubPairCard: {
    borderStyle: 'dashed',
    borderColor: '#B8DDD0',
    backgroundColor: '#F7FCF9',
    alignItems: 'flex-start',
  },
  hubPairIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: '#E3F7EE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hubPresetRow: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    gap: 8,
  },
  hubPresetCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    paddingVertical: 10,
    paddingHorizontal: 8,
    alignItems: 'center',
    gap: 3,
    borderWidth: 1.5,
    borderColor: '#E2EFE8',
  },
  hubPresetCardOn: {
    backgroundColor: '#2A1E3D',
    borderColor: '#2A1E3D',
  },
  hubPresetTitle: {
    fontSize: 12,
    fontWeight: '900',
    color: '#2A1E3D',
  },
  hubPresetMins: {
    fontSize: 11,
    fontWeight: '700',
    color: '#5D556E',
  },
  hubPrimaryCta: {
    backgroundColor: '#2F9E8F',
    borderRadius: 26,
    minHeight: 54,
    paddingHorizontal: 18,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#22756A',
    shadowOpacity: 1,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 4 },
  },
  hubSecondaryLink: {
    fontSize: 13,
    fontWeight: '800',
    color: '#5D556E',
  },
  hubRoutineCard: {
    alignSelf: 'stretch',
    backgroundColor: '#F7FCF9',
    borderRadius: 20,
    padding: 14,
    gap: 12,
    borderWidth: 1.5,
    borderColor: '#CDEBDD',
  },
  hubRoutineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  hubRoutineText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#2A1E3D',
  },
  hubDayRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 4,
  },
  hubDayPill: {
    flex: 1,
    minHeight: 36,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D6E8DF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hubDayPillOn: {
    backgroundColor: '#2F9E8F',
    borderColor: '#2F9E8F',
  },
  hubDayText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#5D556E',
  },
  hubDayTextOn: {
    color: '#FFFFFF',
  },
  hubFallbackNote: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F4FAF6',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: '#D9EFE4',
  },
  hubFallbackText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    color: '#465852',
    lineHeight: 17,
  },
});
