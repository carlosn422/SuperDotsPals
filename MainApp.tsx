import { TodayTimers } from './TodayTimers';
import { SheetGrabber, useReduceMotion } from './CircleComponents';
import ConnectedDevices from './ConnectedDevices';
import { FamilyFaces } from './FamilyWatches';
import FamilyScreenBreak, { useScreenBreakSync, QuickFamilyBreak } from './FamilyScreenBreak';
import MiniMoodCalendar from './MiniMoodCalendar';

import SpiritualReading from './SpiritualReading';
import React, { useMemo, useState, useEffect, useRef } from 'react';
import { BlurView } from 'expo-blur';
const HAS_BLUR = (() => {
  try {
    const x = (globalThis as any).expo;
    return !!(x?.modules?.ExpoBlur || x?.getViewConfig?.('ExpoBlur', 'ExpoBlurView'));
  } catch {
    return false;
  }
})();
import {
  AppState,
  StatusBar,
  ScrollView,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Platform,
  Alert,
  useWindowDimensions,
  NativeSyntheticEvent,
  NativeScrollEvent,
  Animated,
  Modal,
  Pressable,
} from 'react-native';
import SwipeSheet from './SwipeSheet';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { supabase } from './supabase';
import { sendMoodToWatch } from './modules/watch-link';
import SuperdotMascot from './SuperdotMascot';
import MoodMascot, { moodToEmotion } from './MoodMascot';
import { useSavedHealth } from './HealthDataPanel';
import { combinedMoodEvents } from './HRVMoodTracker';
import BreathingStudio from './BreathingStudio';
import WellnessCompanion from './WellnessCompanion';
import DrinkDetail from './DrinkDetail';
import { rowAmount, useDrinkGoals } from './Drinks';
import { cheer, refreshNudges } from './Nudges';
import WellnessReminders from './WellnessReminders';
import { signOutAndUnregister } from './PushRegistration';
import WellnessReportExport from './WellnessReportExport';
import { MiniCup, CHOICES as DRINK_CHOICES } from './DrinkQuickAdd';
import { SignalPicker, SentBubble } from './CircleSignalSheet';
import { KindnessCelebrationHost, holdCelebrations } from './KindnessRewards';
import type { SignalId } from './LittleSignalsData';
import {
  WellnessToday,
  WellnessActions,
  WellnessTrends,
  WellnessHealth,
} from './WellnessDesignScreens';
import { LanguagePicker, TipCard, HelpPage } from './SettingsComponents';
import { SideMenu, type MenuKey } from './SideMenu';
import { WatchWidgetsPage } from './WatchWidgets';
import { PhoneWidgetsPage } from './PhoneWidgets';
import { publishDrinksSnapshot } from './WidgetBridge';
import { PalMemories } from './PalMemories';
import { APP_THEME, MascotPlayback, CARD_EDGE } from './MoodMascot';
import Ionicons from '@expo/vector-icons/Ionicons';
import VoiceFriend, { VoicePalChip } from './VoiceFriend';
import * as Notifications from 'expo-notifications';
import { Linking } from 'react-native';
import { CircleProvider, circleNewCount, useCircle } from './CircleStore';
import CircleNavigator, { CircleRoute } from './MyCircleScreens';
import WatchThemesScreen from './WatchThemesScreen';
import { PlusPaywallSheet, PlusSettingsScreen } from './PlusPaywall';
import { usePlus } from './PlusStore';
import {
  AccountRequired,
  AppleLinkPrompt,
  CreateAccountScreen,
  DeleteAccountScreen,
  useAppleLink,
  useIsGuest,
} from './Account';
import { useWatchAutoLink } from './WatchAutoLink';
import { CIRCLE_MOODS } from './LittleSignalsData';
import { useStress, ChartScrubContext } from './StressDashboard';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { displayMood, manualMoodActive, MANUAL_MOOD_HOLD_MS } from './StressEngine';
import { SocialHrvScreen, SocialHrvTodayCard } from './SocialHrv';
import { t as tr, t, locale, useLang, getLangSetting, LANGUAGES, type StringKey } from './i18n';
import Svg, { Rect, Defs, LinearGradient, Stop } from 'react-native-svg';

type Tab =
  'Today' | 'Circle' | 'Watches' | 'Actions' | 'Trends' | 'Health' | 'Settings' | 'People' | 'Pal';
type Period = 'Day' | 'Week' | 'Month' | 'Year';
const C = {
  ink: APP_THEME.ink,
  muted: APP_THEME.muted,
  green: APP_THEME.primary,
  deep: APP_THEME.primary,
  surface: APP_THEME.surface,
  bg: APP_THEME.background,
  mint: APP_THEME.primarySoft,
  peach: '#FFF0DE',
  orange: '#F4A570',
  lilac: APP_THEME.primarySoft,
  purple: APP_THEME.primary,
  line: APP_THEME.border,
  red: '#EC7D8C',
};
const HEALTH_MOOD_KEY = 'mood.healthRefreshAt';
// Each tab keeps its own color so it is easy to find by color as well as by icon.
const tabs: { name: Tab }[] = [
  { name: 'Today' },
  { name: 'Health' },
  { name: 'Actions' },
  { name: 'People' },
  { name: 'Pal' },
];
type MorePage = 'Settings';
const TAB_META: Record<string, { label: StringKey; icon: string }> = {
  Today: { label: 'tab.today', icon: 'home' },
  Health: { label: 'tab.health', icon: 'heart' },
  Actions: { label: 'tab.habits', icon: 'checkmark-circle' },
  People: { label: 'tab.people', icon: 'people' },
  Pal: { label: 'tab.pal', icon: 'chatbubbles' },
};
// Floating bar: four tabs around a quick-log button. My Pal opens from the chat bar above it.
const NAV: (Tab | '+')[] = ['Today', 'Health', '+', 'Actions', 'People'];
const GLOW: Record<string, string> = {
  Today: '#FFE6A3',
  Health: '#DCD3FF',
  Actions: '#CDEFD9',
  People: '#FFD9E2',
  Pal: '#E9D9FF',
  Settings: '#E3E6EE',
};

function whenLabel(iso: string) {
  const d = new Date(iso),
    now = new Date(),
    y = new Date();
  y.setDate(now.getDate() - 1);
  const time = d.toLocaleTimeString(locale(), { hour: 'numeric', minute: '2-digit' });
  if (d.toLocaleDateString(locale()) === now.toLocaleDateString(locale()))
    return t('date.todayAt', { time });
  if (d.toLocaleDateString(locale()) === y.toLocaleDateString(locale())) return t('date.yesterday');
  return now.getTime() - d.getTime() < 6 * 864e5
    ? d.toLocaleDateString(locale(), { weekday: 'short' })
    : d.toLocaleDateString(locale(), { month: 'short', day: 'numeric' });
}
type PalItem = { key: string; text: string; at: string; meta?: string; ref?: string };
type PalKind = 'chat' | 'call' | 'diary';
const AUTO_DIARY = '("","Mood check-in","Watch mood check-in")';
function PalHome({
  active,
  onCall,
  onChat,
  onJournal,
}: {
  active: boolean;
  onCall: () => void;
  onChat: () => void;
  onJournal: () => void;
}) {
  const [lists, setLists] = useState<Record<PalKind, PalItem[]>>({ chat: [], call: [], diary: [] }),
    [week, setWeek] = useState(0),
    [open, setOpen] = useState<PalKind | null>(null),
    [detail, setDetail] = useState<PalItem | null>(null),
    [rev, setRev] = useState(0);
  const close = () => {
    setOpen(null);
    setDetail(null);
  };
  useEffect(() => {
    if (!active) return;
    let live = true;
    (async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;
      const since = new Date();
      since.setDate(since.getDate() - 6);
      since.setHours(0, 0, 0, 0);
      const [m, j, v] = await Promise.all([
        supabase
          .from('wellness_messages')
          .select('content,created_at')
          .eq('user_id', user.id)
          .eq('role', 'user')
          .order('created_at', { ascending: false })
          .limit(200),
        supabase
          .from('wellness_journal')
          .select('id,body,occurred_at')
          .eq('user_id', user.id)
          .not('body', 'is', null)
          .not('body', 'in', AUTO_DIARY)
          .order('occurred_at', { ascending: false })
          .limit(60),
        supabase
          .from('voice_calls')
          .select('id,started_at,ended_at,duration_seconds')
          .eq('user_id', user.id)
          .gt('duration_seconds', 0)
          .order('started_at', { ascending: false })
          .limit(40),
      ]);
      if (!live) return;
      const chat: PalItem[] = [];
      const byDay: Record<string, number> = {};
      for (const r of (m.data || []) as any[]) {
        const k = new Date(r.created_at).toLocaleDateString(locale());
        if (byDay[k] == null) {
          byDay[k] = chat.length;
          chat.push({
            key: 'c' + k,
            text: r.content,
            at: r.created_at,
            meta: tr('mainApp.oneMessage'),
            ref: k,
          });
        } else {
          const it = chat[byDay[k]];
          it.meta = tr('mainApp.messagesCount', { count: parseInt(it.meta || '1') + 1 });
        }
      }
      const diaryRows = ((j.data || []) as any[]).map((r) => ({
        id: r.id,
        text: String(r.body).replace(/^From Ask MoodPal: /, ''),
        at: r.occurred_at as string,
      }));
      const used = new Set<string>();
      const call: PalItem[] = ((v.data || []) as any[]).flatMap((c) => {
        const s0 = Date.parse(c.started_at),
          s1 = Date.parse(c.ended_at || c.started_at) + 5 * 60e3;
        const d = diaryRows.find(
          (r) => !used.has(r.id) && Date.parse(r.at) >= s0 && Date.parse(r.at) <= s1
        );
        if (!d) return [];
        used.add(d.id);
        const min = Math.max(1, Math.round(c.duration_seconds / 60));
        return [
          {
            key: 'v' + c.id,
            text: d.text,
            at: c.started_at,
            meta: tr('mainApp.callMinutes', { min }),
            ref: d.id,
          },
        ];
      });
      const diary = diaryRows
        .filter((r) => !used.has(r.id))
        .map((r) => ({ key: 'd' + r.id, text: r.text, at: r.at, ref: r.id }));
      setLists({ chat, call, diary });
      setWeek(diary.filter((r) => Date.parse(r.at) >= since.getTime()).length);
    })();
    return () => {
      live = false;
    };
  }, [active, rev]);
  const remove = (kind: PalKind, it: PalItem) => {
    Alert.alert(
      t(
        kind === 'chat' ? 'pal.deleteChat' : kind === 'call' ? 'pal.deleteCall' : 'pal.deleteDiary'
      ),
      t('pal.cantRecover'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('common.delete'),
          style: 'destructive',
          onPress: async () => {
            try {
              const {
                data: { user },
              } = await supabase.auth.getUser();
              if (!user || !it.ref) return;
              const q =
                kind === 'chat'
                  ? (() => {
                      const a = new Date(it.ref!),
                        b = new Date(a);
                      b.setDate(b.getDate() + 1);
                      return supabase
                        .from('wellness_messages')
                        .delete()
                        .eq('user_id', user.id)
                        .gte('created_at', a.toISOString())
                        .lt('created_at', b.toISOString());
                    })()
                  : supabase
                      .from('wellness_journal')
                      .delete()
                      .eq('user_id', user.id)
                      .eq('id', it.ref);
              const { error } = await q;
              if (error) throw error;
              setDetail(null);
              setLists((l) => ({ ...l, [kind]: l[kind].filter((x) => x.key !== it.key) }));
              setRev((r) => r + 1);
            } catch (e: any) {
              Alert.alert(t('common.couldNotDelete'), e?.message || t('common.tryAgain'));
            }
          },
        },
      ]
    );
  };
  const tiles: [string, string, string, string, string, () => void][] = [
    ['call', t('pal.call'), t('pal.talkVoice'), '#34B37E', '#E3F4EA', onCall],
    ['chatbubble-ellipses', t('pal.chat'), t('pal.write'), '#8A63D2', '#F1EBFE', onChat],
    [
      'book',
      t('pal.diary'),
      week ? t('pal.thisWeek', { n: week }) : t('pal.writeOrTalk'),
      '#E3A426',
      '#FFF3D6',
      onJournal,
    ],
  ];
  const cats: [PalKind, string, string, string, string, () => void][] = [
    ['chat', 'chatbubble-ellipses', t('pal.chat'), '#8A63D2', '#F1EBFE', onChat],
    ['call', 'call', t('pal.voiceCalls'), '#34B37E', '#E3F4EA', onCall],
    ['diary', 'book', t('pal.diary'), '#E3A426', '#FFF3D6', onJournal],
  ];
  const snip = (it: PalItem) => '\u201C' + it.text.replace(/\s+/g, ' ').trim() + '\u201D';
  const cur = open ? cats.find((c) => c[0] === open)! : null;
  return (
    <View style={{ gap: 18 }}>
      <View style={{ alignItems: 'center', gap: 8 }}>
        <View style={s.palRing}>
          <SuperdotMascot id="Joyful" size={104} />
        </View>
        <Text style={s.palTileSub}>{t('pal.here')}</Text>
        <VoicePalChip label={t('pal.voice')} />
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {tiles.map(([icon, label, sub, fg, bg, onPress]) => (
          <Pressable
            key={label}
            accessibilityRole="button"
            accessibilityLabel={label + ', ' + sub}
            onPress={onPress}
            style={({ pressed }) => [s.palTile, pressed && { opacity: 0.8 }]}
          >
            <View style={[s.palTileIcon, { backgroundColor: bg }]}>
              <Ionicons
                name={icon as React.ComponentProps<typeof Ionicons>['name']}
                size={18}
                color={fg}
              />
            </View>
            <Text style={s.palTileLabel}>{label}</Text>
            <Text style={s.palTileSub} numberOfLines={1}>
              {sub}
            </Text>
          </Pressable>
        ))}
      </View>
      <Text style={s.palHead} accessibilityRole="header">
        {t('pal.recent')}
      </Text>
      <View style={s.palCard}>
        {cats.map(([kind, icon, label, fg, bg], i) => {
          const items = lists[kind],
            top = items[0];
          const sub = top ? snip(top) + ' \u00B7 ' + whenLabel(top.at) : t('pal.nothingYet');
          return (
            <Pressable
              key={kind}
              disabled={!top}
              accessibilityRole="button"
              accessibilityLabel={label + ', ' + items.length + ', ' + sub}
              onPress={() => setOpen(kind)}
              style={({ pressed }) => [
                s.palRecent,
                i > 0 && s.palRecentLine,
                pressed && { opacity: 0.7 },
              ]}
            >
              <View style={[s.palTileIcon, { backgroundColor: bg, marginBottom: 0 }]}>
                <Ionicons
                  name={icon as React.ComponentProps<typeof Ionicons>['name']}
                  size={18}
                  color={fg}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.palRecentTitle}>
                  {label}
                  {items.length ? <Text style={s.palTileSub}>{'  ' + items.length}</Text> : null}
                </Text>
                <Text style={s.palTileSub} numberOfLines={1}>
                  {sub}
                </Text>
              </View>
              {top ? <Ionicons name="chevron-forward" size={18} color={NAV_OFF} /> : null}
            </Pressable>
          );
        })}
      </View>
      <Modal visible={!!open} transparent animationType="slide" onRequestClose={close}>
        <Pressable accessibilityLabel={t('common.close')} style={s.palScrim} onPress={close}>
          <SwipeSheet onClose={close}>
            <Pressable style={s.palSheet}>
              {cur ? (
                <>
                  <View style={s.palGrab} />
                  <View
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 6 }}
                  >
                    <View style={[s.palTileIcon, { backgroundColor: cur[4], marginBottom: 0 }]}>
                      <Ionicons
                        name={cur[1] as React.ComponentProps<typeof Ionicons>['name']}
                        size={18}
                        color={cur[3]}
                      />
                    </View>
                    <Text style={[s.palHead, { flex: 1 }]}>{cur[2]}</Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t('common.close')}
                      hitSlop={8}
                      onPress={close}
                    >
                      <Ionicons name="close" size={22} color={NAV_GREY} />
                    </Pressable>
                  </View>
                  {detail ? (
                    <ScrollView
                      style={{ maxHeight: 460 }}
                      showsVerticalScrollIndicator={false}
                      contentContainerStyle={{ gap: 12, paddingTop: 4 }}
                    >
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t('pal.backCalls')}
                        hitSlop={8}
                        onPress={() => setDetail(null)}
                        style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}
                      >
                        <Ionicons name="chevron-back" size={18} color={NAV_GREY} />
                        <Text style={s.palTileSub}>
                          {whenLabel(detail.at) + (detail.meta ? ' \u00B7 ' + detail.meta : '')}
                        </Text>
                      </Pressable>
                      <View style={s.palBubble}>
                        <Text style={s.palBubbleText}>{detail.text.trim()}</Text>
                      </View>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => remove('call', detail)}
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 6,
                          paddingVertical: 10,
                        }}
                      >
                        <Ionicons name="trash-outline" size={17} color="#D9485F" />
                        <Text style={[s.palRecentTitle, { color: '#D9485F' }]}>
                          {t('common.delete')}
                        </Text>
                      </Pressable>
                    </ScrollView>
                  ) : (
                    <ScrollView style={{ maxHeight: 460 }} showsVerticalScrollIndicator={false}>
                      {lists[cur[0]].map((it, i) => (
                        <Pressable
                          key={it.key}
                          accessibilityRole="button"
                          onPress={() => {
                            if (cur[0] === 'call') setDetail(it);
                            else {
                              close();
                              cur[5]();
                            }
                          }}
                          style={({ pressed }) => [
                            s.palRecent,
                            i > 0 && s.palRecentLine,
                            pressed && { opacity: 0.7 },
                          ]}
                        >
                          <View style={{ flex: 1, gap: 2 }}>
                            <Text style={s.palRecentTitle} numberOfLines={2}>
                              {it.text.replace(/\s+/g, ' ').trim()}
                            </Text>
                            <Text style={s.palTileSub}>
                              {whenLabel(it.at) + (it.meta ? ' \u00B7 ' + it.meta : '')}
                            </Text>
                          </View>
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={t('common.delete')}
                            hitSlop={10}
                            onPress={() => remove(cur[0], it)}
                            style={s.palTrash}
                          >
                            <Ionicons name="trash-outline" size={17} color="#D9485F" />
                          </Pressable>
                        </Pressable>
                      ))}
                    </ScrollView>
                  )}
                </>
              ) : null}
            </Pressable>
          </SwipeSheet>
        </Pressable>
      </Modal>
    </View>
  );
}
function Card({ children, style }: { children: React.ReactNode; style?: any }) {
  return <View style={[s.card, style]}>{children}</View>;
}
function Heading({ title, detail }: { title: string; detail?: string }) {
  return (
    <View style={s.sectionHeader}>
      <Text style={s.sectionTitle}>{title}</Text>
      {detail ? <Text style={s.sectionDetail}>{detail}</Text> : null}
    </View>
  );
}
function AppContent({
  onEditProfile,
}: {
  selectedTheme: string;
  selectedCompanion: string;
  onEditProfile: () => void;
  onThemeChanged: (theme: string, companion: string) => void;
}) {
  const colors = { accent: APP_THEME.primary, pale: APP_THEME.primarySoft };
  const insets = useSafeAreaInsets();
  const { width: pageWidth } = useWindowDimensions();
  const pager = useRef<ScrollView>(null);
  const activePosition = useRef(new Animated.Value(0)).current;
  const [chartScrubbing, setChartScrubbing] = useState(false);
  const [tab, setTab] = useState<Tab>('Today');
  const [healthTrends, setHealthTrends] = useState(false);
  const [moreScreen, setMoreScreen] = useState<MorePage | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [peopleView, setPeopleView] = useState<'circle' | 'family'>('circle');
  const [palView, setPalView] = useState<'chat' | 'history' | null>(null),
    [palVersion, setPalVersion] = useState(0);
  const palScroll = useRef<ScrollView>(null);
  // Tabs mount the first time they (or a neighbor) are shown, so start-up doesn't build every page at once.
  const [seen, setSeen] = useState<Set<string>>(() => new Set(['Today', 'Actions']));
  useEffect(() => {
    const order = [...tabs.map((t) => t.name as string)];
    const i = order.indexOf(tab);
    const want = [order[i - 1], tab, order[i + 1]].filter(Boolean) as string[];
    setSeen((prev) => (want.every((w) => prev.has(w)) ? prev : new Set([...prev, ...want])));
  }, [tab]);
  const [familyDock, setFamilyDock] = useState<React.ReactNode>(null);
  const [todayDay, setTodayDay] = useState(0);
  const pillAnim = useRef(new Animated.Value(0)).current;
  const todayY = useRef(new Animated.Value(0)).current,
    pageY = useRef(new Animated.Value(0)).current,
    pageOff = useRef<Record<string, number>>({});
  const [topPill, setTopPill] = useState(false);
  const [dayPick, setDayPick] = useState(false);
  useEffect(() => {
    pageY.setValue(pageOff.current[tab] || 0);
  }, [tab]);
  const [quickOpen, setQuickOpen] = useState(false),
    [buddyTyping, setBuddyTyping] = useState(false),
    [moreCall, setMoreCall] = useState(false),
    [chatOpen, setChatOpen] = useState(false);
  const [quickAction, setQuickAction] = useState<QuickAction | null>(null);
  const [quickShare, setQuickShare] = useState<CircleRoute[] | null>(null);
  const [quickVerse, setQuickVerse] = useState<
    { mood: string; answers: Record<string, string> } | undefined
  >(undefined);
  const quickRotation = useRef(new Animated.Value(0)).current;
  const reduceQuickMotion = useReduceMotion();
  useEffect(() => {
    if (reduceQuickMotion) {
      quickRotation.setValue(quickOpen ? 1 : 0);
      return;
    }
    const anim = Animated.timing(quickRotation, {
      toValue: quickOpen ? 1 : 0,
      duration: 180,
      useNativeDriver: true,
    });
    anim.start();
    return () => anim.stop();
  }, [quickOpen, reduceQuickMotion]);
  const closeQuick = () => {
    setQuickOpen(false);
    setQuickAction(null);
    setQuickShare(null);
    setQuickVerse(undefined);
  };
  const actionScroll = useRef<ScrollView>(null);
  const settingsScroll = useRef<ScrollView>(null);
  const todayScroll = useRef<ScrollView>(null);
  const watchesScroll = useRef<ScrollView>(null),
    watchesY = useRef(0);
  const [circleReset, setCircleReset] = useState(0);
  const [watchesReset, setWatchesReset] = useState(0);
  const [actionDetail, setActionDetail] = useState<'water' | 'caffeine' | null>(null);
  const [actionView, setActionView] = useState<
    'checkin' | 'chat' | 'history' | 'spiritual' | 'breathing' | 'social' | null
  >(null);
  const [actionVersion, setActionVersion] = useState(0);
  const { isPlus, showPaywall } = usePlus();
  const [spiritualCheckin, setSpiritualCheckin] = useState<
    { mood: string; answers: Record<string, string> } | undefined
  >(undefined);
  const openAction = (
    view: 'checkin' | 'chat' | 'history' | 'spiritual' | 'breathing' | 'social'
  ) => {
    if (view === 'chat') {
      if (isPlus) setChatOpen(true);
      else showPaywall('reflections');
      return;
    }
    if (view === 'history') {
      setBuddyTyping(false);
      setPalView(view);
      setPalVersion((v) => v + 1);
      palScroll.current?.scrollTo({ y: 0, animated: false });
      go('Pal');
      return;
    }
    setBuddyTyping(false);
    if (view === 'spiritual') setSpiritualCheckin(undefined);
    setActionDetail(null);
    setActionView(view);
    setActionVersion((v) => v + 1);
    actionScroll.current?.scrollTo({ y: 0, animated: false });
  };
  const lang = useLang(),
    langSetting = getLangSetting();
  const [watchesPage, setWatchesPage] = useState<'main' | 'themes'>('main');
  const [settingsPage, setSettingsPage] = useState<
    | 'main'
    | 'watch'
    | 'phoneWidgets'
    | 'devices'
    | 'health'
    | 'notifications'
    | 'privacy'
    | 'help'
    | 'language'
    | 'circle'
    | 'watchThemes'
    | 'plus'
    | 'account'
    | 'delete'
    | 'family'
  >('main');
  const settingsSub =
    moreScreen === 'Settings' &&
    [
      'watch',
      'phoneWidgets',
      'devices',
      'health',
      'notifications',
      'privacy',
      'help',
      'language',
      'plus',
    ].includes(settingsPage);
  const [familyTarget, setFamilyTarget] = useState<{
    childId?: string;
    profileId?: string;
    add?: boolean;
    start?: boolean;
    at: number;
  } | null>(null);
  // Each Settings sub-page opens at its top, not at the list's scroll position.
  useEffect(() => {
    settingsScroll.current?.scrollTo({ y: 0, animated: false });
  }, [settingsPage]);
  const isGuest = useIsGuest();
  const circleStore = useCircle();
  const circleUnread = circleNewCount(circleStore);
  const appleLink = useAppleLink();
  useEffect(() => {
    if (moreScreen === 'Settings' && settingsPage === 'main') {
      setMoreScreen(null);
      setMenuOpen(true);
    }
  }, [moreScreen, settingsPage]);
  const onMenuPick = (k: MenuKey) => {
    if (k === 'family') go('Watches');
    else if (k === 'health') go('Health');
    else if (k === 'profile') onEditProfile();
    else if (k === 'apple') {
      if (appleLink.linked) Alert.alert(t('settings.apple'), t('settings.appleAlready'));
      else void appleLink.link();
    } else if (k === 'signOut') void signOutAndUnregister();
    else if (k === 'call') setMoreCall(true);
    else if (k === 'diary') openAction('history');
    else if (k === 'checkin' || k === 'breathe' || k === 'screen' || k === 'signal') {
      closeQuick();
      setQuickAction(k);
      setQuickOpen(true);
    } else {
      go('Settings');
      setSettingsPage(k);
    }
  };
  useScreenBreakSync(!isGuest);
  useWatchAutoLink(isGuest, () => {
    go('Settings');
    setSettingsPage('account');
  });
  const [circleSheet, setCircleSheet] = useState<CircleRoute[] | null>(null);
  const [period, setPeriod] = useState<Period>('Day');
  const [mood, setMood] = useState<string>('');
  const [moodAt, setMoodAt] = useState<string | null>(null);
  const [moodClock, setMoodClock] = useState(() => Date.now());
  const { points: stressPoints } = useStress();
  const saveMood = (next: string) => {
    setMood(next);
    setMoodAt(new Date().toISOString());
    setMoodClock(Date.now());
  };
  // Tapping the Apple Health refresh on Today ends the 1-hour hold on a hand-picked mood, so the MoodPal follows the latest readings.
  // Stored on this iPhone; any mood logged afterwards holds again as usual.
  const [healthMoodAt, setHealthMoodAt] = useState<string | null>(null);
  useEffect(() => {
    AsyncStorage.getItem(HEALTH_MOOD_KEY)
      .then((v) => {
        if (v) setHealthMoodAt(v);
      })
      .catch(() => {});
  }, []);
  const applyHealthMood = () => {
    const at = new Date().toISOString();
    setHealthMoodAt(at);
    setMoodClock(Date.now());
    AsyncStorage.setItem(HEALTH_MOOD_KEY, at).catch(() => {});
  };
  const heldMoodAt = moodAt && healthMoodAt && healthMoodAt > moodAt ? null : moodAt;
  // Re-evaluate when the one-hour manual hold ends and whenever the app comes back to the foreground.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') setMoodClock(Date.now());
    });
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (manualMoodActive(heldMoodAt))
      timer = setTimeout(
        () => setMoodClock(Date.now()),
        new Date(heldMoodAt!).getTime() + MANUAL_MOOD_HOLD_MS - Date.now() + 500
      );
    return () => {
      sub.remove();
      if (timer) clearTimeout(timer);
    };
  }, [heldMoodAt]);
  const shownMood = displayMood(mood, heldMoodAt, stressPoints, moodClock);
  useEffect(() => {
    let active = true;
    (async () => {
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
        .limit(1)
        .maybeSingle();
      if (error) console.warn('Latest mood unavailable', error.message);
      if (active && !error) {
        setMood(data?.mood || '');
        setMoodAt(data?.occurred_at || null);
        setMoodClock(Date.now());
      }
    })();
    return () => {
      active = false;
    };
  }, []);
  // One user-scoped realtime channel while this screen is mounted; no AI calls or push blasts.
  useEffect(() => {
    let active = true;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    const syncLatest = async (userId: string) => {
      const { data, error } = await supabase
        .from('wellness_journal')
        .select('mood,occurred_at')
        .eq('user_id', userId)
        .not('mood', 'is', null)
        .order('occurred_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (active && !error) {
        setMood(data?.mood || '');
        setMoodAt(data?.occurred_at || null);
        setMoodClock(Date.now());
      }
    };
    let userId: string | null = null;
    const subscribe = async (id: string) => {
      if (channel) {
        const old = channel;
        channel = null;
        await supabase.removeChannel(old);
      }
      if (!active) return;
      channel = supabase
        .channel('mood-sync:' + id)
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'wellness_journal',
            filter: 'user_id=eq.' + id,
          },
          () => {
            void syncLatest(id);
          }
        )
        .on(
          'postgres_changes',
          {
            event: 'UPDATE',
            schema: 'public',
            table: 'wellness_journal',
            filter: 'user_id=eq.' + id,
          },
          () => {
            void syncLatest(id);
          }
        )
        // Water and caffeine logged on the Apple Watch.
        .on(
          'postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'habit_entries', filter: 'user_id=eq.' + id },
          () => {
            void loadDrinks();
          }
        )
        .subscribe();
    };
    void supabase.auth.getUser().then(({ data: { user } }) => {
      if (!active || !user) return;
      userId = user.id;
      void subscribe(user.id);
    });
    // iOS drops the realtime socket while the app is suspended, so catch up and reconnect on return.
    const appState = AppState.addEventListener('change', (st) => {
      if (st !== 'active' || !userId) return;
      void syncLatest(userId);
      void subscribe(userId);
    });
    return () => {
      active = false;
      appState.remove();
      if (channel) void supabase.removeChannel(channel);
    };
  }, []);
  // Forward each saved mood, and the Apple Health refresh, to the Apple Watch so it updates without opening the watch app.
  useEffect(() => {
    if (!mood || !moodAt) return;
    void supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.user.id) sendMoodToWatch(mood, moodAt, session.user.id, healthMoodAt);
    });
  }, [mood, moodAt, healthMoodAt]);
  useEffect(() => {
    const open = (url: string | null) => {
      const m = url?.match(/^wellnest:\/\/circle\/?(\w*)/);
      if (m) setCircleSheet([{ name: m[1] === 'send' ? 'send' : 'today' }]);
    };
    Linking.getInitialURL()
      .then(open)
      .catch(() => {});
    const sub = Linking.addEventListener('url', (e) => open(e.url));
    return () => sub.remove();
  }, []);
  const [appleShown, setAppleShown] = useState(false),
    [sheetPending, setSheetPending] = useState(false);
  const sheets = useRef({ circle: false, other: false });
  sheets.current = {
    circle: !!circleSheet,
    other: chatOpen || quickOpen || menuOpen || moreCall || dayPick || appleShown,
  };
  // iOS presents one sheet at a time: a sheet opened while another is still up never appears and blocks every tap.
  const openAfterSheets = (open: () => void, keepCircle = false) => {
    if (!sheets.current.other && (keepCircle || !sheets.current.circle)) return open();
    setSheetPending(true);
    if (!keepCircle) setCircleSheet(null);
    setChatOpen(false);
    closeQuick();
    setMenuOpen(false);
    setMoreCall(false);
    setDayPick(false);
    setTimeout(() => {
      setSheetPending(false);
      open();
    }, 650);
  };
  // Opens the screen a notification points at, whether the tap launched the app or arrived while it was running.
  const openNotification = (r: Notifications.NotificationResponse) => {
    const key = r.notification.request.identifier;
    if (handledNotifications.has(key)) return;
    handledNotifications.add(key);
    const d = (r.notification.request.content.data || {}) as Record<string, unknown>;
    const ref = typeof d.ref === 'string' && d.ref ? d.ref : undefined;
    if (d.action === 'screenBreak') {
      setCircleSheet(null);
      go('Watches');
      setFamilyTarget({
        childId: typeof d.childId === 'string' ? d.childId : undefined,
        at: Date.now(),
      });
      return;
    }
    if (d.action === 'breathing') {
      openAfterSheets(() => {
        go('Actions');
        openAction('breathing');
      });
      return;
    }
    if (d.action === 'circle') {
      if (d.route === 'watches') {
        setCircleSheet(null);
        go('Watches');
        return;
      }
      const routes: CircleRoute[] = [
        d.route === 'requests'
          ? { name: 'requests' }
          : d.route === 'friends'
            ? { name: 'friends' }
            : d.route === 'checkin' && ref
              ? { name: 'checkin', id: ref }
              : d.route === 'person' && ref
                ? { name: 'chat', id: ref }
                : ref
                  ? { name: 'fromNotification', ref }
                  : { name: 'today' },
      ];
      openAfterSheets(() => setCircleSheet(routes), true);
      return;
    }
    if (d.screen === 'Actions') {
      openAfterSheets(() => {
        go('Actions');
        openAction('checkin');
      });
    }
  };
  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener(openNotification);
    // A tap that cold-launched the app fired before this screen mounted (sign-in and onboarding come first).
    const last = Notifications.getLastNotificationResponse();
    const t = last
      ? setTimeout(() => {
          openNotification(last);
          Notifications.clearLastNotificationResponse();
        }, 300)
      : undefined;
    return () => {
      sub.remove();
      if (t) clearTimeout(t);
    };
  }, [pageWidth]);
  const [water, setWater] = useState(0);
  const [coffee, setCoffee] = useState(0);
  // Today's running totals. The watch and the drink screens also log, so re-read whenever they may have changed.
  const loadDrinks = async () => {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const { data, error } = await supabase
      .from('habit_entries')
      .select('habit,amount,unit,recorded_at')
      .eq('user_id', user.id)
      .in('habit', ['water', 'caffeine'])
      .gte('recorded_at', today.toISOString())
      .order('recorded_at', { ascending: false })
      .limit(100);
    if (error) {
      console.warn('Loading habits failed:', error.message);
      return;
    }
    const w = data?.find((x) => x.habit === 'water');
    const c = data?.find((x) => x.habit === 'caffeine');
    setWater(w ? rowAmount(w) : 0);
    setCoffee(c ? rowAmount(c) : 0);
  };
  useEffect(() => {
    void loadDrinks();
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') void loadDrinks();
    });
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (tab === 'Today' || tab === 'Actions') void loadDrinks();
  }, [tab]);
  const { goals: drinkGoals } = useDrinkGoals(isPlus);
  useEffect(() => {
    publishDrinksSnapshot({
      water,
      caffeine: coffee,
      waterGoal: drinkGoals.water,
      caffeineLimit: drinkGoals.caffeine,
    });
  }, [water, coffee, drinkGoals.water, drinkGoals.caffeine]);
  // Links from the iPhone widgets: wellnest://health, plus, call, drink/water, drink/caffeine.
  const widgetLink = useRef<(url: string | null) => void>(() => {});
  widgetLink.current = (url) => {
    const m = url?.match(/^wellnest:\/\/(health|plus|call|drink\/(water|caffeine))/);
    if (!m) return;
    setMenuOpen(false);
    if (m[1] === 'health') go('Health');
    else if (m[1] === 'plus') showPaywall('hydration');
    else if (m[1] === 'call') setMoreCall(true);
    else {
      go('Actions');
      setActionDetail(m[2] as 'water' | 'caffeine');
    }
  };
  useEffect(() => {
    Linking.getInitialURL()
      .then((u) => widgetLink.current(u))
      .catch(() => {});
    const sub = Linking.addEventListener('url', (e) => widgetLink.current(e.url));
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (water > 0 && water >= drinkGoals.water)
      void cheer(
        'water',
        tr('mainApp.waterGoalReached'),
        tr('mainApp.waterGoalCheer', { amount: drinkGoals.water })
      );
  }, [water, drinkGoals.water]);
  // Each open pushes the "come back" reminders out, so they only arrive on days MoodPals wasn't opened.
  useEffect(() => {
    const run = () =>
      void supabase.auth.getUser().then(({ data: { user } }) => {
        if (user) void refreshNudges(user.id).catch(() => {});
      });
    run();
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') run();
    });
    return () => sub.remove();
  }, []);
  const [breathing, setBreathing] = useState(false);
  const [, setSeconds] = useState(60);
  useEffect(() => {
    if (!breathing) return;
    const id = setInterval(
      () =>
        setSeconds((v) => {
          if (v <= 1) {
            setBreathing(false);
            return 60;
          }
          return v - 1;
        }),
      1000
    );
    return () => clearInterval(id);
  }, [breathing]);
  const go = (t: Tab) => {
    if (tab === 'People' && peopleView === 'circle' && t !== 'People' && t !== 'Circle')
      setCircleReset((n) => n + 1);
    setPeriod('Day');
    setSettingsPage('main');
    setWatchesPage('main');
    if (t === 'Watches') {
      setFamilyTarget(null);
      setPeopleView('family');
      t = 'People';
    } else if (t === 'Circle') {
      setPeopleView('circle');
      t = 'People';
    } else if (t === 'Trends') t = 'Health';
    if (t === 'Settings') {
      setMoreScreen(t);
      return;
    }
    const index = tabs.findIndex((item) => item.name === t);
    if (index < 0) return;
    setMoreScreen(null);
    pager.current?.scrollTo({ x: index * pageWidth, animated: true });
    setTab(t);
    Animated.timing(activePosition, {
      toValue: index,
      duration: 250,
      useNativeDriver: true,
    }).start();
  };
  // Tapping the tab you're already on returns it to its main screen, scrolled to the top.
  const resetTab = (t: Tab) => {
    if (t === 'Today') todayScroll.current?.scrollTo({ y: 0, animated: true });
    else if (t === 'Actions') {
      setActionView(null);
      setActionDetail(null);
      actionScroll.current?.scrollTo({ y: 0, animated: true });
    } else if (t === 'Pal') {
      setPalView(null);
      palScroll.current?.scrollTo({ y: 0, animated: true });
    } else if (t === 'People' && peopleView === 'circle') setCircleReset((n) => n + 1);
    else if (t === 'People') {
      setWatchesPage('main');
      setFamilyTarget(null);
      setWatchesReset((n) => n + 1);
      watchesScroll.current?.scrollTo({ y: 0, animated: true });
    }
  };
  const onPageSettled = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const index = Math.max(
      0,
      Math.min(tabs.length - 1, Math.round(event.nativeEvent.contentOffset.x / pageWidth))
    );
    setTab(tabs[index].name);
    Animated.timing(activePosition, {
      toValue: index,
      duration: 180,
      useNativeDriver: true,
    }).start();
  };
  useEffect(() => {
    const index = Math.max(
      0,
      tabs.findIndex((t) => t.name === tab)
    );
    pager.current?.scrollTo({ x: index * pageWidth, animated: false });
  }, [pageWidth]);
  const quickAddLocks = useRef<Record<'water' | 'caffeine', boolean>>({
    water: false,
    caffeine: false,
  });
  const [quickAdding, setQuickAdding] = useState<Record<'water' | 'caffeine', boolean>>({
    water: false,
    caffeine: false,
  });
  async function quickAddHabit(habit: 'water' | 'caffeine', delta: number): Promise<boolean> {
    if (quickAddLocks.current[habit]) return false;
    quickAddLocks.current[habit] = true;
    setQuickAdding((v) => ({ ...v, [habit]: true }));
    try {
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();
      if (authError || !user) throw Error(tr('mainApp.signInToLogHabits'));
      const start = new Date();
      start.setHours(0, 0, 0, 0);
      const { data: latest, error: loadError } = await supabase
        .from('habit_entries')
        .select('habit,amount,unit')
        .eq('user_id', user.id)
        .eq('habit', habit)
        .gte('recorded_at', start.toISOString())
        .order('recorded_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (loadError) throw loadError;
      // Totals are cumulative; a negative delta is an undo.
      const next = Math.max(0, (latest ? rowAmount(latest) : 0) + delta);
      const { error: saveError } = await supabase.from('habit_entries').insert({
        user_id: user.id,
        habit,
        amount: next,
        unit: habit === 'water' ? 'oz' : 'mg',
      });
      if (saveError) throw saveError;
      if (habit === 'water') setWater(next);
      else setCoffee(next);
      return true;
    } catch (e: any) {
      Alert.alert(tr('common.couldNotSave'), e?.message || tr('common.pleaseTryAgain'));
      return false;
    } finally {
      quickAddLocks.current[habit] = false;
      setQuickAdding((v) => ({ ...v, [habit]: false }));
    }
  }

  const showPill = topPill && tab === 'Today' && !moreScreen;
  useEffect(() => {
    Animated.spring(pillAnim, {
      toValue: showPill ? 1 : 0,
      useNativeDriver: true,
      damping: 18,
      stiffness: 180,
      mass: 0.8,
    }).start();
  }, [showPill]);
  const pageScroll = (name: string) => (e: any) => {
    const y = Math.max(0, e.nativeEvent.contentOffset.y);
    pageOff.current[name] = y;
    if (tab === name) pageY.setValue(y);
  };
  const todayHead = tab === 'Today' && !moreScreen;
  const topInset = Platform.OS === 'ios' ? insets.top : StatusBar.currentHeight || 0;
  const topH = topInset + 44;
  return (
    <View style={s.safe}>
      <StatusBar barStyle="dark-content" backgroundColor={C.bg} />
      <TabGlow color={GLOW[moreScreen ? 'Settings' : tab] || GLOW.Settings} />
      {HAS_BLUR ? (
        <BlurView
          pointerEvents="none"
          intensity={24}
          tint="light"
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            height: topInset + (showPill ? 58 : 0),
            zIndex: 19,
          }}
        />
      ) : (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            height: topInset + (showPill ? 58 : 0),
            zIndex: 19,
            backgroundColor: 'rgba(255,255,255,0.8)',
          }}
        />
      )}
      <Animated.View
        pointerEvents={showPill ? 'none' : 'box-none'}
        style={[
          s.top,
          { position: 'absolute', top: topInset, left: 0, right: 0, zIndex: 20 },
          !moreScreen
            ? {
                opacity: (todayHead ? todayY : pageY).interpolate({
                  inputRange: [0, 36],
                  outputRange: [1, 0],
                  extrapolate: 'clamp',
                }),
                transform: [
                  {
                    translateY: (todayHead ? todayY : pageY).interpolate({
                      inputRange: [0, 60],
                      outputRange: [0, -60],
                      extrapolate: 'clamp',
                    }),
                  },
                ],
              }
            : null,
        ]}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              settingsSub
                ? t('settings.title')
                : moreScreen
                  ? t('nav.closeSettings')
                  : t('menu.open')
            }
            hitSlop={8}
            onPress={() =>
              settingsSub
                ? setSettingsPage('main')
                : moreScreen
                  ? setMoreScreen(null)
                  : setMenuOpen(true)
            }
            style={({ pressed }) => [s.profileBtn, pressed && { opacity: 0.7 }]}
          >
            <Ionicons
              name={settingsSub ? 'chevron-back' : moreScreen ? 'close' : 'menu'}
              size={20}
              color={NAV_TEAL_DARK}
            />
          </Pressable>
          {!todayHead && !moreScreen ? (
            <Text style={s.titleText} accessibilityRole="header">
              {TAB_META[tab] ? t(TAB_META[tab].label) : ''}
            </Text>
          ) : null}
        </View>
        {todayHead ? (
          <View
            pointerEvents="box-none"
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              top: 0,
              bottom: 0,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('nav.changeDay', { day: dayLabel(todayDay) })}
              onPress={() => setDayPick(true)}
              style={({ pressed }) => [s.titlePill, pressed && { opacity: 0.7 }]}
            >
              <Ionicons name="calendar" size={15} color={NAV_TEAL_DARK} />
              <Text style={s.pillDayText}>{dayLabel(todayDay)}</Text>
              <Ionicons name="chevron-down" size={14} color={NAV_TEAL_DARK} />
            </Pressable>
          </View>
        ) : null}
        {todayHead && !isGuest ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              circleUnread ? t('nav.activityNew', { n: circleUnread }) : t('nav.activity')
            }
            hitSlop={6}
            onPress={() => setCircleSheet([{ name: 'activity' }])}
            style={s.profileBtn}
          >
            <Ionicons name="notifications" size={18} color={NAV_TEAL_DARK} />
            {circleUnread ? <View style={s.pillDot} /> : null}
          </Pressable>
        ) : null}
      </Animated.View>
      {tab === 'Today' && !moreScreen ? (
        <Animated.View
          pointerEvents={showPill ? 'box-none' : 'none'}
          style={[
            s.pillWrap,
            {
              top: topInset + 4,
              opacity: pillAnim,
              transform: [
                { translateY: pillAnim.interpolate({ inputRange: [0, 1], outputRange: [-64, 0] }) },
              ],
            },
          ]}
        >
          <View style={s.pill}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('menu.open')}
              hitSlop={6}
              onPress={() => setMenuOpen(true)}
              style={s.pillBtn}
            >
              <Ionicons name="menu" size={19} color={NAV_TEAL_DARK} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('nav.changeDay', { day: dayLabel(todayDay) })}
              onPress={() => setDayPick(true)}
              style={s.pillDay}
            >
              <Ionicons name="calendar" size={15} color={NAV_TEAL_DARK} />
              <Text style={s.pillDayText}>{dayLabel(todayDay)}</Text>
            </Pressable>
            {isGuest ? null : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  circleUnread ? t('nav.activityNew', { n: circleUnread }) : t('nav.activity')
                }
                hitSlop={6}
                onPress={() => setCircleSheet([{ name: 'activity' }])}
                style={s.pillBtn}
              >
                <Ionicons name="notifications" size={17} color={NAV_TEAL_DARK} />
                {circleUnread ? <View style={s.pillDot} /> : null}
              </Pressable>
            )}
          </View>
        </Animated.View>
      ) : null}
      <Modal
        visible={dayPick}
        transparent
        animationType="fade"
        onRequestClose={() => setDayPick(false)}
      >
        <Pressable
          accessibilityLabel={t('common.close')}
          style={s.dayScrim}
          onPress={() => setDayPick(false)}
        >
          <Pressable style={s.daySheet}>
            <DayCalendar
              offset={todayDay}
              onPick={(o) => {
                setTodayDay(o);
                setDayPick(false);
              }}
            />
          </Pressable>
        </Pressable>
      </Modal>
      <View style={{ flex: 1 }}>
        <ScrollView
          ref={pager}
          horizontal
          pagingEnabled
          scrollEnabled={!chartScrubbing && !(tab === 'People' && peopleView === 'family')}
          bounces={false}
          showsHorizontalScrollIndicator={false}
          scrollEventThrottle={16}
          onMomentumScrollEnd={onPageSettled}
          directionalLockEnabled
          style={{ flex: 1 }}
          keyboardShouldPersistTaps="handled"
        >
          <View key="Today" style={{ width: pageWidth, flex: 1 }}>
            <MascotPlayback.Provider value={!moreScreen && tab === 'Today'}>
              <ChartScrubContext.Provider value={setChartScrubbing}>
                <ScrollView
                  automaticallyAdjustKeyboardInsets
                  ref={todayScroll}
                  scrollEventThrottle={32}
                  onScroll={(e) => {
                    todayY.setValue(Math.max(0, e.nativeEvent.contentOffset.y));
                    const on = e.nativeEvent.contentOffset.y > 40;
                    if (on !== topPill) setTopPill(on);
                  }}
                  scrollEnabled={!chartScrubbing}
                  style={{ flex: 1 }}
                  contentContainerStyle={[s.scroll, { paddingTop: topH + 6 }]}
                  showsVerticalScrollIndicator={false}
                  keyboardShouldPersistTaps="handled"
                >
                  {isGuest ? null : (
                    <TodayTimers
                      focused={tab === 'Today' && !moreScreen}
                      onOpen={(id) => {
                        go('Watches');
                        setFamilyTarget({ childId: id, at: Date.now() });
                      }}
                    />
                  )}
                  <WellnessToday
                    healthDay={todayDay}
                    onHealthDay={setTodayDay}
                    activityCount={isGuest ? 0 : circleUnread}
                    familyRow={
                      isGuest ? null : (
                        <FamilyFaces
                          onOpen={(id) => {
                            go('Watches');
                            setFamilyTarget({ childId: id, at: Date.now() });
                          }}
                        />
                      )
                    }
                    onHealthMood={applyHealthMood}
                    onInvite={() => {
                      if (isGuest) {
                        go('Settings');
                        setSettingsPage('account');
                      } else setCircleSheet([{ name: 'invite' }]);
                    }}
                    onPlans={() => {
                      go('Settings');
                      setSettingsPage('plus');
                    }}
                    dayRow={isGuest ? null : <MiniMoodCalendar />}
                    screenCard={
                      <SocialHrvTodayCard
                        onOpen={() => {
                          go('Actions');
                          openAction('social');
                        }}
                      />
                    }
                    companion={shownMood}
                    accent={colors.accent}
                    water={water}
                    caffeine={coffee}
                    mood={mood}
                    onCheckin={() => {
                      go('Actions');
                      openAction('checkin');
                    }}
                    onBreathing={() => {
                      go('Actions');
                      openAction('breathing');
                    }}
                    onChat={() => {
                      go('Actions');
                      openAction('chat');
                    }}
                    onActions={() => {
                      go('Actions');
                      setActionView(null);
                      setActionDetail('water');
                    }}
                    onCaffeine={() => {
                      go('Actions');
                      setActionView(null);
                      setActionDetail('caffeine');
                    }}
                    onJournal={() => {
                      go('Actions');
                      openAction('history');
                    }}
                    onAddWater={(d) => quickAddHabit('water', d)}
                    onAddCaffeine={(d) => quickAddHabit('caffeine', d)}
                    addingWater={quickAdding.water}
                    addingCaffeine={quickAdding.caffeine}
                  />
                </ScrollView>
              </ChartScrubContext.Provider>
            </MascotPlayback.Provider>
          </View>
          <View key="Health" style={{ width: pageWidth, flex: 1 }}>
            <LazyPage mount={seen.has('Health')} active={!moreScreen && tab === 'Health'}>
              <ScrollView
                automaticallyAdjustKeyboardInsets
                scrollEventThrottle={16}
                onScroll={pageScroll('Health')}
                style={{ flex: 1 }}
                contentContainerStyle={[s.scroll, { paddingTop: topH + 12 }]}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
              >
                <WellnessHealth
                  onTrends={() => setHealthTrends((v) => !v)}
                  trendsOpen={healthTrends}
                  onPermissions={() => {
                    go('Settings');
                    setSettingsPage('health');
                  }}
                />
                {healthTrends ? (
                  <WellnessTrends
                    companion={shownMood}
                    accent={colors.accent}
                    period={period}
                    onPeriod={setPeriod}
                    mood={mood}
                  />
                ) : null}
                <WellnessReportExport />
              </ScrollView>
            </LazyPage>
          </View>
          <View key="Actions" style={{ width: pageWidth, flex: 1 }}>
            <LazyPage mount={seen.has('Actions')} active={!moreScreen && tab === 'Actions'}>
              <ScrollView
                automaticallyAdjustKeyboardInsets
                ref={actionScroll}
                scrollEventThrottle={16}
                onScroll={pageScroll('Actions')}
                style={{ flex: 1 }}
                contentContainerStyle={[s.scroll, { paddingTop: topH + 12 }]}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
              >
                {actionView ? (
                  <TouchableOpacity
                    onPress={() => {
                      setActionView(null);
                      setActionDetail(null);
                      actionScroll.current?.scrollTo({ y: 0, animated: true });
                    }}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 8,
                      paddingVertical: 9,
                    }}
                  >
                    <Ionicons name="arrow-back" size={20} color={colors.accent} />
                    <Text style={{ color: colors.accent, fontWeight: '800' }}>
                      {t('tab.habits')}
                    </Text>
                  </TouchableOpacity>
                ) : null}
                {actionView === 'spiritual' ? (
                  <SpiritualReading key={actionVersion} initialCheckin={spiritualCheckin} />
                ) : actionView === 'social' ? (
                  <SocialHrvScreen key={actionVersion} />
                ) : actionView === 'breathing' ? (
                  <BreathingStudio
                    key={actionVersion}
                    onDone={() => {
                      setActionView(null);
                      actionScroll.current?.scrollTo({ y: 0, animated: true });
                    }}
                  />
                ) : actionView ? (
                  <WellnessCompanion
                    key={actionVersion}
                    onShareWithCircle={(m) => {
                      const cm = CIRCLE_MOODS.find((x) => x.toLowerCase() === m.toLowerCase());
                      if (cm) setCircleSheet([{ name: 'share', mood: cm }]);
                    }}
                    initialView={actionView as 'checkin' | 'chat' | 'history'}
                    initialTyping={buddyTyping}
                    companion={shownMood}
                    onMoodSaved={saveMood}
                    onWizardNavigate={() =>
                      actionScroll.current?.scrollTo({ y: 0, animated: false })
                    }
                    onCheckinDone={() => {
                      setActionView(null);
                      go('Today');
                    }}
                    onOpenInsights={() => {
                      setActionView(null);
                      go('Trends');
                    }}
                    onFindVerse={(selectedMood, answers) => {
                      setSpiritualCheckin({ mood: selectedMood, answers });
                      setActionView('spiritual');
                      setActionVersion((v) => v + 1);
                      actionScroll.current?.scrollTo({ y: 0, animated: false });
                    }}
                    onAction={(a) => {
                      if (a === 'breathing') openAction('breathing');
                      else if (a === 'water') void quickAddHabit('water', 8);
                      else if (a === 'trends') {
                        setActionView(null);
                        go('Trends');
                      } else {
                        setActionView(null);
                        go('Settings');
                        setSettingsPage('notifications');
                      }
                    }}
                    color={colors.accent}
                  />
                ) : (
                  <WellnessActions
                    onOpenKid={
                      isGuest
                        ? undefined
                        : (id, start) => {
                            go('Watches');
                            setFamilyTarget({ childId: id, start, at: Date.now() });
                          }
                    }
                    onAddKid={() => {
                      go('Watches');
                      setFamilyTarget({ add: true, at: Date.now() });
                    }}
                    checkinMood={mood}
                    checkinAt={moodAt}
                    companion={shownMood}
                    accent={colors.accent}
                    water={water}
                    caffeine={coffee}
                    onCaffeine={() => {
                      setActionView(null);
                      setActionDetail('caffeine');
                      actionScroll.current?.scrollTo({ y: 0, animated: true });
                    }}
                    onWater={() => {
                      setActionView(null);
                      setActionDetail('water');
                      actionScroll.current?.scrollTo({ y: 0, animated: true });
                    }}
                    onChat={() => openAction('chat')}
                    onMood={() => openAction('checkin')}
                    onJournal={() => openAction('history')}
                    onBreathing={() => openAction('breathing')}
                    onSocial={() => openAction('social')}
                    onAddWater={(d) => quickAddHabit('water', d)}
                    onAddCaffeine={(d) => quickAddHabit('caffeine', d)}
                    addingWater={quickAdding.water}
                    addingCaffeine={quickAdding.caffeine}
                  />
                )}
              </ScrollView>
              <DrinkDetail
                kind={actionDetail}
                onClose={() => {
                  setActionDetail(null);
                  void loadDrinks();
                }}
                onSaved={(habit, n) => {
                  if (habit === 'water') setWater(n);
                  else setCoffee(n);
                }}
                onAskAI={() => openAction('chat')}
              />
            </LazyPage>
          </View>
          <View key="People" style={{ width: pageWidth, flex: 1, paddingTop: topH }}>
            <View style={s.seg} accessibilityRole="tablist">
              {(
                [
                  ['circle', t('nav.circle'), 'people'],
                  ['family', t('nav.family'), 'home'],
                ] as const
              ).map(([k, label, icon]) => {
                const on = peopleView === k;
                return (
                  <Pressable
                    key={k}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: on }}
                    accessibilityLabel={
                      k === 'circle' && circleUnread > 0
                        ? t('nav.unread', { label, n: circleUnread })
                        : label
                    }
                    onPress={() =>
                      on ? resetTab('People') : go(k === 'circle' ? 'Circle' : 'Watches')
                    }
                    style={[s.segItem, on && s.segOn]}
                  >
                    <Ionicons
                      name={on ? icon : `${icon}-outline`}
                      size={17}
                      color={on ? NAV_TEAL_DARK : NAV_GREY}
                    />
                    <Text style={[s.segText, { color: on ? NAV_TEAL_DARK : NAV_GREY }]}>
                      {label}
                    </Text>
                    {k === 'circle' && circleUnread > 0 ? (
                      <View style={s.segBadge}>
                        <Text style={s.navBadgeText}>
                          {circleUnread > 99 ? '99+' : circleUnread}
                        </Text>
                      </View>
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
            <View
              style={{
                flex: 1,
                display: peopleView === 'circle' ? 'flex' : 'none',
                paddingBottom: 68 + Math.max(insets.bottom - 8, 8) + 16,
              }}
            >
              <LazyPage
                mount={seen.has('People')}
                active={!moreScreen && tab === 'People' && peopleView === 'circle'}
              >
                {isGuest ? (
                  <ScrollView
                    automaticallyAdjustKeyboardInsets
                    scrollEventThrottle={16}
                    onScroll={pageScroll('People')}
                    style={{ flex: 1 }}
                    contentContainerStyle={s.scroll}
                    showsVerticalScrollIndicator={false}
                    keyboardShouldPersistTaps="handled"
                  >
                    <AccountRequired
                      accent={colors.accent}
                      onCreate={() => {
                        go('Settings');
                        setSettingsPage('account');
                      }}
                    />
                  </ScrollView>
                ) : (
                  <CircleNavigator
                    onExit={() => go('Today')}
                    mood={mood}
                    contentStyle={[s.scroll, { paddingBottom: 16 }]}
                    resetKey={circleReset}
                    onInvite={() => setCircleSheet([{ name: 'invite' }])}
                  />
                )}
              </LazyPage>
            </View>
            <View style={{ flex: 1, display: peopleView === 'family' ? 'flex' : 'none' }}>
              <LazyPage
                mount={seen.has('People')}
                active={!moreScreen && tab === 'People' && peopleView === 'family'}
              >
                <ChartScrubContext.Provider value={setChartScrubbing}>
                  <ScrollView
                    keyboardShouldPersistTaps="handled"
                    automaticallyAdjustKeyboardInsets
                    ref={watchesScroll}
                    onScroll={(e) => {
                      watchesY.current = e.nativeEvent.contentOffset.y;
                      pageScroll('People')(e);
                    }}
                    scrollEventThrottle={16}
                    scrollEnabled={!chartScrubbing}
                    style={{ flex: 1 }}
                    contentContainerStyle={[
                      s.scroll,
                      watchesPage === 'main' && familyDock ? { paddingBottom: 120 } : null,
                    ]}
                    showsVerticalScrollIndicator={false}
                  >
                    {watchesPage === 'themes' ? (
                      <WatchThemesScreen
                        backLabel={t('nav.family')}
                        onBack={() => setWatchesPage('main')}
                      />
                    ) : (
                      <FamilyScreenBreak
                        key={watchesReset}
                        embedded
                        focused={
                          !moreScreen &&
                          tab === 'People' &&
                          peopleView === 'family' &&
                          watchesPage === 'main'
                        }
                        onChat={(id) => setCircleSheet([{ name: 'chat', id }])}
                        onSignal={(id) =>
                          setCircleSheet([{ name: 'send', friendId: id, locked: true }])
                        }
                        onScrollTo={(wy) =>
                          watchesScroll.current?.scrollTo({
                            y: Math.max(0, watchesY.current + wy - 120),
                            animated: true,
                          })
                        }
                        onCreateAccount={() => {
                          go('Settings');
                          setSettingsPage('account');
                        }}
                        onDock={setFamilyDock}
                        onTimerStart={() =>
                          watchesScroll.current?.scrollTo({ y: 0, animated: true })
                        }
                        target={familyTarget}
                        onAddWatch={() => setWatchesReset((n) => n + 1)}
                        footer={
                          <ConnectedDevices
                            focused={tab === 'People' && peopleView === 'family' && !moreScreen}
                            onOpenThemes={() => setWatchesPage('themes')}
                            onCreateAccount={() => {
                              go('Settings');
                              setSettingsPage('account');
                            }}
                          />
                        }
                      />
                    )}
                  </ScrollView>
                  {watchesPage === 'main' && familyDock ? (
                    <View
                      pointerEvents="box-none"
                      style={{ position: 'absolute', left: 0, right: 0, bottom: NAV_SPACE - 20 }}
                    >
                      {familyDock}
                    </View>
                  ) : null}
                </ChartScrubContext.Provider>
              </LazyPage>
            </View>
          </View>
          <View key="Pal" style={{ width: pageWidth, flex: 1 }}>
            <LazyPage mount={seen.has('Pal')} active={!moreScreen && tab === 'Pal'}>
              <ScrollView
                automaticallyAdjustKeyboardInsets
                ref={palScroll}
                scrollEventThrottle={16}
                onScroll={pageScroll('Pal')}
                style={{ flex: 1 }}
                contentContainerStyle={[s.scroll, { paddingTop: topH + 12 }]}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
              >
                {palView ? (
                  <>
                    <TouchableOpacity
                      onPress={() => resetTab('Pal')}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 8,
                        paddingVertical: 9,
                      }}
                    >
                      <Ionicons name="arrow-back" size={20} color={colors.accent} />
                      <Text style={{ color: colors.accent, fontWeight: '800' }}>
                        {t('common.back')}
                      </Text>
                    </TouchableOpacity>
                    <WellnessCompanion
                      key={palVersion}
                      onShareWithCircle={(m) => {
                        const cm = CIRCLE_MOODS.find((x) => x.toLowerCase() === m.toLowerCase());
                        if (cm) setCircleSheet([{ name: 'share', mood: cm }]);
                      }}
                      initialView={palView}
                      initialTyping={buddyTyping}
                      companion={shownMood}
                      onMoodSaved={saveMood}
                      onWizardNavigate={() =>
                        palScroll.current?.scrollTo({ y: 0, animated: false })
                      }
                      onCheckinDone={() => {
                        setPalView(null);
                        go('Today');
                      }}
                      onOpenInsights={() => {
                        setPalView(null);
                        go('Trends');
                      }}
                      onFindVerse={(selectedMood, answers) => {
                        setSpiritualCheckin({ mood: selectedMood, answers });
                        setActionView('spiritual');
                        setActionVersion((v) => v + 1);
                        actionScroll.current?.scrollTo({ y: 0, animated: false });
                      }}
                      onAction={(a) => {
                        if (a === 'breathing') openAction('breathing');
                        else if (a === 'water') void quickAddHabit('water', 8);
                        else if (a === 'trends') {
                          setPalView(null);
                          go('Trends');
                        } else {
                          setPalView(null);
                          go('Settings');
                          setSettingsPage('notifications');
                        }
                      }}
                      color={colors.accent}
                    />
                  </>
                ) : (
                  <PalHome
                    active={!moreScreen && tab === 'Pal' && !palView}
                    onCall={() => setMoreCall(true)}
                    onChat={() => openAction('chat')}
                    onJournal={() => openAction('history')}
                  />
                )}
              </ScrollView>
            </LazyPage>
          </View>
        </ScrollView>
        <Modal visible={chatOpen} animationType="slide" onRequestClose={() => setChatOpen(false)}>
          <View
            style={{
              flex: 1,
              backgroundColor: '#FBFAFE',
              paddingTop: insets.top,
              paddingBottom: insets.bottom,
            }}
          >
            <WellnessCompanion
              initialView="chat"
              initialTyping
              chatOnly
              onClose={() => setChatOpen(false)}
              companion={shownMood}
              color={colors.accent}
              onMoodSaved={saveMood}
              onAction={(a) => {
                setChatOpen(false);
                if (a === 'breathing') openAction('breathing');
                else if (a === 'water') void quickAddHabit('water', 8);
                else if (a === 'trends') {
                  setActionView(null);
                  go('Trends');
                } else {
                  setActionView(null);
                  go('Settings');
                  setSettingsPage('notifications');
                }
              }}
            />
          </View>
        </Modal>
        <View
          pointerEvents={moreScreen ? 'auto' : 'none'}
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: C.bg, paddingTop: topH, display: moreScreen ? 'flex' : 'none' },
          ]}
        >
          <View
            key="Settings"
            style={{ flex: 1, display: moreScreen === 'Settings' ? 'flex' : 'none' }}
          >
            <LazyPage mount={moreScreen === 'Settings'} active={moreScreen === 'Settings'}>
              <ScrollView
                automaticallyAdjustKeyboardInsets
                ref={settingsScroll}
                style={{ flex: 1 }}
                contentContainerStyle={s.scroll}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
              >
                {settingsPage === 'main' ? null : settingsPage === 'account' ? (
                  <CreateAccountScreen
                    accent={colors.accent}
                    onBack={() => setSettingsPage('main')}
                  />
                ) : settingsPage === 'delete' ? (
                  <DeleteAccountScreen
                    accent={colors.accent}
                    onBack={() => setSettingsPage('main')}
                  />
                ) : settingsPage === 'family' ? (
                  <FamilyScreenBreak
                    target={familyTarget}
                    onCreateAccount={() => setSettingsPage('account')}
                    onBack={() => setSettingsPage('main')}
                    onAddWatch={() => go('Watches')}
                  />
                ) : settingsPage === 'plus' ? (
                  <PlusSettingsScreen
                    accent={colors.accent}
                    onBack={() => setSettingsPage('main')}
                  />
                ) : settingsPage === 'watchThemes' ? (
                  <WatchThemesScreen
                    backLabel={t('settings.watchWidgets')}
                    onBack={() => setSettingsPage('watch')}
                  />
                ) : settingsPage === 'circle' ? (
                  isGuest ? (
                    <AccountRequired
                      accent={colors.accent}
                      backLabel={t('settings.title')}
                      onBack={() => setSettingsPage('main')}
                      onCreate={() => setSettingsPage('account')}
                    />
                  ) : (
                    <CircleNavigator
                      onExit={() => setSettingsPage('main')}
                      mood={mood}
                      onRouteChange={() =>
                        settingsScroll.current?.scrollTo({ y: 0, animated: false })
                      }
                    />
                  )
                ) : (
                  <>
                    <Text style={s.mainTitle}>
                      {t(
                        (
                          {
                            watch: 'settings.watchWidgets',
                            phoneWidgets: 'settings.phoneWidgets',
                            devices: 'settings.devices',
                            health: 'settings.appleHealth',
                            notifications: 'settings.notifications',
                            privacy: 'settings.privacy',
                            help: 'settings.help',
                            language: 'language.title',
                          } as const
                        )[settingsPage]
                      )}
                    </Text>
                    {settingsPage === 'devices' ? <ConnectedDevices /> : null}
                    {settingsPage === 'watch' ? (
                      <WatchWidgetsPage onThemes={() => setSettingsPage('watchThemes')} />
                    ) : null}
                    {settingsPage === 'phoneWidgets' ? <PhoneWidgetsPage /> : null}
                    {settingsPage === 'health' ? (
                      <Card>
                        <Heading title={t('settings.healthAccess')} />
                        <Text style={s.bodyMuted}>{t('settings.healthBody')}</Text>
                        <TouchableOpacity
                          onPress={() => go('Health')}
                          style={[s.settingsAction, { backgroundColor: colors.pale }]}
                        >
                          <Text style={[s.settingsActionText, { color: colors.accent }]}>
                            {t('settings.openHealth')}
                          </Text>
                        </TouchableOpacity>
                      </Card>
                    ) : null}
                    {settingsPage === 'notifications' ? <WellnessReminders /> : null}
                    {settingsPage === 'language' ? <LanguagePicker /> : null}
                    {settingsPage === 'privacy' ? (
                      <View style={{ gap: 10 }}>
                        <PalMemories />
                        <Text
                          style={{
                            fontSize: 15,
                            fontWeight: '900',
                            color: '#252132',
                            marginTop: 8,
                          }}
                        >
                          {t('help.tips')}
                        </Text>
                        <TipCard
                          icon="lock-closed-outline"
                          tint={2}
                          text={t('settings.privateMoods')}
                        />
                        <TipCard icon="trash-outline" tint={4} text={t('settings.deleteAnytime')} />
                        <TipCard icon="mail-outline" tint={1} text={t('settings.questions')} />
                      </View>
                    ) : null}
                    {settingsPage === 'help' ? <HelpPage /> : null}
                  </>
                )}
              </ScrollView>
            </LazyPage>
          </View>
        </View>
      </View>

      <View
        pointerEvents="box-none"
        style={[s.navDock, { paddingBottom: Math.max(insets.bottom - 8, 8) }]}
      >
        <View pointerEvents="none" style={s.navFade}>
          <Svg width="100%" height="100%">
            <Defs>
              <LinearGradient id="navFade" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={C.bg} stopOpacity={0} />
                <Stop offset="0.35" stopColor={C.bg} stopOpacity={0.92} />
                <Stop offset="1" stopColor={C.bg} stopOpacity={1} />
              </LinearGradient>
            </Defs>
            <Rect x="0" y="0" width="100%" height="100%" fill="url(#navFade)" />
          </Svg>
        </View>
        {!moreScreen && tab !== 'Pal' && tab !== 'People' ? (
          <ChatBar
            onChat={() => {
              setPalView(null);
              palScroll.current?.scrollTo({ y: 0, animated: false });
              go('Pal');
            }}
            onCall={() => setMoreCall(true)}
          />
        ) : null}
        <View style={s.tabBar}>
          {NAV.map((name) => {
            if (name === '+')
              return (
                <View key="+" style={s.tab}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('nav.quickActions')}
                    accessibilityState={{ expanded: quickOpen }}
                    onPress={() => {
                      if (quickOpen) {
                        closeQuick();
                        return;
                      }
                      setQuickAction(null);
                      setQuickOpen(true);
                      void loadDrinks();
                    }}
                    style={({ pressed }) => [s.plusBtn, pressed && { opacity: 0.8 }]}
                  >
                    <Animated.View
                      style={{
                        transform: [
                          {
                            rotate: quickRotation.interpolate({
                              inputRange: [0, 1],
                              outputRange: ['0deg', '45deg'],
                            }),
                          },
                        ],
                      }}
                    >
                      <Ionicons name="add" size={30} color="#fff" />
                    </Animated.View>
                  </Pressable>
                </View>
              );
            const active = !moreScreen && tab === name;
            const m = { ...TAB_META[name], label: t(TAB_META[name].label) };
            const badge = name === 'People' ? circleUnread : 0;
            const tint = active ? NAV_ON : NAV_OFF;
            return (
              <Pressable
                key={name}
                accessibilityRole="tab"
                accessibilityLabel={
                  badge > 0 ? t('nav.unread', { label: m.label, n: badge }) : m.label
                }
                accessibilityState={{ selected: active }}
                style={({ pressed }) => [s.tab, pressed && { opacity: 0.7 }]}
                onPress={() => (!moreScreen && tab === name ? resetTab(name) : go(name))}
              >
                <View>
                  {name === 'Today' ? (
                    <TodayIcon color={tint} />
                  ) : (
                    <Ionicons
                      name={m.icon as React.ComponentProps<typeof Ionicons>['name']}
                      size={24}
                      color={tint}
                    />
                  )}
                  {badge > 0 ? (
                    <View style={s.navBadge}>
                      <Text style={s.navBadgeText}>{badge > 99 ? '99+' : badge}</Text>
                    </View>
                  ) : null}
                </View>
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.85}
                  style={[s.tabLabel, { color: tint }]}
                >
                  {m.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
      <QuickLog
        visible={quickOpen}
        action={quickAction}
        bottom={insets.bottom}
        water={water}
        caffeine={coffee}
        goals={drinkGoals}
        onClose={closeQuick}
        onBack={() => {
          setQuickAction(null);
          setQuickShare(null);
          setQuickVerse(undefined);
        }}
        onPick={setQuickAction}
      >
        {quickOpen && (quickAction === 'water' || quickAction === 'caffeine') ? (
          <QuickDrinkAction
            kind={quickAction}
            value={quickAction === 'water' ? water : coffee}
            goal={drinkGoals[quickAction]}
            adding={quickAdding[quickAction]}
            onAdd={(n) => quickAddHabit(quickAction, n)}
            onDone={closeQuick}
          />
        ) : null}
        {quickOpen && quickAction === 'checkin' ? (
          <WellnessCompanion
            companion={shownMood}
            color={colors.accent}
            initialView="checkin"
            onMoodSaved={saveMood}
            onCheckinDone={closeQuick}
            onShareWithCircle={(m) => {
              const cm = CIRCLE_MOODS.find((x) => x.toLowerCase() === m.toLowerCase());
              if (cm) {
                setQuickShare([{ name: 'share', mood: cm }]);
                setQuickAction('share');
              }
            }}
            onOpenInsights={() => {
              closeQuick();
              go('Trends');
            }}
            onFindVerse={(m, answers) => {
              setQuickVerse({ mood: m, answers });
              setQuickAction('verse');
            }}
            onAction={(a) => {
              if (a === 'breathing') setQuickAction('breathe');
              else if (a === 'water') setQuickAction('water');
              else if (a === 'trends') {
                closeQuick();
                go('Trends');
              } else {
                closeQuick();
                go('Settings');
                setSettingsPage('notifications');
              }
            }}
          />
        ) : null}
        {quickOpen && quickAction === 'verse' ? (
          <SpiritualReading initialCheckin={quickVerse} />
        ) : null}
        {quickOpen && quickAction === 'breathe' ? <BreathingStudio onDone={closeQuick} /> : null}
        {quickOpen && quickAction === 'screen' ? (
          <QuickFamilyBreak
            onDone={closeQuick}
            onSetup={() => {
              closeQuick();
              go('Watches');
            }}
          />
        ) : null}
        {quickOpen && (quickAction === 'signal' || quickAction === 'share') ? (
          isGuest ? (
            <AccountRequired
              accent={colors.accent}
              onCreate={() => {
                closeQuick();
                go('Settings');
                setSettingsPage('account');
              }}
            />
          ) : quickAction === 'signal' ? (
            <QuickSignalAction
              onDone={closeQuick}
              onInvite={() => {
                setQuickShare([{ name: 'invite' }]);
                setQuickAction('share');
              }}
            />
          ) : (
            <CircleNavigator
              initial={quickShare || [{ name: 'home' }]}
              exitLabel={t('common.close')}
              onExit={closeQuick}
              mood={mood}
              contentStyle={{ padding: 8, paddingBottom: 24 }}
            />
          )
        ) : null}
      </QuickLog>
      <KindnessCelebrationHost friendCount={circleStore.friends.length} />
      <VoiceFriend visible={moreCall} onClose={() => setMoreCall(false)} companion={shownMood} />
      <SideMenu
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        onPick={onMenuPick}
        isGuest={isGuest}
        appleLink={!isGuest && appleLink.available}
        language={
          (langSetting === 'auto' ? t('language.auto') + ' · ' : '') +
          LANGUAGES.find((l) => l.code === lang)!.name
        }
      />
      <AppleLinkPrompt
        paused={
          !!circleSheet || chatOpen || quickOpen || menuOpen || moreCall || dayPick || sheetPending
        }
        onShown={setAppleShown}
      />
      <Modal
        visible={!!circleSheet}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setCircleSheet(null)}
      >
        <View style={{ flex: 1, backgroundColor: C.bg }}>
          <SheetGrabber />
          <View style={{ flex: 1, paddingTop: circleSheet && !isGuest ? 4 : 0 }}>
            {circleSheet && !isGuest ? (
              <CircleNavigator
                initial={circleSheet}
                exitLabel={t('common.close')}
                onExit={() => setCircleSheet(null)}
                mood={mood}
                contentStyle={[s.scroll, { paddingTop: 18, paddingBottom: 48 }]}
              />
            ) : (
              <ScrollView
                automaticallyAdjustKeyboardInsets
                contentContainerStyle={[s.scroll, { paddingTop: 18, paddingBottom: 48 }]}
                keyboardShouldPersistTaps="handled"
              >
                {circleSheet && isGuest ? (
                  <AccountRequired
                    accent={colors.accent}
                    backLabel={t('common.close')}
                    onBack={() => setCircleSheet(null)}
                    onCreate={() => {
                      setCircleSheet(null);
                      go('Settings');
                      setSettingsPage('account');
                    }}
                  />
                ) : null}
              </ScrollView>
            )}
          </View>
        </View>
        {circleSheet ? <PlusPaywallSheet nested /> : null}
      </Modal>
    </View>
  );
}
// StressWatch-style Today glyph: a filled dial with one hand pointing to 12.
// Flat purple MoodPal for mood check-in.
function TodayIcon({ color }: { color: string }) {
  return (
    <View style={{ width: 24, height: 24, alignItems: 'center', justifyContent: 'center' }}>
      <View
        style={{
          width: 22,
          height: 22,
          borderRadius: 11,
          backgroundColor: color,
          alignItems: 'center',
        }}
      >
        <View
          style={{ width: 3.4, height: 8, borderRadius: 2, backgroundColor: '#fff', marginTop: 4 }}
        />
      </View>
    </View>
  );
}
const handledNotifications = new Set<string>();
export default function MainApp({
  selectedTheme = 'grape',
  selectedCompanion = 'bloop',
  onEditProfile = () => {},
  onThemeChanged = () => {},
}: {
  selectedTheme?: string;
  selectedCompanion?: string;
  onEditProfile?: () => void;
  onThemeChanged?: (theme: string, companion: string) => void;
}) {
  return (
    <CircleProvider>
      <AppContent
        selectedTheme={selectedTheme}
        selectedCompanion={selectedCompanion}
        onEditProfile={onEditProfile}
        onThemeChanged={onThemeChanged}
      />
    </CircleProvider>
  );
}
// Frosted bottom navigation: soft grey active pill, green active tab, near-black icons.
const NAV_TEAL_DARK = '#2B1E45',
  NAV_GREY = '#8E8A9C',
  NAV_ON = '#2B1E45',
  NAV_OFF = '#A9A5B6',
  NAV_SPACE = 150,
  WAVE_TEAL = '#59B77D';
const SOFT_SHADOW = {
  shadowColor: '#1E1432',
  shadowOpacity: 0.08,
  shadowRadius: 16,
  shadowOffset: { width: 0, height: 6 },
  elevation: 6,
} as const;
// Soft color wash at the top of each tab; fades into the page.
function TabGlow({ color }: { color: string }) {
  return (
    <View
      pointerEvents="none"
      style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 360 }}
    >
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id="tabGlow" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={color} stopOpacity={1} />
            <Stop offset="0.4" stopColor={color} stopOpacity={0.5} />
            <Stop offset="1" stopColor={color} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#tabGlow)" />
      </Svg>
    </View>
  );
}
// The same three sound bars as the voice call; text opens chat, the mic starts a call.
function dayLabel(o: number) {
  if (o === 0) return t('date.today');
  if (o === -1) return t('date.yesterday');
  const d = new Date();
  d.setDate(d.getDate() + o);
  if (o >= -6) return d.toLocaleDateString(locale(), { weekday: 'short', day: 'numeric' });
  return d.toLocaleDateString(
    locale(),
    d.getFullYear() === new Date().getFullYear()
      ? { month: 'short', day: 'numeric' }
      : { month: 'short', day: 'numeric', year: 'numeric' }
  );
}
const monthName = (i: number) => {
  const n = new Date(2000, i, 1).toLocaleDateString(locale(), { month: 'long' });
  return n[0].toUpperCase() + n.slice(1);
};
function dayStart(d: Date) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}
function DayCalendar({ offset, onPick }: { offset: number; onPick: (o: number) => void }) {
  const now = dayStart(new Date());
  const sel = new Date(now);
  sel.setDate(sel.getDate() + offset);
  const [view, setView] = useState(new Date(sel.getFullYear(), sel.getMonth(), 1));
  const [mode, setMode] = useState<'days' | 'months' | 'years'>('days');
  const y = view.getFullYear(),
    m = view.getMonth();
  const atNow = y === now.getFullYear() && m === now.getMonth();
  const shift = (n: number) =>
    setView(
      mode === 'years'
        ? new Date(y + n * 12, m, 1)
        : mode === 'months'
          ? new Date(y + n, m, 1)
          : new Date(y, m + n, 1)
    );
  const pick = (d: Date) => onPick(Math.round((dayStart(d).getTime() - now.getTime()) / 864e5));
  const nextOff =
    mode === 'days'
      ? atNow
      : mode === 'months'
        ? y >= now.getFullYear()
        : y + 12 > now.getFullYear();
  const { readings } = useSavedHealth();
  const [manual, setManual] = useState<any[]>([]);
  useEffect(() => {
    let live = true;
    (async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;
      const { data } = await supabase
        .from('wellness_journal')
        .select('mood,occurred_at')
        .eq('user_id', user.id)
        .not('mood', 'is', null)
        .gte('occurred_at', new Date(y, m, 1).toISOString())
        .lt('occurred_at', new Date(y, m + 1, 1).toISOString())
        .order('occurred_at', { ascending: false });
      if (live) setManual(data || []);
    })();
    return () => {
      live = false;
    };
  }, [y, m]);
  const moodOf = useMemo(() => {
    const o: Record<string, string> = {};
    for (const e of combinedMoodEvents(manual, readings)) {
      const d = new Date(e.occurred_at);
      if (d.getFullYear() !== y || d.getMonth() !== m) continue;
      const k = String(d.getDate());
      if (!o[k] && e.mood) o[k] = e.mood;
    }
    return o;
  }, [manual, readings, y, m]);
  const cells: (Date | null)[] = [
    ...Array(new Date(y, m, 1).getDay()).fill(null),
    ...Array.from({ length: new Date(y, m + 1, 0).getDate() }, (_, i) => new Date(y, m, i + 1)),
  ];
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr('mainApp.calPrevious')}
          hitSlop={8}
          onPress={() => shift(-1)}
          style={s.calNav}
        >
          <Ionicons name="chevron-back" size={18} color={NAV_TEAL_DARK} />
        </Pressable>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('cal.chooseMonth', { month: monthName(m) })}
            onPress={() => setMode(mode === 'months' ? 'days' : 'months')}
            style={[s.calHead, mode === 'months' && s.calHeadOn]}
          >
            <Text style={[s.calHeadText, mode === 'months' && { color: '#fff' }]}>
              {monthName(m)}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('cal.chooseYear', { year: y })}
            onPress={() => setMode(mode === 'years' ? 'days' : 'years')}
            style={[s.calHead, mode === 'years' && s.calHeadOn]}
          >
            <Text style={[s.calHeadText, mode === 'years' && { color: '#fff' }]}>{y}</Text>
          </Pressable>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr('mainApp.calNext')}
          disabled={nextOff}
          hitSlop={8}
          onPress={() => shift(1)}
          style={[s.calNav, nextOff && { opacity: 0.3 }]}
        >
          <Ionicons name="chevron-forward" size={18} color={NAV_TEAL_DARK} />
        </Pressable>
      </View>
      {mode === 'days' ? (
        <>
          <View style={{ flexDirection: 'row' }}>
            {t('cal.weekLetters')
              .split(',')
              .map((w, i) => (
                <Text key={i} style={s.calW}>
                  {w}
                </Text>
              ))}
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
            {cells.map((d, i) => {
              if (!d) return <View key={i} style={s.calCell} />;
              const future = d > now,
                on = d.getTime() === sel.getTime(),
                isToday = d.getTime() === now.getTime();
              return (
                <View key={i} style={s.calCell}>
                  <Pressable
                    disabled={future}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on, disabled: future }}
                    accessibilityLabel={
                      moodOf[d.getDate()]
                        ? tr('mainApp.calDayWithMood', {
                            date: d.toLocaleDateString(locale()),
                            mood: moodToEmotion(moodOf[d.getDate()]),
                          })
                        : d.toLocaleDateString(locale())
                    }
                    onPress={() => pick(d)}
                    style={[s.calDay, on && s.calDayOn]}
                  >
                    {moodOf[d.getDate()] ? (
                      <MoodMascot mood={moodOf[d.getDate()]} size={24} />
                    ) : null}
                    <Text
                      style={[
                        s.calDayText,
                        moodOf[d.getDate()] ? { fontSize: 11 } : null,
                        future && { color: '#C9C6D3' },
                        isToday && !on && { color: '#7A5AF8' },
                        on && { color: '#fff' },
                      ]}
                    >
                      {d.getDate()}
                    </Text>
                  </Pressable>
                </View>
              );
            })}
          </View>
        </>
      ) : mode === 'months' ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 8 }}>
          {Array.from({ length: 12 }, (_, i) => monthName(i)).map((n, i) => {
            const future = new Date(y, i, 1) > now,
              on = i === m;
            return (
              <View key={n} style={{ width: '33.33%', paddingHorizontal: 4 }}>
                <Pressable
                  disabled={future}
                  accessibilityRole="button"
                  accessibilityLabel={n}
                  onPress={() => {
                    setView(new Date(y, i, 1));
                    setMode('days');
                  }}
                  style={[s.calPick, on && s.calDayOn, future && { opacity: 0.35 }]}
                >
                  <Text style={[s.calDayText, on && { color: '#fff' }]}>{n.slice(0, 3)}</Text>
                </Pressable>
              </View>
            );
          })}
        </View>
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 8 }}>
          {Array.from({ length: 12 }, (_, i) => y - 11 + i).map((yr) => {
            const future = yr > now.getFullYear(),
              on = yr === y;
            return (
              <View key={yr} style={{ width: '33.33%', paddingHorizontal: 4 }}>
                <Pressable
                  disabled={future}
                  accessibilityRole="button"
                  accessibilityLabel={String(yr)}
                  onPress={() => {
                    setView(
                      new Date(yr, Math.min(m, yr === now.getFullYear() ? now.getMonth() : 11), 1)
                    );
                    setMode('months');
                  }}
                  style={[s.calPick, on && s.calDayOn, future && { opacity: 0.35 }]}
                >
                  <Text style={[s.calDayText, on && { color: '#fff' }]}>{yr}</Text>
                </Pressable>
              </View>
            );
          })}
        </View>
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={tr('mainApp.goToToday')}
        onPress={() => onPick(0)}
        style={s.calToday}
      >
        <Text style={s.calTodayText}>{tr('mainApp.calToday')}</Text>
      </Pressable>
    </View>
  );
}
function ChatBar({ onChat, onCall }: { onChat: () => void; onCall: () => void }) {
  return (
    <View style={s.chatBar}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('chat.chatPal')}
        onPress={onChat}
        style={({ pressed }) => [s.chatMain, pressed && { opacity: 0.7 }]}
      >
        <View style={s.chatWave}>
          {[11, 20, 13].map((h, i) => (
            <View
              key={i}
              style={{ width: 5, height: h, borderRadius: 3, backgroundColor: WAVE_TEAL }}
            />
          ))}
        </View>
        <Text style={s.chatText} numberOfLines={1}>
          {t('chat.onMind')}
        </Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('chat.callPal')}
        hitSlop={8}
        onPress={onCall}
        style={({ pressed }) => [s.chatMic, pressed && { opacity: 0.6 }]}
      >
        <Ionicons name="mic" size={21} color={NAV_ON} />
      </Pressable>
    </View>
  );
}
type QuickAction =
  'checkin' | 'water' | 'caffeine' | 'breathe' | 'screen' | 'signal' | 'share' | 'verse';
const QUICK: [
  k: QuickAction,
  icon: React.ComponentProps<typeof Ionicons>['name'],
  label: StringKey,
  color: string,
][] = [
  ['checkin', 'heart-outline', 'quick.checkin', '#8A63D2'],
  ['water', 'water', 'quick.water', '#5DA8CF'],
  ['caffeine', 'cafe', 'quick.caffeine', '#B48A66'],
  ['breathe', 'leaf', 'quick.breathe', '#4FA39A'],
  ['screen', 'timer-outline', 'quick.screen', '#5B8DEF'],
  ['signal', 'chatbubble-outline', 'quick.signal', '#E88787'],
];
// After a drink is added the sheet stays open while the cup fills, then closes.
function QuickDrinkAction({
  kind,
  value,
  goal,
  adding,
  onAdd,
  onDone,
}: {
  kind: 'water' | 'caffeine';
  value: number;
  goal: number;
  adding: boolean;
  onAdd: (n: number) => Promise<boolean>;
  onDone: () => void;
}) {
  const color = kind === 'water' ? '#4A9BEA' : '#B48A66',
    reduce = useReduceMotion();
  const [added, setAdded] = useState<string | null>(null),
    busy = adding || added !== null;
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    if (added === null) return;
    const id = setTimeout(() => done.current(), reduce ? 500 : 1400);
    return () => clearTimeout(id);
  }, [added, reduce]);
  const add = async (o: { label: string; n: number }) => {
    if (await onAdd(o.n)) setAdded(o.label);
  };
  return (
    <View style={{ gap: 16, alignItems: 'center', paddingVertical: 8 }}>
      <View
        style={{
          width: 82,
          height: 82,
          borderRadius: 41,
          backgroundColor: color + '20',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <MiniCup kind={kind} progress={goal ? Math.min(1, value / goal) : 0} size={53} />
      </View>
      <Text style={{ fontSize: 15, fontWeight: '800', color: C.ink }}>
        {t('quick.chooseAmount')}
      </Text>
      <View style={{ alignSelf: 'stretch', flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {DRINK_CHOICES()[kind].map((o) => (
          <Pressable
            key={o.label}
            accessibilityRole="button"
            accessibilityLabel={
              t('quick.add', { label: o.label }) +
              (kind === 'caffeine' ? ', ' + t('quick.mg', { n: o.n }) : '')
            }
            accessibilityState={{ disabled: busy }}
            disabled={busy}
            onPress={() => void add(o)}
            style={({ pressed }) => ({
              width: '48%',
              minHeight: 56,
              borderRadius: 16,
              backgroundColor: added === o.label ? color + '40' : color + '18',
              alignItems: 'center',
              justifyContent: 'center',
              opacity: (busy && added !== o.label) || pressed ? 0.6 : 1,
              padding: 8,
            })}
          >
            <Text style={{ fontSize: 15, fontWeight: '800', color: C.ink }}>{o.label}</Text>
            {kind === 'caffeine' ? (
              <Text style={{ fontSize: 12, color: C.muted }}>{o.n} mg</Text>
            ) : null}
          </Pressable>
        ))}
      </View>
      {added !== null ? (
        <View
          accessibilityLiveRegion="polite"
          style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}
        >
          <Ionicons name="checkmark-circle" size={17} color={color} />
          <Text style={{ fontSize: 13, fontWeight: '800', color: C.ink }}>
            {t('quick.added', { label: added })}
          </Text>
        </View>
      ) : adding ? (
        <Text accessibilityLiveRegion="polite" style={{ fontSize: 13, color: C.muted }}>
          {t('common.saving')}
        </Text>
      ) : null}
    </View>
  );
}
function QuickSignalAction({ onDone, onInvite }: { onDone: () => void; onInvite: () => void }) {
  const [sent, setSent] = useState<{ signal: SignalId; skipped: string[] } | null>(null);
  useEffect(() => {
    holdCelebrations(true);
    return () => holdCelebrations(false);
  }, []);
  return (
    <View style={{ flex: 1 }}>
      <SignalPicker
        fill
        onInvite={onInvite}
        onSent={(signal, _ids, skipped) => setSent({ signal, skipped })}
      />
      {sent ? <SentBubble signal={sent.signal} skipped={sent.skipped} onDone={onDone} /> : null}
    </View>
  );
}
function QuickLog({
  visible,
  action,
  bottom,
  water,
  caffeine,
  goals,
  onClose,
  onBack,
  onPick,
  children,
}: {
  visible: boolean;
  action: QuickAction | null;
  bottom: number;
  water: number;
  caffeine: number;
  goals: { water: number; caffeine: number };
  onClose: () => void;
  onBack: () => void;
  onPick: (k: QuickAction) => void;
  children?: React.ReactNode;
}) {
  const key = QUICK.find(([k]) => k === action)?.[2];
  const title = key
    ? t(key)
    : action === 'share'
      ? t('nav.circle')
      : action === 'verse'
        ? t('quick.reflection')
        : '';
  const full =
    action === 'checkin' ||
    action === 'breathe' ||
    action === 'screen' ||
    action === 'signal' ||
    action === 'share' ||
    action === 'verse';
  const content = (
    <>
      <View style={s.qlGrab} />
      <View
        style={{
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          minHeight: 40,
        }}
      >
        {action ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('nav.backQuick')}
            onPress={onBack}
            style={s.qlClose}
          >
            <Ionicons name="chevron-back" size={23} color={C.deep} />
          </Pressable>
        ) : (
          <View style={{ width: 40 }} />
        )}
        {action ? (
          <Text
            accessibilityRole="header"
            style={{ fontSize: 17, fontWeight: '900', color: C.deep, flex: 1, textAlign: 'center' }}
          >
            {title}
          </Text>
        ) : (
          <View style={{ flex: 1 }} />
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('nav.closeQuick')}
          onPress={onClose}
          style={s.qlClose}
        >
          <Ionicons name="close" size={23} color={C.deep} />
        </Pressable>
      </View>
      {action ? (
        full ? (
          action === 'signal' || action === 'share' ? (
            <View style={{ flex: 1, minHeight: 0 }}>{children}</View>
          ) : (
            <ScrollView
              style={{ flex: 1 }}
              contentContainerStyle={{ paddingBottom: 16, gap: 12 }}
              keyboardShouldPersistTaps="handled"
              automaticallyAdjustKeyboardInsets
              showsVerticalScrollIndicator={false}
            >
              {children}
            </ScrollView>
          )
        ) : (
          children
        )
      ) : (
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            rowGap: 18,
            columnGap: 6,
            justifyContent: 'space-between',
          }}
        >
          {QUICK.map(([k, icon, labelKey, color]) => {
            const label = t(labelKey);
            const drink = k === 'water' || k === 'caffeine';
            const value = k === 'water' ? water : caffeine;
            const goal = k === 'water' ? goals.water : goals.caffeine;
            const unit = k === 'water' ? 'oz' : 'mg';
            const progress = drink && goal > 0 ? Math.max(0, Math.min(1, value / goal)) : 0;
            const amount = Number.isFinite(value) ? Math.round(value * 10) / 10 : 0;
            return (
              <Pressable
                key={k}
                accessibilityRole="button"
                accessibilityLabel={
                  drink
                    ? t(k === 'water' ? 'quick.drinkA11y' : 'quick.caffeineA11y', {
                        label,
                        amount,
                        unit,
                        goal,
                      })
                    : label
                }
                onPress={() => onPick(k)}
                style={({ pressed }) => [s.qlItem, pressed && { opacity: 0.7 }]}
              >
                <View style={[s.qlIcon, { backgroundColor: color + '24' }]}>
                  {drink ? (
                    <MiniCup kind={k} progress={progress} size={32} />
                  ) : (
                    <Ionicons name={icon} size={26} color={color} />
                  )}
                </View>
                <Text
                  style={s.qlLabel}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.85}
                >
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}
    </>
  );
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(20,14,40,0.35)' }}>
        <Pressable
          accessibilityLabel={t('nav.closeQuick')}
          style={StyleSheet.absoluteFill}
          onPress={onClose}
        />
        {full ? (
          <View style={[s.qlSheet, { height: '92%', paddingBottom: bottom + 12 }]}>{content}</View>
        ) : (
          <SwipeSheet onClose={onClose}>
            <View style={[s.qlSheet, { paddingBottom: bottom + 20 }]}>{content}</View>
          </SwipeSheet>
        )}
      </View>
      {visible ? <PlusPaywallSheet nested /> : null}
    </Modal>
  );
}
// More pages (Settings, Trends, Health) only exist while open; tabs stay mounted once seen. Hidden mascots hold still.
function LazyPage({
  mount,
  active,
  children,
}: {
  mount: boolean;
  active: boolean;
  children: React.ReactNode;
}) {
  return mount ? (
    <MascotPlayback.Provider value={active}>{children}</MascotPlayback.Provider>
  ) : null;
}
const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  chatBar: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 54,
    borderRadius: 27,
    backgroundColor: 'rgba(255,255,255,0.97)',
    paddingLeft: 7,
    paddingRight: 16,
    ...SOFT_SHADOW,
  },
  chatMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 11, height: 54 },
  chatWave: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#E6F4EA',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  chatText: { flex: 1, fontSize: 16, fontWeight: '600', color: '#6E6488' },
  chatMic: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  plusBtn: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: C.deep,
    borderWidth: 0,
    borderColor: C.deep,
    alignItems: 'center',
    justifyContent: 'center',
    ...SOFT_SHADOW,
  },
  qlSheet: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 16,
    paddingTop: 10,
    gap: 18,
    overflow: 'hidden',
  },
  qlGrab: {
    alignSelf: 'center',
    width: 40,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#E2E0E8',
  },
  qlItem: {
    width: '31.5%',
    minWidth: 0,
    alignItems: 'center',
    gap: 5,
    minHeight: 78,
    paddingHorizontal: 1,
  },
  qlClose: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#F2EFF6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  qlIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 3,
  },
  qlLabel: { fontSize: 13, fontWeight: '700', color: '#2B1E45' },
  palTrash: {
    width: 34,
    height: 34,
    borderRadius: 12,
    backgroundColor: '#FDE8EC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  palBubble: { backgroundColor: '#F3F0FA', borderRadius: 18, padding: 16 },
  palBubbleText: { fontSize: 17, lineHeight: 25, color: '#25145C' },
  palScrim: { flex: 1, backgroundColor: 'rgba(20,14,40,0.35)', justifyContent: 'flex-end' },
  palSheet: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 18,
    paddingBottom: 34,
  },
  palGrab: {
    alignSelf: 'center',
    width: 40,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#E2DFEA',
    marginBottom: 12,
  },
  palRing: {
    width: 136,
    height: 136,
    borderRadius: 68,
    borderWidth: 6,
    borderColor: '#9B7BE0',
    backgroundColor: '#F1EBFE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  palTile: {
    flex: 1,
    backgroundColor: '#fff',
    borderRadius: 20,
    padding: 12,
    gap: 4,
    ...SOFT_SHADOW,
  },
  palTileIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  palTileLabel: { fontSize: 16, fontWeight: '900', color: C.ink },
  palTileSub: { fontSize: 12, color: C.muted },
  palHead: { fontSize: 19, fontWeight: '900', color: C.ink },
  palSee: { fontSize: 13, fontWeight: '800', color: '#6B5BA8' },
  palCard: { backgroundColor: '#fff', borderRadius: 22, paddingHorizontal: 14, ...SOFT_SHADOW },
  palRecent: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  palRecentLine: { borderTopWidth: 1, borderTopColor: '#F0EEF4' },
  palRecentTitle: { fontSize: 15, fontWeight: '800', color: C.ink },
  profileBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    ...CARD_EDGE,
  },
  seg: {
    flexDirection: 'row',
    marginHorizontal: 20,
    marginTop: 8,
    padding: 4,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.6)',
    gap: 4,
  },
  segItem: {
    flex: 1,
    height: 38,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  segOn: { backgroundColor: '#fff', ...SOFT_SHADOW, elevation: 2 },
  segText: { fontSize: 14, fontWeight: '800' },
  segBadge: {
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: '#EF4444',
    alignItems: 'center',
    justifyContent: 'center',
  },
  navIco: {
    width: 52,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navIcoOn: { backgroundColor: '#E3F7EE' },
  top: {
    height: 44,
    paddingHorizontal: 24,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  logo: {
    backgroundColor: C.green,
    width: 29,
    height: 29,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoText: { color: 'white', fontSize: 20, fontWeight: '900' },
  brandText: { fontSize: 22, fontWeight: '800', letterSpacing: -1, color: C.ink },
  avatar: {
    height: 38,
    width: 38,
    borderRadius: 19,
    backgroundColor: C.mint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: NAV_SPACE + 20, gap: 15 },
  greeting: { marginBottom: 4 },
  eyebrow: { fontSize: 11, letterSpacing: 2, fontWeight: '800', color: C.deep, marginBottom: 8 },
  mainTitle: { fontSize: 30, lineHeight: 36, fontWeight: '800', letterSpacing: -1.1, color: C.ink },
  intro: { color: C.muted, marginTop: 7, fontSize: 13 },
  hero: {
    backgroundColor: '#F0E8FF',
    borderRadius: 28,
    padding: 20,
    alignItems: 'center',
    overflow: 'hidden',
    position: 'relative',
    minHeight: 343,
  },
  heroBubbles: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  bubbleOne: {
    position: 'absolute',
    width: 150,
    height: 150,
    borderRadius: 75,
    backgroundColor: '#DACFFF',
    top: -66,
    left: -58,
  },
  bubbleTwo: {
    position: 'absolute',
    width: 130,
    height: 130,
    borderRadius: 65,
    backgroundColor: '#DAF8F1',
    right: -50,
    top: 25,
  },
  heroTiny: { fontSize: 11, fontWeight: '800', letterSpacing: 2, color: C.deep, marginTop: 3 },
  heroTitle: { fontWeight: '900', color: C.ink, fontSize: 27, letterSpacing: -1, marginTop: -1 },
  heroDescription: {
    fontSize: 12,
    color: '#7D6BBA',
    textAlign: 'center',
    marginTop: 7,
    marginBottom: 19,
  },
  scale: {
    height: 12,
    width: '86%',
    flexDirection: 'row',
    gap: 4,
    position: 'relative',
    marginBottom: 16,
    alignItems: 'center',
  },
  scaleSegment: { flex: 1, height: 9, borderRadius: 10 },
  scaleDot: {
    position: 'absolute',
    left: '65%',
    width: 19,
    height: 19,
    borderRadius: 10,
    backgroundColor: 'white',
    borderColor: C.green,
    borderWidth: 5,
  },
  updated: { fontSize: 11, color: '#826ABF', fontWeight: '600' },
  card: {
    backgroundColor: '#fff',
    borderRadius: 23,
    padding: 20,
    borderWidth: 0,
    shadowColor: '#1E1432',
    shadowOpacity: 0.07,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 5 },
  },
  metricsRow: { flexDirection: 'row', gap: 11 },
  metric: { minWidth: 0 },
  metricLabel: { fontSize: 11, letterSpacing: 0.8, color: C.muted, fontWeight: '800' },
  metricRow: { flexDirection: 'row', alignItems: 'baseline', gap: 3, marginTop: 9 },
  metricValue: { fontSize: 31, fontWeight: '900', letterSpacing: -1.5 },
  metricUnit: { fontSize: 12, fontWeight: '700', color: C.muted },
  metricSub: { fontSize: 11, color: C.muted, marginTop: 5 },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  sectionTitle: { fontSize: 16, color: C.ink, fontWeight: '800', letterSpacing: -0.4 },
  sectionDetail: { fontSize: 11, color: C.deep, fontWeight: '700' },
  chartTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  chartNumber: { fontSize: 25, fontWeight: '900', color: C.ink },
  chartUnit: { fontSize: 13, color: C.muted, fontWeight: '600' },
  goodPill: {
    backgroundColor: C.mint,
    color: C.deep,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 12,
    fontSize: 11,
    fontWeight: '800',
  },
  axis: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 },
  axisText: { fontSize: 11, color: '#ACB9AE' },
  insight: {
    borderRadius: 21,
    padding: 17,
    backgroundColor: C.lilac,
    flexDirection: 'row',
    gap: 14,
    alignItems: 'center',
  },
  insightIcon: {
    backgroundColor: '#DCCBFF',
    height: 45,
    width: 45,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  insightTitle: { color: C.ink, fontWeight: '800', fontSize: 14, marginBottom: 4 },
  insightText: { fontSize: 11, color: '#6F7289', lineHeight: 17 },
  arrow: { fontSize: 26, color: '#A39BD0' },
  period: {
    flexDirection: 'row',
    backgroundColor: '#EDE7FA',
    borderRadius: 17,
    padding: 5,
    gap: 6,
    marginTop: 7,
  },
  chip: { flex: 1, paddingVertical: 10, borderRadius: 12, alignItems: 'center' },
  chipActive: { backgroundColor: '#fff' },
  chipText: { fontSize: 12, color: C.muted, fontWeight: '700' },
  chipTextActive: { color: C.deep },
  bigValue: { fontSize: 41, color: C.deep, fontWeight: '900' },
  bigUnit: { fontSize: 15, color: C.muted, fontWeight: '600' },
  bodyMuted: { fontSize: 12, color: C.muted, lineHeight: 19, marginTop: 3 },
  balanceRow: { flexDirection: 'row', gap: 10, marginTop: 4, marginBottom: 11 },
  balanceBlock: { flex: 1, borderRadius: 17, padding: 19 },
  balanceValue: { fontSize: 28, fontWeight: '900', color: C.ink },
  balanceLabel: { fontSize: 12, color: C.muted, marginTop: 5, fontWeight: '700' },
  listText: { color: C.ink, fontSize: 13, marginVertical: 10 },
  moods: { flexDirection: 'row', justifyContent: 'space-between', gap: 5 },
  mood: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 11,
    paddingHorizontal: 2,
    borderRadius: 14,
    backgroundColor: C.bg,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  moodActive: { backgroundColor: C.mint, borderColor: C.green },
  moodLabel: { fontSize: 11, color: C.ink, fontWeight: '700', marginTop: 8 },
  feedback: { marginTop: 15, color: C.deep, fontWeight: '600', fontSize: 12 },
  habitLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 15,
    borderTopWidth: 1,
    borderTopColor: C.line,
  },
  habitTitle: { fontSize: 14, color: C.ink, fontWeight: '800' },
  counter: {
    flexDirection: 'row',
    gap: 13,
    alignItems: 'center',
    backgroundColor: C.bg,
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 14,
  },
  counterText: { color: C.deep, fontSize: 20, fontWeight: '700', width: 22, textAlign: 'center' },
  counterNumber: {
    color: C.ink,
    fontSize: 16,
    fontWeight: '800',
    minWidth: 17,
    textAlign: 'center',
  },
  breathe: { backgroundColor: '#DDF2EA', borderRadius: 24, alignItems: 'center', padding: 23 },
  breatheOver: { fontSize: 11, color: C.deep, fontWeight: '800', letterSpacing: 2 },
  breatheTitle: { fontSize: 29, color: C.ink, fontWeight: '900', marginTop: 7 },
  breatheBody: {
    textAlign: 'center',
    color: '#698879',
    fontSize: 12,
    lineHeight: 18,
    marginTop: 8,
  },
  breatheCircle: {
    width: 178,
    height: 178,
    borderRadius: 89,
    backgroundColor: C.green,
    borderColor: '#CBB7FF',
    borderWidth: 17,
    marginVertical: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  breatheTimer: { fontSize: 37, color: '#fff', fontWeight: '900' },
  breatheSmall: { fontSize: 11, color: '#F8F4FF' },
  breatheButton: {
    backgroundColor: C.deep,
    paddingHorizontal: 25,
    paddingVertical: 15,
    borderRadius: 16,
    shadowColor: 'rgba(30,20,60,0.3)',
    shadowOpacity: 1,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 4 },
  },
  breatheButtonText: { color: '#fff', fontWeight: '800', fontSize: 13 },
  reset: { fontSize: 11, color: C.deep, marginTop: 15, fontWeight: '700' },
  profile: { flexDirection: 'row', gap: 13, alignItems: 'center', paddingVertical: 15 },
  profileAvatar: {
    width: 62,
    height: 62,
    borderRadius: 23,
    backgroundColor: C.mint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileName: { fontSize: 17, fontWeight: '800', color: C.ink },
  baseline: { flexDirection: 'row', justifyContent: 'space-between' },
  settingLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 9,
  },
  settingValue: { fontSize: 11, fontWeight: '700', color: C.muted },
  about: { fontSize: 13, lineHeight: 20, color: C.muted },
  disclaimer: {
    textAlign: 'center',
    fontSize: 11,
    letterSpacing: 1.1,
    fontWeight: '700',
    color: '#ABB7AE',
    marginVertical: 9,
  },
  calNav: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#F4F3F8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  calHead: {
    paddingHorizontal: 12,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#F4F3F8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  calHeadOn: { backgroundColor: NAV_TEAL_DARK },
  calHeadText: { fontSize: 14, fontWeight: '800', color: C.ink },
  calW: { width: '14.28%', textAlign: 'center', fontSize: 11, fontWeight: '700', color: '#6E7D86' },
  calCell: { width: '14.28%', alignItems: 'center', paddingVertical: 2 },
  calDay: {
    width: 40,
    height: 46,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calDayOn: { backgroundColor: NAV_TEAL_DARK },
  calDayText: { fontSize: 15, fontWeight: '800', color: C.ink },
  calPick: {
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F4F3F8',
  },
  calToday: {
    alignSelf: 'center',
    paddingHorizontal: 18,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F4F3F8',
    justifyContent: 'center',
  },
  calTodayText: { fontSize: 14, fontWeight: '800', color: NAV_TEAL_DARK },
  titleBtn: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  titleText: { fontSize: 22, fontWeight: '900', color: C.ink },
  navFade: { position: 'absolute', left: 0, right: 0, top: -34, bottom: 0 },
  pillWrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center', zIndex: 20 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    padding: 5,
    borderRadius: 26,
    backgroundColor: 'rgba(255,255,255,0.88)',
    ...SOFT_SHADOW,
  },
  pillBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fff',
  },
  pillDot: {
    position: 'absolute',
    top: 7,
    right: 8,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#F2685A',
    borderWidth: 1.5,
    borderColor: '#fff',
  },
  pillDay: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 18,
    backgroundColor: '#F2F1F6',
  },
  titlePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 36,
    paddingHorizontal: 13,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.9)',
    shadowColor: '#1E1432',
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
  pillDayText: { fontSize: 13, fontWeight: '800', color: NAV_TEAL_DARK },
  dayScrim: {
    flex: 1,
    backgroundColor: 'rgba(20,16,32,0.25)',
    justifyContent: 'flex-start',
    paddingTop: 100,
    paddingHorizontal: 16,
  },
  daySheet: { backgroundColor: '#fff', borderRadius: 24, padding: 16, gap: 12, ...SOFT_SHADOW },
  daySheetTitle: { fontSize: 15, fontWeight: '800', color: C.ink },
  dayChip: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 10,
    borderRadius: 16,
    backgroundColor: '#F4F3F8',
    gap: 3,
  },
  dayChipOn: { backgroundColor: NAV_TEAL_DARK },
  dayChipW: { fontSize: 11, fontWeight: '700', color: '#6E7D86' },
  dayChipN: { fontSize: 15, fontWeight: '900', color: C.ink },
  navDock: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 18, gap: 10 },
  tabBar: {
    backgroundColor: '#FFFFFF',
    borderRadius: 34,
    flexDirection: 'row',
    alignItems: 'center',
    height: 68,
    paddingHorizontal: 6,
    ...SOFT_SHADOW,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    borderRadius: 30,
    paddingHorizontal: 8,
  },
  tabActive: { backgroundColor: '#E6E6E6' },
  centerTab: {
    width: 58,
    height: 58,
    borderRadius: 29,
    marginTop: -20,
    marginBottom: 7,
    borderWidth: 4,
    borderColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#1F7A55',
    shadowOpacity: 1,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 2 },
  },
  centerTabPressed: { transform: [{ translateY: 2 }], shadowOffset: { width: 0, height: 0 } },
  tabBubble: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOpacity: 0.35,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 3 },
  },
  navBadge: {
    position: 'absolute',
    top: -5,
    right: -10,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: '#EF4444',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#fff',
  },
  navBadgeText: { color: '#fff', fontSize: 11, fontWeight: '900' },
  slidingPill: { position: 'absolute', left: 4, top: 4, bottom: 4, borderRadius: 30 },
  tabIcon: { color: '#ABB6AD', fontSize: 25, fontWeight: '800' },
  tabLabel: {
    fontSize: 11,
    color: '#161616',
    fontWeight: '800',
    letterSpacing: -0.2,
    textAlign: 'center',
    alignSelf: 'stretch',
  },
  tabSelected: { color: C.deep },
  settingsHero: {
    backgroundColor: '#fff',
    borderRadius: 23,
    padding: 17,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    borderWidth: 0,
    shadowColor: '#1E1432',
    shadowOpacity: 0.07,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 5 },
  },
  settingsHeroTitle: { fontSize: 18, color: C.ink, fontWeight: '900' },
  settingsRow: {
    backgroundColor: '#fff',
    borderRadius: 18,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    borderWidth: 0,
    shadowColor: '#1E1432',
    shadowOpacity: 0.07,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 5 },
  },
  settingsIcon: {
    height: 43,
    width: 43,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  settingsTitle: { fontSize: 14, fontWeight: '800', color: C.ink },
  settingsSubtitle: { fontSize: 11, color: C.muted, lineHeight: 16 },
  settingsStatus: { fontSize: 11, fontWeight: '700', color: '#B07A9B' },
  settingsBack: { flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 10 },
  signOutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#ECEAF0',
    borderRadius: 18,
    paddingVertical: 15,
  },
  signOutText: { fontSize: 15, fontWeight: '800', color: '#5E5A6B' },
  settingsAction: { padding: 12, borderRadius: 12, marginTop: 12 },
  settingsActionText: { fontSize: 12, fontWeight: '800' },
});
