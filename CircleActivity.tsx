import { useMemo, useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import {
  CircleMood,
  MOOD_REACTIONS,
  SignalId,
  moodLabel,
  signalById,
  timeAgo,
} from './LittleSignalsData';
import { activeFriendMoods, familyFriend, friendName, isMoodNew, useCircle } from './CircleStore';
import { Avatar, CCard, CT, EmptyState, MoodPalThumb, cs } from './CircleComponents';
import { t as tr } from './i18n';

type Item = {
  key: string;
  kind: 'signal' | 'mood' | 'reaction' | 'request';
  at: string;
  unread: boolean;
  friendId?: string;
  title: string;
  emoji?: string;
  mood?: CircleMood;
  initials?: string;
  color?: string;
  moodId?: string;
  myReaction?: string;
  signal?: SignalId;
  markRead: () => void;
};
type Nav = { push: (r: any) => void };

function dayGroup(iso: string) {
  const d = new Date(iso),
    t = new Date();
  t.setHours(0, 0, 0, 0);
  if (d >= t) return tr('circleActivity.today');
  const y = new Date(t.getTime() - 864e5);
  return d >= y ? tr('circleActivity.yesterday') : tr('circleActivity.earlier');
}

/** One inbox for everything people shared with you in Circle: Signals, moods, reactions and friend requests. */
export default function CircleActivity({ nav }: { nav: Nav }) {
  const store = useCircle();
  const [sent, setSent] = useState<Record<string, string>>({});
  const person = (id: string) => store.friends.find((f) => f.id === id) || familyFriend(store, id);
  const items = useMemo(() => {
    const list: Item[] = [];
    store.signals.forEach((s) => {
      const sig = signalById(s.signal);
      if (!sig) return;
      const p = person(s.friendId);
      list.push({
        key: 's' + s.id,
        kind: 'signal',
        at: s.at,
        unread: !s.seen,
        friendId: s.friendId,
        title: tr('circleActivity.sentSignal', {
          name: friendName(store, s.friendId),
          signal: sig.label.toLowerCase(),
        }),
        emoji: sig.emoji,
        initials: p?.initials,
        color: p?.color,
        signal: s.signal,
        markRead: () => store.markSignalSeen(s.id),
      });
    });
    activeFriendMoods(store).forEach((m) =>
      list.push({
        key: 'm' + m.id,
        kind: 'mood',
        at: m.sharedAt,
        unread: isMoodNew(store, m),
        friendId: m.friendId,
        title: tr('circleActivity.friendFeels', {
          name: friendName(store, m.friendId),
          mood: moodLabel(m.mood),
        }),
        mood: m.mood,
        moodId: m.id,
        myReaction: m.myReaction,
        markRead: () => store.markMoodSeen(m.id),
      })
    );
    store.inbox.forEach((n) =>
      list.push({
        key: 'r' + n.id,
        kind: 'reaction',
        at: n.at,
        unread: !n.read,
        friendId: n.friendId,
        title: tr('circleActivity.reactedMood', { name: n.name, mood: moodLabel(n.mood) }),
        emoji: n.emoji,
        initials: person(n.friendId)?.initials,
        color: person(n.friendId)?.color,
        markRead: () => store.markReactionRead(n.id),
      })
    );
    store.requests
      .filter((r) => r.direction === 'incoming' && r.status === 'pending')
      .forEach((r) =>
        list.push({
          key: 'q' + r.id,
          kind: 'request',
          at: r.sentAt,
          unread: true,
          title: tr('circleActivity.wantsToJoinCircle', { name: r.name }),
          initials: r.initials,
          color: r.color,
          markRead: () => {},
        })
      );
    return list
      .filter((i) => i.kind === 'request' || Date.parse(i.at) > Date.now() - 864e5)
      .sort((a, b) => b.at.localeCompare(a.at));
  }, [
    store.signals,
    store.friendMoods,
    store.inbox,
    store.requests,
    store.friends,
    store.seenMoodIds,
    store.moodsSeenAt,
  ]);
  const unread = items.filter((i) => i.unread && i.kind !== 'request').length;
  const markAll = () => {
    store.markSignalsSeen();
    store.markMoodsSeen();
    store.inbox.filter((n) => !n.read).forEach((n) => store.markReactionRead(n.id));
  };
  const groups = (
    [
      tr('circleActivity.today'),
      tr('circleActivity.yesterday'),
      tr('circleActivity.earlier'),
    ] as const
  )
    .map((g) => ({ g, list: items.filter((i) => dayGroup(i.at) === g) }))
    .filter((x) => x.list.length);

  const open = (i: Item) => {
    i.markRead();
    if (i.kind === 'request') nav.push({ name: 'requests' });
    else if (i.friendId)
      nav.push({ name: 'chat', id: i.friendId, focus: i.key[0] === 'r' ? undefined : i.key });
  };
  const cheer = async (i: Item, emoji: string) => {
    if (!i.moodId) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setSent((s) => ({ ...s, [i.key]: emoji }));
    i.markRead();
    const ok = await store.react(i.moodId, emoji);
    if (!ok)
      setSent((s) => {
        const n = { ...s };
        delete n[i.key];
        return n;
      });
  };

  return (
    <View style={{ gap: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Text style={[cs.rowSub, { flex: 1, fontSize: 15 }]}>
          {unread
            ? unread === 1
              ? tr('circleActivity.newCountSingular')
              : tr('circleActivity.newCountPlural', { count: unread })
            : tr('circleActivity.allCaughtUp')}
        </Text>
        {unread ? (
          <TouchableOpacity
            accessibilityRole="button"
            onPress={markAll}
            style={{
              paddingHorizontal: 14,
              paddingVertical: 9,
              borderRadius: 18,
              backgroundColor: CT.primarySoft,
            }}
          >
            <Text style={{ color: CT.primary, fontWeight: '900' }}>
              {tr('circleActivity.markAllRead')}
            </Text>
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={tr('circleActivity.notificationSettings')}
          onPress={() => nav.push({ name: 'notifications' })}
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
          <Ionicons name="settings-outline" size={21} color={CT.ink} />
        </TouchableOpacity>
      </View>
      {!items.length ? (
        <EmptyState
          mood="Calm"
          title={tr('circleActivity.emptyTitle')}
          detail={tr('circleActivity.emptyDetail')}
          action={tr('circleActivity.sendSignal')}
          onAction={() => nav.push({ name: 'send' })}
        />
      ) : null}
      {groups.map(({ g, list }) => (
        <View key={g} style={{ gap: 8 }}>
          <Text style={[cs.rowTitle, { fontSize: 17 }]} accessibilityRole="header">
            {g}
          </Text>
          <CCard style={{ paddingVertical: 4, gap: 0 }}>
            {list.map((i, n) => {
              const reacted = sent[i.key] || i.myReaction;
              return (
                <View
                  key={i.key}
                  style={{
                    paddingVertical: 12,
                    borderTopWidth: n ? 1 : 0,
                    borderTopColor: '#EEF2F1',
                    gap: 10,
                  }}
                >
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel={
                      (i.unread ? tr('circleActivity.a11yNew') : '') +
                      i.title +
                      ', ' +
                      timeAgo(i.at)
                    }
                    onPress={() => open(i)}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}
                  >
                    <View>
                      {i.mood ? (
                        <MoodPalThumb mood={i.mood} size={48} />
                      ) : (
                        <View>
                          <Avatar
                            initials={i.initials || '?'}
                            color={i.color || '#B79CEB'}
                            size={48}
                          />
                          {i.emoji ? (
                            <View
                              style={{
                                position: 'absolute',
                                right: -6,
                                bottom: -4,
                                width: 26,
                                height: 26,
                                borderRadius: 13,
                                backgroundColor: '#fff',
                                alignItems: 'center',
                                justifyContent: 'center',
                              }}
                            >
                              <Text style={{ fontSize: 16 }}>{i.emoji}</Text>
                            </View>
                          ) : null}
                        </View>
                      )}
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text
                        style={[
                          cs.rowTitle,
                          { fontSize: 16, fontWeight: i.unread ? '900' : '700' },
                        ]}
                        numberOfLines={2}
                      >
                        {i.title}
                      </Text>
                      <Text style={cs.rowSub}>{timeAgo(i.at)}</Text>
                    </View>
                    {i.unread ? (
                      <View
                        accessibilityElementsHidden
                        style={{
                          width: 11,
                          height: 11,
                          borderRadius: 6,
                          backgroundColor: CT.danger,
                        }}
                      />
                    ) : (
                      <Ionicons name="chevron-forward" size={18} color="#9AA9A3" />
                    )}
                  </TouchableOpacity>
                  {i.kind === 'mood' && i.mood ? (
                    <View style={{ flexDirection: 'row', gap: 8, marginLeft: 60 }}>
                      {reacted ? (
                        <Text style={[cs.rowSub, { fontWeight: '800', paddingVertical: 8 }]}>
                          {tr('circleActivity.youSent', { reaction: reacted })}
                        </Text>
                      ) : (
                        (MOOD_REACTIONS[i.mood] || [])
                          .slice(0, 3)
                          .map((e) => (
                            <Pill
                              key={e}
                              label={e}
                              onPress={() => void cheer(i, e)}
                              a11y={tr('circleActivity.reactA11y', { emoji: e })}
                            />
                          ))
                      )}
                      <Pill
                        icon="chatbubble-ellipses"
                        label={tr('circleActivity.chat')}
                        onPress={() => open(i)}
                      />
                    </View>
                  ) : null}
                  {i.kind === 'signal' && i.friendId ? (
                    <View style={{ flexDirection: 'row', gap: 8, marginLeft: 60 }}>
                      <Pill
                        icon="heart"
                        label={tr('circleActivity.sendBack')}
                        onPress={() => {
                          i.markRead();
                          nav.push({ name: 'send', friendId: i.friendId, locked: true });
                        }}
                      />
                      <Pill
                        icon="chatbubble-ellipses"
                        label={tr('circleActivity.chat')}
                        onPress={() => open(i)}
                      />
                    </View>
                  ) : null}
                  {i.kind === 'request' ? (
                    <View style={{ flexDirection: 'row', gap: 8, marginLeft: 60 }}>
                      <Pill
                        icon="person-add"
                        label={tr('circleActivity.review')}
                        onPress={() => open(i)}
                      />
                    </View>
                  ) : null}
                </View>
              );
            })}
          </CCard>
        </View>
      ))}
    </View>
  );
}

function Pill({
  label,
  icon,
  onPress,
  a11y,
}: {
  label: string;
  icon?: any;
  onPress: () => void;
  a11y?: string;
}) {
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={a11y || label}
      onPress={onPress}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        minHeight: 40,
        paddingHorizontal: 14,
        borderRadius: 20,
        backgroundColor: icon ? CT.primarySoft : '#F3F6F5',
      }}
    >
      {icon ? <Ionicons name={icon} size={16} color={CT.primary} /> : null}
      <Text style={{ fontSize: icon ? 15 : 20, fontWeight: '900', color: CT.primary }}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}
