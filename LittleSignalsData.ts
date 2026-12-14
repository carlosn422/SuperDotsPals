import type { EmojiStyle } from './EmojiCatalog';
import { t as tr, moodLabel as i18nMoodLabel } from './i18n';
// My Circle & Little Signals — shared constants plus the sample data used in prototype mode.
// The MOCK_* data is fictional and never read from or written to Supabase.
// Set to true to review the screens with local sample data instead of the live backend.
export const CIRCLE_PROTOTYPE = false;

// "Angry" stays the stored mood id (older apps and the server use it); it is shown as "Stressed".
export const moodLabel = (m?: string | null) =>
  !m ? '' : m.toLowerCase() === 'angry' ? tr('mood.Stressed') : i18nMoodLabel(m);
export const CIRCLE_MOODS = ['Joyful', 'Calm', 'Sad', 'Angry', 'Anxious', 'Tired'] as const;
export type CircleMood = (typeof CIRCLE_MOODS)[number];

export const MOOD_TINTS: Record<CircleMood, { color: string; tint: string }> = {
  Joyful: { color: '#8A5BE0', tint: '#F1EAFF' },
  Calm: { color: '#2FA67A', tint: '#E4F6EA' },
  Sad: { color: '#3E86D6', tint: '#E5F1FF' },
  Angry: { color: '#D94B45', tint: '#FFE9E6' },
  Anxious: { color: '#C99A12', tint: '#FFF6D6' },
  Tired: { color: '#7D7A9C', tint: '#EEEDF5' },
};

// Must stay a subset of public.circle_reaction_allowed (the server rejects anything else via RLS).
// Keep the Circle reaction picker focused on explicit emotional support. All six
// glyphs are already accepted by the existing server-side reaction allow-list.
export const SUPPORT_REACTIONS = ['❤️', '🫂', '🫶', '🌿', '💪', '🌙'] as const;
export const MOOD_REACTIONS: Record<CircleMood, string[]> = {
  Joyful: ['❤️', '🫶', '💪', '🫂'],
  Calm: ['❤️', '🫶', '🌿', '🫂'],
  Sad: ['❤️', '🫂', '🫶', '🌿'],
  Angry: ['🫂', '🫶', '🌿', '❤️'],
  Anxious: ['🫂', '🌿', '🫶', '❤️'],
  Tired: ['🌙', '🫂', '❤️', '🫶'],
};

// Plus: 12 per mood, the free four first. Plus reactions can be any emoji server-side (circle_reaction_ok);
// labels mirror public.circle_reaction_label so pushes read "{name}: Sending peace 🕊️".
export const PLUS_MOOD_REACTIONS: Record<CircleMood, string[]> = {
  Joyful: [...MOOD_REACTIONS.Joyful, '🤩', '🥳', '🎉', '🔥', '🌟', '🙌', '💃', '🌈'],
  Calm: [...MOOD_REACTIONS.Calm, '🪷', '🧘', '🌊', '🍃', '🕊️', '☁️', '🌸', '😌'],
  Sad: [...MOOD_REACTIONS.Sad, '💙', '🤗', '🧸', '🌻', '🌈', '🕯️', '💐', '☕'],
  Angry: [...MOOD_REACTIONS.Angry, '🧊', '🌬️', '🫧', '🤝', '🧘', '🌊', '🦾', '🕊️'],
  Anxious: [...MOOD_REACTIONS.Anxious, '🦋', '🌬️', '🫧', '🤝', '🧘', '☁️', '🐢', '🍵'],
  Tired: [...MOOD_REACTIONS.Tired, '😴', '💤', '🛌', '🦥', '☕', '🍵', '🌌', '⭐'],
};

// Historical reactions still use their original glyphs and descriptions.
export const REACTION_LABELS: Record<string, string> = {
  '🎉': 'So happy for you',
  '🙌': 'Love this',
  '✨': 'Keep shining',
  '❤️': 'Thinking of you',
  '💜': 'Thinking of you',
  '🌿': 'Take a breath',
  '☀️': 'Sending sunshine',
  '💚': 'Glad you’re feeling good',
  '🫂': 'Sending a hug',
  '🫶': 'Here for you',
  '🤗': 'Sending a hug',
  '💙': 'You’re not alone',
  '💪': 'You’ve got this',
  '🌙': 'Rest well',
  '☕': 'Coffee’s on me',
  '🥳': 'Celebrating with you',
  '🌟': 'Proud of you',
  '😊': 'You made me smile',
  '🧘': 'Stay centered',
  '☁️': 'Take it easy',
  '🍃': 'Peace to you',
  '🌊': 'Go with the flow',
  '🕊️': 'Sending peace',
  '😌': 'Love this calm',
  '🌧️': 'It’s okay to feel this',
  '🌈': 'Better days ahead',
  '🕯️': 'Holding space for you',
  '🧸': 'Sending comfort',
  '💐': 'Flowers for you',
  '🧊': 'Cool down',
  '🌬️': 'Breathe it out',
  '🤝': 'I’ve got your back',
  '🍵': 'Tea time',
  '😴': 'Get some sleep',
  '🛌': 'Rest up',
  '💤': 'Sweet dreams',
  '⭐': 'You did enough today',
  '🤩': 'You’re amazing',
  '🔥': 'You’re on fire',
  '💃': 'Dance it out',
  '🪷': 'Inner peace',
  '🌸': 'So peaceful',
  '🌻': 'Brighter days ahead',
  '🫧': 'Let it go',
  '🦾': 'Stronger than this',
  '🦋': 'You’ll get through this',
  '🐢': 'One step at a time',
  '🦥': 'Slow down',
  '🌌': 'Peaceful night',
};

// Retain the full catalogue for previously sent signals, notifications and history.
export const LITTLE_SIGNALS = [
  {
    id: 'thinking',
    emoji: '❤️',
    label: 'Thinking of you',
    notify: (n: string) => n + ' is thinking of you 💚',
  },
  {
    id: 'hug',
    emoji: '🤗',
    label: 'Sending a hug',
    notify: (n: string) => n + ' sent you a hug 🤗',
  },
  {
    id: 'here',
    emoji: '🫶',
    label: 'Here for you',
    notify: (n: string) => n + ' is here for you 🫶',
  },
  {
    id: 'sunshine',
    emoji: '☀️',
    label: 'Sending sunshine',
    notify: (n: string) => n + ' sent you some sunshine ☀️',
  },
  {
    id: 'gotthis',
    emoji: '💪',
    label: "You've got this",
    notify: (n: string) => n + ' says you’ve got this 💪',
  },
  {
    id: 'cheer',
    emoji: '🎉',
    label: 'Cheering you on',
    notify: (n: string) => n + ' is cheering you on 🎉',
  },
  {
    id: 'pray',
    emoji: '🙏',
    label: 'Praying for you',
    notify: (n: string) => n + ' is praying for you 🙏',
  },
  {
    id: 'proud',
    emoji: '🌟',
    label: 'Proud of you',
    notify: (n: string) => n + ' is proud of you 🌟',
  },
  { id: 'missyou', emoji: '💞', label: 'Missing you', notify: (n: string) => n + ' misses you 💞' },
  {
    id: 'madeday',
    emoji: '😊',
    label: 'You made my day',
    notify: (n: string) => n + ' says you made their day 😊',
  },
  {
    id: 'calm',
    emoji: '🌿',
    label: 'Sending calm',
    notify: (n: string) => n + ' sent you some calm 🌿',
  },
  {
    id: 'highfive',
    emoji: '🙌',
    label: 'High five',
    notify: (n: string) => n + ' sent you a high five 🙌',
  },
] as const;
// All 12 signals are shown: the first six are free, the rest need Plus (enforced in circle_send_signal).
export const FREE_SIGNAL_IDS = [
  'thinking',
  'hug',
  'here',
  'gotthis',
  'calm',
  'sunshine',
] as string[];
export const isPlusSignal = (id: string) => !FREE_SIGNAL_IDS.includes(id);
export const SELECTABLE_LITTLE_SIGNALS = [...LITTLE_SIGNALS].sort(
  (a, b) => Number(isPlusSignal(a.id)) - Number(isPlusSignal(b.id))
);
export type SignalId = (typeof LITTLE_SIGNALS)[number]['id'];
export const signalById = (id: SignalId) => LITTLE_SIGNALS.find((x) => x.id === id)!;

export type Friend = {
  id: string;
  name: string;
  initials: string;
  color: string;
  since: string;
  muted: boolean;
  hideMyMoods: boolean;
  realName?: string;
  nickname?: string;
  pinnedAt?: string;
};
export type CircleGroup = {
  id: string;
  name: string;
  icon: string;
  color: string;
  memberIds: string[];
  moods: CircleMood[];
  isDefault?: boolean;
};
export type FriendRequest = {
  id: string;
  direction: 'incoming' | 'outgoing';
  name: string;
  initials: string;
  color: string;
  sentAt: string;
  status: 'pending' | 'declined';
  groupId?: string;
  groupName?: string;
};
export type Reaction = {
  friendId: string;
  emoji: string;
  at: string;
  style?: EmojiStyle;
  message?: string;
};
// One reaction to one of my shared moods; read state is stored on the server (circle_reactions.read_at).
export type ReactionNotice = {
  id: string;
  moodId: string;
  mood: CircleMood;
  friendId: string;
  name: string;
  emoji: string;
  at: string;
  read: boolean;
};
export type MySharedMood = {
  id: string;
  mood: CircleMood;
  sharedAt: string;
  expiresAt: string;
  groupIds: string[];
  reactions: Reaction[];
  active: boolean;
};
export type FriendSharedMood = {
  id: string;
  friendId: string;
  mood: CircleMood;
  sharedAt: string;
  expiresAt: string;
  myReaction?: string;
  myReactionAt?: string;
  myReactionStyle?: EmojiStyle;
  myReactionMessage?: string;
};
export type ReceivedSignal = {
  id: string;
  friendId: string;
  signal: SignalId;
  at: string;
  seen: boolean;
  message?: string;
};
export type NotificationPrefs = {
  invites: boolean;
  approvals: boolean;
  signals: boolean;
  reactions: boolean;
  moods: boolean;
  showMoodOnLockScreen: boolean;
  showNamesInPreview: boolean;
};

const minutesAgo = (m: number) => new Date(Date.now() - m * 60000).toISOString();
const hoursFromNow = (h: number) => new Date(Date.now() + h * 3600000).toISOString();

export const MOCK_FRIENDS: Friend[] = [
  {
    id: 'jamie',
    name: 'Jamie',
    initials: 'J',
    color: '#7BC6A4',
    since: 'Aug 2026',
    muted: false,
    hideMyMoods: false,
  },
  {
    id: 'taylor',
    name: 'Taylor',
    initials: 'T',
    color: '#F2A65A',
    since: 'Sep 2026',
    muted: false,
    hideMyMoods: false,
  },
  {
    id: 'riley',
    name: 'Riley',
    initials: 'R',
    color: '#8FA7F5',
    since: 'Sep 2026',
    muted: false,
    hideMyMoods: false,
  },
  {
    id: 'casey',
    name: 'Casey',
    initials: 'C',
    color: '#E58BB0',
    since: 'Oct 2026',
    muted: false,
    hideMyMoods: false,
  },
  {
    id: 'mom',
    name: 'Mom',
    initials: 'M',
    color: '#B79CEB',
    since: 'Jul 2026',
    muted: false,
    hideMyMoods: false,
  },
  {
    id: 'alex',
    name: 'Alex',
    initials: 'A',
    color: '#6CB7D9',
    since: 'Oct 2026',
    muted: true,
    hideMyMoods: false,
  },
];
export const MOCK_GROUPS: CircleGroup[] = [
  {
    id: 'close',
    name: 'Close Friends',
    icon: 'heart',
    color: '#E76B8A',
    memberIds: ['jamie', 'taylor', 'riley', 'casey'],
    moods: [...CIRCLE_MOODS],
  },
  {
    id: 'family',
    name: 'Family',
    icon: 'home',
    color: '#488CD9',
    memberIds: ['mom', 'jamie'],
    moods: ['Joyful', 'Calm', 'Sad', 'Tired'],
  },
  {
    id: 'support',
    name: 'Support Team',
    icon: 'leaf',
    color: '#3BA986',
    memberIds: ['riley', 'alex'],
    moods: ['Sad', 'Angry', 'Anxious', 'Tired'],
  },
];
export const MOCK_REQUESTS: FriendRequest[] = [
  {
    id: 'rq1',
    direction: 'incoming',
    name: 'Morgan',
    initials: 'M',
    color: '#F0B95B',
    sentAt: minutesAgo(90),
    status: 'pending',
  },
  {
    id: 'rq2',
    direction: 'incoming',
    name: 'Sam',
    initials: 'S',
    color: '#9BD08A',
    sentAt: minutesAgo(60 * 26),
    status: 'pending',
  },
  {
    id: 'rq3',
    direction: 'outgoing',
    name: 'Jordan',
    initials: 'J',
    color: '#A49BEB',
    sentAt: minutesAgo(60 * 5),
    status: 'pending',
  },
  {
    id: 'rq4',
    direction: 'outgoing',
    name: 'Drew',
    initials: 'D',
    color: '#D9A08C',
    sentAt: minutesAgo(60 * 50),
    status: 'declined',
  },
];
export const MOCK_MY_MOODS: MySharedMood[] = [
  {
    id: 'm1',
    mood: 'Anxious',
    sharedAt: minutesAgo(140),
    expiresAt: hoursFromNow(21.6),
    groupIds: ['close', 'support'],
    active: true,
    reactions: [
      { friendId: 'jamie', emoji: '🫶', at: minutesAgo(120) },
      { friendId: 'taylor', emoji: '🤗', at: minutesAgo(95) },
      { friendId: 'riley', emoji: '💛', at: minutesAgo(40) },
    ],
  },
  {
    id: 'm2',
    mood: 'Calm',
    sharedAt: minutesAgo(60 * 7),
    expiresAt: hoursFromNow(17),
    groupIds: ['close'],
    active: true,
    reactions: [
      { friendId: 'jamie', emoji: '🌿', at: minutesAgo(60 * 6) },
      { friendId: 'casey', emoji: '☀️', at: minutesAgo(60 * 5) },
    ],
  },
  {
    id: 'm3',
    mood: 'Tired',
    sharedAt: minutesAgo(60 * 30),
    expiresAt: minutesAgo(60 * 6),
    groupIds: ['family'],
    active: false,
    reactions: [
      { friendId: 'mom', emoji: '☕', at: minutesAgo(60 * 29) },
      { friendId: 'jamie', emoji: '🌙', at: minutesAgo(60 * 28) },
    ],
  },
  {
    id: 'm4',
    mood: 'Joyful',
    sharedAt: minutesAgo(60 * 52),
    expiresAt: minutesAgo(60 * 28),
    groupIds: ['close', 'family'],
    active: false,
    reactions: [],
  },
];
export const MOCK_FRIEND_MOODS: FriendSharedMood[] = [
  {
    id: 'f1',
    friendId: 'taylor',
    mood: 'Sad',
    sharedAt: minutesAgo(35),
    expiresAt: hoursFromNow(23.4),
  },
  {
    id: 'f2',
    friendId: 'mom',
    mood: 'Joyful',
    sharedAt: minutesAgo(60 * 3),
    expiresAt: hoursFromNow(21),
    myReaction: '🎉',
  },
  {
    id: 'f3',
    friendId: 'riley',
    mood: 'Tired',
    sharedAt: minutesAgo(60 * 9),
    expiresAt: hoursFromNow(15),
  },
];
export const MOCK_SIGNALS: ReceivedSignal[] = [
  { id: 's1', friendId: 'jamie', signal: 'hug', at: minutesAgo(25), seen: false },
  { id: 's2', friendId: 'taylor', signal: 'thinking', at: minutesAgo(80), seen: false },
  { id: 's3', friendId: 'mom', signal: 'sunshine', at: minutesAgo(60 * 4), seen: true },
  { id: 's4', friendId: 'casey', signal: 'gotthis', at: minutesAgo(60 * 27), seen: true },
];
export const MOCK_INVITE = { code: 'MP-7K3D9', expiresAt: hoursFromNow(24 * 6 + 5) };
// Codes the Enter Invite Code screen recognises, to demonstrate each state.
export const MOCK_CODE_LOOKUP: Record<
  string,
  {
    state: 'valid' | 'expired' | 'revoked';
    name: string;
    initials: string;
    color: string;
    mutual?: string;
  }
> = {
  'MP-4QW8N': { state: 'valid', name: 'Priya', initials: 'P', color: '#F29E7A', mutual: 'Jamie' },
  'MP-2EXP1': { state: 'expired', name: 'Chris', initials: 'C', color: '#9DB4C9' },
  'MP-9RVK0': { state: 'revoked', name: 'Lee', initials: 'L', color: '#C3A6E0' },
};
export const DEFAULT_PREFS: NotificationPrefs = {
  invites: true,
  approvals: true,
  signals: true,
  reactions: true,
  moods: true,
  showMoodOnLockScreen: false,
  showNamesInPreview: true,
};

export function timeAgo(iso: string) {
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (m < 1) return tr('time.justNow');
  if (m < 60) return tr('time.mAgo', { n: m });
  const h = Math.round(m / 60);
  if (h < 24) return tr('time.hAgo', { n: h });
  const d = Math.round(h / 24);
  return d === 1 ? tr('time.yesterday') : tr('time.dAgo', { n: d });
}
export function timeLeft(iso: string) {
  const m = Math.round((new Date(iso).getTime() - Date.now()) / 60000);
  if (m <= 0) return tr('time.expired');
  if (m < 60) return tr('time.mLeft', { n: m });
  return tr('time.hLeft', { n: Math.round(m / 60) });
}
export const isToday = (iso: string) => new Date(iso).toDateString() === new Date().toDateString();
