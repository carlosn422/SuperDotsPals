import MoodCheckinWizard from './MoodCheckinWizard';
import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Alert,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { supabase } from './supabase';
import SuperdotMascot from './SuperdotMascot';
import StressDiary from './StressDiary';
import {
  ChatAction,
  ACTION_META,
  actionsFor,
  useStressContext,
  StressContextBar,
  promptsFor,
  TypingBubble,
} from './ChatExtras';
import Ionicons from '@expo/vector-icons/Ionicons';
import { usePlus } from './PlusStore';
import { t as tr, getLang, t } from './i18n';
import VoiceFriend, { RoundButton } from './VoiceFriend';

type Entry = {
  id: string;
  body: string;
  mood: string | null;
  intensity: number | null;
  energy_level: string | null;
  stress_factors: string[];
  occurred_at: string;
};
type Message = { id: string; role: 'user' | 'assistant'; content: string; created_at: string };
export default function WellnessCompanion({
  companion,
  color,
  initialView = 'checkin',
  initialTyping = false,
  chatOnly = false,
  onClose,
  onMoodSaved,
  onCheckinDone,
  onWizardNavigate,
  onOpenInsights,
  onFindVerse,
  onAction,
  onShareWithCircle,
}: {
  chatOnly?: boolean;
  onClose?: () => void;
  initialTyping?: boolean;
  onShareWithCircle?: (mood: string) => void;
  onAction?: (a: ChatAction) => void;
  companion: string;
  color: string;
  initialView?: 'checkin' | 'chat' | 'history';
  onMoodSaved?: (mood: string) => void;
  onMoodPreview?: (mood: string) => void;
  onCheckinDone?: () => void;
  onWizardNavigate?: () => void;
  onOpenInsights?: () => void;
  onFindVerse?: (mood: string, answers: Record<string, string>) => void;
}) {
  const { isPlus, showPaywall } = usePlus();
  const [events, setEvents] = useState<Entry[]>([]);
  const [view, setView] = useState<'checkin' | 'chat' | 'history'>(initialView);
  const [chatText, setChatText] = useState(''),
    [messages, setMessages] = useState<Message[]>([]),
    [conversationId, setConversationId] = useState<string | null>(null),
    [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<string | null>(null),
    [failed, setFailed] = useState<{ text: string; error: string } | null>(null);
  const ctx = useStressContext();
  const [talking, setTalking] = useState(false),
    [topic, setTopic] = useState<string | undefined>(),
    [, setTyping] = useState(initialTyping),
    [, setFirstName] = useState('');
  useEffect(() => {
    void (async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;
      const { data } = await supabase
        .from('profiles')
        .select('display_name')
        .eq('id', user.id)
        .maybeSingle();
      setFirstName(
        String(data?.display_name || '')
          .trim()
          .split(/\s+/)[0] || ''
      );
    })();
  }, []);
  // Free users still open the call screen: it plays a recorded sample call and offers Plus at the end.
  const call = (t?: string) => {
    setTopic(t);
    setTalking(true);
  };
  const scroller = React.useRef<ScrollView>(null);
  async function userId() {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) throw Error(tr('wellnessCompanion.pleaseSignIn'));
    return user.id;
  }
  // Diary rows can be added outside this screen (a voice call logs one), so refresh them whenever the diary is shown.
  async function loadEntries() {
    try {
      const id = await userId();
      const { data, error } = await supabase
        .from('wellness_journal')
        .select('id,body,mood,intensity,energy_level,stress_factors,occurred_at')
        .eq('user_id', id)
        .order('occurred_at', { ascending: false })
        .limit(150);
      if (error) throw error;
      setEvents((data || []) as Entry[]);
    } catch {}
  }
  async function load() {
    try {
      const id = await userId();
      const [e, c] = await Promise.all([
        supabase
          .from('wellness_journal')
          .select('id,body,mood,intensity,energy_level,stress_factors,occurred_at')
          .eq('user_id', id)
          .order('occurred_at', { ascending: false })
          .limit(150),
        supabase
          .from('wellness_conversations')
          .select('id')
          .eq('user_id', id)
          .order('created_at', { ascending: false })
          .limit(1),
      ]);
      if (e.error) throw e.error;
      setEvents((e.data || []) as Entry[]);
      const cid = c.data?.[0]?.id;
      if (cid) {
        setConversationId(cid);
        const { data, error } = await supabase
          .from('wellness_messages')
          .select('id,role,content,created_at')
          .eq('conversation_id', cid)
          .order('created_at', { ascending: true })
          .limit(80);
        if (error) throw error;
        setMessages((data || []) as Message[]);
      }
    } catch (err: any) {
      Alert.alert(
        tr('wellnessCompanion.unableToLoadJournal'),
        err?.message || tr('wellnessCompanion.pleaseRetry')
      );
    }
  }
  useEffect(() => {
    void load();
  }, []);
  async function send(text?: string) {
    const input = (text ?? chatText).trim();
    if (!input || busy) return;
    if (!isPlus) {
      showPaywall('reflections');
      return;
    }
    if (input.length > 3000) {
      Alert.alert(
        tr('wellnessCompanion.messageTooLong'),
        tr('wellnessCompanion.messageTooLongDesc')
      );
      return;
    }
    setBusy(true);
    setPending(input);
    setFailed(null);
    if (text === undefined) setChatText('');
    try {
      const call = supabase.functions.invoke('superdot-chat', {
        body: { message: input, conversationId, clientContext: ctx.text, lang: getLang() },
      });
      const timeout = new Promise<never>((_, reject) =>
        setTimeout(() => reject(Error(tr('wellnessCompanion.timeoutError'))), 45000)
      );
      const { data, error } = await Promise.race([call, timeout]);
      if (error) {
        let msg = tr('wellnessCompanion.networkError');
        try {
          const detail = await (error as any).context?.json?.();
          if (detail?.error) msg = detail.error;
          if (detail?.code === 'reflection_limit' && !detail.plus) showPaywall('reflections');
        } catch {}
        throw Error(msg);
      }
      if (data?.error) throw Error(data.error);
      if (!data?.reply || !data?.conversationId)
        throw Error(tr('wellnessCompanion.incompleteResponse'));
      setConversationId(data.conversationId);
      const now = new Date().toISOString();
      setMessages((prev) => [
        ...prev,
        { id: 'user-' + Date.now(), role: 'user', content: input, created_at: now },
        { id: 'ai-' + Date.now(), role: 'assistant', content: data.reply, created_at: now },
      ]);
    } catch (e: any) {
      setFailed({ text: input, error: e?.message || tr('wellnessCompanion.somethingWentWrong') });
    } finally {
      setBusy(false);
      setPending(null);
    }
  }
  async function saveToDiary(content: string) {
    try {
      const id = await userId();
      const { error } = await supabase.from('wellness_journal').insert({
        user_id: id,
        body: tr('wellnessCompanion.fromAskMoodPal', { content }).slice(0, 10000),
        entry_type: 'ai_summary',
      });
      if (error) throw error;
      await load();
      Alert.alert(tr('wellnessCompanion.savedToDiary'));
    } catch (e: any) {
      Alert.alert(tr('common.couldNotSave'), e?.message || tr('common.tryAgain'));
    }
  }
  const thread = (
    <>
      {messages.length === 0 && !pending ? (
        <Text style={[s.sub, chatOnly && { fontSize: 16, lineHeight: 23 }]}>
          {tr('wellnessCompanion.chatEmptyPrompt')}
        </Text>
      ) : null}
      {messages.map((m) => (
        <View
          key={m.id}
          style={{
            gap: 6,
            alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start',
            maxWidth: '92%',
          }}
        >
          <View
            style={[
              s.message,
              { maxWidth: '100%', backgroundColor: m.role === 'user' ? '#EEEAF8' : '#F2F4F4' },
            ]}
          >
            <Text style={s.messageText}>{m.content}</Text>
          </View>
          {m.role === 'assistant' ? (
            <View style={s.choices}>
              {actionsFor(m.content).map((a) => (
                <TouchableOpacity key={a} onPress={() => onAction?.(a)} style={s.action}>
                  <Ionicons name={ACTION_META[a].icon} size={13} color="#5B4B8A" />
                  <Text style={s.actionText}>{t(ACTION_META[a].label)}</Text>
                </TouchableOpacity>
              ))}
              <TouchableOpacity onPress={() => void saveToDiary(m.content)} style={s.action}>
                <Ionicons name="bookmark-outline" size={13} color="#5B4B8A" />
                <Text style={s.actionText}>{tr('wellnessCompanion.saveToDiary')}</Text>
              </TouchableOpacity>
            </View>
          ) : null}
        </View>
      ))}
      {pending ? (
        <>
          <View style={[s.message, { alignSelf: 'flex-end', backgroundColor: '#EEEAF8' }]}>
            <Text style={s.messageText}>{pending}</Text>
          </View>
          <TypingBubble />
        </>
      ) : null}
      {failed ? (
        <View style={{ alignSelf: 'flex-end', alignItems: 'flex-end', gap: 6, maxWidth: '92%' }}>
          <View style={[s.message, { maxWidth: '100%', backgroundColor: '#FDE8EC' }]}>
            <Text style={s.messageText}>{failed.text}</Text>
          </View>
          <Text style={[s.sub, { color: '#C2546B' }]}>Not sent: {failed.error}</Text>
          <TouchableOpacity
            accessibilityRole="button"
            onPress={() => void send(failed.text)}
            style={[s.action, { backgroundColor: '#FDE8EC' }]}
          >
            <Ionicons name="refresh" size={13} color="#C2546B" />
            <Text style={[s.actionText, { color: '#C2546B' }]}>
              {tr('wellnessCompanion.retry')}
            </Text>
          </TouchableOpacity>
        </View>
      ) : null}
    </>
  );
  if (chatOnly)
    return (
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
      >
        <View style={s.chatTop}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={tr('wellnessCompanion.closeChat')}
            hitSlop={10}
            onPress={onClose}
          >
            <Ionicons name="chevron-down" size={26} color="#25145C" />
          </TouchableOpacity>
          <SuperdotMascot id={companion} color={color} size={38} />
          <Text style={[s.title, { flex: 1 }]} accessibilityRole="header">
            {tr('wellnessCompanion.chatTitle')}
          </Text>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={tr('wellnessCompanion.callYourPal')}
            onPress={() => call()}
            style={s.chatCall}
          >
            <Ionicons name="call" size={18} color="#fff" />
          </TouchableOpacity>
        </View>
        <View style={{ paddingHorizontal: 16 }}>
          <StressContextBar chips={ctx.chips} />
        </View>
        <ScrollView
          ref={scroller}
          style={{ flex: 1 }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          contentContainerStyle={{ gap: 12, padding: 16 }}
          onContentSizeChange={() => scroller.current?.scrollToEnd({ animated: true })}
        >
          <Text style={[s.disclaimer, { textAlign: 'center' }]}>
            {tr('wellnessCompanion.disclaimerShort')}
          </Text>
          {thread}
        </ScrollView>
        <View style={s.composer}>
          {!busy ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ gap: 7 }}
            >
              {promptsFor(ctx.level).map((p) => (
                <TouchableOpacity key={p} onPress={() => void send(p)} style={s.prompt}>
                  <Text style={s.promptText}>{p}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          ) : null}
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
            <TextInput
              style={[s.input, s.chatInput]}
              multiline
              placeholder={tr('wellnessCompanion.messageYourPalPlaceholder')}
              placeholderTextColor="#9AA7AD"
              value={chatText}
              onChangeText={setChatText}
            />
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={tr('wellnessCompanion.send')}
              disabled={busy || !chatText.trim()}
              onPress={() => void send()}
              style={[
                s.send,
                { backgroundColor: color, opacity: busy || !chatText.trim() ? 0.5 : 1 },
              ]}
            >
              {busy ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Ionicons name="arrow-up" size={22} color="#fff" />
              )}
            </TouchableOpacity>
          </View>
        </View>
        <VoiceFriend
          visible={talking}
          onClose={() => setTalking(false)}
          companion={companion}
          topic={topic}
          onTextChat={() => setTalking(false)}
          onDiary={() => {
            setTalking(false);
            onClose?.();
          }}
        />
      </KeyboardAvoidingView>
    );
  return (
    <View style={s.container}>
      {view !== 'checkin' ? (
        <>
          <View style={s.header}>
            <SuperdotMascot id={companion} color={color} size={66} />
            <View style={{ flex: 1 }}>
              <Text style={s.title}>
                {view === 'chat' ? tr('wellnessCompanion.yourPal') : tr('wellnessCompanion.diary')}
              </Text>
              <Text style={s.sub}>
                {view === 'chat'
                  ? tr('wellnessCompanion.hereToTalk')
                  : tr('wellnessCompanion.seeWhatDrivesStress')}
              </Text>
            </View>
            {view === 'chat' ? (
              <RoundButton
                icon="call"
                label={tr('wellnessCompanion.call')}
                tint="#2B1E45"
                bg="#2B1E45"
                a11y={tr('wellnessCompanion.callYourPal')}
                onPress={() => call()}
              />
            ) : null}
          </View>
        </>
      ) : null}
      {view === 'checkin' ? (
        <MoodCheckinWizard
          color={color}
          onShareWithCircle={onShareWithCircle}
          onSaved={(nextMood) => onMoodSaved?.(nextMood)}
          onDone={() => onCheckinDone?.()}
          onJournal={() => {
            setView('history');
            void loadEntries();
          }}
          onInsights={() => onOpenInsights?.()}
          onFindVerse={(selectedMood, answers) => onFindVerse?.(selectedMood, answers)}
          onNavigate={onWizardNavigate}
          onExploreAI={(selectedMood) => {
            setChatText(tr('wellnessCompanion.exploreFeelingPrompt', { mood: selectedMood }));
            setTyping(true);
            setView('chat');
          }}
        />
      ) : null}
      <VoiceFriend
        visible={talking}
        onClose={() => {
          setTalking(false);
          void loadEntries();
        }}
        companion={companion}
        topic={topic}
        onTextChat={() => {
          setTalking(false);
          setView('chat');
          setTyping(true);
        }}
        onDiary={() => {
          setTalking(false);
          setView('history');
          void loadEntries();
        }}
      />
      {view === 'chat' ? (
        <View style={s.card}>
          <StressContextBar chips={ctx.chips} />
          <View>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              automaticallyAdjustKeyboardInsets
              ref={scroller}
              style={{ maxHeight: 420 }}
              contentContainerStyle={{ gap: 10 }}
              onContentSizeChange={() => scroller.current?.scrollToEnd({ animated: true })}
            >
              {thread}
            </ScrollView>
          </View>
          {!busy ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 7 }}
            >
              {promptsFor(ctx.level).map((p) => (
                <TouchableOpacity key={p} onPress={() => void send(p)} style={s.prompt}>
                  <Text style={s.promptText}>{p}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          ) : null}
          <TextInput
            style={s.input}
            multiline
            placeholder={tr('wellnessCompanion.chatPlaceholder')}
            placeholderTextColor="#9AA7AD"
            value={chatText}
            onChangeText={setChatText}
          />
          <TouchableOpacity
            disabled={busy || !chatText.trim()}
            onPress={() => void send()}
            style={[
              s.button,
              { backgroundColor: color, opacity: busy || !chatText.trim() ? 0.6 : 1 },
            ]}
          >
            {busy ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={s.buttonText}>{tr('wellnessCompanion.send')}</Text>
            )}
          </TouchableOpacity>
          <Text style={s.disclaimer}>{tr('wellnessCompanion.disclaimerLong')}</Text>
        </View>
      ) : null}
      {view === 'history' ? (
        <StressDiary
          entries={events}
          onChanged={load}
          onAsk={(text) => {
            setTyping(true);
            setView('chat');
            void send(text);
          }}
        />
      ) : null}
      <Text style={s.disclaimer}>{tr('wellnessCompanion.disclaimerEmergency')}</Text>
    </View>
  );
}
const s = StyleSheet.create({
  container: { gap: 13 },
  chatTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  chatCall: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#2B1E45',
    alignItems: 'center',
    justifyContent: 'center',
  },
  composer: {
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 8,
    borderTopWidth: 1,
    borderTopColor: '#EEEAF5',
    backgroundColor: '#fff',
  },
  chatInput: {
    flex: 1,
    minHeight: 44,
    maxHeight: 120,
    fontSize: 17,
    paddingTop: 11,
    paddingBottom: 11,
    borderRadius: 22,
  },
  send: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { fontSize: 21, fontWeight: '900', color: '#1D2B33' },
  sub: { fontSize: 12, color: '#6E7D86', lineHeight: 18 },
  tabs: { flexDirection: 'row', padding: 4, borderRadius: 16, backgroundColor: '#F1EFF6' },
  tab: { flex: 1, padding: 11, borderRadius: 13, alignItems: 'center' },
  tabText: { fontSize: 12, fontWeight: '800', color: '#665487' },
  card: {
    backgroundColor: '#fff',
    borderRadius: 23,
    padding: 17,
    gap: 13,
    borderWidth: 0,
    shadowColor: '#1E1432',
    shadowOpacity: 0.07,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 5 },
  },
  heading: { fontSize: 15, fontWeight: '800', color: '#25145C' },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  choice: {
    backgroundColor: '#F3EFFB',
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  choiceText: { fontSize: 12, fontWeight: '700', color: '#4C3B67' },
  intensity: { flexDirection: 'row', gap: 5 },
  point: { flex: 1, height: 22, borderRadius: 6 },
  input: {
    backgroundColor: '#F8F6FC',
    borderWidth: 1,
    borderColor: '#E5E0F0',
    borderRadius: 14,
    padding: 13,
    color: '#25145C',
    minHeight: 65,
    textAlignVertical: 'top',
  },
  shortInput: { backgroundColor: '#F8F6FC', borderRadius: 12, padding: 12, color: '#25145C' },
  button: { borderRadius: 15, padding: 15, alignItems: 'center' },
  buttonText: { color: '#fff', fontWeight: '900', fontSize: 13 },
  message: { maxWidth: '92%', padding: 12, borderRadius: 15 },
  messageText: { color: '#352748', fontSize: 17, lineHeight: 24 },
  disclaimer: { fontSize: 11, color: '#9387A4', lineHeight: 17 },
  entry: { borderTopWidth: 1, borderTopColor: '#EDE9F2', paddingVertical: 12, gap: 5 },
  entryTitle: { fontSize: 13, fontWeight: '800', color: '#25145C' },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F1EFF6',
    borderRadius: 12,
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  actionText: { fontSize: 11, fontWeight: '800', color: '#5B4B8A' },
  prompt: {
    borderWidth: 1,
    borderColor: '#BFE5CF',
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: '#fff',
    shadowColor: '#DCE6E0',
    shadowOpacity: 1,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 4 },
  },
  promptText: { fontSize: 12, fontWeight: '700', color: '#1D2B33' },
});
