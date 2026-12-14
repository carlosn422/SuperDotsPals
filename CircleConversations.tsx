import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Easing,
  AppState,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import {
  CIRCLE_PROTOTYPE,
  CIRCLE_MOODS,
  CircleMood,
  SELECTABLE_LITTLE_SIGNALS,
  isPlusSignal,
  Friend,
  FriendSharedMood,
  MOOD_REACTIONS,
  MOOD_TINTS,
  REACTION_LABELS,
  ReceivedSignal,
  SignalId,
  signalById,
  moodLabel,
} from './LittleSignalsData';
import { CircleStore, canSignal, familyFriend, isMoodNew, useCircle } from './CircleStore';
import {
  Avatar,
  CT,
  EmptyState,
  MoodPalThumb,
  OfflineBanner,
  cs,
  useReduceMotion,
} from './CircleComponents';
import { Emoji, EmojiStyle } from './EmojiCatalog';
import EmojiPickerSheet from './EmojiPickerSheet';
import { reactionShortLabel } from './CircleMessageSheet';
import { usePlus } from './PlusStore';
import { shortProfileName } from './FamilyWatches';
import { SignalCTA, KindnessCelebrationHost, recordKindness } from './KindnessRewards';
import { CheckinButton } from './CircleCheckin';
import { supabase } from './supabase';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { t as tr, locale } from './i18n';

// Circle conversations: one thread per person, built only from existing Circle data
// (moods they shared with me, my reactions, their reactions to my moods, Little Signals). Optional text is attached to Little Signals.

type ThreadItem =
  | { kind: 'theirMood'; key: string; at: string; mood: FriendSharedMood }
  | {
      kind: 'myMood';
      key: string;
      at: string;
      moodId: string;
      mood: CircleMood;
      sharedAt?: string;
      emoji: string;
      style?: EmojiStyle;
      message?: string;
      unread: boolean;
    }
  | { kind: 'signal'; key: string; at: string; signal: ReceivedSignal }
  | { kind: 'sentSignal'; key: string; at: string; signal: SignalId; message?: string }
  | {
      kind: 'myReactionMessage';
      key: string;
      at: string;
      mood: CircleMood;
      emoji: string;
      style?: EmojiStyle;
      message: string;
    }
  | { kind: 'myShare'; key: string; at: string; mood: CircleMood };

export type Conversation = {
  id: string;
  name: string;
  detail?: string;
  friend?: Friend;
  mood?: CircleMood;
  lastAt: string;
  preview: string;
  previewColor?: string;
  unread: number;
  pinnedAt?: string;
  did?: string;
  moodAt?: string;
};

const now = () => Date.now();
const isActive = (m: { expiresAt: string }) => new Date(m.expiresAt).getTime() > now();
// Everything in Circle expires after 24 hours, like shared moods.
const fresh = (at: string) => !!at && Date.parse(at) > now() - 864e5;
export const ago = (iso: string) => {
  const m = Math.max(0, Math.round((now() - Date.parse(iso)) / 6e4));
  return m < 1 ? tr('time.now') : m < 60 ? m + 'm' : Math.floor(m / 60) + 'h';
};
export function markPersonRead(store: CircleStore, id: string) {
  store.inbox
    .filter((n) => n.friendId === id && !n.read)
    .forEach((n) => store.markReactionRead(n.id));
  const sigs = store.signals.filter((s) => s.friendId === id && !s.seen).map((s) => s.id);
  if (sigs.length) store.markSignalSeen(sigs);
  const moods = store.friendMoods
    .filter((m) => m.friendId === id && isActive(m) && isMoodNew(store, m))
    .map((m) => m.id);
  if (moods.length) store.markMoodSeen(moods);
}

export function personFor(store: CircleStore, id: string): Friend | undefined {
  return store.friends.find((f) => f.id === id) || familyFriend(store, id);
}
// Display name without the family suffix, plus a secondary line ("Carlos's family") for family watches.
// "Mia's Apple Watch" -> "Mia", "Jordan Lee" -> "Jordan".
export const firstName = (name: string) => shortProfileName(name).split(' ')[0] || name;

export function personName(store: CircleStore, id: string) {
  const fam = store.familyNames?.[id];
  if (fam && !store.friends.some((f) => f.id === id))
    return { name: fam.name, detail: tr('circleConversations.familyOf', { owner: fam.owner }) };
  return {
    name:
      store.friends.find((f) => f.id === id)?.name ||
      store.inbox.find((n) => n.friendId === id)?.name ||
      tr('circleConversations.formerFriend'),
    detail: undefined as string | undefined,
  };
}

// Every activity with one person, oldest first. Friends' moods only while they're still visible (24 h rule).
export function threadItems(store: CircleStore, id: string): ThreadItem[] {
  const items: ThreadItem[] = [];
  store.friendMoods
    .filter((m) => m.friendId === id && isActive(m))
    .forEach((m) => items.push({ kind: 'theirMood', key: 'm' + m.id, at: m.sharedAt, mood: m }));
  const seen = new Set<string>();
  store.inbox
    .filter((n) => n.friendId === id)
    .forEach((n) => {
      if (seen.has(n.moodId)) return;
      seen.add(n.moodId);
      items.push({
        kind: 'myMood',
        key: 'r' + n.moodId,
        at: n.at,
        moodId: n.moodId,
        mood: n.mood,
        sharedAt: store.myMoods.find((m) => m.id === n.moodId)?.sharedAt,
        emoji: n.emoji,
        style: store.myMoods
          .find((m) => m.id === n.moodId)
          ?.reactions.find((r) => r.friendId === n.friendId)?.style,
        message: store.myMoods
          .find((m) => m.id === n.moodId)
          ?.reactions.find((r) => r.friendId === n.friendId)?.message,
        unread: !n.read,
      });
    });
  store.myMoods.forEach((m) =>
    m.reactions
      .filter((r) => r.friendId === id && !seen.has(m.id))
      .forEach((r) => {
        seen.add(m.id);
        items.push({
          kind: 'myMood',
          key: 'r' + m.id,
          at: r.at,
          moodId: m.id,
          mood: m.mood,
          sharedAt: m.sharedAt,
          emoji: r.emoji,
          style: r.style,
          message: r.message,
          unread: false,
        });
      })
  );
  // My mood changes only appear when this person reacted to them.
  seen.forEach((mid) => {
    const m = store.myMoods.find((x) => x.id === mid);
    if (m) items.push({ kind: 'myShare', key: 'p' + m.id, at: m.sharedAt, mood: m.mood });
  });
  store.signals
    .filter((s) => s.friendId === id)
    .forEach((s) => items.push({ kind: 'signal', key: 's' + s.id, at: s.at, signal: s }));
  store.sentSignals.forEach((s, i) => {
    if (s.friendIds.includes(id))
      items.push({
        kind: 'sentSignal',
        key: s.id ? 'x' + s.id : 'x' + s.at + i,
        at: s.at,
        signal: s.signal,
        message: s.message,
      });
  });
  // The history fetch and live updates may overlap. Render each persisted event only once.
  // Distinct event IDs are deliberately kept, even when mood and timestamp match.
  const unique = new Map<string, ThreadItem>();
  items.forEach((item) => {
    if (!unique.has(item.key)) unique.set(item.key, item);
  });
  const sorted = [...unique.values()].sort(
    (a, b) => a.at.localeCompare(b.at) || a.key.localeCompare(b.key)
  );
  // Keep my mood change only when their reaction to it comes right after; anything else in between (like a signal) skips it.
  return sorted.filter(
    (it, i) => it.kind !== 'myShare' || sorted[i + 1]?.key === 'r' + it.key.slice(1)
  );
}

function unreadFor(store: CircleStore, id: string) {
  return (
    store.inbox.filter((n) => n.friendId === id && !n.read && fresh(n.at)).length +
    store.signals.filter((s) => s.friendId === id && !s.seen && fresh(s.at)).length +
    store.friendMoods.filter((m) => m.friendId === id && isActive(m) && isMoodNew(store, m)).length
  );
}
export function latestMood(store: CircleStore, id: string) {
  return store.friendMoods
    .filter((m) => m.friendId === id && isActive(m))
    .sort((a, b) => b.sharedAt.localeCompare(a.sharedAt))[0];
}

function previewOf(it: ThreadItem, first: string): { text: string; color?: string; at: string } {
  switch (it.kind) {
    case 'theirMood':
      return it.mood.myReactionAt && it.mood.myReaction
        ? {
            text: tr('circleConversations.youReactedToMood', {
              emoji: it.mood.myReaction,
              mood: moodLabel(it.mood.mood),
            }),
            at: it.mood.myReactionAt,
          }
        : {
            text: tr('circleConversations.feelingMood', { mood: moodLabel(it.mood.mood) }),
            color: MOOD_TINTS[it.mood.mood].color,
            at: it.at,
          };
    case 'myMood':
      return {
        text: tr('circleConversations.reactedToYourMood', {
          emoji: it.emoji,
          mood: moodLabel(it.mood),
        }),
        at: it.at,
      };
    case 'signal': {
      const s = signalById(it.signal.signal);
      return { text: s.emoji + ' ' + s.label, at: it.at };
    }
    case 'sentSignal': {
      const s = signalById(it.signal);
      return {
        text: tr('circleConversations.youSentSignal', { emoji: s.emoji, label: s.label }),
        at: it.at,
      };
    }
    case 'myReactionMessage':
      return { text: tr('circleConversations.youReactedEmoji', { emoji: it.emoji }), at: it.at };
    case 'myShare':
      return {
        text: tr('circleConversations.youFeltMood', { mood: moodLabel(it.mood) }),
        color: MOOD_TINTS[it.mood].color,
        at: it.at,
      };
  }
}

// One row per person: friends and family profiles with any activity, plus pinned friends. Pinned first, then newest activity.
export function conversationsFor(store: CircleStore): Conversation[] {
  const ids = new Set<string>([
    ...store.friends.filter((f) => f.pinnedAt).map((f) => f.id),
    ...store.friendMoods.filter(isActive).map((m) => m.friendId),
    ...store.inbox.map((n) => n.friendId),
    ...store.signals.map((s) => s.friendId),
    ...store.sentSignals.flatMap((s) => s.friendIds),
  ]);
  const list: Conversation[] = [];
  ids.forEach((id) => {
    const friend = personFor(store, id);
    const { name, detail } = personName(store, id);
    if (!friend && !store.inbox.some((n) => n.friendId === id)) return;
    const items = threadItems(store, id).filter((it) => it.kind !== 'myShare' && fresh(it.at));
    if (!items.length && !friend?.pinnedAt) return;
    let theirs = '';
    let mine: { at: string; e: string } | undefined;
    let last: ThreadItem | undefined;
    items.forEach((it) => {
      if (it.kind === 'sentSignal') {
        if (!mine || it.at > mine.at) mine = { at: it.at, e: signalById(it.signal).emoji };
        return;
      }
      if (
        it.kind === 'theirMood' &&
        it.mood.myReaction &&
        it.mood.myReactionAt &&
        (!mine || it.mood.myReactionAt > mine.at)
      )
        mine = { at: it.mood.myReactionAt, e: it.mood.myReaction };
      if (it.at > theirs) {
        theirs = it.at;
        last = it;
      }
    });
    const p = last ? previewOf(last, name) : undefined;
    const lm = latestMood(store, id);
    const did =
      mine && mine.at >= theirs
        ? tr('circleConversations.youSentAgo', { emoji: mine.e, time: ago(mine.at) })
        : theirs
          ? tr('circleConversations.seenNoReply')
          : undefined;
    list.push({
      id,
      name,
      detail,
      friend,
      mood: lm?.mood,
      moodAt: lm?.sharedAt,
      lastAt: [theirs, mine?.at || ''].sort().pop() || '',
      preview: p?.text || tr('circleConversations.nothingNewToday'),
      previewColor: p?.color,
      unread: unreadFor(store, id),
      pinnedAt: friend?.pinnedAt,
      did,
    });
  });
  return list.sort((a, b) => {
    if (!!a.pinnedAt !== !!b.pinnedAt) return a.pinnedAt ? -1 : 1;
    if (a.pinnedAt && b.pinnedAt) return a.pinnedAt.localeCompare(b.pinnedAt);
    return b.lastAt.localeCompare(a.lastAt);
  });
}

// Which conversation (and item) a notification / Today card ref points to.
export function conversationRef(
  store: CircleStore,
  ref: string
): { friendId: string; focus: string } | null {
  const fm = store.friendMoods.find((m) => m.id === ref);
  if (fm) return isActive(fm) ? { friendId: fm.friendId, focus: 'm' + fm.id } : null;
  const sig = store.signals.find((s) => s.id === ref);
  if (sig) return { friendId: sig.friendId, focus: 's' + sig.id };
  const reactions = store.inbox
    .filter((n) => n.moodId === ref || n.id === ref)
    .sort((a, b) => Number(a.read) - Number(b.read) || b.at.localeCompare(a.at));
  if (reactions[0]) return { friendId: reactions[0].friendId, focus: 'r' + reactions[0].moodId };
  const mine = store.myMoods.find((m) => m.id === ref);
  const last = mine?.reactions.slice().sort((a, b) => b.at.localeCompare(a.at))[0];
  if (mine && last) return { friendId: last.friendId, focus: 'r' + mine.id };
  return null;
}

function dayLabel(iso: string) {
  const d = new Date(iso),
    t = new Date();
  const y = new Date();
  y.setDate(t.getDate() - 1);
  if (d.toLocaleDateString(locale()) === t.toLocaleDateString(locale()))
    return tr('circleConversations.today');
  if (d.toLocaleDateString(locale()) === y.toLocaleDateString(locale()))
    return tr('circleConversations.yesterday');
  return d.toLocaleDateString(locale(), { weekday: 'long', month: 'short', day: 'numeric' });
}
const clock = (iso: string) =>
  new Date(iso).toLocaleTimeString(locale(), { hour: 'numeric', minute: '2-digit' });
function useTick(ms: number) {
  const [, set] = useState(0);
  useEffect(() => {
    const t = setInterval(() => set((x) => x + 1), ms);
    return () => clearInterval(t);
  }, [ms]);
}

export function PersonAvatar({
  store,
  id,
  size = 52,
}: {
  store: CircleStore;
  id: string;
  size?: number;
}) {
  const mood = latestMood(store, id)?.mood;
  const p = personFor(store, id);
  if (mood)
    return (
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: MOOD_TINTS[mood].tint,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <MoodPalThumb mood={mood} size={size * 0.78} />
      </View>
    );
  return <Avatar initials={p?.initials || '?'} color={p?.color || '#C9D2CE'} size={size} />;
}

export function MessagesInbox({
  onOpen,
  onInvite,
  onSend,
}: {
  onOpen: (id: string) => void;
  onInvite: () => void;
  onSend: () => void;
}) {
  const store = useCircle();
  useTick(60000);
  const list = conversationsFor(store);
  if (store.loading && !list.length)
    return (
      <View style={{ paddingVertical: 48, alignItems: 'center' }}>
        <ActivityIndicator color={CT.ink} />
      </View>
    );
  if (!store.friends.length && !list.length)
    return (
      <EmptyState
        mood="Joyful"
        title={tr('circleConversations.emptyCircleTitle')}
        detail={tr('circleConversations.emptyCircleDetail')}
        action={tr('circleConversations.inviteFriends')}
        onAction={onInvite}
      />
    );
  if (!list.length)
    return (
      <EmptyState
        mood="Calm"
        title={tr('circleConversations.noMessagesTitle')}
        detail={tr('circleConversations.noMessagesDetail')}
        action={tr('circleConversations.sendLittleSignal')}
        onAction={onSend}
      />
    );
  const fresh_ = list.filter((c) => c.unread),
    read = list.filter((c) => !c.unread);
  const row = (c: Conversation) => {
    const isNew = !!c.unread;
    return (
      <TouchableOpacity
        key={c.id}
        onPress={() => onOpen(c.id)}
        accessibilityRole="button"
        accessibilityLabel={
          c.name +
          (c.mood
            ? tr('circleConversations.a11yFeelingMoodSuffix', { mood: moodLabel(c.mood) })
            : '') +
          ', ' +
          (isNew ? c.preview + tr('circleConversations.a11yNew') : c.did || c.preview)
        }
        style={[cs.card, { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 }]}
      >
        <View style={{ opacity: isNew ? 1 : 0.8 }}>
          <PersonAvatar store={store} id={c.id} size={58} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text
            numberOfLines={1}
            style={{
              fontSize: 17,
              fontWeight: isNew ? '900' : '700',
              color: isNew ? CT.ink : CT.muted,
            }}
          >
            {firstName(c.name)}
            {c.detail ? (
              <Text style={{ fontSize: 13, fontWeight: '600' }}>{' · ' + c.detail}</Text>
            ) : null}
          </Text>
          {c.mood ? (
            <Text
              numberOfLines={1}
              style={{
                fontSize: 13,
                fontWeight: '800',
                color: isNew ? MOOD_TINTS[c.mood].color : CT.muted,
              }}
            >
              {isNew
                ? tr('circleConversations.feelingPrefix')
                : tr('circleConversations.feltPrefix')}
              {moodLabel(c.mood)}
              {c.moodAt ? ' · ' + ago(c.moodAt) : ''}
            </Text>
          ) : null}
          {isNew ? (
            <Text numberOfLines={1} style={{ fontSize: 13, fontWeight: '700', color: CT.ink }}>
              {c.preview}
              {c.lastAt ? ' · ' + ago(c.lastAt) : ''}
            </Text>
          ) : c.did?.startsWith(tr('circleConversations.youSentPrefix')) ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Ionicons name="checkmark-circle" size={15} color="#2E9A6B" />
              <Text numberOfLines={1} style={{ fontSize: 13, fontWeight: '800', color: '#2E9A6B' }}>
                {c.did}
              </Text>
            </View>
          ) : (
            <Text numberOfLines={1} style={{ fontSize: 13, fontWeight: '600', color: CT.muted }}>
              {c.did || c.preview}
            </Text>
          )}
        </View>
        {isNew ? (
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: '#FF5A7A' }} />
        ) : null}
        <Ionicons name="chevron-forward" size={18} color={CT.muted} />
      </TouchableOpacity>
    );
  };
  const head = (title: string, count?: number, action?: React.ReactNode) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 4, marginHorizontal: 4 }}>
      <Text
        accessibilityRole="header"
        style={{ fontSize: 13, fontWeight: '900', color: CT.muted, letterSpacing: 0.6 }}
      >
        {title.toUpperCase()}
      </Text>
      {count ? (
        <View
          style={{
            marginLeft: 6,
            backgroundColor: '#FF5A7A',
            borderRadius: 10,
            paddingHorizontal: 7,
            paddingVertical: 1,
          }}
        >
          <Text style={{ color: '#fff', fontSize: 12, fontWeight: '900' }}>{count}</Text>
        </View>
      ) : null}
      <View style={{ flex: 1 }} />
      {action}
    </View>
  );
  return (
    <View style={{ gap: 10 }}>
      {fresh_.length ? (
        <>
          {head(
            tr('circleConversations.newSection'),
            fresh_.length,
            <TouchableOpacity
              accessibilityRole="button"
              hitSlop={10}
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                fresh_.forEach((c) => markPersonRead(store, c.id));
              }}
            >
              <Text style={{ fontSize: 14, fontWeight: '900', color: '#2E9A6B' }}>
                {tr('circleConversations.markAllRead')}
              </Text>
            </TouchableOpacity>
          )}
          {fresh_.map(row)}
        </>
      ) : (
        <View
          style={[cs.card, { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14 }]}
        >
          <Ionicons name="checkmark-circle" size={22} color="#2E9A6B" />
          <Text style={{ fontSize: 15, fontWeight: '800', color: CT.ink }}>
            {tr('circleConversations.allCaughtUp')}
          </Text>
        </View>
      )}
      {read.length ? (
        <>
          {head(tr('circleConversations.readSection'))}
          {read.map(row)}
        </>
      ) : null}
    </View>
  );
}

function ConversationHeader({
  id,
  onBack,
  onInfo,
  checkin,
}: {
  id: string;
  onBack: () => void;
  onInfo: () => void;
  checkin?: React.ReactNode;
}) {
  const store = useCircle();
  const m = latestMood(store, id);
  const { name, detail } = personName(store, id);
  const known = !!personFor(store, id);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4 }}>
      <TouchableOpacity
        onPress={onBack}
        accessibilityRole="button"
        accessibilityLabel={tr('circleConversations.backToMessages')}
        hitSlop={10}
        style={{ width: 24, height: 44, justifyContent: 'center' }}
      >
        <Ionicons name="chevron-back" size={23} color={CT.ink} />
      </TouchableOpacity>
      <PersonAvatar store={store} id={id} size={34} />
      <View style={{ flex: 1 }}>
        <Text
          accessibilityRole="header"
          numberOfLines={1}
          style={{ fontSize: 16, fontWeight: '900', color: CT.ink }}
        >
          {name}
        </Text>
        <Text numberOfLines={1} style={{ fontSize: 12, color: CT.muted, fontWeight: '600' }}>
          {detail ||
            (known
              ? m
                ? tr('circleConversations.feelingMood', { mood: moodLabel(m.mood) })
                : tr('circleConversations.inYourCircle')
              : tr('circleConversations.noLongerInCircle'))}
        </Text>
      </View>
      {store.friends.some((f) => f.id === id) ? (
        <TouchableOpacity
          onPress={onInfo}
          accessibilityRole="button"
          accessibilityLabel={tr('circleConversations.aboutPerson', { name })}
          hitSlop={10}
          style={{ width: 30, height: 44, alignItems: 'center', justifyContent: 'center' }}
        >
          <Ionicons name="information-circle-outline" size={21} color={CT.ink} />
        </TouchableOpacity>
      ) : null}
      {checkin}
    </View>
  );
}

function Pop({ children, trigger }: { children: React.ReactNode; trigger: string }) {
  const reduce = useReduceMotion();
  const v = useRef(new Animated.Value(1)).current;
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (reduce) return;
    v.setValue(0.6);
    Animated.spring(v, { toValue: 1, friction: 4, tension: 160, useNativeDriver: true }).start();
  }, [trigger]);
  return <Animated.View style={{ transform: [{ scale: v }] }}>{children}</Animated.View>;
}

// Route through the empty gutters and the gap between rows, never through
// the text bubbles. The rounded corners preserve the winding journey.
const TRAIL = '#B9AACB',
  NODE = 36,
  ROW_PAD = 16;
type Lane = 'L' | 'C' | 'R';
const laneOf = (it: ThreadItem): Lane =>
  it.kind === 'theirMood' || it.kind === 'myMood' ? 'C' : it.kind === 'signal' ? 'L' : 'R';
const laneX = (w: number, l: Lane) =>
  l === 'C' ? w / 2 : l === 'L' ? NODE / 2 + 2 : w - NODE / 2 - 2;
type TrailAnchor = { y: number; height: number; offset: number };
type TrailPoint = { x: number; y: number };

// Turn an orthogonal route into a smooth path with rounded joins. Radius is
// limited by adjacent segment lengths, including on small iPhones.
export function journeyCurve(points: TrailPoint[]): string {
  const p = points.filter(
    (v, i) => i === 0 || Math.hypot(v.x - points[i - 1].x, v.y - points[i - 1].y) > 0.1
  );
  if (p.length < 2) return '';
  let d = 'M ' + p[0].x + ' ' + p[0].y;
  for (let i = 1; i < p.length - 1; i++) {
    const a = p[i - 1],
      b = p[i],
      c = p[i + 1];
    const l1 = Math.hypot(b.x - a.x, b.y - a.y),
      l2 = Math.hypot(c.x - b.x, c.y - b.y);
    const r = Math.min(16, l1 / 2, l2 / 2);
    const enter = { x: b.x + ((a.x - b.x) * r) / l1, y: b.y + ((a.y - b.y) * r) / l1 };
    const exit = { x: b.x + ((c.x - b.x) * r) / l2, y: b.y + ((c.y - b.y) * r) / l2 };
    d += ' L ' + enter.x + ' ' + enter.y + ' Q ' + b.x + ' ' + b.y + ' ' + exit.x + ' ' + exit.y;
  }
  const last = p[p.length - 1];
  return d + ' L ' + last.x + ' ' + last.y;
}
export function journeyConnection(
  width: number,
  from: Lane,
  to: Lane,
  a: TrailAnchor,
  b: TrailAnchor
): string {
  const ax = laneX(width, from),
    bx = laneX(width, to),
    ay = a.y + a.offset,
    by = b.y + b.offset;
  if (by <= ay || b.y < a.y + a.height - 0.5) return '';
  // A centered mood's title sits directly below the badge. Leave the badge
  // from its right edge and follow the clear right gutter, not its title.
  const gutter = from === 'C' ? laneX(width, 'R') : ax;
  const bottom = a.y + a.height - ROW_PAD,
    top = b.y + ROW_PAD;
  const hasDivider = b.y > a.y + a.height + 1;
  // Cross below a day divider rather than behind its centered date label.
  const crossing = hasDivider ? b.y + ROW_PAD / 2 : (bottom + top) / 2;
  const points: TrailPoint[] = [{ x: ax, y: ay }];
  if (from === 'C') points.push({ x: gutter, y: ay });
  if (gutter !== bx) {
    points.push({ x: gutter, y: crossing }, { x: bx, y: crossing });
  }
  points.push({ x: bx, y: by });
  return journeyCurve(points);
}
function JourneyTrail({
  width,
  height,
  rows,
  anchors,
}: {
  width: number;
  height: number;
  rows: ThreadItem[];
  anchors: Record<string, TrailAnchor>;
}) {
  if (!width || !height || rows.length < 2) return null;
  // Draw each available pair independently; a newly inserted row need not
  // make every other connection disappear while it is being measured.
  const paths = rows.slice(1).map((row, i) => {
    const prev = rows[i],
      a = anchors[prev.key],
      b = anchors[row.key];
    return a && b ? journeyConnection(width, laneOf(prev), laneOf(row), a, b) : '';
  });
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={StyleSheet.absoluteFill}
    >
      <Svg width={width} height={height}>
        {paths.map((d, i) =>
          d ? (
            <Path
              key={rows[i].key + '-' + rows[i + 1].key}
              d={d}
              stroke={TRAIL}
              strokeWidth={2.3}
              strokeDasharray="2 5"
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          ) : null
        )}
      </Svg>
    </View>
  );
}
function JourneyDay({ day }: { day: string }) {
  return (
    <View style={{ alignItems: 'center', paddingVertical: 6 }}>
      <View
        style={{
          backgroundColor: '#fff',
          borderRadius: 14,
          paddingHorizontal: 12,
          paddingVertical: 5,
        }}
      >
        <Text accessibilityRole="header" style={{ fontSize: 13, fontWeight: '800', color: CT.ink }}>
          {day}
        </Text>
      </View>
    </View>
  );
}
function Mini({ initials, color, size = 20 }: { initials: string; color: string; size?: number }) {
  return (
    <View
      style={{
        width: size + 4,
        height: size + 4,
        borderRadius: (size + 4) / 2,
        backgroundColor: color,
        borderWidth: 2,
        borderColor: '#fff',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={{ color: '#fff', fontSize: size * 0.5, fontWeight: '900' }}>{initials}</Text>
    </View>
  );
}
type Who = { initials: string; color: string };
function PathStop({
  mood,
  big,
  isNew,
  selected,
  who,
  onPress,
  onLongPress,
  a11y,
  hint,
}: {
  mood: CircleMood;
  big: boolean;
  isNew?: boolean;
  selected?: boolean;
  who: Who;
  onPress?: () => void;
  onLongPress?: () => void;
  a11y: string;
  hint?: string;
}) {
  const reduce = useReduceMotion();
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!big || reduce) return;
    const a = Animated.loop(
      Animated.timing(v, {
        toValue: 1,
        duration: 2200,
        easing: Easing.inOut(Easing.sin),
        useNativeDriver: true,
      })
    );
    a.start();
    return () => a.stop();
  }, [big, reduce]);
  const t = MOOD_TINTS[mood];
  const s = big ? 60 : 48;
  return (
    <TouchableOpacity
      activeOpacity={0.85}
      disabled={!onPress && !onLongPress}
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={350}
      accessibilityRole={onPress || onLongPress ? 'button' : undefined}
      accessibilityLabel={a11y}
      accessibilityHint={hint}
      accessibilityState={{ selected: !!selected }}
      accessibilityActions={
        onLongPress
          ? [{ name: 'longpress', label: tr('circleConversations.stopSharing') }]
          : undefined
      }
      onAccessibilityAction={onLongPress}
    >
      <Animated.View
        style={{
          width: s,
          height: s,
          borderRadius: s / 2,
          borderWidth: selected ? 3 : 2,
          borderColor: t.color,
          backgroundColor: t.tint,
          alignItems: 'center',
          justifyContent: 'center',
          shadowColor: t.color,
          shadowOpacity: 0.22,
          shadowRadius: 7,
          shadowOffset: { width: 0, height: 2 },
          transform: [
            { scale: v.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 1.06, 1] }) },
          ],
        }}
      >
        <MoodPalThumb mood={mood} size={s * 0.9} animate={big && !reduce} />
        <View style={{ position: 'absolute', left: -8, bottom: -6 }}>
          <Mini {...who} />
        </View>
        {isNew ? (
          <View
            style={{
              position: 'absolute',
              top: -10,
              right: -16,
              backgroundColor: '#FF5A7A',
              borderRadius: 9,
              paddingHorizontal: 7,
              paddingVertical: 3,
              shadowColor: '#D23C5C',
              shadowOpacity: 1,
              shadowRadius: 0,
              shadowOffset: { width: 0, height: 3 },
            }}
          >
            <Text style={{ color: '#fff', fontSize: 11, fontWeight: '900' }}>
              {tr('circleConversations.badgeNew')}
            </Text>
          </View>
        ) : null}
      </Animated.View>
    </TouchableOpacity>
  );
}
function SignalStop({ emoji, mine, lit }: { emoji: string; mine?: boolean; lit?: boolean }) {
  const c = mine
    ? { bg: CT.primarySoft, br: CT.primary, dk: '#1F7E5A' }
    : { bg: '#FFF1F4', br: lit ? '#E76B8A' : '#F4A7BA', dk: '#D77D96' };
  return (
    <View
      style={{
        width: NODE,
        height: NODE,
        borderRadius: NODE / 2,
        borderWidth: 2,
        borderColor: c.br,
        backgroundColor: c.bg,
        alignItems: 'center',
        justifyContent: 'center',
        shadowColor: c.dk,
        shadowOpacity: 0.16,
        shadowRadius: 5,
        shadowOffset: { width: 0, height: 2 },
      }}
    >
      <Text style={{ fontSize: 21 }}>{emoji}</Text>
    </View>
  );
}
function StopLabel({ title, mood, time }: { title: string; mood?: CircleMood; time: string }) {
  return (
    <View style={{ flexShrink: 1, gap: 3, alignItems: 'center' }}>
      <Text
        style={{
          fontSize: 15,
          fontWeight: '800',
          color: CT.ink,
          textAlign: 'center',
          lineHeight: 20,
        }}
      >
        {title}
        {mood ? (
          <Text style={{ fontWeight: '900', color: MOOD_TINTS[mood].color }}>
            {moodLabel(mood)}
          </Text>
        ) : null}
      </Text>
      <Text style={meta}>{time}</Text>
    </View>
  );
}
function ReactionChip({
  e,
  style,
  who,
  pending,
  sent,
  a11y,
}: {
  e: string;
  style?: EmojiStyle;
  who: Who;
  pending?: boolean;
  sent?: boolean;
  a11y: string;
}) {
  return (
    <View
      accessible
      accessibilityLabel={a11y}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 3,
        backgroundColor: '#fff',
        borderRadius: 14,
        paddingLeft: 7,
        paddingRight: 4,
        paddingVertical: 3,
        shadowColor: '#000',
        shadowOpacity: 0.08,
        shadowRadius: 6,
        shadowOffset: { width: 0, height: 2 },
      }}
    >
      <Emoji e={e} style={style} size={16} />
      <Mini {...who} size={14} />
      {pending ? (
        <Ionicons name="time-outline" size={13} color={CT.muted} />
      ) : sent ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2, paddingRight: 3 }}>
          <Ionicons name="checkmark" size={14} color={SENT_GREEN} />
          <Text style={{ fontSize: 13, fontWeight: '800', color: SENT_GREEN }}>
            {tr('circleConversations.sent')}
          </Text>
        </View>
      ) : null}
    </View>
  );
}
const SENT_GREEN = '#2FA36B';
const meta = {
  fontSize: 13,
  color: CT.muted,
  fontWeight: '600' as const,
  textAlign: 'center' as const,
};

const UNDO_MS = 8000;
type Draft = { e: string; style: EmojiStyle; until: number };

// Shown while a reaction waits to send: the ring around the emoji counts down, and Undo cancels it.
function UndoPill({ draft, name, onUndo }: { draft: Draft; name: string; onUndo: () => void }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(t);
  }, []);
  const left = Math.max(0, draft.until - now),
    R = 15,
    LEN = 2 * Math.PI * R;
  return (
    <View
      accessibilityLiveRegion="polite"
      style={{
        alignSelf: 'flex-start',
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        backgroundColor: '#fff',
        borderRadius: 20,
        borderTopLeftRadius: 6,
        borderWidth: 1,
        borderColor: CT.line,
        padding: 5,
        maxWidth: '100%',
        shadowColor: '#000',
        shadowOpacity: 0.06,
        shadowRadius: 6,
        shadowOffset: { width: 0, height: 2 },
      }}
    >
      <View style={{ width: 34, height: 34, alignItems: 'center', justifyContent: 'center' }}>
        <Svg
          width={34}
          height={34}
          style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}
        >
          <Circle cx={17} cy={17} r={R} fill="none" stroke={CT.primarySoft} strokeWidth={3} />
          <Circle
            cx={17}
            cy={17}
            r={R}
            fill="none"
            stroke="#8A63D2"
            strokeWidth={3}
            strokeLinecap="round"
            strokeDasharray={`${LEN} ${LEN}`}
            strokeDashoffset={LEN * (1 - left / UNDO_MS)}
          />
        </Svg>
        <Emoji e={draft.e} style={draft.style} size={16} />
      </View>
      <Text
        numberOfLines={1}
        style={{ flexShrink: 1, fontSize: 13, fontWeight: '800', color: CT.ink }}
      >
        {tr('circleConversations.sendingTo', { name })}
      </Text>
      <TouchableOpacity
        onPress={onUndo}
        accessibilityRole="button"
        accessibilityLabel={tr('circleConversations.undoReaction')}
        hitSlop={8}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 4,
          backgroundColor: CT.primary,
          borderRadius: 15,
          paddingHorizontal: 12,
          height: 30,
        }}
      >
        <Ionicons name="arrow-undo" size={14} color="#fff" />
        <Text style={{ fontSize: 13, fontWeight: '800', color: '#fff' }}>
          {tr('circleConversations.undo')}
        </Text>
      </TouchableOpacity>
    </View>
  );
}

// Prefer the user's frequently sent signals, with a stable fallback for new accounts.
export function favoriteSignals(
  history: SignalId[],
  today: CircleStore['sentSignals'],
  isPlus: boolean
): SignalId[] {
  const counts = new Map<SignalId, number>();
  history.forEach((id) => counts.set(id, (counts.get(id) || 0) + 1));
  today.forEach((s) => counts.set(s.signal, (counts.get(s.signal) || 0) + s.friendIds.length));
  const defaults: SignalId[] = ['thinking', 'hug', 'here', 'gotthis', 'calm', 'sunshine'];
  const available = SELECTABLE_LITTLE_SIGNALS.filter((s) => isPlus || !isPlusSignal(s.id)).map(
    (s) => s.id
  );
  const order = [...defaults, ...available.filter((id) => !defaults.includes(id))];
  return available.sort(
    (a, b) => (counts.get(b) || 0) - (counts.get(a) || 0) || order.indexOf(a) - order.indexOf(b)
  );
}
type ThreadProps = {
  id: string;
  focus?: string;
  onBack: () => void;
  onInfo: () => void;
  onSend: () => void;
  fill?: boolean;
  padding?: number;
};

// Full conversation: header, thread (newest at the bottom) and the reaction bar. With `fill` it owns its scrolling.

type HistoryRange = { start: number; end: number };
const localDay = (d: Date = new Date()) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
const nextDay = (d: number) => {
  const x = new Date(d);
  x.setDate(x.getDate() + 1);
  return x.getTime();
};
const shortDate = (d: number) =>
  new Date(d).toLocaleDateString(locale(), {
    month: 'short',
    day: 'numeric',
    ...(new Date(d).getFullYear() !== new Date().getFullYear() ? { year: 'numeric' as const } : {}),
  });
const rangeLabel = (r: HistoryRange | null) =>
  !r
    ? tr('circleConversations.today')
    : r.start === r.end
      ? r.start === localDay()
        ? tr('circleConversations.today')
        : shortDate(r.start)
      : shortDate(r.start) + ' – ' + shortDate(r.end);
function HistoryCalendar({
  visible,
  value,
  onClose,
  onApply,
}: {
  visible: boolean;
  value: HistoryRange | null;
  onClose: () => void;
  onApply: (r: HistoryRange | null) => void;
}) {
  const today = localDay();
  const insets = useSafeAreaInsets();
  const [mode, setMode] = useState<'day' | 'range'>('day');
  const [start, setStart] = useState(today);
  const [end, setEnd] = useState(today);
  const [waiting, setWaiting] = useState(false);
  const [month, setMonth] = useState(
    () => new Date(new Date().getFullYear(), new Date().getMonth(), 1)
  );
  useEffect(() => {
    if (!visible) return;
    const a = value?.start ?? today,
      b = value?.end ?? today;
    setStart(a);
    setEnd(b);
    setMode(a === b ? 'day' : 'range');
    setWaiting(false);
    const d = new Date(a);
    setMonth(new Date(d.getFullYear(), d.getMonth(), 1));
  }, [visible]);
  const first = month.getDay(),
    days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const nextMonth = new Date(month.getFullYear(), month.getMonth() + 1, 1);
  const pick = (day: number) => {
    if (mode === 'day') {
      setStart(day);
      setEnd(day);
      setWaiting(false);
    } else if (!waiting) {
      setStart(day);
      setEnd(day);
      setWaiting(true);
    } else {
      setStart(Math.min(start, day));
      setEnd(Math.max(start, day));
      setWaiting(false);
    }
  };
  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <View
        style={{
          flex: 1,
          backgroundColor: '#F4FAF6',
          paddingHorizontal: 20,
          paddingTop: 18,
          paddingBottom: Math.max(16, insets.bottom),
        }}
      >
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 14,
          }}
        >
          <Text
            accessibilityRole="header"
            style={{ fontSize: 23, fontWeight: '900', color: CT.ink }}
          >
            {tr('circleConversations.historyTitle')}
          </Text>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={tr('circleConversations.closeCalendar')}
            onPress={onClose}
            hitSlop={10}
          >
            <Ionicons name="close" color={CT.ink} size={26} />
          </TouchableOpacity>
        </View>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 16, paddingBottom: 12 }}>
          <View
            accessibilityRole="tablist"
            style={{
              flexDirection: 'row',
              backgroundColor: '#fff',
              borderRadius: 20,
              padding: 4,
              gap: 4,
            }}
          >
            {(['day', 'range'] as const).map((m) => (
              <TouchableOpacity
                key={m}
                accessibilityRole="tab"
                accessibilityState={{ selected: mode === m }}
                onPress={() => {
                  setMode(m);
                  setEnd(start);
                  setWaiting(false);
                }}
                style={{
                  flex: 1,
                  alignItems: 'center',
                  padding: 12,
                  borderRadius: 16,
                  backgroundColor: mode === m ? CT.primary : 'transparent',
                }}
              >
                <Text style={{ fontWeight: '800', color: mode === m ? '#fff' : CT.ink }}>
                  {m === 'day'
                    ? tr('circleConversations.dateTab')
                    : tr('circleConversations.dateRangeTab')}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          <Text style={{ color: CT.muted, fontSize: 14, textAlign: 'center' }}>
            {mode === 'range'
              ? waiting
                ? tr('circleConversations.selectEndDate')
                : tr('circleConversations.selectStartEndDate')
              : tr('circleConversations.selectDate')}
          </Text>
          <View style={[cs.card, { gap: 12, padding: 12 }]}>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={tr('circleConversations.previousMonth')}
                onPress={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}
                style={{ padding: 10 }}
              >
                <Ionicons name="chevron-back" size={22} color={CT.ink} />
              </TouchableOpacity>
              <Text style={{ fontSize: 16, fontWeight: '800', color: CT.ink }}>
                {month.toLocaleDateString(locale(), { month: 'long', year: 'numeric' })}
              </Text>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={tr('circleConversations.nextMonth')}
                accessibilityState={{ disabled: nextMonth.getTime() > today }}
                disabled={nextMonth.getTime() > today}
                onPress={() => setMonth(nextMonth)}
                style={{ padding: 10, opacity: nextMonth.getTime() > today ? 0.35 : 1 }}
              >
                <Ionicons name="chevron-forward" size={22} color={CT.ink} />
              </TouchableOpacity>
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
              {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
                <Text
                  key={'w' + i}
                  style={{
                    width: '14.2857%',
                    textAlign: 'center',
                    color: CT.muted,
                    fontSize: 12,
                    fontWeight: '800',
                    paddingBottom: 8,
                  }}
                >
                  {d}
                </Text>
              ))}
              {Array.from({ length: first + days }, (_, i) => {
                if (i < first) return <View key={'b' + i} style={{ width: '14.2857%' }} />;
                const n = i - first + 1,
                  day = new Date(month.getFullYear(), month.getMonth(), n).getTime(),
                  off = day > today,
                  edge = day === start || day === end,
                  inside = day >= start && day <= end;
                return (
                  <View key={day} style={{ width: '14.2857%', paddingVertical: 3 }}>
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel={new Date(day).toLocaleDateString(locale(), {
                        dateStyle: 'full',
                      })}
                      accessibilityState={{ selected: inside, disabled: off }}
                      disabled={off}
                      onPress={() => pick(day)}
                      style={{
                        minHeight: 42,
                        alignItems: 'center',
                        justifyContent: 'center',
                        borderRadius: 14,
                        backgroundColor: edge
                          ? CT.primary
                          : inside
                            ? CT.primarySoft
                            : 'transparent',
                        opacity: off ? 0.35 : 1,
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 15,
                          fontWeight: edge ? '900' : '700',
                          color: edge ? '#fff' : CT.ink,
                        }}
                      >
                        {n}
                      </Text>
                    </TouchableOpacity>
                  </View>
                );
              })}
            </View>
          </View>
          <Text style={{ fontSize: 14, fontWeight: '700', color: CT.ink, textAlign: 'center' }}>
            {rangeLabel({ start, end })}
          </Text>
          <Text style={{ fontSize: 13, color: CT.muted, textAlign: 'center' }}>
            {tr('circleConversations.historyDisclaimer')}
          </Text>
        </ScrollView>
        <TouchableOpacity
          accessibilityRole="button"
          disabled={waiting}
          accessibilityState={{ disabled: waiting }}
          onPress={() => onApply(start === today && end === today ? null : { start, end })}
          style={{
            backgroundColor: waiting ? '#DCE3E0' : CT.primary,
            borderRadius: 20,
            padding: 15,
            alignItems: 'center',
          }}
        >
          <Text style={{ color: '#fff', fontWeight: '900', fontSize: 16 }}>
            {tr('circleConversations.showHistory')}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          accessibilityRole="button"
          onPress={() => onApply(null)}
          style={{ padding: 14, alignItems: 'center' }}
        >
          <Text style={{ color: CT.primary, fontWeight: '800' }}>
            {tr('circleConversations.backToToday')}
          </Text>
        </TouchableOpacity>
      </View>
    </Modal>
  );
}

// Read only the selected pair's historical signals and reactions to my own moods.
// Never fetch expired moods shared by another person or change the live store's rate-limit counters.
async function earlierHistory(id: string, start: number, end: number): Promise<ThreadItem[]> {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw Error(tr('circleConversations.signInToLoadHistory'));
  const uid = data.user.id,
    from = new Date(start).toISOString(),
    to = new Date(end).toISOString();
  const out: ThreadItem[] = [];
  for (const incoming of [true, false]) {
    for (let offset = 0; ; offset += 200) {
      const { data: rows, error } = await supabase
        .from('circle_signals')
        .select('*')
        .eq('sender_id', incoming ? id : uid)
        .eq('recipient_id', incoming ? uid : id)
        .gte('sent_at', from)
        .lt('sent_at', to)
        .order('sent_at', { ascending: true })
        .order('id', { ascending: true })
        .range(offset, offset + 199);
      if (error) throw error;
      for (const row of rows || []) {
        if (incoming)
          out.push({
            kind: 'signal',
            key: 's' + row.id,
            at: row.sent_at,
            signal: {
              id: row.id,
              friendId: id,
              signal: row.signal as SignalId,
              at: row.sent_at,
              seen: !!row.seen_at,
              message: row.message || undefined,
            },
          });
        else
          out.push({
            kind: 'sentSignal',
            key: 'x' + row.id,
            at: row.sent_at,
            signal: row.signal as SignalId,
            message: row.message || undefined,
          });
      }
      if (!rows || rows.length < 200) break;
    }
  }
  for (let offset = 0; ; offset += 200) {
    const { data: rows, error } = await supabase
      .from('circle_reactions')
      .select('*,circle_shared_moods!inner(owner_id,mood,shared_at)')
      .eq('reactor_id', id)
      .eq('circle_shared_moods.owner_id', uid)
      .gte('updated_at', from)
      .lt('updated_at', to)
      .order('updated_at', { ascending: true })
      .order('id', { ascending: true })
      .range(offset, offset + 199);
    if (error) throw error;
    for (const row of rows || []) {
      const m = Array.isArray(row.circle_shared_moods)
        ? row.circle_shared_moods[0]
        : row.circle_shared_moods;
      if (!m || !CIRCLE_MOODS.includes(m.mood as CircleMood)) continue;
      out.push({
        kind: 'myMood',
        key: 'r' + row.shared_mood_id,
        at: row.updated_at,
        moodId: row.shared_mood_id,
        mood: m.mood as CircleMood,
        sharedAt: m.shared_at,
        emoji: row.emoji,
        style: row.style as EmojiStyle,
        message: row.message || undefined,
        unread: !row.read_at,
      });
    }
    if (!rows || rows.length < 200) break;
  }
  return out;
}

export function ConversationScreen({
  id,
  focus,
  onBack,
  onInfo,
  onSend,
  fill,
  padding = 20,
}: ThreadProps) {
  const store = useCircle();
  useTick(60000);
  const today = localDay();
  const [range, setRange] = useState<HistoryRange | null>(null);
  const [calendar, setCalendar] = useState(false);
  const [history, setHistory] = useState<{
    key: string;
    items: ThreadItem[];
    error?: boolean;
  } | null>(null);
  const [retry, setRetry] = useState(0);
  const start = range?.start ?? today,
    end = nextDay(range?.end ?? today),
    pastEnd = Math.min(end, today);
  const eligible = canSignal(store, id);
  const needsHistory = start < pastEnd && eligible && !CIRCLE_PROTOTYPE;
  const historyKey = id + '|' + start + '|' + pastEnd + '|' + retry;
  useEffect(() => {
    if (!needsHistory) return;
    let alive = true;
    earlierHistory(id, start, pastEnd)
      .then((items) => {
        if (alive) setHistory({ key: historyKey, items });
      })
      .catch(() => {
        if (alive) setHistory({ key: historyKey, items: [], error: true });
      });
    return () => {
      alive = false;
    };
  }, [historyKey, needsHistory]);
  const loaded = needsHistory && history?.key === historyKey && !history.error;
  const loadingHistory = needsHistory && history?.key !== historyKey;
  const failedHistory = needsHistory && history?.key === historyKey && history.error;
  const base = threadItems(store, id).filter((it) => {
    const at = Date.parse(it.at);
    return (
      it.kind !== 'myShare' &&
      at >= start &&
      at < end &&
      (!loaded || at >= today || it.kind === 'theirMood') &&
      (eligible || fresh(it.at))
    );
  });
  const reactionMessages: ThreadItem[] = store.friendMoods
    .filter(
      (m) =>
        m.friendId === id &&
        isActive(m) &&
        m.myReaction &&
        m.myReactionMessage &&
        m.myReactionAt &&
        Date.parse(m.myReactionAt) >= start &&
        Date.parse(m.myReactionAt) < end
    )
    .map((m) => ({
      kind: 'myReactionMessage',
      key: 'rm' + m.id,
      at: m.myReactionAt!,
      mood: m.mood,
      emoji: m.myReaction!,
      style: m.myReactionStyle,
      message: m.myReactionMessage!,
    }));
  const unique = new Map<string, ThreadItem>();
  [...base, ...(loaded ? history!.items : []), ...reactionMessages].forEach((it) =>
    unique.set(it.key, it)
  );
  const items = [...unique.values()].sort(
    (a, b) => a.at.localeCompare(b.at) || a.key.localeCompare(b.key)
  );
  const { name } = personName(store, id);
  const first = firstName(name);
  const [limit, setLimit] = useState(() => {
    const i = focus ? items.findIndex((x) => x.key === focus) : -1;
    return Math.max(40, i >= 0 ? items.length - i : 0);
  });
  const active = items.filter(
    (x): x is Extract<ThreadItem, { kind: 'theirMood' }> => x.kind === 'theirMood'
  );
  const [picked, setPicked] = useState<string | undefined>(() =>
    focus && active.some((x) => x.key === focus) ? focus : undefined
  );
  const target =
    active.find((x) => x.key === picked) ||
    [...active].reverse().find((x) => !x.mood.myReaction) ||
    active[active.length - 1];
  const [newKeys] = useState(
    () =>
      new Set(
        items
          .filter((it) =>
            it.kind === 'signal'
              ? !it.signal.seen
              : it.kind === 'theirMood'
                ? isMoodNew(store, it.mood)
                : it.kind === 'myMood'
                  ? it.unread
                  : false
          )
          .map((it) => it.key)
      )
  );
  const [pending, setPending] = useState<Record<string, boolean>>({});
  const [highlight, setHighlight] = useState(focus);
  const [tw, setTw] = useState(0);
  const [trailHeight, setTrailHeight] = useState(0);
  const [anchors, setAnchors] = useState<Record<string, TrailAnchor>>({});
  const { fontScale } = useWindowDimensions();
  const track = (key: string, y: number, height: number, offset: number) =>
    setAnchors((prev) => {
      const a = prev[key];
      return a &&
        Math.abs(a.y - y) < 0.5 &&
        Math.abs(a.height - height) < 0.5 &&
        Math.abs(a.offset - offset) < 0.5
        ? prev
        : { ...prev, [key]: { y, height, offset } };
    });
  useEffect(() => {
    if (!highlight) return;
    const t = setTimeout(() => setHighlight(undefined), 2500);
    return () => clearTimeout(t);
  }, [highlight]);

  // Opening the thread reads only this person's activity; anything that arrives while it's open is read too.
  const unreadKey = [
    ...store.inbox.filter((n) => n.friendId === id && !n.read).map((n) => n.id),
    ...store.signals.filter((s) => s.friendId === id && !s.seen).map((s) => s.id),
    ...store.friendMoods
      .filter((m) => m.friendId === id && isActive(m) && isMoodNew(store, m))
      .map((m) => m.id),
  ].join(',');
  useEffect(() => {
    store.inbox
      .filter((n) => n.friendId === id && !n.read)
      .forEach((n) => store.markReactionRead(n.id));
    const sigs = store.signals.filter((s) => s.friendId === id && !s.seen).map((s) => s.id);
    if (sigs.length) store.markSignalSeen(sigs);
    const moods = store.friendMoods
      .filter((m) => m.friendId === id && isActive(m) && isMoodNew(store, m))
      .map((m) => m.id);
    if (moods.length) store.markMoodSeen(moods);
  }, [id, unreadKey]);
  useEffect(() => {
    const t = setInterval(() => {
      if (AppState.currentState === 'active') void store.refresh();
    }, 20000);
    return () => clearInterval(t);
  }, [id]);

  // Quick reactions are emoji-only. Restore the existing short undo window.
  const { isPlus } = usePlus();
  const [favoriteHistory, setFavoriteHistory] = useState<{ key: string; ids: SignalId[] } | null>(
    null
  );
  const [quickSending, setQuickSending] = useState<SignalId | null>(null);
  const [quickWidth, setQuickWidth] = useState(0);
  const quickLock = useRef(false);
  const favoriteKey = store.me + '|' + today;
  useEffect(() => {
    if (!eligible || CIRCLE_PROTOTYPE || !store.me) return;
    let alive = true;
    const from = new Date(today);
    from.setDate(from.getDate() - 30);
    void (async () => {
      try {
        const { data, error } = await supabase
          .from('circle_signals')
          .select('signal')
          .eq('sender_id', store.me)
          .gte('sent_at', from.toISOString())
          .lt('sent_at', new Date(today).toISOString())
          .order('sent_at', { ascending: false })
          .limit(1000);
        if (!error && alive)
          setFavoriteHistory({
            key: favoriteKey,
            ids: (data || []).map((r) => r.signal as SignalId),
          });
      } catch {
        /* Fall back to current-day usage. */
      }
    })();
    return () => {
      alive = false;
    };
  }, [favoriteKey, eligible]);
  const favorites = favoriteSignals(
    favoriteHistory?.key === favoriteKey ? favoriteHistory.ids : [],
    store.sentSignals.filter((s) => Date.parse(s.at) >= today),
    isPlus
  );
  // Fit as many 44pt tap targets as the measured dock allows, then share the
  // remaining width evenly so there is no dead space beside Send Signal.
  const favoriteCount = quickWidth > 0 ? Math.max(1, Math.floor((quickWidth + 3) / 47)) : 4;
  const visibleFavorites = favorites.slice(0, favoriteCount);
  const quickSend = async (sig: SignalId) => {
    if (quickLock.current || !canSignal(store, id) || (!isPlus && isPlusSignal(sig))) return;
    if (
      store.sentSignals
        .filter((s) => Date.parse(s.at) >= today)
        .reduce((n, s) => n + s.friendIds.length, 0) >= 20
    ) {
      Alert.alert(
        tr('circleConversations.tryAgainTomorrow'),
        tr('circleConversations.signalLimitToday')
      );
      return;
    }
    if (
      store.sentSignals.filter(
        (s) => Date.parse(s.at) > Date.now() - 3600e3 && s.friendIds.includes(id)
      ).length >= 3
    ) {
      Alert.alert(
        tr('circleConversations.tryAgainLater'),
        tr('circleConversations.signalHourlyLimit', { name: first })
      );
      return;
    }
    quickLock.current = true;
    setQuickSending(sig);
    Haptics.selectionAsync().catch(() => {});
    try {
      const n = await store.sendSignal([id], sig);
      if (n > 0) {
        recordKindness('signal', { signal: sig });
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      } else Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    } finally {
      quickLock.current = false;
      setQuickSending(null);
    }
  };
  const [sheet, setSheet] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const draftsRef = useRef<Record<string, Draft>>({});
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const sending = useRef(new Set<string>());
  const [sent, setSent] = useState<Record<string, true>>({});
  const putDraft = (id: string, d?: Draft) => {
    clearTimeout(timers.current[id]);
    delete timers.current[id];
    const n = { ...draftsRef.current };
    if (d) n[id] = d;
    else delete n[id];
    draftsRef.current = n;
    setDrafts(n);
  };
  const commit = async (id: string) => {
    const d = draftsRef.current[id];
    if (!d || sending.current.has(id)) return;
    putDraft(id);
    const m = store.friendMoods.find((x) => x.id === id);
    if (!m || !isActive(m) || m.myReaction) return;
    sending.current.add(id);
    setPending((p) => ({ ...p, [id]: true }));
    try {
      const ok = await store.react(id, d.e, d.style);
      if (ok) {
        recordKindness('reaction', { sharedAt: m.sharedAt });
        setSent((v) => ({ ...v, [id]: true }));
        setTimeout(
          () =>
            setSent((v) => {
              const n = { ...v };
              delete n[id];
              return n;
            }),
          2500
        );
      }
      Haptics.notificationAsync(
        ok ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error
      ).catch(() => {});
    } finally {
      sending.current.delete(id);
      setPending((p) => {
        const n = { ...p };
        delete n[id];
        return n;
      });
    }
  };
  const commitRef = useRef(commit);
  commitRef.current = commit;
  const choose = (m: FriendSharedMood, e: string, style: EmojiStyle = 'standard') => {
    if (m.myReaction || sending.current.has(m.id) || !isActive(m)) return;
    Haptics.selectionAsync().catch(() => {});
    putDraft(m.id, { e, style, until: Date.now() + UNDO_MS });
    timers.current[m.id] = setTimeout(() => void commitRef.current(m.id), UNDO_MS);
  };
  const undo = (id: string) => {
    putDraft(id);
    Haptics.selectionAsync().catch(() => {});
  };
  useEffect(() => {
    const flush = () => Object.keys(draftsRef.current).forEach((id) => void commitRef.current(id));
    const sub = AppState.addEventListener('change', (st) => {
      if (st !== 'active') flush();
    });
    return () => {
      sub.remove();
      flush();
    };
  }, []);
  const scroll = useRef<ScrollView>(null);
  const atBottom = useRef(true);
  const didInitial = useRef(false);
  const applyRange = (r: HistoryRange | null) => {
    setRange(r);
    setCalendar(false);
    setPicked(undefined);
    setLimit(40);
    setSheet(false);
    atBottom.current = true;
    didInitial.current = false;
  };
  const shown = items.slice(-limit);
  const rows = shown.filter((it) => it.kind !== 'myShare');
  let lastDay = '';
  const thread = !items.length ? (
    <View style={{ alignItems: 'center', gap: 8, paddingVertical: 22, paddingHorizontal: 20 }}>
      <PersonAvatar store={store} id={id} size={72} />
      <Text style={[cs.heading, { textAlign: 'center' }]}>
        {tr('circleConversations.nothingHereYet')}
      </Text>
      <Text style={[cs.muted, { textAlign: 'center', lineHeight: 18 }]}>
        {loadingHistory
          ? tr('circleConversations.loadingHistory')
          : failedHistory
            ? tr('circleConversations.loadEarlierFailed')
            : tr('circleConversations.noActivityForRange', {
                range: rangeLabel(range).toLowerCase(),
              })}
      </Text>
    </View>
  ) : (
    <View>
      {items.length > shown.length ? (
        <TouchableOpacity
          onPress={() => {
            atBottom.current = false;
            setLimit((l) => l + 40);
          }}
          accessibilityRole="button"
          style={{ alignSelf: 'center', paddingVertical: 8, paddingHorizontal: 14 }}
        >
          <Text style={{ color: CT.primary, fontWeight: '800', fontSize: 13 }}>
            {tr('circleConversations.showEarlier')}
          </Text>
        </TouchableOpacity>
      ) : null}
      <View
        onLayout={(e) => {
          setTw(e.nativeEvent.layout.width);
          setTrailHeight(e.nativeEvent.layout.height);
        }}
      >
        <JourneyTrail width={tw} height={trailHeight} rows={rows} anchors={anchors} />
        {(() => {
          const newest = [...rows]
            .reverse()
            .find((it) => it.kind === 'theirMood' || it.kind === 'myMood')?.key;
          const p = personFor(store, id);
          const them: Who = {
            initials: p?.initials || first[0] || '?',
            color: p?.color || '#B79CEB',
          };
          const me: Who = { initials: 'Y', color: CT.primary };
          return rows.map((it) => {
            const day = dayLabel(it.at);
            const sep = day !== lastDay;
            lastDay = day;
            const lit = highlight === it.key;
            const lane = laneOf(it),
              big = it.key === newest;
            let stop: React.ReactNode,
              label: React.ReactNode,
              chips: React.ReactNode = null,
              message: string | undefined;
            let size = NODE;
            let inlineTitle = '';
            if (it.kind === 'theirMood') {
              const m = it.mood;
              const selected = target?.key === it.key;
              size = big ? 60 : 48;
              stop = (
                <PathStop
                  mood={m.mood}
                  big={big}
                  isNew={newKeys.has(it.key)}
                  selected={(selected && active.length > 1) || lit}
                  who={them}
                  onPress={() => {
                    Haptics.selectionAsync().catch(() => {});
                    setPicked(it.key);
                  }}
                  a11y={
                    m.myReaction
                      ? tr('circleConversations.a11yTheirMoodWithReaction', {
                          name: first,
                          mood: moodLabel(m.mood),
                          time: clock(m.sharedAt),
                          emoji: m.myReaction,
                        })
                      : tr('circleConversations.a11yTheirMood', {
                          name: first,
                          mood: moodLabel(m.mood),
                          time: clock(m.sharedAt),
                        })
                  }
                  hint={tr('circleConversations.a11yChooseMoodHint')}
                />
              );
              label = (
                <StopLabel
                  title={
                    big
                      ? tr('circleConversations.nameFeelsPrefix', { name: first })
                      : tr('circleConversations.nameFeltPrefix', { name: first })
                  }
                  mood={m.mood}
                  time={clock(m.sharedAt)}
                />
              );
              chips = drafts[m.id] ? (
                <UndoPill draft={drafts[m.id]} name={first} onUndo={() => undo(m.id)} />
              ) : m.myReaction && !m.myReactionMessage ? (
                <Pop trigger={m.myReaction}>
                  <ReactionChip
                    e={m.myReaction}
                    style={m.myReactionStyle}
                    who={me}
                    pending={pending[m.id]}
                    sent={sent[m.id]}
                    a11y={
                      tr('circleConversations.a11yYouReactedTo', {
                        reaction: REACTION_LABELS[m.myReaction] || m.myReaction,
                        name: first,
                        mood: moodLabel(m.mood),
                      }) + (pending[m.id] ? tr('circleConversations.a11ySendingSuffix') : '')
                    }
                  />
                </Pop>
              ) : null;
            } else if (it.kind === 'myMood') {
              const mine = store.myMoods.find((m) => m.id === it.moodId && m.active);
              size = big ? 60 : 48;
              const stopSharing = () => {
                if (!mine) return;
                Haptics.selectionAsync().catch(() => {});
                Alert.alert(
                  tr('circleConversations.stopSharingMoodTitle', { mood: moodLabel(it.mood) }),
                  tr('circleConversations.stopSharingMoodDetail'),
                  [
                    { text: tr('common.cancel'), style: 'cancel' },
                    {
                      text: tr('circleConversations.stopSharing'),
                      style: 'destructive',
                      onPress: () => store.stopSharing(mine.id),
                    },
                  ]
                );
              };
              stop = (
                <PathStop
                  mood={it.mood}
                  big={big}
                  isNew={newKeys.has(it.key)}
                  selected={lit}
                  who={me}
                  onLongPress={mine ? stopSharing : undefined}
                  hint={mine ? tr('circleConversations.a11yLongPressStopSharing') : undefined}
                  a11y={
                    tr('circleConversations.a11yYouFeltShared', { mood: moodLabel(it.mood) }) +
                    (it.sharedAt ? ', ' + clock(it.sharedAt) : '') +
                    '. ' +
                    tr('circleConversations.a11yPersonReactedAt', {
                      name: first,
                      reaction: REACTION_LABELS[it.emoji] || it.emoji,
                      time: clock(it.at),
                    })
                  }
                />
              );
              label = (
                <StopLabel
                  title={tr('circleConversations.youFeltPrefix')}
                  mood={it.mood}
                  time={clock(it.sharedAt || it.at)}
                />
              );
              message = it.message;
              chips = (
                <ReactionChip
                  e={it.emoji}
                  style={it.style}
                  who={them}
                  a11y={tr('circleConversations.a11yPersonReacted', {
                    name: first,
                    reaction: REACTION_LABELS[it.emoji] || it.emoji,
                  })}
                />
              );
            } else if (it.kind === 'signal') {
              const sg = signalById(it.signal.signal);
              stop = (
                <View
                  accessible
                  accessibilityLabel={tr('circleConversations.a11yPersonSentSignal', {
                    name: first,
                    signal: sg.label,
                    time: clock(it.at),
                  })}
                >
                  <SignalStop emoji={sg.emoji} lit={lit} />
                </View>
              );
              message = it.signal.message;
              inlineTitle = first + ' · ' + sg.label;
            } else if (it.kind === 'myReactionMessage') {
              stop = (
                <View
                  style={{
                    width: NODE,
                    height: NODE,
                    borderRadius: NODE / 2,
                    backgroundColor: '#F0E9F8',
                    borderWidth: 2,
                    borderColor: CT.primary,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Emoji e={it.emoji} style={it.style} size={24} />
                </View>
              );
              inlineTitle = tr('circleConversations.youReactionShort', {
                reaction: reactionShortLabel(it.emoji),
              });
              message = it.message;
            } else if (it.kind === 'sentSignal') {
              const sg = signalById(it.signal);
              stop = (
                <View
                  accessible
                  accessibilityLabel={tr('circleConversations.a11yYouSentSignal', {
                    signal: sg.label,
                    time: clock(it.at),
                  })}
                >
                  <SignalStop emoji={sg.emoji} mine />
                </View>
              );
              message = it.message;
              inlineTitle =
                it.signal === 'hug'
                  ? tr('circleConversations.youSentHug')
                  : it.signal === 'sunshine'
                    ? tr('circleConversations.youSentSunshine')
                    : tr('circleConversations.youSignalShort', { signal: sg.label });
            }
            const centered = lane === 'C',
              incoming = lane === 'L';
            const showDay = sep && start !== localDay(new Date(end - 1));
            return (
              <React.Fragment key={it.key}>
                {showDay ? <JourneyDay day={day} /> : null}
                <View
                  onLayout={(e) => {
                    const { y, height } = e.nativeEvent.layout;
                    track(it.key, y, height, centered ? ROW_PAD + size / 2 : height / 2);
                  }}
                  style={{ paddingVertical: ROW_PAD, minHeight: NODE + ROW_PAD * 2 }}
                >
                  {centered ? (
                    <View style={{ alignItems: 'center', gap: 5, paddingHorizontal: 30 }}>
                      {stop}
                      <View
                        style={{
                          backgroundColor: '#FBF9FB',
                          borderRadius: 12,
                          paddingHorizontal: 8,
                          paddingVertical: 3,
                          maxWidth: '100%',
                        }}
                      >
                        {label}
                      </View>
                      {chips}
                      {message ? (
                        <View
                          style={{
                            alignSelf: 'flex-start',
                            maxWidth: '90%',
                            borderRadius: 18,
                            backgroundColor: '#fff',
                            paddingHorizontal: 12,
                            paddingVertical: 9,
                          }}
                        >
                          <Text style={{ fontSize: 15, lineHeight: 21, color: CT.ink }}>
                            {message}
                          </Text>
                          <Text style={{ fontSize: 12, color: CT.muted, marginTop: 4 }}>
                            {first} · {clock(it.at)}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  ) : (
                    <View
                      style={{
                        flexDirection: incoming ? 'row' : 'row-reverse',
                        alignItems: 'center',
                        gap: 8,
                        paddingHorizontal: 2,
                      }}
                    >
                      {stop}
                      <View
                        style={{
                          maxWidth: '82%',
                          minWidth: 0,
                          flexShrink: 1,
                          alignItems: incoming ? 'flex-start' : 'flex-end',
                          gap: 3,
                        }}
                      >
                        <View
                          style={{
                            backgroundColor: incoming ? '#FFFFFF' : '#F1EAF8',
                            borderRadius: 18,
                            paddingHorizontal: 12,
                            paddingVertical: message ? 9 : 8,
                            borderWidth: 1,
                            borderColor: incoming ? '#F0EDF1' : '#E9DFF1',
                          }}
                        >
                          <Text style={{ fontSize: 13, fontWeight: '800', color: CT.ink }}>
                            {inlineTitle}
                          </Text>
                          {message ? (
                            <Text
                              style={{ fontSize: 15, lineHeight: 21, color: CT.ink, marginTop: 4 }}
                            >
                              {message}
                            </Text>
                          ) : null}
                        </View>
                        <Text
                          style={{
                            fontSize: 12,
                            color: CT.muted,
                            paddingHorizontal: 3,
                            backgroundColor: '#FBF9FB',
                            borderRadius: 6,
                          }}
                        >
                          {clock(it.at)}
                        </Text>
                      </View>
                    </View>
                  )}
                </View>
              </React.Fragment>
            );
          });
        })()}
      </View>
    </View>
  );

  const isFriend = canSignal(store, id);
  const checkin = isFriend && !familyFriend(store, id) ? <CheckinButton id={id} compact /> : null;
  const host = <KindnessCelebrationHost friendCount={store.friends.length} />;
  const canReact = !!target && !target.mood.myReaction;
  const tile = {
    width: 44,
    height: 44,
    borderRadius: 15,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: '#F4F5F4',
  };
  const signalPill = isFriend ? (
    <SignalCTA onPress={onSend} compact inline label={tr('circleConversations.sendSignalCTA')} />
  ) : null;
  const bar = (
    <View
      style={{
        backgroundColor: '#fff',
        borderRadius: 20,
        padding: 7,
        gap: 5,
        borderWidth: 1,
        borderColor: CT.line,
      }}
    >
      <Text style={{ fontSize: 12, fontWeight: '700', color: CT.muted, paddingHorizontal: 3 }}>
        {canReact && target
          ? tr('circleConversations.reactToMood', {
              name: first,
              mood: moodLabel(target.mood.mood),
            })
          : isFriend
            ? tr('circleConversations.quickSignals')
            : tr('circleConversations.youReactedToPersonsMood', { name: first })}
      </Text>
      <View
        style={{
          flexDirection: fontScale > 1.5 ? 'column' : 'row',
          alignItems: fontScale > 1.5 ? 'stretch' : 'center',
          gap: 6,
        }}
      >
        {canReact && target ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            style={fontScale > 1.5 ? undefined : { flex: 1 }}
            contentContainerStyle={{ gap: 3, alignItems: 'center', paddingVertical: 1 }}
          >
            {MOOD_REACTIONS[target.mood.mood].map((e) => (
              <TouchableOpacity
                key={e}
                disabled={!!pending[target.mood.id]}
                onPress={() => choose(target.mood, e)}
                accessibilityRole="button"
                accessibilityLabel={tr('circleConversations.a11yReactEmoji', {
                  reaction: reactionShortLabel(e),
                })}
                accessibilityState={{
                  selected: drafts[target.mood.id]?.e === e,
                  disabled: !!pending[target.mood.id],
                }}
                style={[
                  tile,
                  { backgroundColor: drafts[target.mood.id]?.e === e ? CT.primarySoft : '#F4F5F4' },
                ]}
              >
                <Text style={{ fontSize: 25 }}>{e}</Text>
              </TouchableOpacity>
            ))}
            <TouchableOpacity
              disabled={!!pending[target.mood.id]}
              onPress={() => setSheet(true)}
              accessibilityRole="button"
              accessibilityLabel={
                isPlus
                  ? tr('circleConversations.moreReactions')
                  : tr('circleConversations.moreReactionsPlus')
              }
              style={tile}
            >
              <Ionicons name="add" size={23} color={CT.primary} />
              {!isPlus ? (
                <Ionicons
                  name="lock-closed"
                  size={9}
                  color={CT.muted}
                  style={{ position: 'absolute', right: 4, top: 4 }}
                />
              ) : null}
            </TouchableOpacity>
          </ScrollView>
        ) : isFriend ? (
          <View
            onLayout={(e) => setQuickWidth(e.nativeEvent.layout.width)}
            style={{
              flex: fontScale > 1.5 ? undefined : 1,
              minWidth: 0,
              flexDirection: 'row',
              gap: 3,
              alignItems: 'center',
              paddingVertical: 1,
            }}
          >
            {visibleFavorites.map((sig) => {
              const sg = signalById(sig);
              return (
                <TouchableOpacity
                  key={sig}
                  disabled={!!quickSending}
                  onPress={() => void quickSend(sig)}
                  accessibilityRole="button"
                  accessibilityLabel={tr('circleConversations.a11ySendSignalTo', {
                    signal: sg.label,
                    name: first,
                  })}
                  accessibilityState={{ disabled: !!quickSending }}
                  style={[
                    tile,
                    {
                      width: undefined,
                      flex: 1,
                      minWidth: 0,
                      opacity: quickSending && quickSending !== sig ? 0.55 : 1,
                    },
                  ]}
                >
                  {quickSending === sig ? (
                    <ActivityIndicator color={CT.primary} />
                  ) : (
                    <Text style={{ fontSize: 25 }}>{sg.emoji}</Text>
                  )}
                </TouchableOpacity>
              );
            })}
          </View>
        ) : null}
        {signalPill}
      </View>
      {target ? (
        <EmojiPickerSheet
          visible={sheet}
          mood={target.mood.mood}
          title={tr('circleConversations.reactToMood', {
            name: first,
            mood: moodLabel(target.mood.mood),
          })}
          onClose={() => setSheet(false)}
          onPick={(e, st) => {
            setSheet(false);
            choose(target.mood, e, st);
          }}
        />
      ) : null}
    </View>
  );
  const dateControl = (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={tr('circleConversations.a11yChangeHistoryDate', {
        range: rangeLabel(range),
      })}
      onPress={() => setCalendar(true)}
      style={{
        alignSelf: 'center',
        flexDirection: 'row',
        alignItems: 'center',
        gap: 7,
        backgroundColor: '#fff',
        borderRadius: 18,
        paddingHorizontal: 14,
        minHeight: 36,
        marginBottom: 6,
      }}
    >
      <Ionicons name="calendar-outline" size={16} color={CT.primary} />
      <Text style={{ fontSize: 14, fontWeight: '900', color: CT.ink }}>{rangeLabel(range)}</Text>
      <Ionicons name="chevron-down" size={14} color={CT.muted} />
    </TouchableOpacity>
  );
  const historyStatus = loadingHistory ? (
    <ActivityIndicator color={CT.primary} />
  ) : failedHistory ? (
    <TouchableOpacity
      accessibilityRole="button"
      onPress={() => setRetry((n) => n + 1)}
      style={{ padding: 8, alignItems: 'center' }}
    >
      <Text style={{ color: CT.primary, fontWeight: '800' }}>
        {tr('circleConversations.loadEarlierFailedRetry')}
      </Text>
    </TouchableOpacity>
  ) : null;
  const picker = (
    <HistoryCalendar
      visible={calendar}
      value={range}
      onClose={() => setCalendar(false)}
      onApply={applyRange}
    />
  );
  const header = (
    <>
      <ConversationHeader id={id} onBack={onBack} onInfo={onInfo} checkin={checkin} />
      {dateControl}
    </>
  );
  if (!fill)
    return (
      <View style={{ gap: 12 }}>
        {header}
        <OfflineBanner />
        {historyStatus}
        {thread}
        {bar}
        {host}
        {picker}
      </View>
    );
  return (
    <View style={{ flex: 1 }}>
      <View
        style={{
          paddingHorizontal: padding - 6,
          paddingTop: 4,
          borderBottomWidth: 1,
          borderBottomColor: CT.line,
        }}
      >
        {header}
      </View>
      <ScrollView
        ref={scroll}
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingHorizontal: padding, paddingVertical: 12, gap: 10 }}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={64}
        onScroll={(e) => {
          const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
          atBottom.current = contentOffset.y + layoutMeasurement.height >= contentSize.height - 80;
        }}
        onContentSizeChange={() => {
          if (!didInitial.current && tw > 0) {
            didInitial.current = true;
            scroll.current?.scrollToEnd({ animated: false });
          } else if (atBottom.current) scroll.current?.scrollToEnd({ animated: true });
        }}
      >
        <OfflineBanner />
        {historyStatus}
        {thread}
      </ScrollView>
      <View
        style={{ paddingHorizontal: Math.max(4, padding - 12), paddingTop: 4, paddingBottom: 6 }}
      >
        {bar}
      </View>
      {host}
      {picker}
    </View>
  );
}
