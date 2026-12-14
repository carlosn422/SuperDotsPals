import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { IconTile } from './IconTile';
import { supabase } from './supabase';
import { t, locale, type StringKey } from './i18n';

type Memory = {
  id: string;
  note: string;
  feeling: string | null;
  status: 'open' | 'better' | 'same' | 'worse' | 'resolved';
  last_rating: number | null;
  created_at: string;
};

/** Settings › Privacy: notes the user asked their pal to remember, with delete. */
export function PalMemories() {
  const [items, setItems] = useState<Memory[] | null>(null);
  const load = useCallback(async () => {
    const { data } = await supabase
      .from('pal_memories')
      .select('id,note,feeling,status,last_rating,created_at')
      .order('created_at', { ascending: false })
      .limit(50);
    setItems((data as Memory[]) || []);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  const remove = (m: Memory) =>
    Alert.alert(t('memory.deleteAsk'), m.note, [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('memory.delete'),
        style: 'destructive',
        onPress: async () => {
          const { error } = await supabase.from('pal_memories').delete().eq('id', m.id);
          if (!error) setItems((list) => (list || []).filter((x) => x.id !== m.id));
        },
      },
    ]);
  return (
    <View style={{ gap: 10 }}>
      <Text style={p.head} accessibilityRole="header">
        {t('memory.title')}
      </Text>
      <Text style={p.detail}>{t('memory.detail')}</Text>
      {items && !items.length ? (
        <View style={p.card}>
          <IconTile icon="bookmark-outline" color="#9B7BC8" size={40} />
          <Text style={[p.note, { flex: 1 }]}>{t('memory.empty')}</Text>
        </View>
      ) : null}
      {(items || []).map((m) => (
        <View key={m.id} style={p.card}>
          <IconTile
            icon={m.status === 'resolved' ? 'checkmark-circle-outline' : 'bookmark-outline'}
            color={m.status === 'resolved' ? '#34B37E' : '#9B7BC8'}
            size={40}
          />
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={p.note}>{m.note}</Text>
            <Text style={p.meta}>
              {[
                new Date(m.created_at).toLocaleDateString(locale(), {
                  month: 'short',
                  day: 'numeric',
                }),
                t(('memory.' + m.status) as StringKey),
                m.last_rating != null ? `${m.last_rating}/10` : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('memory.delete')}
            hitSlop={8}
            onPress={() => remove(m)}
          >
            <Ionicons name="trash-outline" size={19} color="#B5B0BE" />
          </Pressable>
        </View>
      ))}
    </View>
  );
}

const p = StyleSheet.create({
  head: { fontSize: 15, fontWeight: '900', color: '#252132', marginTop: 2 },
  detail: { fontSize: 12, color: '#888493', lineHeight: 17 },
  card: {
    backgroundColor: '#fff',
    borderRadius: 21,
    padding: 15,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    shadowColor: '#1E1432',
    shadowOpacity: 0.07,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 5 },
    elevation: 2,
  },
  note: { fontSize: 14, fontWeight: '700', color: '#252132', lineHeight: 19 },
  meta: { fontSize: 12, color: '#888493' },
});
