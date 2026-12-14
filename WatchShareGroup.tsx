import { useEffect, useState } from 'react';
import { ActivityIndicator, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from './supabase';
import { usePlus } from './PlusStore';
import { t as tr } from './i18n';

type Group = {
  id: string;
  name: string;
  icon: string;
  color: string;
  is_default: boolean;
  circle_group_members: { member_id: string }[];
};
const green = '#34B37E',
  ink = '#1D2B33',
  muted = '#6E7D86';

// Which Circle group receives moods picked on this watch. Friends by default; other groups need Plus.
export default function WatchShareGroup({ kind, id }: { kind: 'watch' | 'family'; id: string }) {
  const { isPlus, showPaywall } = usePlus();
  const [groups, setGroups] = useState<Group[]>([]),
    [current, setCurrent] = useState<string | null>(null),
    [saving, setSaving] = useState<string | null>(null),
    [error, setError] = useState('');
  useEffect(() => {
    let on = true;
    (async () => {
      const [g, c] = await Promise.all([
        supabase
          .from('circle_groups')
          .select('id,name,icon,color,is_default,circle_group_members(member_id)')
          .order('is_default', { ascending: false })
          .order('created_at'),
        kind === 'watch'
          ? supabase.rpc('watch_share_groups')
          : supabase.from('family_profile_groups').select('group_id').eq('profile_user_id', id),
      ]);
      if (!on) return;
      if (g.error || c.error) {
        setError(tr('watchShareGroup.loadError'));
        return;
      }
      setGroups((g.data as any) || []);
      const rows = (c.data as any[]) || [];
      setCurrent(
        kind === 'watch'
          ? rows.find((r) => r.device_id === id)?.group_id || null
          : rows[0]?.group_id || null
      );
    })();
    return () => {
      on = false;
    };
  }, [kind, id]);
  async function pick(g: Group) {
    if (g.id === current || saving) return;
    if (!g.is_default && !isPlus) {
      showPaywall('circles');
      return;
    }
    const prev = current;
    setCurrent(g.id);
    setSaving(g.id);
    setError('');
    const { error: e } =
      kind === 'watch'
        ? await supabase.rpc('watch_set_share_group', { p_device: id, p_group: g.id })
        : await supabase.rpc('family_set_share_group', { p_profile: id, p_group: g.id });
    if (e) {
      setCurrent(prev);
      setError(e.message || tr('watchShareGroup.saveError'));
    }
    setSaving(null);
  }
  return (
    <View
      style={{
        backgroundColor: '#fff',
        borderRadius: 22,
        padding: 16,
        gap: 8,
        shadowColor: '#DCE8E1',
        shadowOpacity: 1,
        shadowRadius: 0,
        shadowOffset: { width: 0, height: 4 },
      }}
    >
      <Text accessibilityRole="header" style={{ fontSize: 16, fontWeight: '900', color: ink }}>
        {tr('watchShareGroup.header')}
      </Text>
      <Text style={{ fontSize: 12, color: muted, lineHeight: 17 }}>
        {tr('watchShareGroup.description')}
      </Text>
      {!groups.length && !error ? (
        <ActivityIndicator color={green} style={{ marginVertical: 10 }} />
      ) : null}
      {groups.map((g) => {
        const on = g.id === current;
        const locked = !g.is_default && !isPlus;
        const n = g.circle_group_members?.length || 0;
        return (
          <TouchableOpacity
            key={g.id}
            onPress={() => void pick(g)}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            accessibilityLabel={
              locked ? tr('watchShareGroup.accessibilityLocked', { name: g.name }) : g.name
            }
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              padding: 10,
              borderRadius: 18,
              borderWidth: 2,
              borderColor: on ? green : '#EEF3F0',
              backgroundColor: on ? '#F0FAF4' : '#fff',
            }}
          >
            <View
              style={{
                width: 40,
                height: 40,
                borderRadius: 20,
                backgroundColor: (g.color || green) + '22',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Ionicons name={(g.icon || 'people') as any} size={19} color={g.color || green} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '800', color: ink, fontSize: 14 }}>{g.name}</Text>
              <Text style={{ fontSize: 11, color: muted }}>
                {n === 1
                  ? tr('watchShareGroup.memberCountOne', { count: n })
                  : tr('watchShareGroup.memberCountOther', { count: n })}
                {g.is_default ? tr('watchShareGroup.defaultSuffix') : ''}
              </Text>
            </View>
            {locked ? (
              <View
                style={{
                  backgroundColor: '#F1EAFF',
                  borderRadius: 10,
                  paddingHorizontal: 8,
                  paddingVertical: 3,
                }}
              >
                <Text style={{ fontSize: 11, fontWeight: '900', color: '#7139E9' }}>
                  {tr('watchShareGroup.plusBadge')}
                </Text>
              </View>
            ) : saving === g.id ? (
              <ActivityIndicator color={green} />
            ) : (
              <Ionicons
                name={on ? 'checkmark-circle' : 'ellipse-outline'}
                size={24}
                color={on ? green : '#C9D2CE'}
              />
            )}
          </TouchableOpacity>
        );
      })}
      {error ? (
        <Text style={{ fontSize: 12, color: '#C64F67', fontWeight: '700' }}>{error}</Text>
      ) : null}
    </View>
  );
}
