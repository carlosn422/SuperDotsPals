import { useState } from 'react';
import { ActivityIndicator, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { CIRCLE_MOODS, CircleMood, MOOD_TINTS, moodLabel } from './LittleSignalsData';
import { askedCheckin, incomingCheckins, useCircle } from './CircleStore';
import {
  CCard,
  CHeading,
  CT,
  Chip,
  EmptyState,
  MoodPalThumb,
  ToggleRow,
  cs,
} from './CircleComponents';
import { personName } from './CircleConversations';
import { t as tr } from './i18n';

const first = (n: string) => n.split(/[\s·]/)[0] || n;

/** "Check in" on a friend: one tap asks how they are. Shows "Asked" until they answer, so they never get a second push. */
export function CheckinButton({ id, compact }: { id: string; compact?: boolean }) {
  const store = useCircle();
  const asked = askedCheckin(store, id);
  const name = first(personName(store, id).name);
  return (
    <TouchableOpacity
      disabled={asked}
      accessibilityRole="button"
      accessibilityLabel={
        asked ? tr('circleCheckin.askedA11y', { name }) : tr('circleCheckin.checkInOn', { name })
      }
      onPress={() => {
        Haptics.selectionAsync().catch(() => {});
        store.askCheckin(id);
      }}
      hitSlop={compact ? 8 : undefined}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: compact ? 4 : 6,
        marginTop: compact ? 0 : 10,
        paddingVertical: compact ? 7 : 10,
        paddingHorizontal: compact ? 12 : 18,
        borderRadius: 22,
        backgroundColor: asked ? '#EAF7F0' : CT.primary,
      }}
    >
      <Ionicons
        name={asked ? 'checkmark' : 'hand-left-outline'}
        size={compact ? 14 : 16}
        color={asked ? '#2E9A6B' : '#fff'}
      />
      <Text
        style={{
          fontSize: compact ? 13 : 15,
          fontWeight: '900',
          color: asked ? '#2E9A6B' : '#fff',
        }}
      >
        {asked ? tr('circleCheckin.asked') : tr('circleCheckin.checkIn')}
      </Text>
    </TouchableOpacity>
  );
}

/** Friends who asked how I am, on Circle home. */
export function IncomingCheckins({ onOpen }: { onOpen: (id: string) => void }) {
  const store = useCircle();
  const list = incomingCheckins(store);
  if (!list.length) return null;
  return (
    <CCard style={{ paddingVertical: 4 }}>
      {list.map((c, i) => {
        const name = first(personName(store, c.fromId).name);
        return (
          <TouchableOpacity
            key={c.id}
            accessibilityRole="button"
            accessibilityLabel={tr('circleCheckin.isCheckingInA11y', { name })}
            onPress={() => onOpen(c.id)}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              paddingVertical: 12,
              borderTopWidth: i ? 1 : 0,
              borderTopColor: CT.border,
            }}
          >
            <View
              style={{
                width: 44,
                height: 44,
                borderRadius: 22,
                backgroundColor: '#FFF6D6',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={{ fontSize: 22 }}>💛</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={cs.rowTitle}>{tr('circleCheckin.isCheckingIn', { name })}</Text>
              <Text style={cs.rowSub}>{tr('circleCheckin.howAreYouFeeling')}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={CT.muted} />
          </TouchableOpacity>
        );
      })}
    </CCard>
  );
}

/** Answer a check-in with one of the six moods. The mood goes only to the person who asked. */
export function CheckinAnswer({ id, onDone }: { id: string; onDone: () => void }) {
  const store = useCircle();
  const c = store.checkins.find((x) => x.id === id);
  const [busy, setBusy] = useState<CircleMood | 'skip' | null>(null);
  if (!c)
    return store.loading ? (
      <ActivityIndicator color={CT.ink} />
    ) : (
      <EmptyState
        title={tr('circleCheckin.notFound')}
        detail={tr('circleCheckin.notFoundDetail')}
      />
    );
  const name = first(personName(store, c.fromId).name);
  if (!c.open)
    return (
      <EmptyState
        mood="Calm"
        title={tr('circleCheckin.allDone')}
        detail={tr('circleCheckin.alreadyAnswered', { name })}
        action={tr('common.close')}
        onAction={onDone}
      />
    );
  const answer = async (m: CircleMood | null) => {
    setBusy(m || 'skip');
    const ok = await store.answerCheckin(id, m);
    setBusy(null);
    if (ok) {
      if (m) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      onDone();
    }
  };
  return (
    <View style={{ gap: 14 }}>
      <CCard style={{ alignItems: 'center', gap: 4, paddingVertical: 20 }}>
        <Text style={{ fontSize: 30 }}>💛</Text>
        <Text style={{ fontSize: 22, fontWeight: '900', color: CT.ink, textAlign: 'center' }}>
          {tr('circleCheckin.isCheckingIn', { name })}
        </Text>
        <Text style={{ fontSize: 15, fontWeight: '700', color: CT.muted }}>
          {tr('circleCheckin.howAreYouFeeling')}
        </Text>
      </CCard>
      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          rowGap: 12,
        }}
      >
        {CIRCLE_MOODS.map((m) => (
          <TouchableOpacity
            key={m}
            disabled={!!busy}
            accessibilityRole="button"
            accessibilityLabel={moodLabel(m)}
            onPress={() => void answer(m)}
            style={{
              width: '31%',
              alignItems: 'center',
              gap: 6,
              paddingVertical: 14,
              borderRadius: 22,
              backgroundColor: MOOD_TINTS[m].tint,
              opacity: busy && busy !== m ? 0.5 : 1,
            }}
          >
            {busy === m ? (
              <View style={{ height: 56, justifyContent: 'center' }}>
                <ActivityIndicator color={MOOD_TINTS[m].color} />
              </View>
            ) : (
              <MoodPalThumb mood={m} size={56} />
            )}
            <Text style={{ fontSize: 14, fontWeight: '900', color: MOOD_TINTS[m].color }}>
              {moodLabel(m)}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
      <View
        style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }}
      >
        <Ionicons name="lock-closed" size={13} color={CT.muted} />
        <Text style={cs.rowSub}>Your answer goes only to {name}</Text>
      </View>
      <TouchableOpacity
        disabled={!!busy}
        accessibilityRole="button"
        onPress={() => void answer(null)}
        style={{ alignSelf: 'center', paddingVertical: 10, paddingHorizontal: 20 }}
      >
        <Text style={{ fontSize: 15, fontWeight: '800', color: CT.muted }}>
          {busy === 'skip' ? '…' : tr('circleCheckin.notNow')}
        </Text>
      </TouchableOpacity>
    </View>
  );
}

const HOURS = () => [
  { h: 12, l: tr('circleCheckin.time12PM') },
  { h: 18, l: tr('circleCheckin.time6PM') },
  { h: 20, l: tr('circleCheckin.time8PM') },
  { h: 22, l: tr('circleCheckin.time10PM') },
];
/** If I haven't checked in by a set time, one gentle push goes to one group. In-app only, off by default. */
export function MissedAlertSettings() {
  const store = useCircle();
  const m = store.missed;
  // Once on, only the saved group counts (it may have been deleted); when off, keep the saved group if it still exists.
  const groupId = m.on
    ? m.groupId
    : store.groups.find((g) => g.id === m.groupId)?.id ||
      store.groups.find((g) => g.isDefault)?.id ||
      store.groups[0]?.id ||
      null;
  const group = store.groups.find((g) => g.id === groupId);
  return (
    <>
      <CCard style={{ alignItems: 'center', gap: 6, paddingVertical: 18 }}>
        <MoodPalThumb mood="Calm" size={64} />
        <Text style={{ fontSize: 15, fontWeight: '700', color: CT.muted, textAlign: 'center' }}>
          If you haven’t checked in by your time, {group ? group.name : 'your Circle'} gets one
          gentle reminder to check on you.
        </Text>
        {m.on && !group ? (
          <Text style={{ fontSize: 14, fontWeight: '800', color: CT.danger }}>
            {tr('circleCheckin.pickGroupBelow')}
          </Text>
        ) : null}
      </CCard>
      <CCard style={{ paddingVertical: 4 }}>
        <ToggleRow
          title={tr('circleCheckin.letCircleKnow')}
          value={m.on}
          onChange={(v) => {
            if (v) void store.ensurePush();
            store.setMissed({ on: v, groupId });
          }}
        />
        <ToggleRow
          title={tr('circleCheckin.pause')}
          subtitle={tr('circleCheckin.forVacations')}
          value={m.paused}
          onChange={(v) => store.setMissed({ paused: v })}
          last
        />
      </CCard>
      {m.on ? (
        <>
          <CHeading title={tr('circleCheckin.checkInBy')} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {HOURS().map((t) => (
              <Chip
                key={t.h}
                label={t.l}
                selected={m.hour === t.h}
                onPress={() => store.setMissed({ hour: t.h })}
              />
            ))}
          </View>
          <CHeading title={tr('circleCheckin.whoGetsIt')} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {store.groups.map((g) => (
              <Chip
                key={g.id}
                label={g.name + ' · ' + g.memberIds.length}
                color={g.color}
                selected={g.id === groupId}
                onPress={() => store.setMissed({ groupId: g.id })}
              />
            ))}
          </View>
        </>
      ) : null}
    </>
  );
}
