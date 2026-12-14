import { useCallback, useEffect, useState } from 'react';
import { moodLabel } from './LittleSignalsData';
import {
  View,
  Text,
  TouchableOpacity,
  ActivityIndicator,
  Switch,
  StyleSheet,
  AppState,
} from 'react-native';
import { CARD_EDGE } from './MoodMascot';
import { supabase } from './supabase';
import SuperdotMascot from './SuperdotMascot';
import { usePlus } from './PlusStore';
import {
  useFamilyProfiles,
  ManageFamilyProfile,
  familyProfilesChanged,
  MASCOT_ID,
  type FamilyProfile,
} from './FamilyWatches';
import { t as tr } from './i18n';

type MoodRow = { mood: string; occurred_at: string };
type Reaction = {
  id: string;
  mood: string;
  reactor_name: string;
  emoji: string;
  reacted_at: string;
};
type Group = { id: string; name: string; allowed_moods: string[] };
const purple = '#6953CA',
  red = '#C64F67',
  ink = '#271C49';

function FamilyCard({
  profile,
  groups,
  onManage,
}: {
  profile: FamilyProfile;
  groups: Group[];
  onManage: () => void;
}) {
  const [moods, setMoods] = useState<MoodRow[]>([]),
    [reactions, setReactions] = useState<Reaction[]>([]),
    [shared, setShared] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null),
    [error, setError] = useState(''),
    [loaded, setLoaded] = useState(false);
  const load = useCallback(async () => {
    const [m, r, g] = await Promise.all([
      supabase.rpc('family_profile_moods', { p_profile: profile.id, p_limit: 6 }),
      supabase.rpc('family_profile_reactions', { p_profile: profile.id, p_limit: 10 }),
      supabase.from('family_profile_groups').select('group_id').eq('profile_user_id', profile.id),
    ]);
    setLoaded(true);
    if (m.error || r.error || g.error) {
      setError(tr('familyTab.loadError'));
      return;
    }
    setError('');
    setMoods((m.data as MoodRow[]) || []);
    setReactions((r.data as Reaction[]) || []);
    setShared(((g.data || []) as { group_id: string }[]).map((x) => x.group_id));
  }, [profile.id]);
  useEffect(() => {
    void load();
    const t = setInterval(() => {
      if (AppState.currentState === 'active') void load();
    }, 30000);
    return () => clearInterval(t);
  }, [load, profile.moodAt]);
  const toggle = async (id: string, on: boolean) => {
    setBusy(id);
    setError('');
    const { error: e } = on
      ? await supabase.rpc('family_set_share_group', { p_profile: profile.id, p_group: id })
      : await supabase
          .from('family_profile_groups')
          .delete()
          .eq('profile_user_id', profile.id)
          .eq('group_id', id);
    if (e)
      setError(
        /Plus/.test(e.message)
          ? tr('familyTab.plusRequiredForGroup')
          : tr('familyTab.updateSharingError')
      );
    else setShared((s) => (on ? [id] : s.filter((x) => x !== id)));
    setBusy(null);
  };
  const latest = moods[0];
  return (
    <View style={styles.card}>
      <View style={{ alignItems: 'center', gap: 4 }}>
        {latest ? (
          <SuperdotMascot id={MASCOT_ID[latest.mood.toLowerCase()] || 'joy'} size={110} />
        ) : null}
        <Text style={styles.title}>{profile.name}</Text>
        <Text style={styles.sub}>
          {latest
            ? moodLabel(latest.mood) + ' · ' + new Date(latest.occurred_at).toLocaleString()
            : loaded
              ? tr('familyTab.noMoodYet')
              : tr('familyTab.loading')}
        </Text>
        {moods.length > 1 ? (
          <Text style={styles.sub}>
            Earlier:{' '}
            {moods
              .slice(1)
              .map((m) => m.mood)
              .join(', ')}
          </Text>
        ) : null}
      </View>
      {error ? <Text style={[styles.sub, { color: red }]}>{error}</Text> : null}
      <Text style={styles.heading}>{tr('familyTab.reactions')}</Text>
      {reactions.length ? (
        reactions.map((r) => (
          <Text key={r.id} style={styles.sub}>
            {r.emoji} {r.reactor_name} · to {r.mood.toLowerCase()} ·{' '}
            {new Date(r.reacted_at).toLocaleString()}
          </Text>
        ))
      ) : (
        <Text style={styles.sub}>{tr('familyTab.noReactionsYet')}</Text>
      )}
      <Text style={styles.heading}>{tr('familyTab.sharesWith')}</Text>
      <Text style={styles.sub}>{tr('familyTab.sharesWithDesc')}</Text>
      <View style={styles.row}>
        <Text style={styles.rowTitle}>{tr('familyTab.you')}</Text>
        <Switch value disabled accessibilityLabel={tr('familyTab.youAlwaysNotified')} />
      </View>
      {groups.map((g) => (
        <View key={g.id} style={styles.row}>
          <View style={{ flex: 1 }}>
            <Text style={styles.rowTitle}>{g.name}</Text>
            <Text style={styles.sub}>
              {(g.allowed_moods || []).join(', ') || tr('familyTab.noMoodsAllowed')}
            </Text>
          </View>
          {busy === g.id ? (
            <ActivityIndicator color={purple} />
          ) : (
            <Switch
              value={shared.includes(g.id)}
              onValueChange={(on) => void toggle(g.id, on)}
              trackColor={{ true: purple }}
              accessibilityLabel={tr('familyTab.shareWith', { name: g.name })}
            />
          )}
        </View>
      ))}
      {groups.length === 0 ? (
        <Text style={styles.sub}>{tr('familyTab.createGroupsInCircle')}</Text>
      ) : null}
      <TouchableOpacity
        onPress={onManage}
        accessibilityRole="button"
        accessibilityLabel={tr('familyTab.manageProfile', { name: profile.name })}
      >
        <Text style={{ color: purple, fontWeight: '800' }}>{tr('familyTab.manageOrRemove')}</Text>
      </TouchableOpacity>
    </View>
  );
}

export default function FamilyTab({ onAdd }: { onAdd: () => void }) {
  const { profiles, slots, loading, error, load } = useFamilyProfiles();
  const { isPlus, showPaywall } = usePlus();
  const full = profiles.length >= slots;
  const [groups, setGroups] = useState<Group[]>([]),
    [managing, setManaging] = useState<FamilyProfile | null>(null),
    [notice, setNotice] = useState('');
  useEffect(() => {
    void supabase
      .from('circle_groups')
      .select('id,name,allowed_moods')
      .order('created_at')
      .then(({ data }) => setGroups((data as Group[]) || []));
  }, [profiles.length]);
  return (
    <View style={{ gap: 14 }}>
      <Text style={[styles.title, { fontSize: 28 }]}>{tr('familyTab.title')}</Text>
      <Text style={styles.sub}>
        Mood-only Apple Watches linked under your account. {profiles.length}/{slots} used.
      </Text>
      {notice ? (
        <Text style={[styles.sub, { color: '#2E8B57', fontWeight: '700' }]}>{notice}</Text>
      ) : null}
      {error ? <Text style={[styles.sub, { color: red }]}>{error}</Text> : null}
      {loading && profiles.length === 0 ? <ActivityIndicator color={purple} /> : null}
      {!loading && profiles.length === 0 && !error ? (
        <View style={[styles.card, { alignItems: 'center' }]}>
          <Text style={styles.heading}>{tr('familyTab.noFamilyWatchesYet')}</Text>
          <Text style={[styles.sub, { textAlign: 'center' }]}>
            {tr('familyTab.setupInstructions')}
          </Text>
          <TouchableOpacity style={styles.button} onPress={onAdd} accessibilityRole="button">
            <Text style={{ color: 'white', fontWeight: '800' }}>
              {tr('familyTab.addFamilyWatch')}
            </Text>
          </TouchableOpacity>
        </View>
      ) : null}
      {profiles.map((p) => (
        <FamilyCard
          key={p.id}
          profile={p}
          groups={groups}
          onManage={() => {
            setNotice('');
            setManaging(p);
          }}
        />
      ))}
      {profiles.length > 0 ? (
        <TouchableOpacity
          style={[
            styles.button,
            { alignSelf: 'center' },
            full && (isPlus || slots > 1) && { opacity: 0.5 },
          ]}
          disabled={full && (isPlus || slots > 1)}
          accessibilityRole="button"
          onPress={() => (full ? showPaywall('family') : onAdd())}
        >
          <Text style={{ color: 'white', fontWeight: '800' }}>
            {full && (isPlus || slots > 1)
              ? tr('familyTab.allWatchesUsed', { count: slots })
              : tr('familyTab.addAnotherFamilyWatch')}
          </Text>
        </TouchableOpacity>
      ) : null}
      {managing ? (
        <ManageFamilyProfile
          profile={managing}
          onClose={() => setManaging(null)}
          onDeleted={async () => {
            setManaging(null);
            await load();
            familyProfilesChanged();
            setNotice(tr('familyTab.profileRemoved', { name: managing.name }));
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: 'white', borderRadius: 22, padding: 16, gap: 8, ...CARD_EDGE },
  title: { fontWeight: '900', fontSize: 20, color: '#251C45' },
  heading: { fontWeight: '800', color: ink, marginTop: 6 },
  sub: { fontSize: 12, lineHeight: 18, color: '#807694' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 4,
  },
  rowTitle: { fontWeight: '700', color: ink },
  button: {
    backgroundColor: purple,
    borderRadius: 16,
    paddingVertical: 12,
    paddingHorizontal: 20,
    marginTop: 6,
  },
});
