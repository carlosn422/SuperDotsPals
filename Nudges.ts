import * as Notifications from 'expo-notifications';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';

// Friendly local notifications. Each app open pushes the "come back" ones further out,
// so they only arrive on days MoodPals wasn't opened. Tapping any of them opens the app.
const CHECKIN = 'checkin-',
  CIRCLE = 'circle-nudge-',
  CHEER = 'moodpals-cheer-';
export const checkinKey = (uid: string) => 'superdots-reminder-' + uid;
const CHECKINS = [
  'How are you feeling today? Your MoodPal is here for a quick check-in.',
  'Your Pal missed you today. How did your day go?',
  "Take a breath. A 10-second check-in helps you see how you're doing.",
];
const CIRCLE_NUDGES = [
  {
    title: "Don't forget your Circle 💛",
    body: "A quick hello can make someone's day. See how your Circle is doing.",
  },
  {
    title: 'Send a Little Signal 💛',
    body: "Let someone in your Circle know you're thinking of them.",
  },
];
const at = (days: number, hour: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(hour, 0, 0, 0);
  return d;
};
const scheduled = () =>
  Notifications.getAllScheduledNotificationsAsync().catch(
    () => [] as Notifications.NotificationRequest[]
  );
async function cancel(prefix: string) {
  await Promise.all(
    (await scheduled())
      .filter((n) => n.identifier.startsWith(prefix))
      .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier).catch(() => {}))
  );
}
const allowed = async () =>
  !!(await Notifications.getPermissionsAsync().catch(() => null))?.granted;
const date = (d: Date) =>
  ({ type: Notifications.SchedulableTriggerInputTypes.DATE, date: d }) as const;

/** The evening check-in for the next 7 days, skipping today (the app is open). Returns false if none could be scheduled. */
export async function scheduleCheckins(hour: number) {
  await cancel(CHECKIN);
  try {
    for (let d = 1; d <= 7; d++)
      await Notifications.scheduleNotificationAsync({
        identifier: CHECKIN + d,
        content: {
          title: 'A moment for you 💜',
          body: CHECKINS[d % CHECKINS.length],
          data: { screen: 'Actions' },
          sound: false,
        },
        trigger: date(at(d, hour)),
      });
  } catch {
    await cancel(CHECKIN);
    return false;
  }
  return true;
}
export const cancelCheckins = () => cancel(CHECKIN);
export const checkinMark = (hour: number) => CHECKIN + hour;
export const isLegacyCheckin = (saved: string | null) => !!saved && !saved.startsWith(CHECKIN);
/** On means a reminder is scheduled on this phone (older versions saved one repeating reminder's id). */
export async function checkinOn(saved: string | null) {
  if (!saved) return false;
  const all = await scheduled();
  return isLegacyCheckin(saved)
    ? all.some((n) => n.identifier === saved)
    : all.some((n) => n.identifier.startsWith(CHECKIN));
}

/** Run on every app open: moves the check-in to tomorrow and the Circle nudges 2 and 5 days out. */
export async function refreshNudges(uid: string) {
  if (!(await allowed())) return;
  const key = checkinKey(uid),
    saved = await AsyncStorage.getItem(key).catch(() => null);
  if (saved) {
    let hour = Number(saved.slice(CHECKIN.length));
    if (isLegacyCheckin(saved)) {
      // Older versions saved one repeating reminder's id; switch it to the skip-if-opened kind at the same time.
      await Notifications.cancelScheduledNotificationAsync(saved).catch(() => {});
      const { data } = await supabase
        .from('user_settings')
        .select('daily_reminder_hour')
        .eq('user_id', uid)
        .maybeSingle();
      hour = Number(data?.daily_reminder_hour ?? 20);
      await AsyncStorage.setItem(key, checkinMark(hour)).catch(() => {});
    }
    await scheduleCheckins(hour);
  }
  await cancel(CIRCLE);
  const { count } = await supabase
    .from('circle_links')
    .select('id', { count: 'exact', head: true })
    .eq('status', 'accepted')
    .or(`user_low.eq.${uid},user_high.eq.${uid}`);
  if (!count) return;
  for (const [i, d] of [2, 5].entries())
    await Notifications.scheduleNotificationAsync({
      identifier: CIRCLE + i,
      content: { ...CIRCLE_NUDGES[i], data: { action: 'circle', route: 'today' }, sound: false },
      trigger: date(at(d, 17)),
    }).catch(() => {});
}

/** Once a day per goal, right away. */
export async function cheer(kind: 'water' | 'steps', title: string, body: string) {
  const key = CHEER + kind,
    today = new Date().toDateString();
  if ((await AsyncStorage.getItem(key).catch(() => null)) === today || !(await allowed())) return;
  await AsyncStorage.setItem(key, today).catch(() => {});
  await Notifications.scheduleNotificationAsync({
    content: { title, body, sound: false },
    trigger: null,
  }).catch(() => {});
}
/** Steps come from Apple Health syncs, which also run in the background. Goal saved by HealthDetail (same key). */
export async function cheerSteps(steps: number) {
  let goal = 10000;
  try {
    goal =
      Number(JSON.parse((await AsyncStorage.getItem('moodpals-health-goals')) || '{}').steps) ||
      goal;
  } catch {}
  if (steps >= goal)
    await cheer(
      'steps',
      'Step goal reached 👟',
      `${Math.round(steps).toLocaleString()} steps today. Way to keep moving!`
    );
}
