import { useMemo } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { CARD_EDGE } from './MoodMascot';
import Ionicons from '@expo/vector-icons/Ionicons';
import { CIRCLE_MOODS, CircleMood, MOOD_TINTS, moodLabel } from './LittleSignalsData';
import { MoodPalThumb } from './CircleComponents';
import { t as tr, locale } from './i18n';

export type TimelineMood = {
  mood: string;
  occurred_at: string;
  source?: 'manual' | 'hrv';
  stress_level?: string;
  stress_score?: number;
};
export type TimelineReaction = {
  share_id?: string;
  id: string;
  mood: string;
  shared_at: string;
  reactor_name: string;
  emoji: string;
  reacted_at: string;
};
type Reaction = { id: string; name: string; emoji: string; at: string };
type MoodEvent = {
  key: string;
  mood: CircleMood;
  at: string;
  reactions: Reaction[];
  source: 'manual' | 'hrv';
  stress_level?: string;
  stress_score?: number;
};
type Bubble = { emoji: string; count: number; name: string; at: string };

export const RETENTION_DAYS = 7;
const ink = '#251C45',
  muted = '#807694',
  purple = '#6953CA';
const DAY_MS = 864e5;
// A mood picked on the watch is shared within moments; reactions belong to that share.
const SHARE_WINDOW_BEFORE_MS = 60e3,
  SHARE_WINDOW_AFTER_MS = 10 * 60e3;

function circleMood(m: string): CircleMood {
  const c = m.charAt(0).toUpperCase() + m.slice(1).toLowerCase();
  return (CIRCLE_MOODS as readonly string[]).includes(c) ? (c as CircleMood) : 'Calm';
}
function startOfDay(d: Date) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}
const time = (iso: string) =>
  new Date(iso).toLocaleTimeString(locale(), { hour: 'numeric', minute: '2-digit' });

// Each journal mood is one event. Its reactions are those on the share made for that mood, grouped by share, never by emotion alone.
export function buildMoodEvents(moods: TimelineMood[], reactions: TimelineReaction[]): MoodEvent[] {
  const shares = new Map<string, { mood: string; sharedAt: number; reactions: Reaction[] }>();
  for (const r of reactions) {
    const key = r.share_id || r.mood.toLowerCase() + '|' + r.shared_at;
    const s = shares.get(key) || {
      mood: r.mood.toLowerCase(),
      sharedAt: Date.parse(r.shared_at),
      reactions: [],
    };
    s.reactions.push({ id: r.id, name: r.reactor_name, emoji: r.emoji, at: r.reacted_at });
    shares.set(key, s);
  }
  const used = new Set<string>();
  return moods.map((m) => {
    if (m.source === 'hrv')
      return {
        key: 'hrv:' + m.occurred_at,
        mood: circleMood(m.mood),
        at: m.occurred_at,
        reactions: [],
        source: 'hrv' as const,
        stress_level: m.stress_level,
        stress_score: m.stress_score,
      };
    const at = Date.parse(m.occurred_at);
    let best: string | null = null,
      gap = Infinity;
    shares.forEach((s, key) => {
      const d = s.sharedAt - at;
      if (
        used.has(key) ||
        s.mood !== m.mood.toLowerCase() ||
        d < -SHARE_WINDOW_BEFORE_MS ||
        d > SHARE_WINDOW_AFTER_MS
      )
        return;
      if (Math.abs(d) < gap) {
        gap = Math.abs(d);
        best = key;
      }
    });
    if (best) used.add(best);
    return {
      key: m.occurred_at,
      mood: circleMood(m.mood),
      at: m.occurred_at,
      reactions: best ? shares.get(best)!.reactions : [],
      source: 'manual' as const,
    };
  });
}

export function reactionBubbles(reactions: Reaction[]): Bubble[] {
  const by = new Map<string, Reaction[]>();
  for (const r of reactions) by.set(r.emoji, [...(by.get(r.emoji) || []), r]);
  return [...by.entries()]
    .map(([emoji, list]) => {
      const latest = list.reduce((a, b) => (Date.parse(b.at) > Date.parse(a.at) ? b : a));
      return {
        emoji,
        count: list.length,
        name: latest.name + (list.length > 1 ? ' +' + (list.length - 1) : ''),
        at: latest.at,
      };
    })
    .sort((a, b) => b.count - a.count || Date.parse(b.at) - Date.parse(a.at));
}

function ReactionSummary({ reactions }: { reactions: Reaction[] }) {
  const bubbles = reactionBubbles(reactions);
  if (!bubbles.length) return <Text style={st.sub}>{tr('familyTimeline.noReactions')}</Text>;
  const shown = bubbles.slice(0, 3),
    more = bubbles.slice(3).reduce((n, b) => n + b.count, 0);
  return (
    <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
      {shown.map((b) => (
        <View key={b.emoji} style={st.chip}>
          <Text style={{ fontSize: 15 }}>{b.emoji}</Text>
          <Text style={st.chipText}>{b.count}</Text>
        </View>
      ))}
      {more ? (
        <View style={st.chip}>
          <Text style={st.chipText}>+{more}</Text>
        </View>
      ) : null}
    </View>
  );
}

function MoodReactionDetails({ event }: { event: MoodEvent; onBack: () => void }) {
  const bubbles = reactionBubbles(event.reactions),
    t = MOOD_TINTS[event.mood],
    date = new Date(event.at);
  return (
    <View style={{ gap: 14 }}>
      <View style={{ alignItems: 'center', gap: 4 }}>
        <MoodPalThumb mood={event.mood} size={120} animate />
        <Text style={[st.title, { fontSize: 24 }]}>
          {moodLabel(event.mood)}{' '}
          {event.source === 'hrv'
            ? tr('familyTimeline.bulletHrvMood')
            : tr('familyTimeline.reactionsTitle')}
        </Text>
        <Text style={st.sub}>
          {date.toLocaleDateString(locale(), { month: 'short', day: 'numeric', year: 'numeric' })} ·{' '}
          {time(event.at)}
        </Text>
      </View>
      {event.source === 'hrv' ? (
        <View style={st.card}>
          <Text style={{ fontWeight: '800', color: ink }}>{tr('familyTimeline.hrvMood')}</Text>
          <Text style={st.sub}>{tr('familyTimeline.hrvMoodDescription')}</Text>
          {typeof event.stress_score === 'number' ? (
            <Text style={st.sub}>Stress score: {event.stress_score}/100</Text>
          ) : null}
          <Text style={st.sub}>{tr('familyTimeline.privateNotice')}</Text>
        </View>
      ) : (
        <View style={st.card}>
          <View style={[st.chip, { alignSelf: 'flex-start', backgroundColor: t.tint }]}>
            <Text style={[st.chipText, { color: t.color }]}>
              {event.reactions.length} total reaction{event.reactions.length === 1 ? '' : 's'}
            </Text>
          </View>
          {bubbles.length ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -4 }}>
              {bubbles.map((b) => (
                <View
                  key={b.emoji}
                  accessible
                  accessibilityLabel={tr('familyTimeline.reactionBubbleA11y', {
                    emoji: b.emoji,
                    count: b.count,
                    name: b.name,
                    time: time(b.at),
                  })}
                  style={{ width: '33.333%', padding: 4 }}
                >
                  <View style={st.bubbleCell}>
                    <View style={[st.bubble, { backgroundColor: t.tint }]}>
                      <Text style={{ fontSize: 34 }}>{b.emoji}</Text>
                    </View>
                    <Text style={[st.chipText, { color: t.color }]}>{b.count}</Text>
                    <Text numberOfLines={1} style={{ fontWeight: '800', color: ink }}>
                      {b.name}
                    </Text>
                    <Text style={st.sub}>{time(b.at)}</Text>
                  </View>
                </View>
              ))}
            </View>
          ) : (
            <Text style={st.sub}>{tr('familyTimeline.noReactionsToMood')}</Text>
          )}
        </View>
      )}
    </View>
  );
}

// retentionDays limits how far back the day picker goes; omit it for no limit.
export default function FamilyTimeline({
  moods,
  reactions,
  openKey,
  onOpenKey,
  initialDate,
}: {
  name: string;
  moods: TimelineMood[];
  reactions: TimelineReaction[];
  retentionDays?: number;
  onDay?: (start: Date) => void;
  openKey: string | null;
  onOpenKey: (key: string | null) => void;
  initialDate?: Date | null;
}) {
  const today = startOfDay(new Date());
  const day = initialDate ? startOfDay(initialDate) : today;

  const events = useMemo(() => buildMoodEvents(moods, reactions), [moods, reactions]);
  const dayEvents = events.filter((e) => {
    const t = Date.parse(e.at);
    return t >= day.getTime() && t < day.getTime() + DAY_MS;
  });
  const open = events.find((e) => e.key === openKey);
  if (open) return <MoodReactionDetails event={open} onBack={() => onOpenKey(null)} />;

  return (
    <View style={{ gap: 12, marginTop: 16 }}>
      {dayEvents.length ? (
        dayEvents.map((e, i) => (
          <View key={e.key} style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ width: 62, alignItems: 'center' }}>
              <Text style={[st.sub, { fontSize: 11 }]}>{time(e.at)}</Text>
              <View style={[st.dot, { backgroundColor: MOOD_TINTS[e.mood].color }]} />
              {i < dayEvents.length - 1 ? (
                <View style={[st.line, { backgroundColor: MOOD_TINTS[e.mood].color }]} />
              ) : null}
            </View>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={
                e.source === 'hrv'
                  ? tr('familyTimeline.eventA11yHrv', { mood: moodLabel(e.mood), time: time(e.at) })
                  : e.reactions.length === 1
                    ? tr('familyTimeline.eventA11yOneReaction', {
                        mood: moodLabel(e.mood),
                        time: time(e.at),
                      })
                    : tr('familyTimeline.eventA11yReactions', {
                        mood: moodLabel(e.mood),
                        time: time(e.at),
                        count: e.reactions.length,
                      })
              }
              onPress={() => onOpenKey(e.key)}
              style={[st.card, { flex: 1, marginBottom: 8 }]}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={{ backgroundColor: MOOD_TINTS[e.mood].tint, borderRadius: 30 }}>
                  <MoodPalThumb mood={e.mood} size={52} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontWeight: '800', fontSize: 16, color: ink }}>
                    {moodLabel(e.mood)}
                  </Text>
                  <Text style={st.sub}>{time(e.at)}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={muted} />
              </View>
              {e.source === 'hrv' ? (
                <Text style={[st.sub, { color: purple, fontWeight: '800' }]}>
                  {tr('familyTimeline.hrvMood')}
                </Text>
              ) : (
                <ReactionSummary reactions={e.reactions} />
              )}
            </TouchableOpacity>
          </View>
        ))
      ) : (
        <View style={st.card}>
          <Text style={st.sub}>{tr('familyTimeline.noMoodChangesDay')}</Text>
        </View>
      )}
    </View>
  );
}

const st = StyleSheet.create({
  title: { fontWeight: '900', fontSize: 20, color: ink },
  sub: { fontSize: 12, lineHeight: 18, color: muted },
  card: { backgroundColor: 'white', borderRadius: 16, padding: 12, gap: 8, ...CARD_EDGE },
  back: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'white',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#EDE9F3',
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F4F1FA',
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  chipText: { fontWeight: '800', fontSize: 13, color: '#5B5275' },
  dayChip: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 7,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#EDE9F3',
    backgroundColor: 'white',
  },
  dayMonth: { fontSize: 11, color: muted, fontWeight: '700' },
  dayNum: { fontSize: 16, fontWeight: '800', color: ink },
  dot: { width: 12, height: 12, borderRadius: 6, marginTop: 6 },
  line: { width: 2, flex: 1, opacity: 0.5, marginTop: 2 },
  bubbleCell: {
    alignItems: 'center',
    gap: 2,
    paddingVertical: 10,
    borderRadius: 16,
    backgroundColor: '#FBFAFD',
  },
  bubble: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
