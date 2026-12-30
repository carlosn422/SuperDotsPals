import { useEffect, useState } from 'react';
import { moodLabel } from './LittleSignalsData';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Switch,
} from 'react-native';
import { supabase } from './supabase';
import Ionicons from '@expo/vector-icons/Ionicons';
import SuperdotMascot from './SuperdotMascot';
import CheckinComplete from './CheckinComplete';
import { t as tr } from './i18n';

const moods = ['Joyful', 'Calm', 'Sad', 'Angry', 'Anxious', 'Tired'] as const;
const fallback: Record<string, string[]> = {
  Joyful: [
    tr('moodCheckinWizard.joyfulQ1'),
    tr('moodCheckinWizard.joyfulQ2'),
    tr('moodCheckinWizard.joyfulQ3'),
  ],
  Calm: [
    tr('moodCheckinWizard.calmQ1'),
    tr('moodCheckinWizard.calmQ2'),
    tr('moodCheckinWizard.calmQ3'),
  ],
  Sad: [
    tr('moodCheckinWizard.sadQ1'),
    tr('moodCheckinWizard.sadQ2'),
    tr('moodCheckinWizard.sadQ3'),
  ],
  Angry: [
    tr('moodCheckinWizard.angryQ1'),
    tr('moodCheckinWizard.angryQ2'),
    tr('moodCheckinWizard.angryQ3'),
  ],
  Anxious: [
    tr('moodCheckinWizard.anxiousQ1'),
    tr('moodCheckinWizard.anxiousQ2'),
    tr('moodCheckinWizard.anxiousQ3'),
  ],
  Tired: [
    tr('moodCheckinWizard.tiredQ1'),
    tr('moodCheckinWizard.tiredQ2'),
    tr('moodCheckinWizard.tiredQ3'),
  ],
};
type MoodQuestion = { question: string; choices: string[] };
const defaultChoices = [
  tr('moodCheckinWizard.choiceSpecific'),
  tr('moodCheckinWizard.choiceOngoing'),
  tr('moodCheckinWizard.choiceEnergy'),
  tr('moodCheckinWizard.choiceNotSure'),
];
export default function MoodCheckinWizard({
  color,
  onSaved,
  onDone,
  onNavigate,
  onShareWithCircle,
}: {
  onShareWithCircle?: (mood: string) => void;
  color: string;
  onSaved: (mood: string) => void;
  onExploreAI: (mood: string) => void;
  onDone: () => void;
  onJournal: () => void;
  onInsights: () => void;
  onFindVerse: (mood: string, answers: Record<string, string>) => void;
  onNavigate?: () => void;
}) {
  const [useHistory, setUseHistory] = useState(false);
  const [loadingQuestions, setLoadingQuestions] = useState(false);
  const [, setSavedAnswers] = useState<Record<string, string>>({});
  const [step, setStep] = useState<0 | 1 | 2 | 3>(0),
    [mood, setMood] = useState<string>(''),
    [questions, setQuestions] = useState<MoodQuestion[]>([]),
    [answers, setAnswers] = useState<Record<string, string>>({}),
    [note, setNote] = useState(''),
    [questionIndex, setQuestionIndex] = useState(0),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!mood || step !== 2) return;
    let active = true;
    setLoadingQuestions(true);
    setQuestions((fallback[mood] || []).map((question) => ({ question, choices: defaultChoices })));
    setAnswers({});
    setQuestionIndex(0);
    (async () => {
      try {
        const { data, error } = await supabase.functions.invoke('spiritual-reading', {
          body: { action: 'questions', mood, useHistory },
        });
        if (error || !Array.isArray(data?.items) || !data.items.length)
          throw Error('Questions unavailable');
        const items = data.items
          .filter(
            (item: any) =>
              typeof item?.question === 'string' &&
              Array.isArray(item.choices) &&
              item.choices.length === 4
          )
          .slice(0, 3);
        if (active && items.length) setQuestions(items);
      } catch (e) {
        console.warn('Using local reflection questions', e);
      } finally {
        if (active) setLoadingQuestions(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [mood, step]);

  async function save(withDetails: boolean) {
    if (!mood || busy) return;
    setBusy(true);
    try {
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();
      if (authError || !user) throw Error(tr('moodCheckinWizard.pleaseSignIn'));
      const { error } = await supabase.from('wellness_journal').insert({
        user_id: user.id,
        entry_type: 'reflection',
        body: note.trim() || 'Mood check-in',
        mood,
        reflection_answers: withDetails ? answers : {},
        stress_factors: [],
      });
      if (error) throw error;
      const completedAnswers = withDetails ? { ...answers } : {};
      setSavedAnswers(completedAnswers);
      onSaved(mood);
      changeStep(3);
    } catch (e: any) {
      Alert.alert(
        tr('moodCheckinWizard.couldNotSaveMood'),
        e.message || tr('common.pleaseTryAgain')
      );
    } finally {
      setBusy(false);
    }
  }
  const shownQuestions = questions.length
    ? questions
    : (fallback[mood] || []).map((question) => ({ question, choices: defaultChoices }));

  const currentItem = shownQuestions[questionIndex] || {
    question: tr('moodCheckinWizard.whatContributed'),
    choices: defaultChoices,
  };
  const currentQuestion = currentItem.question;
  const changeStep = (n: 0 | 1 | 2 | 3) => {
    setStep(n);
    onNavigate?.();
  };
  const nextQuestion = () => {
    setQuestionIndex((n) => Math.min(n + 1, shownQuestions.length - 1));
    onNavigate?.();
  };
  const backQuestion = () => {
    if (questionIndex === 0) changeStep(1);
    else {
      setQuestionIndex((n) => n - 1);
      onNavigate?.();
    }
  };
  const primary = (label: string, onPress: () => void, disabled = false) => (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || busy || loadingQuestions }}
      disabled={disabled || busy || loadingQuestions}
      onPress={onPress}
      style={{
        backgroundColor: disabled ? '#EFE9FA' : '#2F9E8F',
        paddingVertical: 15,
        paddingHorizontal: 18,
        borderRadius: 24,
        minHeight: 52,
        alignItems: 'center',
        justifyContent: 'center',
        shadowColor: disabled ? 'transparent' : '#22756A',
        shadowOpacity: disabled ? 0 : 1,
        shadowRadius: 0,
        shadowOffset: { width: 0, height: 4 },
        opacity: busy ? 0.7 : 1,
      }}
    >
      <Text
        style={{
          color: disabled ? '#5D556E' : '#FFFFFF',
          fontWeight: '800',
          fontSize: 15,
        }}
      >
        {label}
      </Text>
    </TouchableOpacity>
  );
  const secondary = (label: string, onPress: () => void) => (
    <TouchableOpacity
      accessibilityRole="button"
      disabled={busy}
      onPress={onPress}
      style={{
        paddingVertical: 13,
        paddingHorizontal: 12,
        borderWidth: 1,
        borderColor: '#ECE8F6',
        borderRadius: 13,
        alignItems: 'center',
      }}
    >
      <Text style={{ color: '#574780', fontWeight: '800', fontSize: 13 }}>{label}</Text>
    </TouchableOpacity>
  );
  const option = (label: string, action: () => void, selected = false) => (
    <TouchableOpacity
      key={label}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      onPress={action}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        minHeight: 42,
        borderWidth: 1,
        borderColor: selected ? color : '#EDEAF2',
        backgroundColor: selected ? '#F0ECFC' : '#FFFFFF',
        borderRadius: 13,
        paddingHorizontal: 11,
        gap: 8,
      }}
    >
      <View
        style={{
          width: 16,
          height: 16,
          borderRadius: 8,
          borderWidth: 1.5,
          borderColor: selected ? color : '#C8C4D2',
          justifyContent: 'center',
          alignItems: 'center',
        }}
      >
        {selected ? (
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} />
        ) : null}
      </View>
      <Text style={{ color: '#342B52', fontWeight: selected ? '700' : '500', fontSize: 13 }}>
        {label}
      </Text>
    </TouchableOpacity>
  );
  return (
    <View
      style={{
        backgroundColor: '#FFFFFF',
        paddingHorizontal: 17,
        paddingTop: 18,
        paddingBottom: 20,
        borderRadius: 28,
        gap: 13,
        borderWidth: 0,
        shadowColor: '#1E1432',
        shadowOpacity: 0.07,
        shadowRadius: 14,
        shadowOffset: { width: 0, height: 5 },
      }}
    >
      {step < 3 ? (
        <View style={{ gap: 8 }}>
          <Text style={{ fontSize: 11, color: '#81799A', textAlign: 'center' }}>
            Step {step + 1} of 3
          </Text>
          <View style={{ flexDirection: 'row', gap: 5 }}>
            {[0, 1, 2].map((i) => (
              <View
                key={i}
                style={{
                  height: 4,
                  borderRadius: 3,
                  flex: 1,
                  backgroundColor: step >= i ? color : '#E8E5F0',
                }}
              />
            ))}
          </View>
        </View>
      ) : null}
      {step === 0 ? (
        <View style={{ gap: 13 }}>
          <Text style={{ fontSize: 23, fontWeight: '900', color: '#251C45' }}>
            {tr('moodCheckinWizard.howAreYouFeeling')}
          </Text>
          <Text style={{ color: '#817892', fontSize: 12 }}>
            {tr('moodCheckinWizard.chooseMoodHint')}
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {moods.map((m) => {
              const picked = mood === m;
              return (
                <TouchableOpacity
                  key={m}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: picked }}
                  onPress={() => setMood(m)}
                  style={{
                    width: '48.7%',
                    alignItems: 'center',
                    borderWidth: picked ? 2 : 1.5,
                    borderColor: picked ? '#2F9E8F' : '#E5EFEA',
                    borderRadius: 22,
                    backgroundColor: picked ? '#EBF9F3' : '#FBFDFC',
                    paddingVertical: 13,
                    gap: 7,
                    position: 'relative',
                  }}
                >
                  {picked ? (
                    <View style={{ position: 'absolute', top: 10, right: 10 }}>
                      <Ionicons name="checkmark-circle" size={20} color="#2F9E8F" />
                    </View>
                  ) : null}
                  <SuperdotMascot id={m} size={96} preview />
                  <Text style={{ fontWeight: '800', fontSize: 15, color: '#26165C' }}>
                    {moodLabel(m)}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          {mood ? (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                padding: 9,
                gap: 10,
                backgroundColor: '#F4FAF6',
                borderRadius: 14,
                borderWidth: 1,
                borderColor: '#D9EFE4',
              }}
            >
              <SuperdotMascot id={mood} size={44} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '800', color: '#2A1E3D', fontSize: 13 }}>
                  {moodLabel(mood)}
                </Text>
                <Text style={{ fontSize: 12, color: '#5D556E' }}>
                  {tr('moodCheckinWizard.moodPalReflects')}
                </Text>
              </View>
            </View>
          ) : null}
          {primary(
            mood
              ? tr('moodCheckinWizard.feelMoodContinue', { mood: moodLabel(mood) })
              : tr('moodCheckinWizard.tapMoodToContinue'),
            () => changeStep(1),
            !mood
          )}
          {mood ? (
            <TouchableOpacity
              accessibilityRole="button"
              disabled={busy}
              onPress={() => void save(false)}
              style={{
                minHeight: 44,
                alignItems: 'center',
                justifyContent: 'center',
                paddingHorizontal: 12,
              }}
            >
              <Text style={{ color: '#5D556E', fontWeight: '800', fontSize: 13 }}>
                {tr('moodCheckinWizard.quickSaveMoodNow', { mood: moodLabel(mood) })}
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>
      ) : null}
      {step === 1 ? (
        <View style={{ gap: 13, alignItems: 'stretch' }}>
          <View style={{ alignItems: 'center', paddingTop: 9 }}>
            <SuperdotMascot id={mood} size={116} />
          </View>
          <Text style={{ fontSize: 21, fontWeight: '900', color: '#251C45', textAlign: 'center' }}>
            {tr('moodCheckinWizard.shareMoreTitle')}
          </Text>
          <Text style={{ color: '#817892', fontSize: 13, lineHeight: 20, textAlign: 'center' }}>
            {tr('moodCheckinWizard.shareMoreSubtitle')}
          </Text>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 9,
              backgroundColor: '#F8F6FC',
              padding: 11,
              borderRadius: 12,
            }}
          >
            <View style={{ flex: 1 }}>
              <Text style={{ color: '#342B52', fontSize: 12, fontWeight: '800' }}>
                {tr('moodCheckinWizard.useRecentHistory')}
              </Text>
              <Text style={{ color: '#817892', fontSize: 11 }}>
                {tr('moodCheckinWizard.useRecentHistoryDesc')}
              </Text>
            </View>
            <Switch value={useHistory} onValueChange={setUseHistory} trackColor={{ true: color }} />
          </View>
          <TouchableOpacity
            onPress={() => changeStep(2)}
            style={{
              padding: 14,
              borderRadius: 14,
              borderWidth: 1,
              borderColor: color,
              backgroundColor: '#F6F3FF',
            }}
          >
            <Text style={{ color: color, fontSize: 14, fontWeight: '800' }}>
              {tr('moodCheckinWizard.askQuestions')}
            </Text>
            <Text style={{ color: '#8C82A3', fontSize: 11, marginTop: 3 }}>
              {tr('moodCheckinWizard.askQuestionsDesc')}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => void save(false)}
            disabled={busy}
            style={{ padding: 14, borderRadius: 14, borderWidth: 1, borderColor: '#EDEAF2' }}
          >
            <Text style={{ fontSize: 14, fontWeight: '800', color: '#342B52' }}>
              {tr('moodCheckinWizard.justSaveMood')}
            </Text>
            <Text style={{ fontSize: 11, color: '#8C82A3', marginTop: 3 }}>
              {tr('moodCheckinWizard.skipQuestionsDesc')}
            </Text>
          </TouchableOpacity>
          {secondary(tr('moodCheckinWizard.backToMoods'), () => changeStep(0))}
        </View>
      ) : null}
      {step === 2 ? (
        <View style={{ gap: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <SuperdotMascot id={mood} size={56} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '800', fontSize: 14, color: '#281F49' }}>
                {moodLabel(mood)}
              </Text>
              <Text style={{ fontSize: 11, color: '#8980A0' }}>
                {tr('moodCheckinWizard.letsExploreFeeling')}
              </Text>
            </View>
            <Text style={{ fontSize: 11, color: '#817892' }}>
              {questionIndex + 1} of {shownQuestions.length}
            </Text>
          </View>
          <View
            style={{ height: 4, backgroundColor: '#EDEAF4', borderRadius: 3, overflow: 'hidden' }}
          >
            <View
              style={{
                width:
                  `${((questionIndex + 1) / Math.max(shownQuestions.length, 1)) * 100}%` as `${number}%`,
                height: 4,
                backgroundColor: color,
                borderRadius: 3,
              }}
            />
          </View>
          <View style={{ position: 'relative', gap: 12 }}>
            <Text style={{ fontSize: 17, fontWeight: '900', color: '#251C45', lineHeight: 24 }}>
              {currentQuestion}
            </Text>
            <View accessibilityRole="radiogroup" style={{ gap: 7 }}>
              {[...currentItem.choices, tr('moodCheckinWizard.preferNotToSay')].map((c) =>
                option(
                  c,
                  () => setAnswers((v) => ({ ...v, [currentQuestion]: c })),
                  answers[currentQuestion] === c
                )
              )}
            </View>
            {questionIndex === shownQuestions.length - 1 ? (
              <TextInput
                placeholder={tr('moodCheckinWizard.addNotePlaceholder')}
                placeholderTextColor="#A59DB5"
                multiline
                maxLength={1000}
                value={note}
                onChangeText={setNote}
                style={{
                  minHeight: 63,
                  borderWidth: 1,
                  borderColor: '#ECE8F3',
                  borderRadius: 13,
                  padding: 11,
                  textAlignVertical: 'top',
                  color: '#30284C',
                }}
              />
            ) : null}

            {loadingQuestions ? (
              <View
                accessibilityRole="progressbar"
                style={{
                  position: 'absolute',
                  top: 0,
                  bottom: 0,
                  left: 0,
                  right: 0,
                  zIndex: 5,
                  borderRadius: 16,
                  backgroundColor: 'rgba(248,246,253,0.97)',
                  justifyContent: 'center',
                  alignItems: 'center',
                  padding: 18,
                  gap: 14,
                }}
              >
                <ActivityIndicator size="large" color={color} />
                <Text
                  style={{ color: '#352653', fontWeight: '900', fontSize: 15, textAlign: 'center' }}
                >
                  {tr('moodCheckinWizard.personalizingQuestions')}
                </Text>
                <Text style={{ color: '#807694', fontSize: 12, textAlign: 'center' }}>
                  {tr('moodCheckinWizard.findingQuestions')}
                </Text>
              </View>
            ) : null}
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}>{secondary(tr('common.back'), backQuestion)}</View>
            <View style={{ flex: 2 }}>
              {primary(
                questionIndex === shownQuestions.length - 1
                  ? tr('moodCheckinWizard.finishCheckin')
                  : tr('moodCheckinWizard.next'),
                () =>
                  questionIndex === shownQuestions.length - 1 ? void save(true) : nextQuestion()
              )}
            </View>
          </View>
          <TouchableOpacity
            onPress={() => void save(true)}
            disabled={busy}
            style={{ alignItems: 'center', paddingVertical: 6 }}
          >
            <Text style={{ fontSize: 12, color: '#766A95' }}>
              {tr('moodCheckinWizard.skipRemainingAndSave')}
            </Text>
          </TouchableOpacity>
        </View>
      ) : null}
      {step === 3 ? (
        <CheckinComplete mood={mood} onDone={onDone} onNeedsAccount={onShareWithCircle} />
      ) : null}
      {busy ? <ActivityIndicator color={color} /> : null}
    </View>
  );
}
