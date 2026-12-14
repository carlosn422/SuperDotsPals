import React, { useMemo, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  TextInput,
  StyleSheet,
  Alert,
  ActivityIndicator,
  Modal,
  ScrollView,
} from 'react-native';
import SwipeSheet from './SwipeSheet';
import Ionicons from '@expo/vector-icons/Ionicons';
import { supabase } from './supabase';
import { useStress } from './StressDashboard';
import { SW } from './StressTheme';
import {
  STRESS_LEVELS,
  StressLevel,
  StressPoint,
  LEVEL_ORDER,
  levelFor,
  median,
} from './StressEngine';
import { t as tr, locale } from './i18n';

export type DiaryEntry = {
  id: string;
  body: string;
  mood: string | null;
  intensity: number | null;
  energy_level: string | null;
  stress_factors: string[];
  occurred_at: string;
};
const AUTO_BODIES = ['Mood check-in', 'Watch mood check-in'];
const FACTORS = [
  'Work',
  'Sleep',
  'Relationships',
  'Caffeine',
  'Exercise',
  'Hydration',
  'Health',
  'Other',
];
const TIPS = (): Record<string, string> => ({
  Work: tr('stressDiary.tipWork'),
  Sleep: tr('stressDiary.tipSleep'),
  Caffeine: tr('stressDiary.tipCaffeine'),
  Hydration: tr('stressDiary.tipHydration'),
  Exercise: tr('stressDiary.tipExercise'),
  Relationships: tr('stressDiary.tipRelationships'),
  Health: tr('stressDiary.tipHealth'),
  Other: tr('stressDiary.tipOther'),
});
const PROMPTS = (): Record<StressLevel | 'none', string> => ({
  great: tr('stressDiary.promptGreat'),
  normal: tr('stressDiary.promptNormal'),
  elevated: tr('stressDiary.promptElevated'),
  overload: tr('stressDiary.promptOverload'),
  none: tr('stressDiary.promptNone'),
});
const dayKey = (d: Date) => d.toLocaleDateString(locale());

export function stressAt(points: StressPoint[], iso: string) {
  const t = new Date(iso).getTime();
  let best: StressPoint | null = null,
    gap = 3 * 3600000;
  for (const p of points) {
    const g = Math.abs(new Date(p.at).getTime() - t);
    if (g <= gap) {
      gap = g;
      best = p;
    }
  }
  return best;
}

export function diaryInsights(entries: DiaryEntry[], points: StressPoint[]) {
  const tagged = entries.map((e) => ({ e, p: stressAt(points, e.occurred_at) })).filter((x) => x.p);
  const byFactor = new Map<string, number[]>();
  tagged.forEach(({ e, p }) =>
    (e.stress_factors || []).forEach((f) => byFactor.set(f, [...(byFactor.get(f) || []), p!.score]))
  );
  const overall = median(tagged.map((x) => x.p!.score));
  const rows = [...byFactor.entries()]
    .filter(([, v]) => v.length >= 2)
    .map(([factor, scores]) => ({
      factor,
      count: scores.length,
      high: scores.filter((s) => s >= 60).length,
      avg: Math.round(median(scores)!),
    }));
  return {
    rows: rows.sort((a, b) => b.avg - a.avg).slice(0, 4),
    overall: overall === null ? null : Math.round(overall),
    tagged: tagged.length,
  };
}

export function weeklySummary(entries: DiaryEntry[], points: StressPoint[]) {
  const since = Date.now() - 7 * 86400000;
  const days = new Map<string, { date: Date; scores: number[] }>();
  points
    .filter((p) => new Date(p.at).getTime() >= since)
    .forEach((p) => {
      const d = new Date(p.at),
        k = dayKey(d);
      const cur = days.get(k) || { date: d, scores: [] };
      cur.scores.push(p.score);
      days.set(k, cur);
    });
  const daily = [...days.values()]
    .map((d) => ({ date: d.date, score: Math.round(median(d.scores)!) }))
    .sort((a, b) => a.score - b.score);
  const week = entries.filter((e) => new Date(e.occurred_at).getTime() >= since);
  const counts = new Map<string, number>();
  week.forEach((e) =>
    (e.stress_factors || []).forEach((f) => counts.set(f, (counts.get(f) || 0) + 1))
  );
  const top = [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([f]) => f);
  return {
    best: daily[0] || null,
    hardest: daily.length > 1 ? daily[daily.length - 1] : null,
    entries: week.length,
    top,
    tip: top[0] ? TIPS()[top[0]] || TIPS().Other : TIPS().Other,
  };
}

const weekday = (d: Date) => d.toLocaleDateString(locale(), { weekday: 'long' });

type SheetAction = {
  label: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  color: string;
  bg: string;
  run: () => void;
  destructive?: boolean;
};
export default function StressDiary({
  entries,
  onChanged,
  onAsk,
}: {
  entries: DiaryEntry[];
  onChanged: () => Promise<void> | void;
  onAsk?: (text: string) => void;
}) {
  const [sheet, setSheet] = useState<{ e: DiaryEntry; actions: SheetAction[] } | null>(null);
  const { points, today } = useStress();
  // Stress levels to show; empty means all entries.
  const [filter, setFilter] = useState<StressLevel[]>([]),
    [filtering, setFiltering] = useState(false);
  const [draft, setDraft] = useState(''),
    [tags, setTags] = useState<string[]>([]),
    [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<string | null>(null),
    [editText, setEditText] = useState('');
  const insights = useMemo(() => diaryInsights(entries, points), [entries, points]);
  const summary = useMemo(() => weeklySummary(entries, points), [entries, points]);
  const annotated = useMemo(
    () => entries.map((e) => ({ e, p: stressAt(points, e.occurred_at) })),
    [entries, points]
  );
  const shown = annotated.filter((x) => !filter.length || (!!x.p && filter.includes(x.p.level)));
  const groups: { key: string; date: Date; items: typeof shown }[] = [];
  shown.forEach((x) => {
    const d = new Date(x.e.occurred_at),
      k = dayKey(d);
    const g = groups.find((g) => g.key === k);
    if (g) g.items.push(x);
    else groups.push({ key: k, date: d, items: [x] });
  });

  async function uid() {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) throw Error(tr('stressDiary.pleaseSignIn'));
    return user.id;
  }
  async function save() {
    const body = draft.trim();
    if (!body) return;
    setBusy(true);
    try {
      const { error } = await supabase
        .from('wellness_journal')
        .insert({ user_id: await uid(), body, entry_type: 'reflection', stress_factors: tags });
      if (error) throw error;
      setDraft('');
      setTags([]);
      await onChanged();
    } catch (e: any) {
      Alert.alert(tr('common.couldNotSave'), e?.message || tr('common.tryAgain'));
    } finally {
      setBusy(false);
    }
  }
  async function saveEdit(id: string) {
    const body = editText.trim();
    if (!body) return;
    setBusy(true);
    try {
      const { error } = await supabase
        .from('wellness_journal')
        .update({ body })
        .eq('id', id)
        .eq('user_id', await uid());
      if (error) throw error;
      setEditing(null);
      await onChanged();
    } catch (e: any) {
      Alert.alert(tr('stressDiary.couldNotUpdate'), e?.message || tr('common.tryAgain'));
    } finally {
      setBusy(false);
    }
  }
  function remove(e: DiaryEntry) {
    const id = e.id;
    Alert.alert(tr('stressDiary.deleteConfirmTitle'), tr('stressDiary.deleteConfirmMessage'), [
      { text: tr('common.cancel'), style: 'cancel' },
      {
        text: tr('common.delete'),
        style: 'destructive',
        onPress: async () => {
          try {
            const { error } = await supabase
              .from('wellness_journal')
              .delete()
              .eq('id', id)
              .eq('user_id', await uid());
            if (error) throw error;
            await onChanged();
          } catch (e: any) {
            Alert.alert(tr('common.couldNotDelete'), e?.message || tr('common.tryAgain'));
          }
        },
      },
    ]);
  }
  function more(e: DiaryEntry, p: StressPoint | null, auto: boolean) {
    const actions: SheetAction[] = [];
    if (onAsk)
      actions.push({
        label: tr('stressDiary.askMoodPal'),
        icon: 'chatbubble-ellipses',
        color: '#8A63D2',
        bg: '#F1EBFE',
        run: () =>
          onAsk(
            `Help me reflect on what I wrote on ${new Date(e.occurred_at).toLocaleDateString(locale(), { month: 'short', day: 'numeric' })}: "${e.body.slice(0, 500)}"${e.mood ? ` I was feeling ${e.mood.toLowerCase()}.` : ''}`
          ),
      });
    if (!auto)
      actions.push({
        label: tr('common.edit'),
        icon: 'create',
        color: '#2B1E45',
        bg: '#EFEDF4',
        run: () => {
          setEditing(e.id);
          setEditText(e.body);
        },
      });
    actions.push({
      label: tr('common.delete'),
      icon: 'trash',
      color: '#D9485F',
      bg: '#FDE8EC',
      run: () => remove(e),
      destructive: true,
    });
    setSheet({ e, actions });
  }

  return (
    <View style={{ gap: 12 }}>
      <Modal
        visible={!!sheet}
        transparent
        animationType="slide"
        onRequestClose={() => setSheet(null)}
      >
        <TouchableOpacity
          activeOpacity={1}
          accessibilityLabel={tr('common.close')}
          onPress={() => setSheet(null)}
          style={st.menuScrim}
        >
          <SwipeSheet onClose={() => setSheet(null)}>
            <TouchableOpacity activeOpacity={1} style={st.menuBox}>
              <View style={st.menuGrab} />
              {sheet ? (
                <View style={st.menuPeek}>
                  <Text style={st.menuPeekMeta}>
                    {new Date(sheet.e.occurred_at).toLocaleString(locale(), {
                      weekday: 'short',
                      month: 'short',
                      day: 'numeric',
                      hour: 'numeric',
                      minute: '2-digit',
                    })}
                    {sheet.e.mood ? ' · ' + sheet.e.mood : ''}
                  </Text>
                  <Text style={st.menuPeekText} numberOfLines={3}>
                    {sheet.e.body}
                  </Text>
                </View>
              ) : null}
              {(sheet?.actions || []).map((a, i) => (
                <TouchableOpacity
                  key={a.label}
                  accessibilityRole="button"
                  onPress={() => {
                    setSheet(null);
                    a.run();
                  }}
                  style={[st.menuRow, i > 0 && st.menuLine]}
                >
                  <View style={[st.menuIcon, { backgroundColor: a.bg }]}>
                    <Ionicons name={a.icon} size={18} color={a.color} />
                  </View>
                  <Text style={[st.menuText, a.destructive && { color: a.color }]}>{a.label}</Text>
                </TouchableOpacity>
              ))}
            </TouchableOpacity>
          </SwipeSheet>
        </TouchableOpacity>
      </Modal>
      <View style={[st.card, { backgroundColor: SW.mint }]}>
        <View style={st.row}>
          <Ionicons name="calendar" size={18} color={SW.green} />
          <Text style={st.title}>{tr('stressDiary.yourWeek')}</Text>
        </View>
        {summary.best || summary.entries ? (
          <>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Mini
                label={tr('stressDiary.calmestDay')}
                value={summary.best ? weekday(summary.best.date) : '—'}
                color={summary.best ? STRESS_LEVELS[levelFor(summary.best.score)].color : SW.muted}
              />
              <Mini
                label={tr('stressDiary.hardestDay')}
                value={summary.hardest ? weekday(summary.hardest.date) : '—'}
                color={
                  summary.hardest ? STRESS_LEVELS[levelFor(summary.hardest.score)].color : SW.muted
                }
              />
              <Mini
                label={tr('stressDiary.entries')}
                value={String(summary.entries)}
                color={SW.ink}
              />
            </View>
            {summary.top.length ? (
              <Text style={st.body}>
                {tr('stressDiary.mostLoggedContributors')}{' '}
                <Text style={{ fontWeight: '800' }}>{summary.top.join(', ')}</Text>
              </Text>
            ) : null}
            <Text style={st.body}>💡 {summary.tip}</Text>
          </>
        ) : (
          <Text style={st.muted}>{tr('stressDiary.weeklyRecapEmpty')}</Text>
        )}
      </View>

      {insights.rows.length ? (
        <View style={st.card}>
          <View style={st.row}>
            <Ionicons name="analytics" size={18} color={SW.green} />
            <Text style={st.title}>{tr('stressDiary.whatDrivesYourStress')}</Text>
          </View>
          {insights.rows.map((r) => (
            <View key={r.factor} style={{ gap: 5 }}>
              <View style={st.between}>
                <Text style={st.factor}>{r.factor}</Text>
                <Text
                  style={[
                    st.muted,
                    { color: STRESS_LEVELS[levelFor(r.avg)].color, fontWeight: '800' },
                  ]}
                >
                  {STRESS_LEVELS[levelFor(r.avg)].label} · {r.avg}
                </Text>
              </View>
              <View style={st.track}>
                <View
                  style={{
                    width: `${r.avg}%`,
                    height: 8,
                    borderRadius: 4,
                    backgroundColor: STRESS_LEVELS[levelFor(r.avg)].color,
                  }}
                />
              </View>
              <Text style={st.muted}>
                {insights.overall !== null
                  ? tr('stressDiary.contributorStatsWithTypical', {
                      count: r.count,
                      high: r.high,
                      typical: insights.overall,
                    })
                  : tr('stressDiary.contributorStats', { count: r.count, high: r.high })}
              </Text>
            </View>
          ))}
          <Text style={st.muted}>{tr('stressDiary.patternsDisclaimer')}</Text>
        </View>
      ) : null}

      <View style={st.card}>
        <Text style={st.title}>{PROMPTS()[today?.level || 'none']}</Text>
        <TextInput
          style={st.input}
          multiline
          value={draft}
          onChangeText={setDraft}
          placeholder={tr('stressDiary.writePlaceholder')}
          placeholderTextColor="#9AA7AD"
          maxLength={10000}
        />
        <View style={st.chips}>
          {FACTORS.map((f) => {
            const on = tags.includes(f);
            return (
              <TouchableOpacity
                key={f}
                onPress={() => setTags(on ? tags.filter((x) => x !== f) : [...tags, f])}
                style={[st.chip, on && { backgroundColor: SW.green }]}
              >
                <Text style={[st.chipText, on && { color: '#fff' }]}>{f}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
        <TouchableOpacity
          disabled={busy || !draft.trim()}
          onPress={() => void save()}
          style={[st.button, { opacity: busy || !draft.trim() ? 0.5 : 1 }]}
        >
          {busy ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={st.buttonText}>{tr('stressDiary.saveEntry')}</Text>
          )}
        </TouchableOpacity>
      </View>

      <View style={st.between}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text accessibilityRole="header" style={[st.title, { fontSize: 22 }]}>
            {tr('stressDiary.entries')}
          </Text>
          <Text style={st.muted}>{tr('stressDiary.recentCheckIns')}</Text>
        </View>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={
            filter.length
              ? tr('stressDiary.filterSelected', { count: filter.length })
              : tr('stressDiary.filter')
          }
          onPress={() => setFiltering(true)}
          style={st.filterBtn}
        >
          <Ionicons name="options-outline" size={18} color={SW.green} />
          <Text style={st.filterText}>{tr('stressDiary.filter')}</Text>
          <Ionicons name="chevron-down" size={16} color={SW.green} />
        </TouchableOpacity>
      </View>
      {filter.length ? (
        <View style={st.chips}>
          {LEVEL_ORDER.slice()
            .reverse()
            .filter((l) => filter.includes(l))
            .map((l) => (
              <TouchableOpacity
                key={l}
                accessibilityRole="button"
                accessibilityLabel={tr('stressDiary.removeLevelFilter', {
                  level: STRESS_LEVELS[l].label,
                })}
                onPress={() => setFilter((f) => f.filter((x) => x !== l))}
                style={[st.chip, st.activeChip, { backgroundColor: STRESS_LEVELS[l].tint }]}
              >
                <Text style={[st.chipText, { color: STRESS_LEVELS[l].color }]}>
                  {STRESS_LEVELS[l].label}
                </Text>
                <Ionicons name="close" size={14} color={STRESS_LEVELS[l].color} />
              </TouchableOpacity>
            ))}
        </View>
      ) : null}
      <FilterSheet
        visible={filtering}
        applied={filter}
        onApply={(f) => {
          setFilter(f);
          setFiltering(false);
        }}
        onClose={() => setFiltering(false)}
      />

      {groups.length === 0 ? (
        <View style={st.card}>
          <Text style={st.muted}>
            {entries.length ? tr('stressDiary.noEntriesForLevel') : tr('stressDiary.noEntriesYet')}
          </Text>
        </View>
      ) : (
        groups.map((g) => {
          const scores = g.items.map((x) => x.p?.score).filter((v): v is number => v !== undefined);
          const dayScore = scores.length ? Math.round(median(scores)!) : null;
          return (
            <View key={g.key} style={st.card}>
              <View style={st.between}>
                <Text style={st.title}>
                  {g.date.toLocaleDateString(locale(), {
                    weekday: 'long',
                    month: 'short',
                    day: 'numeric',
                  })}
                </Text>
                {dayScore !== null ? (
                  <View
                    style={[st.pill, { backgroundColor: STRESS_LEVELS[levelFor(dayScore)].tint }]}
                  >
                    <Text
                      style={{
                        color: STRESS_LEVELS[levelFor(dayScore)].color,
                        fontWeight: '800',
                        fontSize: 12,
                      }}
                    >
                      {STRESS_LEVELS[levelFor(dayScore)].label}
                    </Text>
                  </View>
                ) : null}
              </View>
              {g.items.map(({ e, p }) => {
                const auto = AUTO_BODIES.includes(e.body);
                const color = p ? STRESS_LEVELS[p.level].color : '#D5DDE0';
                return (
                  <View key={e.id} style={st.entry}>
                    <View style={[st.bar, { backgroundColor: color }]} />
                    <View style={{ flex: 1, gap: 5 }}>
                      <View style={st.between}>
                        <Text style={st.factor}>
                          {e.mood || tr('stressDiary.reflection')}
                          {e.intensity ? ` · ${e.intensity}/10` : ''}
                        </Text>
                        <Text style={st.muted}>
                          {new Date(e.occurred_at).toLocaleTimeString(locale(), {
                            hour: 'numeric',
                            minute: '2-digit',
                          })}
                        </Text>
                      </View>
                      {editing === e.id ? (
                        <>
                          <TextInput
                            style={st.input}
                            multiline
                            value={editText}
                            onChangeText={setEditText}
                            autoFocus
                            maxLength={10000}
                          />
                          <View style={{ flexDirection: 'row', gap: 8 }}>
                            <TouchableOpacity
                              onPress={() => void saveEdit(e.id)}
                              style={[st.small, { backgroundColor: SW.green }]}
                            >
                              <Text style={{ color: '#fff', fontWeight: '800' }}>
                                {tr('stressDiary.save')}
                              </Text>
                            </TouchableOpacity>
                            <TouchableOpacity onPress={() => setEditing(null)} style={st.small}>
                              <Text style={{ fontWeight: '800', color: SW.ink }}>
                                {tr('common.cancel')}
                              </Text>
                            </TouchableOpacity>
                          </View>
                        </>
                      ) : auto ? (
                        <Text style={st.muted}>{e.body}</Text>
                      ) : (
                        <Text style={st.body}>{e.body}</Text>
                      )}
                      <View style={st.chips}>
                        {p ? (
                          <View style={[st.tag, { backgroundColor: STRESS_LEVELS[p.level].tint }]}>
                            <Text style={[st.tagText, { color }]}>
                              {p.hrv != null
                                ? tr('stressDiary.stressTagWithHrv', {
                                    level: STRESS_LEVELS[p.level].label,
                                    score: p.score,
                                    hrv: Math.round(p.hrv),
                                  })
                                : tr('stressDiary.stressTag', {
                                    level: STRESS_LEVELS[p.level].label,
                                    score: p.score,
                                  })}
                            </Text>
                          </View>
                        ) : null}
                        {(e.stress_factors || []).map((f) => (
                          <View key={f} style={st.tag}>
                            <Text style={st.tagText}>{f}</Text>
                          </View>
                        ))}
                        {e.energy_level && e.energy_level !== 'neutral' ? (
                          <View style={st.tag}>
                            <Text style={st.tagText}>
                              {e.energy_level === 'tired'
                                ? tr('stressDiary.tired')
                                : tr('stressDiary.energized')}
                            </Text>
                          </View>
                        ) : null}
                      </View>
                      {editing !== e.id ? (
                        <TouchableOpacity
                          accessibilityRole="button"
                          accessibilityLabel={tr('stressDiary.moreActions')}
                          hitSlop={8}
                          onPress={() => more(e, p, auto)}
                          style={st.more}
                        >
                          <Ionicons name="ellipsis-horizontal" size={18} color={SW.muted} />
                        </TouchableOpacity>
                      ) : null}
                    </View>
                  </View>
                );
              })}
            </View>
          );
        })
      )}
    </View>
  );
}

const FILTER_LEVELS = LEVEL_ORDER.slice().reverse();

// Bottom sheet: pick stress levels (several at once), then Show Results. Closing without it keeps the old filter.
function FilterSheet({
  visible,
  applied,
  onApply,
  onClose,
}: {
  visible: boolean;
  applied: StressLevel[];
  onApply: (f: StressLevel[]) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<StressLevel[]>(applied);
  React.useEffect(() => {
    if (visible) setDraft(applied);
  }, [visible]);
  const toggle = (l: StressLevel) =>
    setDraft((d) => (d.includes(l) ? d.filter((x) => x !== l) : [...d, l]));
  const option = (
    key: string,
    label: string,
    on: boolean,
    onPress: () => void,
    icon: React.ReactNode
  ) => (
    <TouchableOpacity
      key={key}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      accessibilityLabel={label}
      onPress={onPress}
      style={[st.option, on && st.optionOn]}
    >
      {icon}
      <Text style={[st.factor, { flex: 1, fontSize: 16 }]}>{label}</Text>
      <Ionicons
        name={on ? 'checkmark-circle' : 'ellipse-outline'}
        size={24}
        color={on ? SW.green : '#C9D3D0'}
      />
    </TouchableOpacity>
  );
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(29,43,51,0.3)' }}>
        <TouchableOpacity
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityLabel={tr('common.close')}
        />
        <SwipeSheet onClose={onClose} style={{ maxHeight: '88%' }}>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            automaticallyAdjustKeyboardInsets
            style={{ flexGrow: 0 }}
            contentContainerStyle={st.sheet}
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
            <View style={{ gap: 4 }}>
              <Text style={[st.title, { fontSize: 22 }]}>
                {tr('stressDiary.filterEntriesTitle')}
              </Text>
              <Text style={st.body}>{tr('stressDiary.filterEntriesSubtitle')}</Text>
            </View>
            {option(
              'all',
              tr('stressDiary.allEntries'),
              !draft.length,
              () => setDraft([]),
              <Ionicons name="layers-outline" size={22} color={SW.green} />
            )}
            {FILTER_LEVELS.map((l) =>
              option(
                l,
                STRESS_LEVELS[l].label,
                draft.includes(l),
                () => toggle(l),
                <Ionicons name="stats-chart" size={20} color={STRESS_LEVELS[l].color} />
              )
            )}
            <TouchableOpacity
              accessibilityRole="button"
              onPress={() => onApply(draft)}
              style={[st.button, { marginTop: 6 }]}
            >
              <Text style={st.buttonText}>{tr('stressDiary.showResults')}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              accessibilityRole="button"
              onPress={() => setDraft([])}
              style={{ alignItems: 'center', minHeight: 44, justifyContent: 'center' }}
            >
              <Text style={[st.link, { fontSize: 15 }]}>{tr('stressDiary.clearFilters')}</Text>
            </TouchableOpacity>
          </ScrollView>
        </SwipeSheet>
      </View>
    </Modal>
  );
}

function Mini({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <View style={{ flex: 1, backgroundColor: '#fff', borderRadius: 14, padding: 10, gap: 3 }}>
      <Text style={st.muted}>{label}</Text>
      <Text style={{ fontSize: 14, fontWeight: '800', color }} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

const st = StyleSheet.create({
  menuScrim: { flex: 1, backgroundColor: 'rgba(20,14,40,0.35)', justifyContent: 'flex-end' },
  menuBox: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 38,
  },
  menuPeek: { backgroundColor: '#F7F5FB', borderRadius: 16, padding: 14, gap: 4, marginBottom: 6 },
  menuPeekMeta: { fontSize: 13, fontWeight: '700', color: '#8A7FA3' },
  menuPeekText: { fontSize: 15, lineHeight: 21, color: '#352748' },
  menuGrab: {
    alignSelf: 'center',
    width: 40,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#E2DFEA',
    marginBottom: 8,
  },
  menuRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14 },
  menuLine: { borderTopWidth: 1, borderTopColor: '#F1EFF6' },
  menuIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuText: { fontSize: 17, fontWeight: '700', color: '#25145C' },
  card: {
    backgroundColor: '#fff',
    borderRadius: 22,
    padding: 16,
    gap: 11,
    borderWidth: 0,
    shadowColor: '#1E1432',
    shadowOpacity: 0.07,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 5 },
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  title: { fontSize: 16, fontWeight: '800', color: SW.ink, flexShrink: 1 },
  body: { fontSize: 13, lineHeight: 19, color: SW.ink },
  muted: { fontSize: 11, lineHeight: 16, color: SW.muted },
  factor: { fontSize: 14, fontWeight: '800', color: SW.ink },
  track: { height: 8, borderRadius: 4, backgroundColor: '#EEF3F0' },
  input: {
    backgroundColor: SW.bg,
    borderRadius: 14,
    padding: 12,
    minHeight: 70,
    color: SW.ink,
    textAlignVertical: 'top',
    fontSize: 13,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { backgroundColor: '#EEF3F0', borderRadius: 14, paddingHorizontal: 11, paddingVertical: 7 },
  chipText: { fontSize: 12, fontWeight: '700', color: SW.ink },
  button: {
    backgroundColor: SW.green,
    borderRadius: 14,
    padding: 14,
    alignItems: 'center',
    shadowColor: 'rgba(30,20,60,0.3)',
    shadowOpacity: 1,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 4 },
  },
  buttonText: { color: '#fff', fontWeight: '800' },
  pill: { borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4 },
  entry: {
    flexDirection: 'row',
    gap: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#EEF3F0',
  },
  bar: { width: 4, borderRadius: 2 },
  tag: { backgroundColor: '#F1F5F3', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4 },
  tagText: { fontSize: 11, fontWeight: '700', color: SW.muted },
  link: { fontSize: 12, fontWeight: '800', color: SW.green },
  small: {
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: '#EEF3F0',
  },
  filterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 40,
    borderRadius: 20,
    paddingHorizontal: 14,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#E3EBE7',
    shadowColor: '#DCE6E0',
    shadowOpacity: 1,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 4 },
  },
  filterText: { fontSize: 14, fontWeight: '800', color: SW.green },
  activeChip: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  more: {
    alignSelf: 'flex-end',
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F1F5F3',
  },
  sheet: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 22,
    paddingBottom: 40,
    gap: 12,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 54,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E3EBE7',
    paddingHorizontal: 14,
  },
  optionOn: { borderColor: SW.green, borderWidth: 2, backgroundColor: SW.mint },
});
