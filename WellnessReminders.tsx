import { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, ActivityIndicator, Alert, StyleSheet } from 'react-native';
import * as Notifications from 'expo-notifications';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Ionicons from '@expo/vector-icons/Ionicons';
import { supabase } from './supabase';
import {
  cancelCheckins,
  checkinKey,
  checkinMark,
  checkinOn,
  isLegacyCheckin,
  scheduleCheckins,
} from './Nudges';
import { t as tr } from './i18n';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});
const TIMES = [
  { hour: 8, name: '8 AM' },
  { hour: 9, name: '9 AM' },
  { hour: 12, name: '12 PM' },
  { hour: 18, name: '6 PM' },
  { hour: 21, name: '9 PM' },
];
const THRESHOLDS = [
  { value: 60, name: 'Elevated' },
  { value: 75, name: 'High' },
  { value: 85, name: 'Overload' },
];
function StressAlertSettings({ account }: { account: string | null }) {
  const [enabled, setEnabled] = useState(false),
    [threshold, setThreshold] = useState(60),
    [busy, setBusy] = useState(false),
    [available, setAvailable] = useState(true);
  useEffect(() => {
    if (!account) return;
    void supabase
      .from('user_settings')
      .select('stress_alerts_enabled,stress_alert_threshold')
      .eq('user_id', account)
      .maybeSingle()
      .then(({ data, error }) => {
        if (error) {
          setAvailable(false);
          return;
        }
        setEnabled(!!data?.stress_alerts_enabled);
        setThreshold(Number(data?.stress_alert_threshold ?? 60));
      });
  }, [account]);
  async function save(nextEnabled: boolean, nextThreshold = threshold) {
    if (!account) return;
    setBusy(true);
    try {
      if (nextEnabled) {
        const p = await Notifications.getPermissionsAsync();
        if (!p.granted && !(await Notifications.requestPermissionsAsync()).granted)
          throw Error(tr('wellnessReminders.notificationsNotAllowed'));
      }
      const { error } = await supabase
        .from('user_settings')
        .update({ stress_alerts_enabled: nextEnabled, stress_alert_threshold: nextThreshold })
        .eq('user_id', account);
      if (error) throw error;
      setEnabled(nextEnabled);
      setThreshold(nextThreshold);
    } catch (e: any) {
      Alert.alert(
        tr('wellnessReminders.couldNotUpdateStressAlerts'),
        e?.message || tr('wellnessReminders.pleaseTryAgain')
      );
    } finally {
      setBusy(false);
    }
  }
  if (!available) return <Text style={s.foot}>{tr('wellnessReminders.stressAlertsDbUpdate')}</Text>;
  return (
    <View style={{ gap: 12 }}>
      <TouchableOpacity disabled={busy} onPress={() => void save(!enabled)} style={s.toggle}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={s.name}>{tr('wellnessReminders.stressAlerts')}</Text>
          <Text style={s.sub}>
            {enabled ? tr('wellnessReminders.notifyHighStress') : tr('common.off')}
          </Text>
        </View>
        <Ionicons
          name={enabled ? 'pulse' : 'pulse-outline'}
          size={26}
          color={enabled ? '#EE6F86' : '#A99FC0'}
        />
      </TouchableOpacity>
      <View style={s.grid}>
        {THRESHOLDS.map((t) => (
          <TouchableOpacity
            key={t.value}
            disabled={busy}
            onPress={() => void save(enabled, t.value)}
            style={[s.chip, { backgroundColor: threshold === t.value ? '#34B37E' : '#E4F6EA' }]}
          >
            <Text style={{ color: threshold === t.value ? '#fff' : '#1D2B33', fontWeight: '800' }}>
              {t.name} · {t.value}+
            </Text>
          </TouchableOpacity>
        ))}
      </View>
      <Text style={s.foot}>
        Checked each time MoodPals syncs Apple Health or your Apple Watch reads HRV, at most once
        every 3 hours. Alerts show your HRV and stress level and are not medical advice.
      </Text>
    </View>
  );
}
export default function WellnessReminders() {
  const [enabled, setEnabled] = useState(false),
    [hour, setHour] = useState(9);
  const [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true);
  const [account, setAccount] = useState<string | null>(null);
  const storageKey = checkinKey;
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user) throw Error(tr('wellnessReminders.pleaseSignIn'));
        const { data, error } = await supabase
          .from('user_settings')
          .select('daily_reminders_enabled,daily_reminder_hour')
          .eq('user_id', user.id)
          .maybeSingle();
        if (error) throw error;
        const scheduled = await checkinOn(await AsyncStorage.getItem(storageKey(user.id)));
        if (mounted) {
          setAccount(user.id);
          setHour(Number(data?.daily_reminder_hour ?? 9));
          setEnabled(scheduled);
        }
      } catch (e: any) {
        Alert.alert(
          tr('wellnessReminders.remindersUnavailable'),
          e?.message || tr('wellnessReminders.pleaseRetry')
        );
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);
  async function apply(shouldEnable: boolean, nextHour = hour) {
    if (!account) return;
    setBusy(true);
    try {
      if (shouldEnable) {
        const permission = await Notifications.getPermissionsAsync();
        if (!permission.granted) {
          const requested = await Notifications.requestPermissionsAsync();
          if (!requested.granted) throw Error(tr('wellnessReminders.notificationsNotAllowed'));
        }
      }
      const previous = await AsyncStorage.getItem(storageKey(account));
      if (shouldEnable && !(await scheduleCheckins(nextHour)))
        throw Error(tr('wellnessReminders.couldNotScheduleReminder'));
      const { error } = await supabase
        .from('user_settings')
        .update({
          daily_reminders_enabled: shouldEnable,
          daily_reminder_hour: nextHour,
          daily_reminder_minute: 0,
        })
        .eq('user_id', account);
      if (error) {
        if (shouldEnable && !previous) await cancelCheckins();
        throw error;
      }
      if (previous && isLegacyCheckin(previous))
        await Notifications.cancelScheduledNotificationAsync(previous).catch(() => {});
      if (shouldEnable) await AsyncStorage.setItem(storageKey(account), checkinMark(nextHour));
      else {
        await cancelCheckins();
        await AsyncStorage.removeItem(storageKey(account));
      }
      setEnabled(shouldEnable);
      setHour(nextHour);
    } catch (e: any) {
      Alert.alert(
        tr('wellnessReminders.couldNotUpdateReminders'),
        e?.message || tr('wellnessReminders.pleaseTryAgain')
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <View style={s.root}>
      <Text style={s.title}>{tr('wellnessReminders.remindersAndStressAlerts')}</Text>
      <Text style={s.sub}>{tr('wellnessReminders.scheduleDescription')}</Text>
      {loading ? (
        <ActivityIndicator color="#7139E9" />
      ) : (
        <>
          <TouchableOpacity disabled={busy} onPress={() => void apply(!enabled)} style={s.toggle}>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={s.name}>{tr('wellnessReminders.dailyWellnessCheckIn')}</Text>
              <Text style={s.sub}>
                {enabled
                  ? tr('wellnessReminders.scheduledOnThisDevice')
                  : tr('wellnessReminders.offOnThisDevice')}
              </Text>
            </View>
            <Ionicons
              name={enabled ? 'notifications' : 'notifications-off-outline'}
              size={26}
              color={enabled ? '#3BA986' : '#A99FC0'}
            />
          </TouchableOpacity>
          <Text style={s.name}>{tr('wellnessReminders.reminderTime')}</Text>
          <View style={s.grid}>
            {TIMES.map((t) => (
              <TouchableOpacity
                key={t.hour}
                disabled={busy}
                onPress={() => void apply(enabled, t.hour)}
                style={[s.chip, { backgroundColor: hour === t.hour ? '#7139E9' : '#F1EBFD' }]}
              >
                <Text style={{ color: hour === t.hour ? '#fff' : '#5D4199', fontWeight: '800' }}>
                  {t.name}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          <Text style={s.foot}>
            {(enabled
              ? tr('wellnessReminders.reminderScheduledDetail', {
                  time: TIMES.find((x) => x.hour === hour)?.name ?? '',
                })
              : tr('wellnessReminders.enableRemindersToSchedule')) +
              ' ' +
              tr('wellnessReminders.timesFollowLocalTime')}
          </Text>
          {busy ? <ActivityIndicator color="#7139E9" /> : null}
          <StressAlertSettings account={account} />
        </>
      )}
    </View>
  );
}
const s = StyleSheet.create({
  root: {
    backgroundColor: '#fff',
    borderRadius: 23,
    padding: 18,
    gap: 16,
    borderWidth: 0,
    shadowColor: '#1E1432',
    shadowOpacity: 0.07,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 5 },
  },
  title: { fontSize: 20, color: '#25145C', fontWeight: '900' },
  name: { fontSize: 15, color: '#25145C', fontWeight: '800' },
  sub: { color: '#8276A5', fontSize: 12, lineHeight: 18 },
  toggle: {
    borderWidth: 1,
    borderColor: '#EEE8FA',
    borderRadius: 16,
    padding: 15,
    flexDirection: 'row',
    alignItems: 'center',
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 9 },
  chip: { padding: 11, borderRadius: 15 },
  foot: { color: '#8276A5', fontSize: 11, lineHeight: 16 },
});
