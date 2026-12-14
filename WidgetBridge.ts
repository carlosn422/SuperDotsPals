import { Platform } from 'react-native';
import { moodLabel } from './LittleSignalsData';
import {
  stressPointsWithSaved,
  dailyStress,
  energyScore,
  sameDay,
  STRESS_LEVELS,
  ScoredReading,
} from './StressEngine';

export const APP_GROUP = 'group.com.superdotspals.wellnest';
const localDay = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function setWidgetValue(key: string, value: string | number | Record<string, unknown>) {
  if (Platform.OS !== 'ios') return;
  try {
    const { ExtensionStorage } = require('@bacons/apple-targets');
    new ExtensionStorage(APP_GROUP).set(key, value);
    ExtensionStorage.reloadWidget();
  } catch (e) {
    console.warn('Widget value skipped', key, e);
  }
}
/** Today's water and caffeine for the Water and Caffeine widgets (they show 0 again after midnight). */
export const publishDrinksSnapshot = (d: {
  water: number;
  caffeine: number;
  waterGoal: number;
  caffeineLimit: number;
}) => setWidgetValue('drinksToday', { ...d, day: localDay() });
/** Water and Caffeine widgets show numbers only with Plus. */
export const publishWidgetPlus = (on: boolean) => setWidgetValue('plusActive', on ? 1 : 0);
/** Widget text follows the app's language setting. */
export const publishWidgetLanguage = (lang: string) => setWidgetValue('lang', lang);

// Shares today's stress snapshot with the home/lock-screen widget through the App Group.
export function publishStressSnapshot(readings: ScoredReading[]) {
  if (Platform.OS !== 'ios') return;
  try {
    const { ExtensionStorage } = require('@bacons/apple-targets');
    const today = dailyStress(stressPointsWithSaved(readings));
    const now = Date.now();
    const sleep =
      readings.find(
        (r) =>
          r.metric === 'sleep_minutes' && now - new Date(r.recorded_at).getTime() < 36 * 3600000
      )?.value ?? null;
    const kcal =
      readings.find(
        (r) => r.metric === 'active_energy_kcal' && sameDay(new Date(r.recorded_at), new Date())
      )?.value ?? null;
    const hrv = readings.find((r) => r.metric === 'hrv')?.value ?? null;
    const todayMax = (metric: string) => {
      const v = readings
        .filter((r) => r.metric === metric && sameDay(new Date(r.recorded_at), new Date()))
        .map((r) => Number(r.value));
      return v.length ? Math.round(Math.max(...v)) : -1;
    };
    const energy = energyScore({
      sleepMinutes: sleep,
      stress: today?.score ?? null,
      activeKcal: kcal,
    });
    const store = new ExtensionStorage(APP_GROUP);
    store.set('stressSnapshot', {
      score: today?.score ?? -1,
      level: today ? STRESS_LEVELS[today.level].label : '',
      updated: today ? Math.round(new Date(today.updated).getTime() / 1000) : 0,
      energy: energy ?? -1,
      hrv: hrv !== null ? Math.round(hrv) : -1,
      sleep: sleep !== null ? Math.round(sleep) : -1,
      steps: todayMax('steps'),
      daylight: todayMax('daylight_minutes'),
      day: localDay(),
    });
    ExtensionStorage.reloadWidget();
  } catch (e) {
    console.warn('Widget snapshot skipped', e);
  }
}

const MASCOT_ASSET: Record<string, string> = {
  Joyful: 'mascot_joy',
  Calm: 'mascot_disgust',
  Sad: 'mascot_sadness',
  Angry: 'mascot_anger',
  Anxious: 'mascot_fear',
  Tired: 'mascot_tired',
};
export type CircleWidgetSignal = {
  name: string;
  initials: string;
  color: string;
  emoji: string;
  label: string;
  at: string;
};
// Shares the latest Little Signals with the Little Signals widget. The user's own mood is only included when they turn off "Hide my mood on widgets".
export function publishCircleSnapshot(data: {
  signals: CircleWidgetSignal[];
  unseen: number;
  todayCount: number;
  friendCount: number;
  hideMood: boolean;
  showNames: boolean;
  mood: string;
}) {
  if (Platform.OS !== 'ios') return;
  try {
    const { ExtensionStorage } = require('@bacons/apple-targets');
    const store = new ExtensionStorage(APP_GROUP);
    store.set('circleSnapshot', {
      signals: data.signals
        .slice(0, 3)
        .map((s) => ({ ...s, at: Math.round(new Date(s.at).getTime() / 1000) })),
      unseen: data.unseen,
      todayCount: data.todayCount,
      friendCount: data.friendCount,
      hideMood: data.hideMood,
      showNames: data.showNames,
      mood: data.hideMood ? '' : moodLabel(data.mood),
      mascot: data.hideMood ? '' : MASCOT_ASSET[data.mood] || '',
    });
    ExtensionStorage.reloadWidget();
  } catch (e) {
    console.warn('Circle widget snapshot skipped', e);
  }
}
