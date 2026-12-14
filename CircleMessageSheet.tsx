import { useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CT, SheetGrabber } from './CircleComponents';
import { Emoji, EmojiStyle } from './EmojiCatalog';
import { holdCelebrations } from './KindnessRewards';
import { CircleMood, REACTION_LABELS } from './LittleSignalsData';
import { t as tr } from './i18n';

export const MESSAGE_LIMIT = 50;
const shortLabels: Record<string, string> = {
  '🫂': tr('circleMessageSheet.labelBigHug'),
  '🤗': tr('circleMessageSheet.labelBigHug'),
  '🌿': tr('circleMessageSheet.labelBreathe'),
  '🫶': tr('circleMessageSheet.labelHereForYou'),
  '❤️': tr('circleMessageSheet.labelThinkingOfYou'),
  '💪': tr('circleMessageSheet.labelYouveGotThis'),
  '🌙': tr('circleMessageSheet.labelRestWell'),
  '☀️': tr('circleMessageSheet.labelSunshine'),
};
export const reactionShortLabel = (e: string) => shortLabels[e] || REACTION_LABELS[e] || e;
const suggestions: Record<string, string[]> = {
  '🫂': [
    tr('circleMessageSheet.msgBigHug'),
    tr('circleMessageSheet.msgRightHereWithYou'),
    tr('circleMessageSheet.msgNotAlone'),
    tr('circleMessageSheet.msgTakeAllTheTime'),
  ],
  '🤗': [
    tr('circleMessageSheet.msgBigHug'),
    tr('circleMessageSheet.msgRightHereWithYou'),
    tr('circleMessageSheet.msgNotAlone'),
    tr('circleMessageSheet.msgTakeAllTheTime'),
  ],
  '🌿': [
    tr('circleMessageSheet.msgOneBreathAtATime'),
    tr('circleMessageSheet.msgCalmEnergy'),
    tr('circleMessageSheet.msgTakeMomentForYourself'),
    tr('circleMessageSheet.msgNoRush'),
  ],
  '🫶': [
    tr('circleMessageSheet.msgRightHereWithYou'),
    tr('circleMessageSheet.msgThinkingOfYouToday'),
    tr('circleMessageSheet.msgTakeAllTheTime'),
    tr('circleMessageSheet.msgNotAloneHeart'),
    tr('circleMessageSheet.msgHereIfYouNeedMe'),
    tr('circleMessageSheet.msgCallMeAnytime'),
  ],
  '❤️': [
    tr('circleMessageSheet.msgThinkingOfYouToday'),
    tr('circleMessageSheet.msgSendingLove'),
    tr('circleMessageSheet.msgMeanALot'),
    tr('circleMessageSheet.msgGladYoureInMyLife'),
  ],
  '💪': [
    tr('circleMessageSheet.msgOneStepAtATime'),
    tr('circleMessageSheet.msgBelieveInYou'),
    tr('circleMessageSheet.msgNotAllToday'),
    tr('circleMessageSheet.msgCheeringYouOn'),
  ],
  '🌙': [
    tr('circleMessageSheet.msgRestIfYouCan'),
    tr('circleMessageSheet.msgDidEnoughToday'),
    tr('circleMessageSheet.msgTakeItEasyTonight'),
    tr('circleMessageSheet.msgGoodRest'),
  ],
};
const moodSuggestions: Partial<Record<CircleMood, string[]>> = {
  Joyful: [
    tr('circleMessageSheet.msgHappyForYou'),
    tr('circleMessageSheet.msgDeserveThisMoment'),
    tr('circleMessageSheet.msgLoveSeeingYouHappy'),
    tr('circleMessageSheet.msgCelebratingWithYou'),
  ],
  Sad: [
    tr('circleMessageSheet.msgHereForYou'),
    tr('circleMessageSheet.msgOkayToFeelThis'),
    tr('circleMessageSheet.msgTakeAllTheTime'),
    tr('circleMessageSheet.msgNotAlone'),
  ],
  Anxious: [
    tr('circleMessageSheet.msgOneStepAtATime'),
    tr('circleMessageSheet.msgNoNeedToRush'),
    tr('circleMessageSheet.msgRightHereWithYouX'),
    tr('circleMessageSheet.msgTakeMomentForYourself'),
  ],
  Calm: [
    tr('circleMessageSheet.msgEnjoyThisMoment'),
    tr('circleMessageSheet.msgPeacefulDay'),
    tr('circleMessageSheet.msgSomeCalm'),
    tr('circleMessageSheet.msgTakeYourTime'),
  ],
  Angry: [
    tr('circleMessageSheet.msgHereIfYouNeedMe'),
    tr('circleMessageSheet.msgTakeSomeSpace'),
    tr('circleMessageSheet.msgOneBreathAtATime'),
    tr('circleMessageSheet.msgNotSolveEverything'),
  ],
  Tired: [
    tr('circleMessageSheet.msgTakeItEasyToday'),
    tr('circleMessageSheet.msgRestIfYouCan'),
    tr('circleMessageSheet.msgDidEnough'),
    tr('circleMessageSheet.labelThinkingOfYou'),
  ],
};
export type ComposeChoice = { emoji: string; label: string; style?: EmojiStyle; mood?: CircleMood };
export default function CircleMessageSheet({
  choice,
  allowText = true,
  onClose,
  onSend,
}: {
  choice: ComposeChoice | null;
  allowText?: boolean;
  onClose: () => void;
  onSend: (message?: string) => Promise<boolean>;
}) {
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const lock = useRef(false);
  const insets = useSafeAreaInsets();
  useEffect(() => {
    setMessage('');
    setFailed(false);
  }, [choice?.emoji, choice?.label, !!choice]);
  useEffect(() => {
    if (!choice) return;
    holdCelebrations(true);
    return () => holdCelebrations(false);
  }, [!!choice]);
  const close = () => {
    if (!lock.current) {
      Keyboard.dismiss();
      onClose();
    }
  };
  const send = async (withText: boolean) => {
    if (
      lock.current ||
      !choice ||
      (withText && (!allowText || !message.trim() || message.trim().length > MESSAGE_LIMIT))
    )
      return;
    lock.current = true;
    setBusy(true);
    setFailed(false);
    Keyboard.dismiss();
    try {
      const ok = await onSend(withText ? message.trim() : undefined);
      if (ok) onClose();
      else setFailed(true);
    } catch {
      setFailed(true);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  const button = (label: string, withText: boolean, primary: boolean) => {
    const disabled =
      busy || (withText && (!message.trim() || message.trim().length > MESSAGE_LIMIT));
    return (
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={() => void send(withText)}
        style={{
          minHeight: 46,
          borderRadius: 17,
          padding: 12,
          justifyContent: 'center',
          alignItems: 'center',
          backgroundColor: primary ? CT.primary : '#fff',
          borderWidth: 1,
          borderColor: primary ? CT.primary : CT.line,
          opacity: disabled ? 0.45 : 1,
        }}
      >
        <Text style={{ fontSize: 15, fontWeight: '800', color: primary ? '#fff' : CT.ink }}>
          {busy ? tr('circleMessageSheet.sending') : label}
        </Text>
      </TouchableOpacity>
    );
  };
  return (
    <Modal visible={!!choice} transparent animationType="slide" onRequestClose={close}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1, justifyContent: 'flex-end' }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr('circleMessageSheet.closeMessage')}
          onPress={close}
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            left: 0,
            right: 0,
            backgroundColor: 'rgba(32,23,46,.28)',
          }}
        />
        {choice ? (
          <View
            style={{
              maxHeight: '90%',
              backgroundColor: '#FFFCFA',
              borderTopLeftRadius: 28,
              borderTopRightRadius: 28,
              paddingHorizontal: 18,
              paddingBottom: Math.max(14, insets.bottom),
              gap: 12,
            }}
          >
            <SheetGrabber />
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: 24,
                  backgroundColor: '#F3EAF9',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Emoji e={choice.emoji} style={choice.style || 'standard'} size={28} />
              </View>
              <View style={{ flex: 1 }}>
                <Text
                  accessibilityRole="header"
                  style={{ fontSize: 19, fontWeight: '900', color: CT.ink }}
                >
                  Send “{choice.label}”
                </Text>
                <Text style={{ fontSize: 13, color: CT.muted }}>
                  {allowText
                    ? tr('circleMessageSheet.addFewWordsHint')
                    : tr('circleMessageSheet.sendSignalWithoutMessageHint')}
                </Text>
              </View>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={tr('common.close')}
                onPress={close}
                hitSlop={10}
              >
                <Ionicons name="close" size={24} color={CT.ink} />
              </TouchableOpacity>
            </View>
            {allowText ? (
              <ScrollView
                style={{ flexShrink: 1 }}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={{ gap: 12 }}
              >
                <Text style={{ fontSize: 13, fontWeight: '800', color: CT.ink }}>
                  {tr('circleMessageSheet.quickSuggestions')}
                </Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}>
                  {(
                    suggestions[choice.emoji] ||
                    (choice.mood && moodSuggestions[choice.mood]) || [
                      tr('circleMessageSheet.msgThinkingOfYouToday'),
                      tr('circleMessageSheet.msgHereIfYouNeedMe'),
                      tr('circleMessageSheet.msgSendingSupport'),
                      tr('circleMessageSheet.msgDayGoesWell'),
                    ]
                  ).map((t) => (
                    <TouchableOpacity
                      key={t}
                      accessibilityRole="button"
                      accessibilityState={{ selected: message === t }}
                      onPress={() => setMessage(t.slice(0, MESSAGE_LIMIT))}
                      disabled={busy}
                      style={{
                        borderRadius: 18,
                        paddingHorizontal: 11,
                        paddingVertical: 9,
                        backgroundColor: message === t ? '#F5DFE6' : '#F5F2F7',
                        borderWidth: 1,
                        borderColor: message === t ? '#EAB1BF' : '#ECE7F1',
                      }}
                    >
                      <Text style={{ fontSize: 13, color: CT.ink, fontWeight: '600' }}>{t}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <TextInput
                  accessibilityLabel={tr('circleMessageSheet.optionalMessage')}
                  placeholder={tr('circleMessageSheet.writeYourOwnMessagePlaceholder')}
                  placeholderTextColor={CT.muted}
                  value={message}
                  onChangeText={setMessage}
                  multiline
                  maxLength={MESSAGE_LIMIT}
                  editable={!busy}
                  style={{
                    minHeight: 74,
                    borderRadius: 16,
                    padding: 12,
                    backgroundColor: '#fff',
                    borderWidth: 1,
                    borderColor: CT.line,
                    fontSize: 15,
                    color: CT.ink,
                    textAlignVertical: 'top',
                  }}
                />
                <Text style={{ textAlign: 'right', fontSize: 12, color: CT.muted }}>
                  {message.length}/{MESSAGE_LIMIT}
                </Text>
              </ScrollView>
            ) : null}
            {failed ? (
              <Text accessibilityLiveRegion="polite" style={{ fontSize: 13, color: CT.danger }}>
                {tr('circleMessageSheet.couldNotSend')}
              </Text>
            ) : null}
            {allowText ? button(tr('circleMessageSheet.sendWithMessage'), true, true) : null}
            {button(tr('circleMessageSheet.sendEmojiOnly'), false, !allowText)}
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </Modal>
  );
}
