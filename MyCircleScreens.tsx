import SuperdotMascot from './SuperdotMascot';
import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import {
  ActionSheetIOS,
  ActivityIndicator,
  Alert,
  Modal,
  ScrollView,
  Share,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as Crypto from 'expo-crypto';
import {
  CIRCLE_MOODS,
  CircleGroup,
  CircleMood,
  Friend,
  FriendRequest,
  FriendSharedMood,
  MOOD_TINTS,
  SignalId,
  isToday,
  signalById,
  timeAgo,
  moodLabel,
} from './LittleSignalsData';
import {
  CodePreview,
  activeFriendMoods,
  circleNewCount,
  friendName,
  isMoodNew,
  uniqueAudience,
  useCircle,
} from './CircleStore';
import { usePlus } from './PlusStore';
import {
  Avatar,
  CCard,
  CHeading,
  CRow,
  CT,
  Chip,
  EmptyState,
  MoodPalThumb,
  OfflineBanner,
  PrimaryButton,
  SampleDataNote,
  SheetGrabber,
  SignalBurst,
  SoftButton,
  ToggleRow,
  cs,
} from './CircleComponents';
import { ConversationScreen, conversationRef, conversationsFor } from './CircleConversations';
import CircleSignalSheet, { SentBubble, SignalPicker } from './CircleSignalSheet';
import CircleActivity from './CircleActivity';
import CircleList from './CircleList';
import { CheckinAnswer, IncomingCheckins, MissedAlertSettings } from './CircleCheckin';
import {
  KindnessCelebrationHost,
  KindnessChip,
  KindnessSheet,
  holdCelebrations,
} from './KindnessRewards';
import { t as tr } from './i18n';

export type CircleRoute =
  | { name: 'home' }
  | { name: 'invite'; groupId?: string }
  | { name: 'enterCode' }
  | { name: 'requests'; groupId?: string; groupName?: string }
  | { name: 'assignGroups'; requestId: string; groupId?: string; groupName?: string }
  | { name: 'friends' }
  | { name: 'friend'; id: string }
  | { name: 'groups' }
  | { name: 'group'; id?: string; draft?: GroupDraft }
  | { name: 'permissions' }
  | { name: 'share'; mood: CircleMood }
  | { name: 'send'; friendId?: string; locked?: boolean }
  | { name: 'signalSent'; signal: SignalId; friendIds: string[] }
  | { name: 'signalReceived'; signalId: string }
  | { name: 'friendMood'; id: string }
  | { name: 'room'; id: string }
  | { name: 'today' }
  | { name: 'notifications' }
  | { name: 'activity' }
  | { name: 'widgets' }
  | { name: 'circleSettings' }
  | { name: 'revoked' }
  | { name: 'fromNotification'; ref: string }
  | { name: 'chat'; id: string; focus?: string }
  | { name: 'checkin'; id: string }
  | { name: 'missedAlert' };

const TITLES = (): Record<CircleRoute['name'], string> => ({
  checkin: tr('myCircleScreens.titleCheckin'),
  missedAlert: tr('myCircleScreens.titleMissedCheckin'),
  chat: tr('myCircleScreens.titleMessages'),
  circleSettings: tr('myCircleScreens.titleCircleSettings'),
  fromNotification: tr('myCircleScreens.titleCircle'),
  home: tr('myCircleScreens.titleCircle'),
  invite: tr('myCircleScreens.inviteFriends'),
  enterCode: tr('myCircleScreens.titleEnterCode'),
  requests: tr('myCircleScreens.friendRequests'),
  assignGroups: tr('myCircleScreens.titleAddToGroups'),
  friends: tr('myCircleScreens.friends'),
  friend: tr('myCircleScreens.friendSingular'),
  groups: tr('myCircleScreens.manageGroups'),
  group: tr('myCircleScreens.groupSingular'),
  permissions: tr('myCircleScreens.titleMoodSharing'),
  share: tr('myCircleScreens.titleChooseAudience'),
  send: tr('myCircleScreens.titleSendLittleSignal'),
  signalSent: tr('myCircleScreens.titleSignalSent'),
  signalReceived: tr('myCircleScreens.littleSignal'),
  friendMood: tr('myCircleScreens.titleSharedMood'),
  room: tr('myCircleScreens.titleYourMood'),
  today: tr('myCircleScreens.titleMessages'),
  notifications: tr('myCircleScreens.titleCircleNotifications'),
  activity: tr('myCircleScreens.activity'),
  widgets: tr('myCircleScreens.widgets'),
  revoked: tr('myCircleScreens.notAvailable'),
});
type GroupDraft = { group: CircleGroup; knownFriendIds: string[] };
const GROUP_ICONS = [
  'heart',
  'home',
  'leaf',
  'star',
  'people',
  'sunny',
  'musical-notes',
  'paw',
] as const;
const GROUP_COLORS = ['#E76B8A', '#488CD9', '#3BA986', '#E3A426', '#7139E9', '#D9704B'];

type HomeTab = 'messages' | 'people';
// With `contentStyle` the navigator owns its scrolling (Circle tab and sheet), so a conversation can keep its header and reaction bar on screen.
// Lets the Circle tab open the same invite sheet as Today instead of jumping straight to the share sheet.
const InviteCtx = createContext<(() => void) | undefined>(undefined);
export default function CircleNavigator({
  initial = [{ name: 'home' }],
  onExit,
  mood,
  onRouteChange,
  contentStyle,
  resetKey = 0,
  onInvite,
}: {
  initial?: CircleRoute[];
  exitLabel?: string;
  onExit: () => void;
  mood?: string;
  onRouteChange?: () => void;
  contentStyle?: any;
  resetKey?: number;
  onInvite?: () => void;
}) {
  const [stack, setStack] = useState<CircleRoute[]>(initial);
  const [homeTab, setHomeTab] = useState<HomeTab>('messages');
  const [kind, setKind] = useState(false);
  const store = useCircle();
  const { refresh } = store;
  useEffect(() => {
    onRouteChange?.();
    void refresh();
  }, [stack.length, stack[stack.length - 1]?.name]);
  useEffect(() => {
    setStack(initial);
  }, [JSON.stringify(initial)]);
  useEffect(() => {
    if (resetKey) setStack([{ name: 'home' }]);
  }, [resetKey]);
  const route = stack[stack.length - 1];
  const push = (r: CircleRoute) => setStack((s) => [...s, r]);
  const replace = (r: CircleRoute) => setStack((s) => [...s.slice(0, -1), r]);
  const back = () => {
    if (stack.length <= 1) onExit();
    else setStack((s) => s.slice(0, -1));
  };
  const nav = {
    push,
    replace,
    back,
    popTo: (name: CircleRoute['name']) =>
      setStack((s) => {
        const i = s.map((x) => x.name).lastIndexOf(name);
        return i >= 0 ? s.slice(0, i + 1) : [{ name: 'home' }];
      }),
  };
  if (route.name === 'chat') {
    const props = {
      id: route.id,
      focus: route.focus,
      onBack: back,
      onInfo: () => push({ name: 'friend', id: route.id }),
      onSend: () => push({ name: 'send', friendId: route.id }),
    };
    return contentStyle ? (
      <ConversationScreen key={route.id} {...props} fill />
    ) : (
      <ConversationScreen key={route.id} {...props} />
    );
  }
  if (route.name === 'send' && contentStyle) {
    return (
      <View style={{ flex: 1 }}>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            paddingHorizontal: 14,
            paddingVertical: 8,
          }}
        >
          <TouchableOpacity
            onPress={back}
            accessibilityRole="button"
            accessibilityLabel={tr('common.back')}
            style={{ position: 'absolute', left: 14, padding: 8 }}
          >
            <Ionicons name="chevron-back" size={22} color={CT.ink} />
          </TouchableOpacity>
          <Text accessibilityRole="header" style={cs.title}>
            {TITLES().send}
          </Text>
        </View>
        <OfflineBanner />
        <SendSignal
          key={route.friendId || 'all'}
          friendId={route.friendId}
          locked={route.locked}
          nav={nav}
          fill
        />
      </View>
    );
  }
  const isHome = (route.name === 'home' || route.name === 'today') && stack.length === 1;
  const circleCount = circleNewCount(store);
  const body = (
    <View style={{ gap: 14 }}>
      {isHome ? (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            backgroundColor: '#FFFFFF',
            shadowColor: '#1E1432',
            shadowOpacity: 0.07,
            shadowRadius: 14,
            shadowOffset: { width: 0, height: 5 },
            borderRadius: 23,
            padding: 18,
          }}
        >
          <SuperdotMascot id="joy" size={72} />
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={{ fontSize: 11, letterSpacing: 1, fontWeight: '900', color: '#7A6FA0' }}>
              {tr('myCircleScreens.myCircleUpper')}
            </Text>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <Text
                style={{ fontSize: 26, fontWeight: '900', color: CT.ink }}
                accessibilityRole="header"
              >
                {tr('myCircleScreens.titleCircle')}
              </Text>
              <HeaderButton
                icon="notifications"
                label={
                  circleCount
                    ? tr('myCircleScreens.activityNewCount', { count: circleCount })
                    : tr('myCircleScreens.activity')
                }
                count={circleCount}
                onPress={() => push({ name: 'activity' })}
              />
            </View>
            <KindnessChip onPress={() => setKind(true)} />
          </View>
        </View>
      ) : (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            position: 'relative',
          }}
        >
          {stack.length > 1 && (
            <TouchableOpacity
              onPress={back}
              accessibilityRole="button"
              accessibilityLabel={tr('common.back')}
              style={{ position: 'absolute', left: 0, padding: 4 }}
            >
              <Ionicons name="chevron-back" size={22} color={CT.ink} />
            </TouchableOpacity>
          )}
          <Text style={cs.title}>{TITLES()[route.name]}</Text>
        </View>
      )}
      <OfflineBanner />
      <Screen route={route} nav={nav} mood={mood} homeTab={homeTab} setHomeTab={setHomeTab} />
      <KindnessSheet visible={kind} onClose={() => setKind(false)} />
      <KindnessCelebrationHost friendCount={store.friends.length} />
    </View>
  );
  return (
    <InviteCtx.Provider value={onInvite}>
      {contentStyle ? (
        <ScrollView
          automaticallyAdjustKeyboardInsets
          key={stack.length + route.name + resetKey}
          style={{ flex: 1 }}
          contentContainerStyle={contentStyle}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {body}
        </ScrollView>
      ) : (
        body
      )}
    </InviteCtx.Provider>
  );
}
type Nav = {
  push: (r: CircleRoute) => void;
  replace: (r: CircleRoute) => void;
  back: () => void;
  popTo: (n: CircleRoute['name']) => void;
};

function Screen({
  route,
  nav,
  homeTab = 'messages',
  setHomeTab = () => {},
}: {
  route: CircleRoute;
  nav: Nav;
  mood?: string;
  homeTab?: HomeTab;
  setHomeTab?: (t: HomeTab) => void;
}) {
  switch (route.name) {
    case 'home':
    case 'today':
      return <Home nav={nav} tab={homeTab} onTab={setHomeTab} />;
    case 'chat':
      return null;
    case 'invite':
      return <Invite groupId={route.groupId} nav={nav} />;
    case 'enterCode':
      return <EnterCode nav={nav} />;
    case 'requests':
      return <Requests groupId={route.groupId} groupName={route.groupName} nav={nav} />;
    case 'assignGroups':
      return (
        <AssignGroups
          id={route.requestId}
          groupId={route.groupId}
          groupName={route.groupName}
          nav={nav}
        />
      );
    case 'friends':
      return <Friends nav={nav} />;
    case 'friend':
      return <FriendDetail id={route.id} nav={nav} />;
    case 'groups':
      return <Groups nav={nav} />;
    case 'group':
      return <GroupEdit id={route.id} draft={route.draft} nav={nav} />;
    case 'permissions':
      return <Permissions />;
    case 'share':
      return <ChooseAudience mood={route.mood} nav={nav} />;
    case 'send':
      return <SendSignal friendId={route.friendId} locked={route.locked} nav={nav} />;
    case 'signalSent':
      return <SignalSent signal={route.signal} friendIds={route.friendIds} nav={nav} />;
    case 'signalReceived':
      return (
        <OpenConversation
          refId={route.signalId}
          nav={nav}
          missing={
            <EmptyState
              title={tr('myCircleScreens.signalNotFoundTitle')}
              detail={tr('myCircleScreens.signalNotFoundDesc')}
            />
          }
        />
      );
    case 'friendMood':
      return (
        <OpenConversation
          refId={route.id}
          nav={nav}
          missing={<Screen route={{ name: 'revoked' }} nav={nav} />}
        />
      );
    case 'room':
      return <OpenConversation refId={route.id} nav={nav} missing={<OpenInbox nav={nav} />} />;
    case 'notifications':
      return <NotificationSettings />;
    case 'activity':
      return <CircleActivity nav={nav} />;
    case 'widgets':
      return <WidgetPreviews />;
    case 'circleSettings':
      return <CircleSettings nav={nav} />;
    case 'checkin':
      return <CheckinAnswer id={route.id} onDone={() => nav.replace({ name: 'today' })} />;
    case 'missedAlert':
      return <MissedAlertSettings />;
    case 'fromNotification':
      return <OpenFromNotification id={route.ref} nav={nav} />;
    case 'revoked':
      return (
        <EmptyState
          mood="Sad"
          title={tr('myCircleScreens.moodNoLongerAvailableTitle')}
          detail={tr('myCircleScreens.moodNoLongerAvailableDesc')}
        />
      );
  }
}

function HeaderButton({
  icon,
  label,
  count = 0,
  onPress,
}: {
  icon: any;
  label: string;
  count?: number;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={{
        width: 54,
        height: 54,
        borderRadius: 27,
        backgroundColor: '#fff',
        alignItems: 'center',
        justifyContent: 'center',
        shadowColor: '#1D3B2F',
        shadowOpacity: 0.1,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 3 },
      }}
    >
      <Ionicons name={icon} size={27} color={CT.primary} />
      {count > 0 ? (
        <View
          style={{
            position: 'absolute',
            top: -3,
            right: -3,
            minWidth: 22,
            height: 22,
            borderRadius: 11,
            paddingHorizontal: 5,
            backgroundColor: CT.danger,
            borderWidth: 2,
            borderColor: '#fff',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ color: '#fff', fontSize: 12, fontWeight: '900' }}>
            {count > 9 ? '9+' : count}
          </Text>
        </View>
      ) : null}
    </TouchableOpacity>
  );
}
function Stat({
  value,
  label,
  icon,
  dot,
  onPress,
}: {
  value: number;
  label: string;
  icon: any;
  dot?: boolean;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={
        value + ' ' + label + (dot ? tr('myCircleScreens.waitingForYouA11y') : '')
      }
      onPress={onPress}
      style={{
        flex: 1,
        alignItems: 'center',
        backgroundColor: CT.background,
        borderRadius: 16,
        paddingVertical: 12,
        gap: 2,
      }}
    >
      <View>
        <Ionicons name={icon} size={20} color={CT.primary} />
        {dot ? (
          <View
            style={{
              position: 'absolute',
              top: -2,
              right: -5,
              width: 8,
              height: 8,
              borderRadius: 4,
              backgroundColor: CT.danger,
            }}
          />
        ) : null}
      </View>
      <Text style={{ fontSize: 24, fontWeight: '900', color: CT.ink }}>{value}</Text>
      <Text style={{ fontSize: 11, color: CT.muted, fontWeight: '700' }}>{label}</Text>
    </TouchableOpacity>
  );
}

type Person = { f: Friend; mood?: FriendSharedMood; isNew: boolean };
// Pinned first (in the order they were pinned), then latest shared mood, then everyone else by name.
function sortPeople(people: Person[], mode: 'recent' | 'all') {
  const byName = (a: Person, b: Person) => a.f.name.localeCompare(b.f.name);
  if (mode === 'all') return [...people].sort(byName);
  return [...people].sort((a, b) => {
    if (!!a.f.pinnedAt !== !!b.f.pinnedAt) return a.f.pinnedAt ? -1 : 1;
    if (a.f.pinnedAt && b.f.pinnedAt) return a.f.pinnedAt.localeCompare(b.f.pinnedAt);
    if (!!a.mood !== !!b.mood) return a.mood ? -1 : 1;
    if (a.mood && b.mood) return b.mood.sharedAt.localeCompare(a.mood.sharedAt);
    return byName(a, b);
  });
}

function PersonCircle({
  p,
  onPress,
  onLongPress,
}: {
  p: Person;
  onPress: () => void;
  onLongPress: () => void;
}) {
  const t = p.mood ? MOOD_TINTS[p.mood.mood] : undefined;
  const label =
    p.f.name +
    (p.mood
      ? ', ' +
        moodLabel(p.mood.mood) +
        ', ' +
        timeAgo(p.mood.sharedAt) +
        (p.isNew ? tr('myCircleScreens.newSuffix') : '')
      : tr('myCircleScreens.noMoodSharedSuffix')) +
    (p.f.pinnedAt ? tr('myCircleScreens.pinnedSuffix') : '');
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={tr('myCircleScreens.longPressPinOptions')}
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={350}
      style={{ width: 96, alignItems: 'center', gap: 4 }}
    >
      <View
        style={{
          width: 84,
          height: 84,
          borderRadius: 42,
          borderWidth: p.isNew ? 3 : 1.5,
          borderColor: p.isNew && t ? t.color : '#DCE5E0',
          backgroundColor: t ? t.tint : CT.background,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {p.mood ? (
          <MoodPalThumb mood={p.mood.mood} size={58} />
        ) : (
          <Avatar initials={p.f.initials} color={p.f.color} size={54} />
        )}
        {p.f.pinnedAt ? (
          <View
            style={{
              position: 'absolute',
              top: -3,
              right: -3,
              width: 24,
              height: 24,
              borderRadius: 12,
              backgroundColor: '#fff',
              borderWidth: 1,
              borderColor: '#DCE5E0',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Ionicons name="pin" size={13} color={CT.primary} />
          </View>
        ) : null}
      </View>
      <Text
        numberOfLines={1}
        style={{ fontSize: 14, fontWeight: '900', color: CT.ink, maxWidth: 94 }}
      >
        {p.f.name}
      </Text>
      {p.mood && t ? (
        <>
          <View
            style={{
              backgroundColor: t.tint,
              paddingHorizontal: 9,
              paddingVertical: 3,
              borderRadius: 10,
            }}
          >
            <Text style={{ color: t.color, fontWeight: '800', fontSize: 11 }}>
              {moodLabel(p.mood.mood)}
            </Text>
          </View>
          <Text style={[cs.rowSub, p.isNew ? { color: t.color, fontWeight: '800' } : null]}>
            {p.isNew ? tr('myCircleScreens.newPrefix') : ''}
            {timeAgo(p.mood.sharedAt)}
          </Text>
        </>
      ) : (
        <Text style={cs.rowSub}>{tr('myCircleScreens.noMoodYet')}</Text>
      )}
    </TouchableOpacity>
  );
}

function YourPeople({ nav }: { nav: Nav }) {
  const shareInvite = useShareInvite(nav);
  const store = useCircle();
  const [allOpen, setAllOpen] = useState(false);
  const latest = new Map<string, FriendSharedMood>();
  activeFriendMoods(store).forEach((m) => {
    const cur = latest.get(m.friendId);
    if (!cur || m.sharedAt > cur.sharedAt) latest.set(m.friendId, m);
  });
  const all = store.friends.map((f) => {
    const mood = latest.get(f.id);
    return { f, mood, isNew: !!mood && isMoodNew(store, mood) };
  });
  const people = sortPeople(all, 'recent');
  function options(f: Friend) {
    const pin = () =>
      store.updateFriend(f.id, { pinnedAt: f.pinnedAt ? undefined : new Date().toISOString() });
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title: f.name,
        options: [
          tr('common.cancel'),
          f.pinnedAt ? tr('myCircleScreens.unpin') : tr('myCircleScreens.pinToTop'),
          tr('myCircleScreens.viewProfile'),
        ],
        cancelButtonIndex: 0,
      },
      (i) => {
        if (i === 1) pin();
        if (i === 2) nav.push({ name: 'friend', id: f.id });
      }
    );
  }
  return (
    <CCard style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text style={[cs.rowTitle, { fontSize: 19, flex: 1 }]} accessibilityRole="header">
          {tr('myCircleScreens.yourPeople')}
        </Text>
        <Chip label={tr('myCircleScreens.mostRecent')} selected onPress={() => {}} />
        <Chip
          label={tr('myCircleScreens.allFriends')}
          selected={false}
          onPress={() => setAllOpen(true)}
        />
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 6, paddingRight: 4 }}
        style={{ marginHorizontal: -4 }}
      >
        {people.map((p) => (
          <PersonCircle
            key={p.f.id}
            p={p}
            onLongPress={() => options(p.f)}
            onPress={() => nav.push({ name: 'chat', id: p.f.id })}
          />
        ))}
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={tr('myCircleScreens.addFriend')}
          onPress={() => shareInvite()}
          style={{ width: 96, alignItems: 'center', gap: 4 }}
        >
          <View
            style={{
              width: 84,
              height: 84,
              borderRadius: 42,
              borderWidth: 1.5,
              borderStyle: 'dashed',
              borderColor: CT.primary,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: CT.primarySoft,
            }}
          >
            <Ionicons name="person-add-outline" size={28} color={CT.primary} />
          </View>
          <Text style={{ fontSize: 14, fontWeight: '900', color: CT.primary }}>
            {tr('myCircleScreens.addFriend')}
          </Text>
        </TouchableOpacity>
      </ScrollView>
      {store.friends.length > 1 && !store.friends.some((f) => f.pinnedAt) ? (
        <Text style={[cs.rowSub, { textAlign: 'center' }]}>{tr('myCircleScreens.pinTip')}</Text>
      ) : null}
      <AllFriendsSheet
        visible={allOpen}
        people={all}
        onClose={() => setAllOpen(false)}
        onOpen={(p) => {
          setAllOpen(false);
          nav.push({ name: 'chat', id: p.f.id });
        }}
        onAdd={() => {
          setAllOpen(false);
          shareInvite();
        }}
      />
    </CCard>
  );
}

function AllFriendsSheet({
  visible,
  people,
  onClose,
  onOpen,
  onAdd,
}: {
  visible: boolean;
  people: Person[];
  onClose: () => void;
  onOpen: (p: Person) => void;
  onAdd: () => void;
}) {
  const [q, setQ] = useState('');
  useEffect(() => {
    if (!visible) setQ('');
  }, [visible]);
  const term = q.trim().toLowerCase();
  const shown = sortPeople(people, 'all').filter(
    (p) => !term || p.f.name.toLowerCase().includes(term)
  );
  const sections: { letter: string; items: Person[] }[] = [];
  shown.forEach((p) => {
    const ch = p.f.name.trim().charAt(0).toUpperCase();
    const letter = /[A-Z]/.test(ch) ? ch : '#';
    const last = sections[sections.length - 1];
    if (last && last.letter === letter) last.items.push(p);
    else sections.push({ letter, items: [p] });
  });
  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <View style={{ flex: 1, backgroundColor: CT.background }}>
        <SheetGrabber />
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: 20,
            paddingTop: 18,
            paddingBottom: 10,
          }}
        >
          <Text
            accessibilityRole="header"
            style={{ flex: 1, fontSize: 24, fontWeight: '900', color: CT.ink }}
          >
            {tr('myCircleScreens.allFriends')}
          </Text>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={tr('common.done')}
            onPress={onClose}
            hitSlop={10}
          >
            <Text style={{ color: CT.primary, fontWeight: '800', fontSize: 16 }}>
              {tr('common.done')}
            </Text>
          </TouchableOpacity>
        </View>
        <View
          style={{
            marginHorizontal: 20,
            marginBottom: 8,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
            backgroundColor: '#fff',
            borderRadius: 14,
            borderWidth: 1,
            borderColor: CT.line,
            paddingHorizontal: 12,
          }}
        >
          <Ionicons name="search" size={17} color={CT.muted} />
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder={tr('myCircleScreens.searchFriends')}
            accessibilityLabel={tr('myCircleScreens.searchFriends')}
            autoCorrect={false}
            clearButtonMode="while-editing"
            returnKeyType="search"
            style={{ flex: 1, paddingVertical: 11, fontSize: 16, color: CT.ink }}
          />
        </View>
        <ScrollView
          automaticallyAdjustKeyboardInsets
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40, gap: 10 }}
        >
          <Text style={cs.rowSub}>
            {term
              ? shown.length === 1
                ? tr('myCircleScreens.matchCountSingular', { count: shown.length })
                : tr('myCircleScreens.matchCountPlural', { count: shown.length })
              : people.length === 1
                ? tr('myCircleScreens.friendCountSingular', { count: people.length })
                : tr('myCircleScreens.friendCountPlural', { count: people.length })}
          </Text>
          {sections.map((sec) => (
            <View key={sec.letter} style={{ gap: 6 }}>
              <Text style={{ fontSize: 13, fontWeight: '900', color: CT.muted, marginLeft: 4 }}>
                {sec.letter}
              </Text>
              <CCard style={{ paddingVertical: 4 }}>
                {sec.items.map((p, i) => (
                  <CRow
                    key={p.f.id}
                    last={i === sec.items.length - 1}
                    onPress={() => onOpen(p)}
                    title={p.f.name}
                    subtitle={
                      p.mood
                        ? moodLabel(p.mood.mood) + ' · ' + timeAgo(p.mood.sharedAt)
                        : tr('myCircleScreens.noMoodYet')
                    }
                    leading={
                      p.mood ? (
                        <MoodPalThumb mood={p.mood.mood} size={40} />
                      ) : (
                        <Avatar initials={p.f.initials} color={p.f.color} size={40} />
                      )
                    }
                    right={
                      p.f.pinnedAt ? (
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <Ionicons name="pin" size={15} color={CT.primary} />
                          <Ionicons name="chevron-forward" size={18} color={CT.primary} />
                        </View>
                      ) : undefined
                    }
                  />
                ))}
              </CCard>
            </View>
          ))}
          {term && !shown.length ? (
            <Text style={[cs.rowSub, { textAlign: 'center', marginTop: 20 }]}>
              {tr('myCircleScreens.noFriendsMatch', { query: q.trim() })}
            </Text>
          ) : null}
          <SoftButton
            label={tr('myCircleScreens.addFriend')}
            icon="person-add-outline"
            onPress={onAdd}
          />
        </ScrollView>
      </View>
    </Modal>
  );
}

function Home({
  nav,
  tab = 'messages',
  onTab = () => {},
}: {
  nav: Nav;
  tab?: HomeTab;
  onTab?: (t: HomeTab) => void;
}) {
  const shareInvite = useShareInvite(nav);
  const store = useCircle();
  const { isPlus, showPaywall } = usePlus();
  useEffect(() => {
    void store.ensurePush();
  }, []);
  const pending = store.requests.filter(
    (r) => r.status === 'pending' && r.direction === 'incoming'
  ).length;
  const unread = conversationsFor(store).reduce((n, c) => n + c.unread, 0);
  const [signal, setSignal] = useState<string[] | false>(false);
  return (
    <>
      <CircleSignalSheet
        visible={!!signal}
        initial={signal || undefined}
        onClose={() => setSignal(false)}
        onInvite={() => shareInvite()}
      />
      {tab === 'messages' ? (
        <>
          {pending ? (
            <RequestsCard pending={pending} onPress={() => nav.push({ name: 'requests' })} />
          ) : null}
          <IncomingCheckins onOpen={(id) => nav.push({ name: 'checkin', id })} />
          <CircleList
            onAdd={() => shareInvite()}
            onOpen={(id) => nav.push({ name: 'chat', id })}
            onSignal={(ids) => setSignal(ids)}
            onGroup={(id) => nav.push({ name: 'group', id })}
          />
          <CCard style={{ paddingVertical: 4 }}>
            <CRow
              icon="people"
              color="#8A63D2"
              title={tr('myCircleScreens.peopleAndGroups')}
              subtitle={
                (store.friends.length === 1
                  ? tr('myCircleScreens.friendCountSingular', { count: store.friends.length })
                  : tr('myCircleScreens.friendCountPlural', { count: store.friends.length })) +
                ' · ' +
                (store.groups.length === 1
                  ? tr('myCircleScreens.groupCountSingular', { count: store.groups.length })
                  : tr('myCircleScreens.groupCountPlural', { count: store.groups.length }))
              }
              onPress={() => onTab('people')}
            />
            {store.friends.length ? (
              <CRow
                icon="person-add"
                color="#2E9A6B"
                title={tr('myCircleScreens.inviteFriendsRow')}
                subtitle={tr('myCircleScreens.sharePersonalCodeSubtitle')}
                onPress={() => shareInvite()}
              />
            ) : null}
            <CRow
              icon="keypad"
              color="#5B8DEF"
              title={tr('myCircleScreens.enterACode')}
              subtitle={tr('myCircleScreens.addFriendWithCode')}
              onPress={() => nav.push({ name: 'enterCode' })}
              last
            />
          </CCard>
        </>
      ) : (
        <>
          <TouchableOpacity
            onPress={() => onTab('messages')}
            accessibilityRole="button"
            style={{ flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 40 }}
          >
            <Ionicons name="chevron-back" size={20} color={CT.ink} />
            <Text style={{ fontSize: 16, fontWeight: '900', color: CT.ink }}>
              Messages{unread ? ' (' + unread + ')' : ''}
            </Text>
          </TouchableOpacity>
          <CCard style={{ gap: 14 }}>
            <View style={{ flexDirection: 'row', gap: 9 }}>
              <Stat
                icon="people-outline"
                value={store.friends.length}
                label={
                  store.friends.length === 1
                    ? tr('myCircleScreens.friendSingular')
                    : tr('myCircleScreens.friends')
                }
                onPress={() => nav.push({ name: 'friends' })}
              />
              <Stat
                icon="albums-outline"
                value={store.groups.length}
                label={
                  store.groups.length === 1
                    ? tr('myCircleScreens.groupSingular')
                    : tr('myCircleScreens.groups')
                }
                onPress={() => nav.push({ name: 'groups' })}
              />
              <Stat
                icon="mail-outline"
                value={pending}
                label={
                  pending === 1
                    ? tr('myCircleScreens.requestSingular')
                    : tr('myCircleScreens.requestPlural')
                }
                dot={pending > 0}
                onPress={() => nav.push({ name: 'requests' })}
              />
            </View>
            <View style={{ flexDirection: 'row', gap: 9 }}>
              <View style={{ flex: 1 }}>
                <PrimaryButton
                  label={tr('myCircleScreens.inviteFriends')}
                  icon="person-add-outline"
                  onPress={() => shareInvite()}
                />
              </View>
              <View style={{ flex: 1 }}>
                <SoftButton
                  label={tr('myCircleScreens.enterCodeBtn')}
                  icon="keypad-outline"
                  onPress={() => nav.push({ name: 'enterCode' })}
                />
              </View>
            </View>
          </CCard>
          {pending ? (
            <RequestsCard pending={pending} onPress={() => nav.push({ name: 'requests' })} />
          ) : null}
          {!store.friends.length ? (
            <EmptyState
              mood="Joyful"
              title={tr('myCircleScreens.circleEmptyTitle')}
              detail={tr('myCircleScreens.circleEmptyDesc')}
              action={tr('myCircleScreens.inviteFriends')}
              onAction={() => shareInvite()}
            />
          ) : (
            <>
              <YourPeople nav={nav} />
            </>
          )}
          <CCard style={{ gap: 8 }}>
            <Text style={[cs.rowTitle, { fontSize: 19 }]} accessibilityRole="header">
              {tr('myCircleScreens.groups')}
            </Text>
            {store.groups.length ? (
              <View>
                {store.groups.map((g, i) => (
                  <CRow
                    key={g.id}
                    last={i === store.groups.length - 1}
                    icon={g.icon}
                    tint={g.color + '22'}
                    color={g.color}
                    title={g.name}
                    subtitle={
                      g.memberIds.length === 1
                        ? tr('myCircleScreens.memberSingular', { count: g.memberIds.length })
                        : tr('myCircleScreens.memberPlural', { count: g.memberIds.length })
                    }
                    onPress={() => nav.push({ name: 'group', id: g.id })}
                  />
                ))}
              </View>
            ) : (
              <Text style={cs.rowSub}>{tr('myCircleScreens.groupsIntro')}</Text>
            )}
            <SoftButton
              label={tr('myCircleScreens.createGroupBtn')}
              icon="add"
              onPress={() => (!isPlus ? showPaywall('circles') : nav.push({ name: 'group' }))}
            />
          </CCard>
          <CCard style={{ paddingVertical: 4 }}>
            <CRow
              icon="settings-outline"
              title={tr('myCircleScreens.titleCircleSettings')}
              subtitle={tr('myCircleScreens.circleSettingsSubtitle')}
              onPress={() => nav.push({ name: 'circleSettings' })}
              last
            />
          </CCard>
        </>
      )}
      {store.live ? null : <PrototypeControls nav={nav} />}
    </>
  );
}

function CircleSettings({ nav }: { nav: Nav }) {
  const store = useCircle();
  return (
    <CCard style={{ paddingVertical: 4 }}>
      <CRow
        icon="people-outline"
        title={tr('myCircleScreens.friends')}
        subtitle={
          store.friends.length === 1
            ? tr('myCircleScreens.approvedFriendsSingular', { count: store.friends.length })
            : tr('myCircleScreens.approvedFriendsPlural', { count: store.friends.length })
        }
        onPress={() => nav.push({ name: 'friends' })}
      />
      <CRow
        icon="albums-outline"
        title={tr('myCircleScreens.manageGroups')}
        subtitle={
          store.groups.map((g) => g.name).join(', ') || tr('myCircleScreens.createFirstGroup')
        }
        onPress={() => nav.push({ name: 'groups' })}
      />
      <CRow
        icon="happy-outline"
        title={tr('myCircleScreens.moodSharingSettings')}
        subtitle={tr('myCircleScreens.moodSharingSettingsSubtitle')}
        onPress={() => nav.push({ name: 'permissions' })}
      />
      <CRow
        icon="hand-left-outline"
        title={tr('myCircleScreens.titleMissedCheckin')}
        subtitle={
          store.missed.on
            ? store.missed.paused
              ? tr('myCircleScreens.statusPaused')
              : tr('myCircleScreens.statusOn')
            : tr('common.off')
        }
        onPress={() => nav.push({ name: 'missedAlert' })}
      />
      <CRow
        icon="notifications-outline"
        title={tr('myCircleScreens.notificationSettings')}
        subtitle={tr('myCircleScreens.notificationSettingsSubtitle')}
        onPress={() => nav.push({ name: 'notifications' })}
      />
      <CRow
        icon="apps-outline"
        title={tr('myCircleScreens.homeScreenWidgets')}
        subtitle={tr('myCircleScreens.homeScreenWidgetsSubtitle')}
        onPress={() => nav.push({ name: 'widgets' })}
        last
      />
    </CCard>
  );
}

function PrototypeControls({ nav }: { nav: Nav }) {
  const store = useCircle();
  return (
    <CCard style={{ gap: 6, backgroundColor: '#FBFAFE' }}>
      <SampleDataNote />
      <Text style={[cs.muted, { textAlign: 'center', marginBottom: 4 }]}>
        {tr('myCircleScreens.devToolsNote')}
      </Text>
      <ToggleRow
        title={tr('myCircleScreens.simulateOffline')}
        value={store.offline}
        onChange={store.setOffline}
      />
      <CRow
        icon="gift-outline"
        title={tr('myCircleScreens.simulateSignal')}
        subtitle={tr('myCircleScreens.simulateJamieHug')}
        onPress={() => {
          const id = store.friends[0]?.id || 'jamie';
          store.simulateIncomingSignal(id, 'hug');
          nav.push({ name: 'chat', id });
        }}
      />
      <CRow
        icon="eye-off-outline"
        title={tr('myCircleScreens.simulateRevokedLink')}
        onPress={() => nav.push({ name: 'revoked' })}
      />
      <CRow
        icon="trash-outline"
        title={tr('myCircleScreens.simulateEmptyStates')}
        onPress={store.showEmpty}
      />
      <CRow
        icon="refresh-outline"
        title={tr('myCircleScreens.resetSampleData')}
        onPress={store.reset}
        last
      />
    </CCard>
  );
}

function RequestsCard({ pending, onPress }: { pending: number; onPress: () => void }) {
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={
        pending === 1
          ? tr('myCircleScreens.requestsCardA11ySingular', { count: pending })
          : tr('myCircleScreens.requestsCardA11yPlural', { count: pending })
      }
      onPress={onPress}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        backgroundColor: MOOD_TINTS.Joyful.tint,
        borderRadius: 20,
        padding: 12,
      }}
    >
      <MoodPalThumb mood="Joyful" size={52} />
      <View style={{ flex: 1 }}>
        <Text style={[cs.rowTitle, { fontSize: 17 }]}>
          {pending === 1
            ? tr('myCircleScreens.friendRequestTitleSingular', { count: pending })
            : tr('myCircleScreens.friendRequestTitlePlural', { count: pending })}
        </Text>
        <Text style={cs.rowSub}>
          {pending === 1
            ? tr('myCircleScreens.someoneWantsToJoin')
            : tr('myCircleScreens.peopleWantToJoin')}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={20} color={MOOD_TINTS.Joyful.color} />
    </TouchableOpacity>
  );
}

function expiryLabel(iso: string) {
  const hours = Math.max(0, Math.round((new Date(iso).getTime() - Date.now()) / 36e5));
  return hours >= 36
    ? tr('myCircleScreens.timeDays', { count: Math.round(hours / 24) })
    : hours >= 1
      ? hours === 1
        ? tr('myCircleScreens.timeHourSingular', { count: hours })
        : tr('myCircleScreens.timeHoursPlural', { count: hours })
      : tr('myCircleScreens.timeLessThanHour');
}

function GroupInviteCard({ group }: { group: CircleGroup }) {
  const store = useCircle();
  const [inv, setInv] = useState<{ code: string; expiresAt: string } | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    let live = true;
    void store.groupInvite(group.id).then((v) => {
      if (live) setInv(v);
    });
    return () => {
      live = false;
    };
  }, [group.id]);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);
  const name = group.name.trim() || tr('myCircleScreens.thisGroupDefault');
  return (
    <>
      <CHeading
        title={tr('myCircleScreens.inviteToGroupName', { name })}
        detail={tr('myCircleScreens.approvedFriendsJoinName', { name })}
      />
      <CCard style={{ alignItems: 'center', gap: 8, paddingVertical: 18 }}>
        {inv ? (
          <>
            <Text
              accessibilityLabel={tr('myCircleScreens.inviteCodeA11y', {
                code: inv.code.split('').join(' '),
              })}
              style={{ fontSize: 28, fontWeight: '900', letterSpacing: 3, color: CT.ink }}
            >
              {inv.code}
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Ionicons name="time-outline" size={14} color={CT.muted} />
              <Text style={cs.muted}>Expires in {expiryLabel(inv.expiresAt)}</Text>
            </View>
          </>
        ) : (
          <ActivityIndicator />
        )}
      </CCard>
      {inv ? (
        <View style={{ flexDirection: 'row', gap: 9 }}>
          <View style={{ flex: 1 }}>
            <SoftButton
              label={copied ? tr('myCircleScreens.copied') : tr('myCircleScreens.copyCode')}
              icon={copied ? 'checkmark-circle-outline' : 'copy-outline'}
              onPress={() => void Clipboard.setStringAsync(inv.code).then(() => setCopied(true))}
            />
          </View>
          <View style={{ flex: 1 }}>
            <PrimaryButton
              label={tr('myCircleScreens.shareInvite')}
              icon="share-outline"
              onPress={() =>
                void Share.share({
                  message: tr('myCircleScreens.shareGroupInviteMessage', { name, code: inv.code }),
                })
              }
            />
          </View>
        </View>
      ) : null}
    </>
  );
}

function Invite({ groupId, nav }: { groupId?: string; nav: Nav }) {
  const { invite, regenerateCode, requests, groups } = useCircle();
  const picked = groupId ? groups.find((g) => g.id === groupId) : undefined;
  const def = groups.find((g) => g.isDefault)?.name;
  const incoming = requests.filter((r) => r.status === 'pending' && r.direction === 'incoming');
  const [copied, setCopied] = useState(false),
    [options, setOptions] = useState(true);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);
  const copy = async () => {
    await Clipboard.setStringAsync(invite.code);
    setCopied(true);
  };
  const left = expiryLabel(invite.expiresAt);
  const waitingFor = incoming.length ? (
    <>
      <CHeading
        title={tr('myCircleScreens.waitingForYouHeader')}
        detail={tr('myCircleScreens.approveToAddDesc')}
      />
      <CCard style={{ paddingVertical: 4 }}>
        {incoming.map((r, i) => (
          <RequestRow key={r.id} r={r} tab="incoming" last={i === incoming.length - 1} nav={nav} />
        ))}
      </CCard>
    </>
  ) : null;
  if (picked && !picked.isDefault)
    return (
      <>
        {waitingFor}
        <GroupInviteCard group={picked} />
        <HowItWorks group={picked.name} />
      </>
    );
  if (!invite.code)
    return (
      <EmptyState
        mood="Calm"
        title={tr('myCircleScreens.gettingCodeTitle')}
        detail={tr('myCircleScreens.gettingCodeDesc')}
      />
    );
  const share = () => void Share.share({ message: inviteMessage(invite.code) });
  return (
    <>
      {waitingFor}
      <CCard style={{ alignItems: 'center', gap: 10, paddingVertical: 24 }}>
        <MoodPalThumb mood="Joyful" size={84} />
        <Text style={[cs.muted, { fontSize: 13 }]}>
          {tr('myCircleScreens.personalInviteCodeLabel')}
        </Text>
        <Text
          accessibilityLabel={tr('myCircleScreens.inviteCodeA11y', {
            code: invite.code.split('').join(' '),
          })}
          style={{ fontSize: 34, fontWeight: '900', letterSpacing: 3, color: CT.ink }}
        >
          {invite.code}
        </Text>
        {def ? (
          <Text style={[cs.muted, { textAlign: 'center' }]}>
            {tr('myCircleScreens.approvedFriendsJoinQuoted', { name: def })}
          </Text>
        ) : null}
      </CCard>
      <View style={{ flexDirection: 'row', gap: 9 }}>
        <View style={{ flex: 1 }}>
          <SoftButton
            label={copied ? tr('myCircleScreens.copied') : tr('myCircleScreens.copyCode')}
            icon={copied ? 'checkmark-circle-outline' : 'copy-outline'}
            onPress={() => void copy()}
          />
        </View>
        <View style={{ flex: 1 }}>
          <PrimaryButton
            label={tr('myCircleScreens.shareInvite')}
            icon="share-outline"
            onPress={share}
          />
        </View>
      </View>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityState={{ expanded: options }}
        onPress={() => setOptions((o) => !o)}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 6,
          minHeight: 44,
        }}
      >
        <Text style={{ color: CT.primary, fontWeight: '800' }}>
          {tr('myCircleScreens.inviteOptions')}
        </Text>
        <Ionicons name={options ? 'chevron-up' : 'chevron-down'} size={16} color={CT.primary} />
      </TouchableOpacity>
      {options ? (
        <>
          <View
            style={{ flexDirection: 'row', alignItems: 'center', gap: 6, justifyContent: 'center' }}
          >
            <Ionicons name="time-outline" size={14} color={CT.muted} />
            <Text style={cs.muted}>Your code works for {left}</Text>
          </View>
          {groups.some((g) => !g.isDefault) ? (
            <>
              <CHeading
                title={tr('myCircleScreens.inviteToGroupHeading')}
                detail={tr('myCircleScreens.inviteToGroupSubtitle')}
              />
              <CCard style={{ paddingVertical: 4 }}>
                {groups
                  .filter((g) => !g.isDefault)
                  .map((g, i, all) => (
                    <CRow
                      key={g.id}
                      icon={g.icon}
                      tint={g.color + '22'}
                      color={g.color}
                      title={g.name}
                      subtitle={
                        g.memberIds.length === 1
                          ? tr('myCircleScreens.memberSingular', { count: g.memberIds.length })
                          : tr('myCircleScreens.memberPlural', { count: g.memberIds.length })
                      }
                      last={i === all.length - 1}
                      onPress={() => nav.push({ name: 'invite', groupId: g.id })}
                    />
                  ))}
              </CCard>
            </>
          ) : null}
          <SoftButton
            label={tr('myCircleScreens.regenerateCodeBtn')}
            icon="refresh-outline"
            onPress={() =>
              Alert.alert(
                tr('myCircleScreens.regenerateCodeAlertTitle'),
                tr('myCircleScreens.regenerateCodeAlertDesc'),
                [
                  { text: tr('common.cancel'), style: 'cancel' },
                  {
                    text: tr('myCircleScreens.regenerateAction'),
                    style: 'destructive',
                    onPress: regenerateCode,
                  },
                ]
              )
            }
          />
          <HowItWorks group={def} />
        </>
      ) : null}
    </>
  );
}

const inviteMessage = (code: string) => tr('myCircleScreens.sharePersonalInviteMessage', { code });
// Invite buttons share the personal code straight away; the Invite screen is the fallback while the code loads.
function useShareInvite(nav: Nav) {
  const { invite } = useCircle(),
    onInvite = useContext(InviteCtx);
  return () => {
    if (onInvite) onInvite();
    else if (invite.code) void Share.share({ message: inviteMessage(invite.code) });
    else nav.push({ name: 'invite' });
  };
}

function HowItWorks({ group }: { group?: string }) {
  return (
    <>
      <CCard style={{ gap: 8 }}>
        <CHeading title={tr('myCircleScreens.howItWorks')} />
        {[
          tr('myCircleScreens.howItWorksStep1'),
          tr('myCircleScreens.howItWorksStep2'),
          group
            ? tr('myCircleScreens.howItWorksStep3WithGroup', { group })
            : tr('myCircleScreens.howItWorksStep3NoGroup'),
          tr('myCircleScreens.howItWorksStep4'),
        ].map((t, i) => (
          <View key={i} style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
            <View
              style={{
                width: 22,
                height: 22,
                borderRadius: 11,
                backgroundColor: CT.primarySoft,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={{ color: CT.primary, fontWeight: '900', fontSize: 12 }}>{i + 1}</Text>
            </View>
            <Text style={{ flex: 1, color: CT.ink, fontSize: 13, lineHeight: 19 }}>{t}</Text>
          </View>
        ))}
      </CCard>
    </>
  );
}

function EnterCode({ nav }: { nav: Nav }) {
  const store = useCircle();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<null | CodePreview['state'] | 'sent'>(null);
  const [found, setFound] = useState<CodePreview | null>(null);
  const check = async () => {
    setBusy(true);
    try {
      const r = await store.previewCode(code, store.invite.code);
      setFound(r);
      setResult(r.state);
    } catch (e: any) {
      Alert.alert(
        tr('myCircleScreens.checkCodeErrorTitle'),
        e?.message || tr('common.pleaseTryAgain')
      );
    } finally {
      setBusy(false);
    }
  };
  const send = async () => {
    setBusy(true);
    try {
      const r = await store.redeemCode(code);
      setResult(
        r === 'sent'
          ? 'sent'
          : r === 'pending'
            ? 'pending'
            : r === 'already_friends'
              ? 'already_friends'
              : 'invalid'
      );
    } catch (e: any) {
      Alert.alert(
        tr('myCircleScreens.sendRequestErrorTitle'),
        e?.message || tr('common.pleaseTryAgain')
      );
    } finally {
      setBusy(false);
    }
  };
  const known = useRef<string[] | null>(null);
  const waiting = result === 'sent' || result === 'pending';
  useEffect(() => {
    if (!waiting) {
      known.current = null;
      return;
    }
    if (!known.current) {
      known.current = store.friends.map((f) => f.id);
      return;
    }
    if (store.friends.some((f) => !known.current!.includes(f.id))) nav.popTo('home');
  }, [waiting, store.friends]);
  const format = (t: string) => {
    const up = t.toUpperCase().replace(/[^A-Z0-9-]/g, '');
    if ('MP-'.startsWith(up)) return up;
    const raw = up.replace(/-/g, '').replace(/^MP/, '').slice(0, 5);
    return raw ? 'MP-' + raw : '';
  };
  const name = found?.name || tr('myCircleScreens.yourFriendDefault');
  return (
    <>
      <CCard style={{ gap: 12 }}>
        <Text style={cs.muted}>{tr('myCircleScreens.enterCodeHint')}</Text>
        <TextInput
          value={code}
          onChangeText={(t) => {
            setCode(format(t));
            setResult(null);
            setFound(null);
          }}
          placeholder="MP-XXXXX"
          autoCapitalize="characters"
          autoCorrect={false}
          accessibilityLabel={tr('myCircleScreens.inviteCodeInputA11y')}
          style={{
            borderWidth: 1.5,
            borderColor: CT.border,
            borderRadius: 16,
            paddingHorizontal: 16,
            paddingVertical: 14,
            fontSize: 24,
            fontWeight: '900',
            letterSpacing: 3,
            color: CT.ink,
            textAlign: 'center',
          }}
        />
        <PrimaryButton
          label={busy ? tr('myCircleScreens.checkingStatus') : tr('common.continue')}
          onPress={() => void check()}
          disabled={code.length < 8 || store.offline || busy}
        />
        {store.offline ? (
          <Text style={[cs.muted, { textAlign: 'center' }]}>
            {tr('myCircleScreens.connectInternetToCheckCode')}
          </Text>
        ) : null}
        {store.live ? null : (
          <Text style={[cs.muted, { textAlign: 'center' }]}>
            {tr('myCircleScreens.devDemoCodesTip')}
          </Text>
        )}
      </CCard>
      {result === 'invalid' ? (
        <StateCard
          icon="alert-circle-outline"
          color="#D9704B"
          title={tr('myCircleScreens.codeInvalidTitle')}
          detail={tr('myCircleScreens.codeInvalidDesc')}
        />
      ) : null}
      {result === 'rate_limited' ? (
        <StateCard
          icon="timer-outline"
          color="#C99A12"
          title={tr('myCircleScreens.rateLimitedTitle')}
          detail={tr('myCircleScreens.rateLimitedDesc')}
        />
      ) : null}
      {result === 'own' ? (
        <StateCard
          icon="person-outline"
          color={CT.muted}
          title={tr('myCircleScreens.ownCodeTitle')}
          detail={tr('myCircleScreens.ownCodeDesc')}
        />
      ) : null}
      {result === 'expired' ? (
        <StateCard
          icon="time-outline"
          color="#C99A12"
          title={tr('myCircleScreens.inviteExpiredTitle')}
          detail={tr('myCircleScreens.inviteExpiredDesc')}
        />
      ) : null}
      {result === 'revoked' ? (
        <StateCard
          icon="close-circle-outline"
          color={CT.danger}
          title={tr('myCircleScreens.inviteRevokedTitle')}
          detail={tr('myCircleScreens.inviteRevokedDesc')}
        />
      ) : null}
      {result === 'already_friends' ? (
        <StateCard
          icon="people-outline"
          color={CT.primary}
          title={tr('myCircleScreens.alreadyFriendsWith', { name })}
          detail={tr('myCircleScreens.alreadyFriendsDesc')}
        />
      ) : null}
      {result === 'pending' ? (
        <StateCard
          icon="timer-outline"
          color={CT.primary}
          title={tr('myCircleScreens.requestPendingTitle')}
          detail={tr('myCircleScreens.waitingForApproval', { name })}
        />
      ) : null}
      {(result === 'valid' || result === 'sent') && found ? (
        <CCard style={{ alignItems: 'center', gap: 8, paddingVertical: 20 }}>
          <Avatar initials={found.initials || '?'} color={found.color || '#7BC6A4'} size={64} />
          <Text style={{ fontSize: 20, fontWeight: '900', color: CT.ink }}>{name}</Text>
          <Text style={cs.muted}>{tr('myCircleScreens.invitedYouToCircle')}</Text>
          <Text style={[cs.muted, { textAlign: 'center', lineHeight: 18 }]}>
            {tr('myCircleScreens.connectedAfterApproval', { name })}
          </Text>
          <View style={{ alignSelf: 'stretch', marginTop: 6 }}>
            {result === 'sent' ? (
              <SoftButton
                label={tr('myCircleScreens.requestSentWaiting')}
                icon="checkmark-circle-outline"
                onPress={() => nav.push({ name: 'requests' })}
              />
            ) : (
              <PrimaryButton
                label={
                  busy
                    ? tr('myCircleScreens.sendingStatus')
                    : tr('myCircleScreens.sendFriendRequestBtn')
                }
                icon="paper-plane-outline"
                disabled={busy}
                onPress={() => void send()}
              />
            )}
          </View>
        </CCard>
      ) : null}
    </>
  );
}
function StateCard({
  icon,
  color,
  title,
  detail,
}: {
  icon: any;
  color: string;
  title: string;
  detail: string;
}) {
  return (
    <CCard style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
      <Ionicons name={icon} size={24} color={color} />
      <View style={{ flex: 1, gap: 3 }}>
        <Text style={cs.rowTitle}>{title}</Text>
        <Text style={cs.rowSub}>{detail}</Text>
      </View>
    </CCard>
  );
}

function RequestRow({
  r,
  tab,
  last,
  nav,
  groupId,
  groupName,
}: {
  r: FriendRequest;
  tab: 'incoming' | 'outgoing';
  last: boolean;
  nav: Nav;
  groupId?: string;
  groupName?: string;
}) {
  const store = useCircle();
  return (
    <View style={[cs.row, last && { borderBottomWidth: 0 }, { flexWrap: 'wrap' }]}>
      <Avatar initials={r.initials} color={r.color} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={cs.rowTitle}>{r.name}</Text>
        <Text style={cs.rowSub}>
          {r.status === 'declined'
            ? tr('myCircleScreens.notAcceptedStatus')
            : (tab === 'incoming'
                ? r.groupName
                  ? tr('myCircleScreens.joinsGroupPrefix', { groupName: r.groupName })
                  : tr('myCircleScreens.wantsToJoinPrefix')
                : tr('myCircleScreens.sentPrefix')) + timeAgo(r.sentAt)}
        </Text>
      </View>
      {tab === 'incoming' ? (
        <View style={{ flexDirection: 'row', gap: 7 }}>
          <TouchableOpacity
            accessibilityRole="button"
            onPress={() =>
              Alert.alert(
                tr('myCircleScreens.declineAlertTitle', { name: r.name }),
                tr('myCircleScreens.declineAlertDesc'),
                [
                  { text: tr('common.cancel'), style: 'cancel' },
                  {
                    text: tr('myCircleScreens.declineAction'),
                    style: 'destructive',
                    onPress: () => store.declineRequest(r.id),
                  },
                ]
              )
            }
            style={[cs.soft, { backgroundColor: '#F3F5F4', paddingVertical: 9 }]}
          >
            <Text style={{ fontWeight: '800', color: CT.muted, fontSize: 13 }}>
              {tr('myCircleScreens.declineAction')}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="button"
            onPress={() =>
              !groupId && r.groupId
                ? store.acceptRequest(r.id, [r.groupId])
                : nav.push({ name: 'assignGroups', requestId: r.id, groupId, groupName })
            }
            style={[cs.soft, { backgroundColor: CT.primary, paddingVertical: 9 }]}
          >
            <Text style={{ fontWeight: '800', color: '#fff', fontSize: 13 }}>
              {tr('myCircleScreens.acceptAction')}
            </Text>
          </TouchableOpacity>
        </View>
      ) : r.status === 'declined' ? (
        <Ionicons name="close-circle" size={22} color="#C9D2CE" />
      ) : (
        <TouchableOpacity onPress={() => store.cancelRequest(r.id)}>
          <Text style={{ color: CT.danger, fontWeight: '800', fontSize: 12 }}>
            {tr('common.cancel')}
          </Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

function Requests({ groupId, groupName, nav }: { groupId?: string; groupName?: string; nav: Nav }) {
  const store = useCircle();
  const [tab, setTab] = useState<'incoming' | 'outgoing'>('incoming');
  const list = store.requests.filter((r) => r.direction === tab);
  return (
    <>
      <Segmented
        value={tab}
        options={[
          ['incoming', tr('myCircleScreens.tabReceived')],
          ['outgoing', tr('myCircleScreens.tabSent')],
        ]}
        onChange={(v) => setTab(v as any)}
      />
      {!list.length ? (
        <EmptyState
          mood="Calm"
          title={
            tab === 'incoming'
              ? tr('myCircleScreens.noRequestsRightNowTitle')
              : tr('myCircleScreens.noSentRequestsTitle')
          }
          detail={
            tab === 'incoming'
              ? tr('myCircleScreens.incomingRequestsEmptyDesc')
              : tr('myCircleScreens.outgoingRequestsEmptyDesc')
          }
        />
      ) : (
        <CCard style={{ paddingVertical: 4 }}>
          {list.map((r, i) => (
            <RequestRow
              key={r.id}
              r={r}
              tab={tab}
              last={i === list.length - 1}
              nav={nav}
              groupId={groupId}
              groupName={groupName}
            />
          ))}
        </CCard>
      )}
    </>
  );
}
export function Segmented({
  value,
  options,
  onChange,
}: {
  value: string;
  options: [string, string][];
  onChange: (v: string) => void;
}) {
  return (
    <View
      style={{
        flexDirection: 'row',
        backgroundColor: '#E7EFEA',
        borderRadius: 17,
        padding: 5,
        gap: 6,
      }}
    >
      {options.map(([k, l]) => (
        <TouchableOpacity
          key={k}
          onPress={() => onChange(k)}
          accessibilityRole="tab"
          accessibilityState={{ selected: value === k }}
          style={{
            flex: 1,
            paddingVertical: 10,
            borderRadius: 12,
            alignItems: 'center',
            backgroundColor: value === k ? '#fff' : 'transparent',
          }}
        >
          <Text
            style={{ fontSize: 13, fontWeight: '800', color: value === k ? CT.primary : CT.muted }}
          >
            {l}
          </Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

function GroupPicker({
  selected,
  onToggle,
}: {
  selected: string[];
  onToggle: (id: string) => void;
}) {
  const { groups } = useCircle();
  if (!groups.length)
    return <Text style={cs.muted}>{tr('myCircleScreens.noGroupsCreatedYet')}</Text>;
  return (
    <View style={{ gap: 8 }}>
      {groups.map((g) => {
        const on = selected.includes(g.id);
        return (
          <TouchableOpacity
            key={g.id}
            onPress={() => onToggle(g.id)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on }}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              padding: 12,
              borderRadius: 16,
              borderWidth: 1.5,
              borderColor: on ? g.color : CT.border,
              backgroundColor: on ? g.color + '14' : '#fff',
            }}
          >
            <View style={[cs.rowIcon, { backgroundColor: g.color + '22' }]}>
              <Ionicons name={g.icon as any} size={19} color={g.color} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={cs.rowTitle}>{g.name}</Text>
              <Text style={cs.rowSub}>
                {(g.memberIds.length === 1
                  ? tr('myCircleScreens.memberSingular', { count: g.memberIds.length })
                  : tr('myCircleScreens.memberPlural', { count: g.memberIds.length })) +
                  ' · ' +
                  tr('myCircleScreens.seesMoods', {
                    moods:
                      g.moods.length === 6
                        ? tr('myCircleScreens.allMoodsLower')
                        : g.moods.join(', ') || tr('myCircleScreens.noMoodsLower'),
                  })}
              </Text>
            </View>
            <Ionicons
              name={on ? 'checkmark-circle' : 'ellipse-outline'}
              size={24}
              color={on ? g.color : '#C9D2CE'}
            />
          </TouchableOpacity>
        );
      })}
    </View>
  );
}
const toggle = (arr: string[], id: string) =>
  arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id];

function AssignGroups({
  id,
  groupId,
  groupName,
  nav,
}: {
  id: string;
  groupId?: string;
  groupName?: string;
  nav: Nav;
}) {
  const store = useCircle();
  const r = store.requests.find((x) => x.id === id);
  const [sel, setSel] = useState<string[]>(() =>
    groupId && store.groups.some((g) => g.id === groupId)
      ? [groupId]
      : r?.groupId
        ? [r.groupId]
        : []
  );
  const draftOnly = !!groupId && !store.groups.some((g) => g.id === groupId);
  if (!r)
    return (
      <EmptyState
        title={tr('myCircleScreens.requestHandledTitle')}
        detail={tr('myCircleScreens.requestHandledDesc')}
      />
    );
  return (
    <>
      <CCard style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Avatar initials={r.initials} color={r.color} size={52} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 18, fontWeight: '900', color: CT.ink }}>{r.name}</Text>
          <Text style={cs.muted}>
            Choose which groups {r.name} belongs to. Only you can see your groups.
          </Text>
        </View>
      </CCard>
      {draftOnly && !store.groups.length ? null : (
        <GroupPicker selected={sel} onToggle={(g) => setSel((s) => toggle(s, g))} />
      )}
      <Text style={[cs.muted, { textAlign: 'center' }]}>
        {draftOnly
          ? tr('myCircleScreens.draftAddPendingDesc', {
              name: r.name,
              group: groupName ? '“' + groupName + '”' : tr('myCircleScreens.yourNewGroup'),
            })
          : sel.length
            ? ''
            : tr('myCircleScreens.chooseAtLeastOneGroupForUser', { name: r.name })}
      </Text>
      <PrimaryButton
        label={tr('myCircleScreens.acceptUserBtn', { name: r.name })}
        icon="checkmark"
        disabled={!draftOnly && !sel.length}
        onPress={() => {
          store.acceptRequest(id, sel);
          if (groupId) nav.popTo('group');
          else nav.replace({ name: 'friends' });
        }}
      />
    </>
  );
}

function Friends({ nav }: { nav: Nav }) {
  const store = useCircle();
  if (!store.friends.length)
    return (
      <EmptyState
        mood="Joyful"
        title={tr('myCircleScreens.noFriendsYetTitle')}
        detail={tr('myCircleScreens.noFriendsYetDesc')}
        action={tr('myCircleScreens.inviteFriends')}
        onAction={() => nav.push({ name: 'invite' })}
      />
    );
  return (
    <CCard style={{ paddingVertical: 4 }}>
      {store.friends.map((f, i) => {
        const gs = store.groups.filter((g) => g.memberIds.includes(f.id));
        return (
          <CRow
            key={f.id}
            last={i === store.friends.length - 1}
            leading={<Avatar initials={f.initials} color={f.color} />}
            title={f.name}
            subtitle={
              (gs.map((g) => g.name).join(', ') || tr('myCircleScreens.noGroupsLabel')) +
              (f.muted ? tr('myCircleScreens.signalsMutedSuffix') : '') +
              (f.hideMyMoods ? tr('myCircleScreens.moodsHiddenSuffix') : '')
            }
            onPress={() => nav.push({ name: 'friend', id: f.id })}
          />
        );
      })}
    </CCard>
  );
}

function FriendDetail({ id, nav }: { id: string; nav: Nav }) {
  const store = useCircle();
  const f = store.friends.find((x) => x.id === id);
  if (!f)
    return (
      <EmptyState
        mood="Sad"
        title={tr('myCircleScreens.noLongerInCircleTitle')}
        detail={tr('myCircleScreens.noLongerInCircleDesc')}
      />
    );
  const groupIds = store.groups.filter((g) => g.memberIds.includes(id)).map((g) => g.id);
  const real = f.realName || f.name;
  function save(v?: string) {
    const nick = v?.trim().slice(0, 40) || undefined,
      name = nick || real;
    store.updateFriend(id, {
      nickname: nick,
      name,
      initials: (name.trim()[0] || '?').toUpperCase(),
    });
  }
  function rename() {
    Alert.prompt(
      tr('myCircleScreens.renameUserTitle', { name: real }),
      tr('myCircleScreens.renamePromptDesc'),
      [
        { text: tr('common.cancel'), style: 'cancel' },
        ...(f!.nickname
          ? [{ text: tr('myCircleScreens.useRealNameBtn', { name: real }), onPress: () => save() }]
          : []),
        { text: tr('myCircleScreens.saveAction'), onPress: (v?: string) => save(v) },
      ],
      'plain-text',
      f!.nickname || ''
    );
  }
  return (
    <>
      <CCard style={{ alignItems: 'center', gap: 6, paddingVertical: 20 }}>
        <Avatar initials={f.initials} color={f.color} size={70} />
        <Text style={{ fontSize: 21, fontWeight: '900', color: CT.ink }}>{f.name}</Text>
        {f.nickname && f.realName && f.realName !== f.nickname ? (
          <Text style={cs.muted}>{f.realName}</Text>
        ) : null}
        <Text style={cs.muted}>In your circle since {f.since}</Text>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={tr('myCircleScreens.renameUserTitle', { name: f.name })}
          onPress={rename}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 5,
            paddingVertical: 6,
            paddingHorizontal: 12,
          }}
        >
          <Ionicons name="pencil" size={14} color={CT.primary} />
          <Text style={{ fontSize: 14, fontWeight: '800', color: CT.primary }}>
            {f.nickname ? tr('myCircleScreens.editNameBtn') : tr('myCircleScreens.renameBtn')}
          </Text>
        </TouchableOpacity>
      </CCard>
      <CHeading
        title={tr('myCircleScreens.groups')}
        detail={tr('myCircleScreens.groupsPrivacyHint')}
      />
      <GroupPicker
        selected={groupIds}
        onToggle={(g) => store.setFriendGroups(id, toggle(groupIds, g))}
      />
      <CCard style={{ paddingVertical: 4 }}>
        <ToggleRow
          title={tr('myCircleScreens.muteSignalsTitle')}
          subtitle={tr('myCircleScreens.muteSignalsSubtitle', { name: f.name })}
          value={f.muted}
          onChange={(v) => store.updateFriend(id, { muted: v })}
        />
        <ToggleRow
          title={tr('myCircleScreens.hideMoodUpdatesTitle')}
          subtitle={tr('myCircleScreens.hideMoodUpdatesSubtitle', { name: f.name })}
          value={f.hideMyMoods}
          onChange={(v) => store.updateFriend(id, { hideMyMoods: v })}
          last
        />
      </CCard>
      <SoftButton
        danger
        label={tr('myCircleScreens.removeUserBtn', { name: f.name })}
        icon="person-remove-outline"
        onPress={() =>
          Alert.alert(
            tr('myCircleScreens.removeUserAlertTitle', { name: f.name }),
            tr('myCircleScreens.removeFriendAlertDesc'),
            [
              { text: tr('common.cancel'), style: 'cancel' },
              {
                text: tr('myCircleScreens.removeAction'),
                style: 'destructive',
                onPress: () => {
                  store.removeFriend(id);
                  nav.back();
                },
              },
            ]
          )
        }
      />
      <SoftButton
        danger
        label={tr('myCircleScreens.blockUserBtn', { name: f.name })}
        icon="ban-outline"
        onPress={() =>
          Alert.alert(
            tr('myCircleScreens.blockUserAlertTitle', { name: f.name }),
            tr('myCircleScreens.blockFriendAlertDesc'),
            [
              { text: tr('common.cancel'), style: 'cancel' },
              {
                text: tr('myCircleScreens.blockAction'),
                style: 'destructive',
                onPress: () => {
                  store.removeFriend(id, true);
                  nav.back();
                },
              },
            ]
          )
        }
      />
    </>
  );
}

function Groups({ nav }: { nav: Nav }) {
  const store = useCircle();
  const { isPlus, showPaywall } = usePlus();
  return (
    <>
      {!store.groups.length ? (
        <EmptyState
          mood="Calm"
          title={tr('myCircleScreens.noGroupsYetTitle')}
          detail={tr('myCircleScreens.noGroupsYetDesc')}
        />
      ) : (
        <CCard style={{ paddingVertical: 4 }}>
          {store.groups.map((g, i) => (
            <CRow
              key={g.id}
              last={i === store.groups.length - 1}
              icon={g.icon}
              tint={g.color + '22'}
              color={g.color}
              title={g.name}
              subtitle={
                (g.memberIds.length === 1
                  ? tr('myCircleScreens.memberSingular', { count: g.memberIds.length })
                  : tr('myCircleScreens.memberPlural', { count: g.memberIds.length })) +
                ' · ' +
                (g.moods.length === 6
                  ? tr('myCircleScreens.allMoodsUpper')
                  : tr('myCircleScreens.moodsOfSixCount', { count: g.moods.length }))
              }
              onPress={() => nav.push({ name: 'group', id: g.id })}
            />
          ))}
        </CCard>
      )}
      <PrimaryButton
        label={tr('myCircleScreens.createGroup')}
        icon="add"
        onPress={() => (!isPlus ? showPaywall('circles') : nav.push({ name: 'group' }))}
      />
      <Text style={[cs.muted, { textAlign: 'center' }]}>
        {tr('myCircleScreens.groupsFooterNote')}
      </Text>
    </>
  );
}

function GroupEdit({ id, draft, nav }: { id?: string; draft?: GroupDraft; nav: Nav }) {
  const store = useCircle();
  const existing = store.groups.find((g) => g.id === id);
  const [g, setG] = useState<CircleGroup>(
    draft?.group ||
      existing || {
        id: 'g' + Date.now(),
        name: '',
        icon: 'star',
        color: GROUP_COLORS[4],
        memberIds: [],
        moods: ['Joyful', 'Calm'],
      }
  );
  const [known, setKnown] = useState<string[]>(draft?.knownFriendIds || []);
  const set = (p: Partial<CircleGroup>) => setG((x) => ({ ...x, ...p }));
  const pending = store.requests.filter(
    (r) => r.status === 'pending' && r.direction === 'incoming'
  ).length;
  // Friends approved while inviting from this screen join the draft; for a saved group only if they were added to it when approved.
  useEffect(() => {
    if (!draft) return;
    const fresh = store.friends.map((f) => f.id).filter((f) => !known.includes(f));
    if (!fresh.length) return;
    setKnown((k) => [...k, ...fresh]);
    const saved = store.groups.find((x) => x.id === g.id);
    const add = saved ? fresh.filter((f) => saved.memberIds.includes(f)) : fresh;
    if (add.length)
      setG((x) => ({
        ...x,
        memberIds: [...x.memberIds, ...add.filter((f) => !x.memberIds.includes(f))],
      }));
  }, [store.friends, store.groups]);
  const leave = (r: CircleRoute) => {
    nav.replace({
      name: 'group',
      id,
      draft: { group: g, knownFriendIds: store.friends.map((f) => f.id) },
    });
    nav.push(r);
  };
  return (
    <>
      <CCard style={{ gap: 12 }}>
        <Text style={cs.rowTitle}>{tr('myCircleScreens.groupNameHeader')}</Text>
        {existing?.isDefault ? (
          <>
            <View
              accessibilityLabel={tr('myCircleScreens.defaultGroupA11y', { name: g.name })}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 8,
                borderWidth: 1.5,
                borderColor: CT.border,
                borderRadius: 14,
                padding: 12,
              }}
            >
              <Text style={{ flex: 1, fontSize: 16, color: CT.ink }}>{g.name}</Text>
              <Ionicons name="lock-closed" size={16} color={CT.muted} />
            </View>
            <Text style={cs.muted}>{tr('myCircleScreens.defaultGroupNote')}</Text>
          </>
        ) : (
          <>
            <TextInput
              value={g.name}
              onChangeText={(t) => set({ name: t.slice(0, 30) })}
              placeholder={tr('myCircleScreens.groupNamePlaceholder')}
              style={{
                borderWidth: 1.5,
                borderColor: CT.border,
                borderRadius: 14,
                padding: 12,
                fontSize: 16,
                color: CT.ink,
              }}
            />
            <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
              {[
                tr('myCircleScreens.groupPresetCloseFriends'),
                tr('myCircleScreens.groupPresetFamily'),
                tr('myCircleScreens.groupPresetSupportTeam'),
              ].map((n) => (
                <Chip key={n} label={n} selected={g.name === n} onPress={() => set({ name: n })} />
              ))}
            </View>
          </>
        )}
        <Text style={cs.rowTitle}>{tr('myCircleScreens.iconAndColor')}</Text>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          {GROUP_ICONS.map((ic) => (
            <TouchableOpacity
              key={ic}
              onPress={() => set({ icon: ic })}
              style={[cs.rowIcon, { backgroundColor: g.icon === ic ? g.color : g.color + '1A' }]}
            >
              <Ionicons name={ic} size={19} color={g.icon === ic ? '#fff' : g.color} />
            </TouchableOpacity>
          ))}
        </View>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {GROUP_COLORS.map((c) => (
            <TouchableOpacity
              key={c}
              onPress={() => set({ color: c })}
              accessibilityLabel={tr('myCircleScreens.colorA11y', { color: c })}
              style={{
                width: 30,
                height: 30,
                borderRadius: 15,
                backgroundColor: c,
                borderWidth: 3,
                borderColor: g.color === c ? CT.ink : '#fff',
              }}
            />
          ))}
        </View>
      </CCard>
      <CHeading title={tr('myCircleScreens.moodsThisGroupCanSee')} />
      <MoodPermissionRow
        moods={g.moods}
        onToggle={(m) =>
          set({
            moods: g.moods.includes(m)
              ? g.moods.filter((x) => x !== m)
              : CIRCLE_MOODS.filter((x) => x === m || g.moods.includes(x)),
          })
        }
      />
      <CHeading
        title={tr('myCircleScreens.membersWithCountHeading', { count: g.memberIds.length })}
      />
      <CCard style={{ paddingVertical: 4 }}>
        {store.friends.length ? (
          store.friends.map((f) => {
            const on = g.memberIds.includes(f.id);
            return (
              <CRow
                key={f.id}
                leading={<Avatar initials={f.initials} color={f.color} size={34} />}
                title={f.name}
                onPress={() => set({ memberIds: toggle(g.memberIds, f.id) })}
                right={
                  <Ionicons
                    name={on ? 'checkmark-circle' : 'ellipse-outline'}
                    size={24}
                    color={on ? g.color : '#C9D2CE'}
                  />
                }
              />
            );
          })
        ) : (
          <Text style={[cs.muted, { paddingHorizontal: 12, paddingTop: 12, paddingBottom: 4 }]}>
            {pending
              ? tr('myCircleScreens.approveToAddToGroupTip')
              : tr('myCircleScreens.noFriendsInCircleYetTip')}
          </Text>
        )}
        {pending ? (
          <CRow
            icon="mail-unread-outline"
            title={
              pending === 1
                ? tr('myCircleScreens.reviewRequestSingular', { count: pending })
                : tr('myCircleScreens.reviewRequestPlural', { count: pending })
            }
            subtitle={tr('myCircleScreens.approveAndAddToGroupSubtitle')}
            onPress={() => leave({ name: 'requests', groupId: g.id, groupName: g.name.trim() })}
            right={
              <View style={cs.badge}>
                <Text style={{ color: '#fff', fontWeight: '900', fontSize: 11 }}>{pending}</Text>
              </View>
            }
          />
        ) : null}
        <CRow
          icon="person-add-outline"
          title={
            store.friends.length
              ? tr('myCircleScreens.inviteMoreFriends')
              : tr('myCircleScreens.inviteFriends')
          }
          subtitle={tr('myCircleScreens.sharePersonalInviteCodeSubtitle')}
          onPress={() => leave({ name: 'invite' })}
          last
        />
      </CCard>
      {existing ? <GroupInviteCard group={existing} /> : null}
      <PrimaryButton
        label={existing ? tr('myCircleScreens.saveGroup') : tr('myCircleScreens.createGroup')}
        disabled={!g.name.trim()}
        onPress={() => {
          store.saveGroup({ ...g, name: g.name.trim() });
          nav.back();
        }}
      />
      {existing && !existing.isDefault ? (
        <SoftButton
          danger
          label={tr('myCircleScreens.deleteGroup')}
          icon="trash-outline"
          onPress={() =>
            Alert.alert(
              tr('myCircleScreens.deleteGroupAlertTitle', { name: g.name }),
              tr('myCircleScreens.deleteGroupAlertDesc'),
              [
                { text: tr('common.cancel'), style: 'cancel' },
                {
                  text: tr('common.delete'),
                  style: 'destructive',
                  onPress: () => {
                    store.deleteGroup(g.id);
                    nav.back();
                  },
                },
              ]
            )
          }
        />
      ) : null}
    </>
  );
}

function MoodPermissionRow({
  moods,
  onToggle,
}: {
  moods: CircleMood[];
  onToggle: (m: CircleMood) => void;
}) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {CIRCLE_MOODS.map((m) => {
        const on = moods.includes(m);
        const t = MOOD_TINTS[m];
        return (
          <TouchableOpacity
            key={m}
            onPress={() => onToggle(m)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on }}
            accessibilityLabel={m}
            style={{
              width: '31%',
              flexGrow: 1,
              alignItems: 'center',
              paddingVertical: 8,
              borderRadius: 16,
              borderWidth: 1.5,
              borderColor: on ? t.color : CT.border,
              backgroundColor: on ? t.tint : '#fff',
              opacity: on ? 1 : 0.55,
            }}
          >
            <MoodPalThumb mood={m} size={46} />
            <Text style={{ fontSize: 12, fontWeight: '800', color: on ? t.color : CT.muted }}>
              {moodLabel(m)}
            </Text>
            <Ionicons
              name={on ? 'checkmark-circle' : 'ellipse-outline'}
              size={16}
              color={on ? t.color : '#C9D2CE'}
              style={{ position: 'absolute', top: 6, right: 6 }}
            />
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

function Permissions() {
  const store = useCircle();
  if (!store.groups.length)
    return (
      <EmptyState
        title={tr('myCircleScreens.createGroupFirstTitle')}
        detail={tr('myCircleScreens.createGroupFirstDesc')}
      />
    );
  return (
    <>
      <Text style={[cs.muted, { marginTop: -6, lineHeight: 18 }]}>
        {tr('myCircleScreens.moodSharingExplanation')}
      </Text>
      {store.groups.map((g) => (
        <CCard key={g.id} style={{ gap: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={[cs.rowIcon, { backgroundColor: g.color + '22' }]}>
              <Ionicons name={g.icon as any} size={19} color={g.color} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={cs.rowTitle}>{g.name}</Text>
              <Text style={cs.rowSub}>
                {tr('myCircleScreens.moodsOfSixCount', { count: g.moods.length }) +
                  ' · ' +
                  (g.memberIds.length === 1
                    ? tr('myCircleScreens.memberSingular', { count: g.memberIds.length })
                    : tr('myCircleScreens.memberPlural', { count: g.memberIds.length }))}
              </Text>
            </View>
          </View>
          <MoodPermissionRow moods={g.moods} onToggle={(m) => store.toggleGroupMood(g.id, m)} />
        </CCard>
      ))}
    </>
  );
}

function ChooseAudience({ mood, nav }: { mood: CircleMood; nav: Nav }) {
  const store = useCircle();
  const allowed = store.groups.filter((g) => g.moods.includes(mood));
  const blocked = store.groups.filter((g) => !g.moods.includes(mood));
  const [sel, setSel] = useState<string[]>(allowed.map((g) => g.id).slice(0, 1));
  const audience = uniqueAudience(store, sel, mood);
  const eventId = useRef(Crypto.randomUUID()).current;
  const active = store.myMoods.find(
    (m) => m.active && m.mood === mood && Date.now() - new Date(m.sharedAt).getTime() < 6e4
  );
  if (active)
    return (
      <>
        <CCard style={{ alignItems: 'center', gap: 8, paddingVertical: 22 }}>
          <SignalBurst mood={mood} emoji="💚" size={120} />
          <Text style={{ fontSize: 20, fontWeight: '900', color: CT.ink }}>
            {uniqueAudience(store, active.groupIds, mood).length === 1
              ? tr('myCircleScreens.sharedWithFriendsSingular', { count: 1 })
              : tr('myCircleScreens.sharedWithFriendsPlural', {
                  count: uniqueAudience(store, active.groupIds, mood).length,
                })}
          </Text>
          <Text style={[cs.muted, { textAlign: 'center' }]}>
            {tr('myCircleScreens.moodSharedVisibleNotice', { mood })}
          </Text>
        </CCard>
        <PrimaryButton
          label={tr('myCircleScreens.openMessages')}
          icon="chatbubbles-outline"
          onPress={() => nav.replace({ name: 'today' })}
        />
        <SoftButton
          danger
          label={tr('myCircleScreens.stopSharing')}
          icon="eye-off-outline"
          onPress={() => {
            store.stopSharing(active.id);
            nav.back();
          }}
        />
      </>
    );
  return (
    <>
      <CCard
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          backgroundColor: MOOD_TINTS[mood].tint,
        }}
      >
        <MoodPalThumb mood={mood} size={70} animate />
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={cs.muted}>{tr('myCircleScreens.youreSharing')}</Text>
          <Text style={{ fontSize: 22, fontWeight: '900', color: CT.ink }}>{moodLabel(mood)}</Text>
          <Text style={cs.rowSub}>{tr('myCircleScreens.sharingPrivacyNote')}</Text>
        </View>
      </CCard>
      <CHeading title={tr('myCircleScreens.whoCanSeeIt')} />
      {allowed.length ? (
        <View style={{ gap: 8 }}>
          {allowed.map((g) => {
            const on = sel.includes(g.id);
            return (
              <TouchableOpacity
                key={g.id}
                onPress={() => setSel((s) => toggle(s, g.id))}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                  padding: 12,
                  borderRadius: 16,
                  borderWidth: 1.5,
                  borderColor: on ? g.color : CT.border,
                  backgroundColor: '#fff',
                  shadowColor: '#DCE6E0',
                  shadowOpacity: 1,
                  shadowRadius: 0,
                  shadowOffset: { width: 0, height: 4 },
                }}
              >
                <View style={[cs.rowIcon, { backgroundColor: g.color + '22' }]}>
                  <Ionicons name={g.icon as any} size={19} color={g.color} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={cs.rowTitle}>{g.name}</Text>
                  <Text style={cs.rowSub}>
                    {g.memberIds.length === 1
                      ? tr('myCircleScreens.memberSingular', { count: g.memberIds.length })
                      : tr('myCircleScreens.memberPlural', { count: g.memberIds.length })}
                  </Text>
                </View>
                <Ionicons
                  name={on ? 'checkmark-circle' : 'ellipse-outline'}
                  size={24}
                  color={on ? g.color : '#C9D2CE'}
                />
              </TouchableOpacity>
            );
          })}
        </View>
      ) : (
        <EmptyState
          mood={mood}
          title={tr('myCircleScreens.noGroupCanSeeMoodTitle', { mood: moodLabel(mood) })}
          detail={tr('myCircleScreens.noGroupCanSeeMoodDesc')}
          action={tr('myCircleScreens.moodSharingSettings')}
          onAction={() => nav.push({ name: 'permissions' })}
        />
      )}
      {blocked.length ? (
        <Text style={cs.muted}>
          {blocked.length > 1
            ? tr('myCircleScreens.blockedGroupsNotePlural', {
                groups: blocked.map((g) => g.name).join(', '),
                mood: moodLabel(mood),
              })
            : tr('myCircleScreens.blockedGroupsNoteSingular', {
                groups: blocked.map((g) => g.name).join(', '),
                mood: moodLabel(mood),
              })}
        </Text>
      ) : null}
      <CCard style={{ gap: 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Ionicons name="people-outline" size={18} color={CT.primary} />
          <Text style={cs.rowTitle}>
            {audience.length} {audience.length === 1 ? 'friend' : 'friends'} will see this
          </Text>
        </View>
        <Text style={cs.rowSub}>
          {audience.map((id) => friendName(store, id)).join(', ') ||
            tr('myCircleScreens.chooseAtLeastOneGroupPlaceholder')}
          {sel.length > 1 ? tr('myCircleScreens.countedOnceSuffix') : ''}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 }}>
          <Ionicons name="time-outline" size={18} color={CT.muted} />
          <Text style={cs.rowSub}>{tr('myCircleScreens.disappearsAfter24Hours')}</Text>
        </View>
      </CCard>
      <PrimaryButton
        label={tr('myCircleScreens.shareMoodBtn')}
        icon="paper-plane-outline"
        disabled={!audience.length}
        onPress={() => {
          store.shareMood(mood, sel, eventId);
        }}
      />
      <SoftButton label={tr('myCircleScreens.keepPrivateBtn')} onPress={nav.back} />
    </>
  );
}

// After sending, the signal floats up in place (same as the Little Signal sheet), then goes back.
function SendSignal({
  friendId,
  locked,
  nav,
  fill = false,
}: {
  friendId?: string;
  locked?: boolean;
  nav: Nav;
  fill?: boolean;
}) {
  const [sent, setSent] = useState<{ signal: SignalId; skipped: string[] } | null>(null);
  useEffect(() => {
    holdCelebrations(true);
    return () => holdCelebrations(false);
  }, []);
  return (
    <View style={fill ? { flex: 1 } : undefined}>
      <SignalPicker
        fill={fill}
        initial={friendId ? [friendId] : []}
        locked={locked && !!friendId}
        onInvite={() => nav.push({ name: 'invite' })}
        onSent={(signal, _ids, skipped) => setSent({ signal, skipped })}
      />
      {sent ? <SentBubble signal={sent.signal} skipped={sent.skipped} onDone={nav.back} /> : null}
    </View>
  );
}

function SignalSent({
  signal,
  friendIds,
  nav,
}: {
  signal: SignalId;
  friendIds: string[];
  nav: Nav;
}) {
  const store = useCircle();
  const s = signalById(signal);
  return (
    <>
      <CCard style={{ alignItems: 'center', gap: 6, paddingVertical: 20 }}>
        <SignalBurst mood="Joyful" emoji={s.emoji} size={130} />
        <Text style={{ fontSize: 21, fontWeight: '900', color: CT.ink, textAlign: 'center' }}>
          {s.label}
        </Text>
        <Text style={cs.muted}>
          Sent to {friendIds.map((id) => friendName(store, id)).join(', ')}
          {store.offline ? tr('myCircleScreens.sendWhenOnlineSuffix') : ''}
        </Text>
      </CCard>
      <PrimaryButton label={tr('common.done')} onPress={nav.back} />
    </>
  );
}

function OpenInbox({ nav }: { nav: Nav }) {
  useEffect(() => {
    nav.replace({ name: 'today' });
  }, []);
  return null;
}

// Opens the conversation (and item) a Today card or notification points to, if it's still visible.
function OpenConversation({
  refId,
  nav,
  missing,
}: {
  refId: string;
  nav: Nav;
  missing: React.ReactNode;
}) {
  const store = useCircle();
  const target = conversationRef(store, refId);
  useEffect(() => {
    if (target) nav.replace({ name: 'chat', id: target.friendId, focus: target.focus });
  }, [!!target]);
  return target ? null : <>{missing}</>;
}

// A push only carries the row id; refresh first so a signal or reaction that arrived while the app was closed is found.
function OpenFromNotification({ id, nav }: { id: string; nav: Nav }) {
  const store = useCircle();
  const [ready, setReady] = useState(false);
  const target = conversationRef(store, id);
  const sender = store.friendMoods.find((m) => m.id === id)?.friendId;
  useEffect(() => {
    let on = true;
    // A slow network right after the tap must not leave the spinner up forever.
    const timeout = new Promise((done) => setTimeout(done, 8000));
    void Promise.race([Promise.resolve(store.refresh()).catch(() => {}), timeout]).finally(() => {
      if (on) setReady(true);
    });
    return () => {
      on = false;
    };
  }, [id]);
  useEffect(() => {
    if (target) nav.replace({ name: 'chat', id: target.friendId, focus: target.focus });
    else if (ready && sender) nav.replace({ name: 'chat', id: sender });
    else if (ready) nav.replace({ name: 'today' });
  }, [!!target, ready]);
  return (
    <View style={{ paddingVertical: 48, alignItems: 'center' }}>
      <ActivityIndicator color={CT.ink} />
    </View>
  );
}

function NotificationSettings() {
  const store = useCircle();
  const p = store.prefs;
  const preview = (title: string, body: string) => (
    <View
      style={{
        backgroundColor: 'rgba(245,245,247,0.96)',
        borderRadius: 18,
        padding: 12,
        flexDirection: 'row',
        gap: 10,
        alignItems: 'center',
      }}
    >
      <View
        style={{
          width: 34,
          height: 34,
          borderRadius: 9,
          backgroundColor: CT.primary,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Ionicons name="happy" size={20} color="#fff" />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ fontWeight: '800', fontSize: 13, color: '#111' }}>{title}</Text>
        <Text style={{ fontSize: 13, color: '#333' }}>{body}</Text>
      </View>
      <Text style={{ fontSize: 11, color: '#888' }}>{tr('myCircleScreens.now')}</Text>
    </View>
  );
  const who = p.showNamesInPreview ? 'Jamie' : tr('myCircleScreens.someoneInYourCircle');
  return (
    <>
      <CCard style={{ paddingVertical: 4 }}>
        <ToggleRow
          title={tr('myCircleScreens.notificationsInvitationsTitle')}
          subtitle={tr('myCircleScreens.notificationsInvitationsSubtitle')}
          value={p.invites}
          onChange={(v) => store.setPref('invites', v)}
        />
        <ToggleRow
          title={tr('myCircleScreens.notificationsRequestApprovedTitle')}
          subtitle={tr('myCircleScreens.notificationsRequestApprovedSubtitle')}
          value={p.approvals}
          onChange={(v) => store.setPref('approvals', v)}
        />
        <ToggleRow
          title={tr('myCircleScreens.notificationsFriendsMoodsTitle')}
          subtitle={tr('myCircleScreens.notificationsFriendsMoodsSubtitle')}
          value={p.moods}
          onChange={(v) => store.setPref('moods', v)}
        />
        <ToggleRow
          title={tr('myCircleScreens.littleSignalsPrefTitle')}
          value={p.signals}
          onChange={(v) => store.setPref('signals', v)}
        />
        <ToggleRow
          title={tr('myCircleScreens.reactionsToMyMoodsTitle')}
          value={p.reactions}
          onChange={(v) => store.setPref('reactions', v)}
          last
        />
      </CCard>
      <Text style={{ color: CT.muted, fontSize: 12, lineHeight: 17, paddingHorizontal: 6 }}>
        {tr('myCircleScreens.focusModeTip')}
      </Text>
      <CHeading title={tr('myCircleScreens.lockScreenPrivacyHeader')} />
      <CCard style={{ paddingVertical: 4 }}>
        <ToggleRow
          title={tr('myCircleScreens.showNamesInPreviewsTitle')}
          value={p.showNamesInPreview}
          onChange={(v) => store.setPref('showNamesInPreview', v)}
        />
        <ToggleRow
          title={tr('myCircleScreens.showMoodInPreviewsTitle')}
          subtitle={tr('myCircleScreens.showMoodInPreviewsSubtitle')}
          value={p.showMoodOnLockScreen}
          onChange={(v) => store.setPref('showMoodOnLockScreen', v)}
          last
        />
      </CCard>
      <CHeading
        title={tr('myCircleScreens.previewHeader')}
        detail={tr('myCircleScreens.previewSubtitle')}
      />
      <View style={{ gap: 8, backgroundColor: '#2B3A4A', borderRadius: 22, padding: 12 }}>
        {p.signals
          ? preview(
              'MoodPals',
              p.showNamesInPreview
                ? tr('myCircleScreens.previewJamieHug')
                : tr('myCircleScreens.previewGenericSignal')
            )
          : null}
        {p.reactions
          ? preview(
              'MoodPals',
              tr('myCircleScreens.previewReactionMessage', { name: who }) +
                (p.showMoodOnLockScreen ? tr('myCircleScreens.previewAnxiousSuffix') : '')
            )
          : null}
        {preview(
          'MoodPals',
          tr('myCircleScreens.previewSharedMoodMessage', {
            name: p.showNamesInPreview ? 'Taylor' : tr('myCircleScreens.aFriendLabel'),
            detail: p.showMoodOnLockScreen
              ? tr('myCircleScreens.previewFeelingSadDetail')
              : tr('myCircleScreens.previewFeelingGenericDetail'),
          })
        )}
      </View>
      <Text style={[cs.muted, { textAlign: 'center' }]}>
        {tr('myCircleScreens.muteFriendsHint')}
      </Text>
    </>
  );
}

function WidgetPreviews() {
  const store = useCircle();
  const latest = store.signals[0];
  const f = latest && store.friends.find((x) => x.id === latest.friendId);
  const privateMode = store.widgetHideMood;
  const setPrivate = store.setWidgetHideMood;
  const recent = store.signals.slice(0, 3);
  return (
    <>
      <Text style={[cs.muted, { marginTop: -6, lineHeight: 18 }]}>
        {tr('myCircleScreens.widgetHowTo')}
      </Text>
      <CHeading title={tr('myCircleScreens.widgetSmallHeader')} />
      <View style={{ flexDirection: 'row', gap: 14, alignSelf: 'center' }}>
        <View style={wd.small}>
          {latest && f ? (
            <>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Avatar initials={f.initials} color={f.color} size={28} />
                <Text style={{ fontWeight: '800', color: CT.ink, fontSize: 13 }}>{f.name}</Text>
              </View>
              <Text style={{ fontSize: 40 }}>{signalById(latest.signal).emoji}</Text>
              <Text style={{ fontSize: 12, fontWeight: '700', color: CT.ink }} numberOfLines={2}>
                {signalById(latest.signal).label}
              </Text>
              <Text style={{ fontSize: 11, color: CT.muted }}>{timeAgo(latest.at)}</Text>
            </>
          ) : (
            <>
              <Text style={{ fontSize: 36 }}>🫶</Text>
              <Text style={{ fontSize: 12, fontWeight: '700', color: CT.ink }}>
                {tr('myCircleScreens.tapToSendLittleSignal')}
              </Text>
            </>
          )}
        </View>
        <View style={[wd.small, { backgroundColor: '#F4FAF6' }]}>
          <Ionicons name="lock-closed" size={16} color={CT.muted} />
          <Text style={{ fontSize: 40 }}>💚</Text>
          <Text style={{ fontSize: 12, fontWeight: '700', color: CT.ink }}>
            {store.signals.filter((s) => isToday(s.at)).length === 1
              ? tr('myCircleScreens.newSignalsCountSingular', { count: 1 })
              : tr('myCircleScreens.newSignalsCountPlural', {
                  count: store.signals.filter((s) => isToday(s.at)).length,
                })}
          </Text>
          <Text style={{ fontSize: 11, color: CT.muted }}>{tr('myCircleScreens.privateMode')}</Text>
        </View>
      </View>
      <CHeading title={tr('myCircleScreens.widgetMediumHeader')} />
      <View style={wd.medium}>
        <View style={{ alignItems: 'center', justifyContent: 'center', width: 96 }}>
          <MoodPalThumb mood={privateMode ? 'Calm' : 'Anxious'} size={84} />
          <Text style={{ fontSize: 11, color: CT.muted, fontWeight: '700' }}>
            {privateMode
              ? tr('myCircleScreens.myCircleLabel')
              : tr('myCircleScreens.youAnxiousWidgetLabel')}
          </Text>
        </View>
        <View style={{ flex: 1, gap: 7, justifyContent: 'center' }}>
          <Text style={{ fontWeight: '900', color: CT.ink, fontSize: 13 }}>
            {tr('myCircleScreens.groupPresetCloseFriends')}
          </Text>
          {recent.length ? (
            recent.map((s) => (
              <View key={s.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text style={{ fontSize: 17 }}>{signalById(s.signal).emoji}</Text>
                <Text style={{ flex: 1, fontSize: 12, color: CT.ink }} numberOfLines={1}>
                  {friendName(store, s.friendId)} · {signalById(s.signal).label}
                </Text>
              </View>
            ))
          ) : (
            <Text style={cs.rowSub}>{tr('myCircleScreens.noSignalsYet')}</Text>
          )}
          <View style={{ flexDirection: 'row', gap: 6 }}>
            <View style={wd.pill}>
              <Text style={{ fontSize: 11, fontWeight: '800', color: CT.primary }}>
                {tr('myCircleScreens.widgetSendBtn')}
              </Text>
            </View>
            <View style={wd.pill}>
              <Text style={{ fontSize: 11, fontWeight: '800', color: CT.primary }}>
                {tr('myCircleScreens.widgetOpenBtn')}
              </Text>
            </View>
          </View>
        </View>
      </View>
      <ToggleRow
        title={tr('myCircleScreens.hideMoodOnWidgetsTitle')}
        subtitle={tr('myCircleScreens.hideMoodOnWidgetsSubtitle')}
        value={privateMode}
        onChange={setPrivate}
      />
      <Text style={[cs.muted, { textAlign: 'center' }]}>
        {tr('myCircleScreens.widgetsBehaviorNote')}
      </Text>
    </>
  );
}
const wd = {
  small: {
    width: 155,
    height: 155,
    borderRadius: 24,
    backgroundColor: '#fff',
    padding: 14,
    justifyContent: 'space-between' as const,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
  medium: {
    height: 155,
    borderRadius: 24,
    backgroundColor: '#fff',
    padding: 12,
    flexDirection: 'row' as const,
    gap: 8,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
  pill: {
    backgroundColor: CT.primarySoft,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
};
