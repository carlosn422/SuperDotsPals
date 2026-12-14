import { useMemo, useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { CircleGroup, CircleMood, MOOD_TINTS, moodLabel } from './LittleSignalsData';
import { CircleStore, canSignal, familyFriend, useCircle } from './CircleStore';
import { CT, EmptyState, MoodPalThumb } from './CircleComponents';
import {
  Conversation,
  PersonAvatar,
  ago,
  conversationsFor,
  firstName,
  latestMood,
  markPersonRead,
  personName,
} from './CircleConversations';
import { CheckinButton } from './CircleCheckin';
import { type StringKey, t as tr } from './i18n';

const GREEN = '#2E9A6B',
  FILL: CircleMood[] = ['Joyful', 'Calm', 'Tired'];
type Filter = 'All' | 'People' | 'Groups';
const tap = () => {
  Haptics.selectionAsync().catch(() => {});
};

function GroupPals({ store, g }: { store: CircleStore; g: CircleGroup }) {
  const moods = g.memberIds
    .map((id) => latestMood(store, id)?.mood)
    .filter(Boolean) as CircleMood[];
  const shown = [...moods, ...FILL].slice(0, Math.max(2, Math.min(3, g.memberIds.length)));
  const pos = [
    { left: 0, top: 2 },
    { right: 0, top: 2 },
    { left: 9, bottom: 0 },
  ];
  return (
    <View style={{ width: 44, height: 44 }}>
      {shown.map((m, i) => (
        <View
          key={i}
          style={[
            {
              position: 'absolute',
              width: 27,
              height: 27,
              borderRadius: 14,
              borderWidth: 2,
              borderColor: '#fff',
              backgroundColor: MOOD_TINTS[m].tint,
              alignItems: 'center',
              justifyContent: 'center',
            },
            pos[i],
          ]}
        >
          <MoodPalThumb mood={m} size={22} />
        </View>
      ))}
    </View>
  );
}
const Check = ({ on }: { on: boolean }) =>
  on ? (
    <View
      style={{
        width: 26,
        height: 26,
        borderRadius: 13,
        backgroundColor: GREEN,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Ionicons name="checkmark" size={16} color="#fff" />
    </View>
  ) : (
    <View style={{ width: 26 }} />
  );
const Dot = () => (
  <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: '#FF5A7A' }} />
);

type Props = {
  onAdd: () => void;
  onOpen: (id: string) => void;
  onSignal: (ids: string[]) => void;
  onGroup: (id: string) => void;
};
/** Circle home: groups and people as one list of rows. Tapping a group opens its members right under it. */
export default function CircleList({ onAdd, onOpen, onSignal, onGroup }: Props) {
  const store = useCircle();
  const [filter, setFilter] = useState<Filter>('All');
  const [open, setOpen] = useState<string | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const { order, conv } = useMemo(() => {
    const list = conversationsFor(store);
    const conv = new Map(list.map((c) => [c.id, c]));
    const seen = new Set<string>();
    const order: string[] = [];
    const add = (id: string) => {
      if (!seen.has(id)) {
        seen.add(id);
        order.push(id);
      }
    };
    list.filter((c) => c.unread).forEach((c) => add(c.id));
    list.forEach((c) => add(c.id));
    store.friends.forEach((f) => add(f.id));
    return { order, conv };
  }, [store]);
  // Two friends with the same first name get their surname initial ("Bonnie N.") so they can be told apart.
  const dupFirst = useMemo(() => {
    const c = new Map<string, number>();
    order.forEach((id) => {
      const f = firstName(personName(store, id).name);
      c.set(f, (c.get(f) || 0) + 1);
    });
    return new Set([...c].filter(([, n]) => n > 1).map(([f]) => f));
  }, [order, store]);
  const label = (id: string) => {
    const full = personName(store, id).name;
    const parts = full.trim().split(/\s+/);
    return dupFirst.has(firstName(full)) && parts.length > 1
      ? firstName(full) + ' ' + parts[parts.length - 1][0] + '.'
      : firstName(full);
  };
  const fresh = order.filter((id) => conv.get(id)?.unread);
  if (!order.length && !store.groups.length)
    return (
      <EmptyState
        mood="Joyful"
        title={tr('circleList.emptyTitle')}
        detail={tr('circleList.emptyDetail')}
        action={tr('circleList.inviteFriends')}
        onAction={onAdd}
      />
    );

  const toggle = (ids: string[]) => {
    tap();
    setSel((s) => {
      const n = new Set(s);
      const all = ids.every((i) => n.has(i));
      ids.forEach((i) => (all ? n.delete(i) : n.add(i)));
      return n;
    });
  };
  const sub = (id: string, c?: Conversation) => {
    if (c?.unread)
      return {
        t: c.preview + (c.lastAt ? ' · ' + ago(c.lastAt) : ''),
        color: c.previewColor || CT.ink,
      };
    const lm = latestMood(store, id);
    if (lm)
      return {
        t: tr('circleList.feeling', { mood: moodLabel(lm.mood) }) + ' · ' + ago(lm.sharedAt),
        color: MOOD_TINTS[lm.mood].color,
      };
    return { t: c?.did || tr('circleList.noMoodToday'), color: CT.muted };
  };
  const person = (id: string, inGroup?: string, last?: boolean) => {
    const c = conv.get(id);
    const s = sub(id, c);
    const name = label(id);
    const isNew = !!c?.unread && !selecting;
    const on = sel.has(id);
    const canAsk = store.friends.some((f) => f.id === id) && !familyFriend(store, id);
    return (
      <View
        key={(inGroup || 'p') + id}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          paddingLeft: inGroup ? 28 : 0,
          borderBottomWidth: last ? 0 : 1,
          borderBottomColor: '#F0EEF2',
        }}
      >
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={name + ', ' + s.t + (isNew ? tr('circleList.newSuffix') : '')}
          accessibilityState={selecting ? { selected: on } : undefined}
          onPress={() => (selecting ? toggle([id]) : onOpen(id))}
          style={{
            flex: 1,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            paddingVertical: 10,
          }}
        >
          <PersonAvatar store={store} id={id} size={inGroup ? 38 : 44} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text
              numberOfLines={1}
              style={{ fontSize: 15, fontWeight: isNew ? '900' : '800', color: CT.ink }}
            >
              {name}
            </Text>
            <Text numberOfLines={1} style={{ fontSize: 12.5, fontWeight: '700', color: s.color }}>
              {s.t}
            </Text>
          </View>
          {isNew ? <Dot /> : null}
          {selecting ? <Check on={on} /> : null}
        </TouchableOpacity>
        {selecting ? null : canAsk ? (
          <CheckinButton id={id} compact />
        ) : (
          <Ionicons name="chevron-forward" size={18} color={CT.muted} />
        )}
      </View>
    );
  };
  const group = (g: CircleGroup, last: boolean) => {
    const isOpen = open === g.id && !selecting;
    const n = g.memberIds.length;
    const picked = g.memberIds.filter((i) => sel.has(i)).length;
    const lm = g.memberIds
      .map((id) => ({ id, m: latestMood(store, id) }))
      .filter((x) => x.m)
      .sort((a, b) => b.m!.sharedAt.localeCompare(a.m!.sharedAt))[0];
    const isNew = !selecting && g.memberIds.some((id) => conv.get(id)?.unread);
    const count = tr(n === 1 ? 'circleList.person' : 'circleList.people', { n });
    const detail = selecting
      ? picked
        ? tr('circleList.pickedOf', { picked, n })
        : count
      : count +
        (lm
          ? ' · ' + tr('circleList.felt', { name: label(lm.id), mood: moodLabel(lm.m!.mood) })
          : '');
    return (
      <View
        key={g.id}
        style={{ borderBottomWidth: last && !isOpen ? 0 : 1, borderBottomColor: '#F0EEF2' }}
      >
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={
            tr('circleList.groupA11y', { name: g.name, detail }) +
            (isNew ? tr('circleList.newSuffix') : '')
          }
          accessibilityState={selecting ? { selected: !!n && picked === n } : { expanded: isOpen }}
          onPress={() => {
            if (selecting) {
              if (n) toggle(g.memberIds);
              return;
            }
            tap();
            setOpen(isOpen ? null : g.id);
          }}
          onLongPress={() => onGroup(g.id)}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 }}
        >
          <GroupPals store={store} g={g} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text numberOfLines={1} style={{ fontSize: 15, fontWeight: '800', color: CT.ink }}>
              {g.name}
            </Text>
            <Text numberOfLines={1} style={{ fontSize: 12.5, fontWeight: '700', color: CT.muted }}>
              {detail}
            </Text>
          </View>
          {isNew ? <Dot /> : null}
          {selecting ? (
            <Check on={!!n && picked === n} />
          ) : (
            <Ionicons name={isOpen ? 'chevron-up' : 'chevron-down'} size={18} color={CT.muted} />
          )}
        </TouchableOpacity>
        {isOpen ? (
          <View>
            {g.memberIds.map((id) => person(id, g.id))}
            <View
              style={{
                flexDirection: 'row',
                gap: 8,
                paddingLeft: 28,
                paddingTop: 8,
                paddingBottom: 12,
              }}
            >
              {n ? (
                <TouchableOpacity
                  accessibilityRole="button"
                  onPress={() => {
                    tap();
                    onSignal(g.memberIds);
                  }}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 5,
                    paddingVertical: 8,
                    paddingHorizontal: 12,
                    borderRadius: 16,
                    backgroundColor: '#FFE8EE',
                  }}
                >
                  <Ionicons name="sparkles" size={14} color="#B3365A" />
                  <Text style={{ fontSize: 13, fontWeight: '800', color: '#B3365A' }}>
                    {tr('circleList.signalGroup')}
                  </Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity
                  accessibilityRole="button"
                  onPress={() => {
                    tap();
                    onAdd();
                  }}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 5,
                    paddingVertical: 8,
                    paddingHorizontal: 12,
                    borderRadius: 16,
                    backgroundColor: '#EAF7F0',
                  }}
                >
                  <Ionicons name="add" size={16} color={GREEN} />
                  <Text style={{ fontSize: 13, fontWeight: '800', color: GREEN }}>
                    {tr('circleList.addFriend')}
                  </Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity
                accessibilityRole="button"
                onPress={() => {
                  tap();
                  onGroup(g.id);
                }}
                style={{
                  paddingVertical: 8,
                  paddingHorizontal: 12,
                  borderRadius: 16,
                  backgroundColor: '#F1EFF4',
                }}
              >
                <Text style={{ fontSize: 13, fontWeight: '800', color: '#4A4560' }}>
                  {tr('circleList.editGroup')}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : null}
      </View>
    );
  };
  const showGroups = filter !== 'People' && store.groups.length > 0,
    showPeople = filter !== 'Groups';
  const count = sel.size;
  const people = selecting ? order.filter((id) => canSignal(store, id)) : order;
  return (
    <View
      style={{
        backgroundColor: '#fff',
        borderRadius: 23,
        paddingHorizontal: 16,
        paddingTop: 12,
        paddingBottom: selecting ? 14 : 4,
        shadowColor: '#1E1432',
        shadowOpacity: 0.06,
        shadowRadius: 14,
        shadowOffset: { width: 0, height: 5 },
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 24 }}>
        <Text
          accessibilityRole="header"
          style={{ flex: 1, fontSize: 11, fontWeight: '900', letterSpacing: 1.2, color: '#7A6FA0' }}
        >
          {selecting ? tr('circleList.headerPickWhoGetsIt') : tr('circleList.headerYourPeople')}
        </Text>
        {!selecting && fresh.length ? (
          <TouchableOpacity
            accessibilityRole="button"
            hitSlop={10}
            onPress={() => {
              tap();
              fresh.forEach((id) => markPersonRead(store, id));
            }}
          >
            <Text style={{ fontSize: 13, fontWeight: '900', color: CT.muted }}>
              {tr('circleList.markRead')}
            </Text>
          </TouchableOpacity>
        ) : null}
        {order.length ? (
          <TouchableOpacity
            accessibilityRole="button"
            hitSlop={10}
            onPress={() => {
              tap();
              setSelecting((s) => !s);
              setSel(new Set());
            }}
          >
            <Text style={{ fontSize: 14, fontWeight: '900', color: GREEN }}>
              {selecting ? tr('common.cancel') : tr('circleList.selectAction')}
            </Text>
          </TouchableOpacity>
        ) : null}
      </View>
      {store.groups.length && order.length ? (
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 8, marginBottom: 2 }}>
          {(['All', 'People', 'Groups'] as Filter[]).map((f) => (
            <TouchableOpacity
              key={f}
              accessibilityRole="button"
              accessibilityState={{ selected: filter === f }}
              onPress={() => {
                tap();
                setFilter(f);
              }}
              style={{
                paddingVertical: 6,
                paddingHorizontal: 14,
                borderRadius: 16,
                backgroundColor: filter === f ? CT.primary : '#F1EFF4',
              }}
            >
              <Text
                style={{
                  fontSize: 13,
                  fontWeight: '800',
                  color: filter === f ? '#fff' : '#4A4560',
                }}
              >
                {tr(('circleList.filter' + f) as StringKey)}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      ) : null}
      {showGroups
        ? store.groups.map((g, i) => group(g, !showPeople && i === store.groups.length - 1))
        : null}
      {showPeople ? people.map((id, i) => person(id, undefined, i === people.length - 1)) : null}
      {showPeople && !order.length ? (
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={tr('circleList.inviteFriend')}
          onPress={() => {
            tap();
            onAdd();
          }}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 }}
        >
          <View
            style={{
              width: 44,
              height: 44,
              borderRadius: 22,
              backgroundColor: '#EAF7F0',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Ionicons name="add" size={24} color={GREEN} />
          </View>
          <Text style={{ flex: 1, fontSize: 15, fontWeight: '800', color: GREEN }}>
            Invite a friend
          </Text>
        </TouchableOpacity>
      ) : null}
      {selecting ? (
        <TouchableOpacity
          accessibilityRole="button"
          disabled={!count}
          onPress={() => {
            onSignal([...sel]);
            setSelecting(false);
            setSel(new Set());
          }}
          style={{
            marginTop: 12,
            height: 50,
            borderRadius: 25,
            backgroundColor: count ? GREEN : '#BFDCCD',
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
          }}
        >
          <Ionicons name="sparkles" size={18} color="#fff" />
          <Text style={{ color: '#fff', fontSize: 16, fontWeight: '900' }}>
            {count
              ? tr('circleList.sendSignalTo', { n: count })
              : tr('circleList.tapPeopleOrGroups')}
          </Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}
