import { useEffect, useState } from 'react';
import { AppState, Text, TouchableOpacity, View } from 'react-native';
import { CARD_EDGE } from './MoodMascot';
import Ionicons from '@expo/vector-icons/Ionicons';
import { supabase } from './supabase';

type Running = { id: string; child_id: string; deadline_at: string; name: string };

/** Running screen-time timers, shown on Today only while one is active. Tap a child to open it in Family. */
export function TodayTimers({
  focused,
  onOpen,
}: {
  focused: boolean;
  onOpen: (childId: string) => void;
}) {
  const [rows, setRows] = useState<Running[]>([]),
    [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!focused) return;
    let live = true;
    const load = async () => {
      const [s, c] = await Promise.all([
        supabase
          .from('screen_break_sessions')
          .select('id,child_id,deadline_at')
          .eq('status', 'active')
          .gt('deadline_at', new Date().toISOString())
          .order('deadline_at'),
        supabase.from('family_children').select('id,name'),
      ]);
      if (!live || s.error || c.error) return;
      const names = new Map(
        (c.data || []).map((x: { id: string; name: string }) => [x.id, x.name])
      );
      setRows(
        ((s.data || []) as Omit<Running, 'name'>[])
          .filter((r) => names.has(r.child_id))
          .map((r) => ({ ...r, name: names.get(r.child_id)! }))
      );
      setNow(Date.now());
    };
    void load();
    const t = setInterval(() => {
      if (AppState.currentState === 'active') void load();
    }, 30000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [focused]);
  const shown = rows.filter((r) => new Date(r.deadline_at).getTime() > now);
  if (!shown.length) return null;
  return (
    <View
      style={{
        backgroundColor: '#fff',
        borderRadius: 22,
        ...CARD_EDGE,
        padding: 12,
        marginBottom: 14,
        gap: 8,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View
          style={{
            width: 30,
            height: 30,
            borderRadius: 15,
            backgroundColor: '#58CC02',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Ionicons name="timer" size={16} color="#fff" />
        </View>
        <Text style={{ fontSize: 16, fontWeight: '800', color: '#3C3C3C' }}>
          Screen time running
        </Text>
      </View>
      {shown.map((r) => {
        const min = Math.max(1, Math.ceil((new Date(r.deadline_at).getTime() - now) / 60000));
        return (
          <TouchableOpacity
            key={r.id}
            accessibilityRole="button"
            accessibilityLabel={`${r.name}, ${min} minutes left. Open in Family.`}
            onPress={() => onOpen(r.child_id)}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 }}
          >
            <View
              style={{
                width: 34,
                height: 34,
                borderRadius: 17,
                backgroundColor: '#DDF4FF',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={{ fontSize: 15, fontWeight: '900', color: '#1899D6' }}>
                {r.name.slice(0, 1).toUpperCase()}
              </Text>
            </View>
            <Text
              style={{ flex: 1, fontSize: 15, fontWeight: '700', color: '#3C3C3C' }}
              numberOfLines={1}
            >
              {r.name}
            </Text>
            <Text
              style={{ fontSize: 15, fontWeight: '800', color: min <= 5 ? '#FF9600' : '#58A700' }}
            >
              {min} min left
            </Text>
            <Ionicons name="chevron-forward" size={18} color="#AFAFAF" />
          </TouchableOpacity>
        );
      })}
    </View>
  );
}
