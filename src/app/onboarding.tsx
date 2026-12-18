// First run: welcome, a few questions (name, subjects, how much and when you like to study), then
// straight into the app. "Explore with example data" loads a sample semester to try every feature.
import { router } from 'expo-router';
import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { exampleSemester } from '../../shared/sample';
import { DAY_SHORT } from '../../shared/dates';
import { uuid } from '../../shared/id';
import { SUBJECT_COLORS, type Subject, type TimeOfDay } from '../../shared/types';
import { Backdrop, Button, SAFlag, Chip, Dot, Field, GradientFill, Icon, Press, Stepper } from '../components/ui';
import { haptic } from '../feedback';
import { setupNotifications } from '../notifications';
import { useStore } from '../store';
import { color, font, radius, sa, size, space, themed, type } from '../theme';

const TIMES: { value: TimeOfDay; label: string }[] = [
  { value: 'morning', label: 'Morning' },
  { value: 'afternoon', label: 'Afternoon' },
  { value: 'evening', label: 'Evening' },
  { value: 'night', label: 'Late night' },
];

const FEATURES: { icon: 'calendar' | 'sparkles' | 'flag' | 'stats-chart' | 'document-text' | 'flash-off'; text: string; tint: string }[] = [
  { icon: 'calendar', text: 'Timetable, tasks and exams in one place', tint: sa.blue },
  { icon: 'sparkles', text: 'AI builds your study schedule around your classes', tint: '#9B7BFF' },
  { icon: 'flag', text: 'Exam countdowns and reminders', tint: sa.red },
  { icon: 'stats-chart', text: 'Progress tracking and AI performance insights', tint: sa.green },
  { icon: 'document-text', text: 'Notes that turn into flashcards', tint: '#1FC8B4' },
  { icon: 'flash-off', text: 'Works offline through load-shedding, with SA public holidays built in', tint: sa.gold },
];

export default function Onboarding() {
  const { state, update } = useStore();
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState(0);
  const [name, setName] = useState(state.data.prefs.displayName);
  const [institution, setInstitution] = useState(state.data.prefs.institution);
  const [subjects, setSubjects] = useState<Subject[]>(state.data.subjects);
  const [subName, setSubName] = useState('');
  const [subCode, setSubCode] = useState('');
  const [goal, setGoal] = useState(state.data.prefs.weeklyGoalHours);
  const [preferred, setPreferred] = useState<TimeOfDay[]>(state.data.prefs.preferred);
  const [days, setDays] = useState<number[]>(state.data.prefs.studyDays);

  const addSubject = () => {
    if (!subName.trim()) return;
    haptic.tap();
    setSubjects((l) => [...l, { id: uuid(), name: subName.trim().slice(0, 60), code: subCode.trim().toUpperCase().slice(0, 16), color: SUBJECT_COLORS[l.length % SUBJECT_COLORS.length], difficulty: 3, targetHours: 3, updatedAt: Date.now() }]);
    setSubName('');
    setSubCode('');
  };

  const finish = () => {
    const now = Date.now();
    update((s) => ({
      ...s,
      onboarded: true,
      example: false,
      data: {
        ...s.data,
        subjects,
        prefs: { ...s.data.prefs, displayName: name.trim().slice(0, 40), institution: institution.trim().slice(0, 80), weeklyGoalHours: goal, preferred: preferred.length ? preferred : s.data.prefs.preferred, studyDays: days.length ? [...days].sort() : s.data.prefs.studyDays, updatedAt: now },
      },
    }));
    void setupNotifications().catch(() => {});
    haptic.done();
    router.replace(subjects.length ? '/timetable' : '/');
  };

  const example = () => {
    update((s) => ({ ...s, data: exampleSemester(), onboarded: true, example: true }));
    haptic.done();
    router.replace('/');
  };

  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  return (
    <View style={{ flex: 1, backgroundColor: color.bg, paddingTop: insets.top, paddingBottom: Math.max(insets.bottom, space.lg) }}>
      <Backdrop />
      {step > 0 ? (
        <View style={st.progress}>
          <Press onPress={() => setStep(step - 1)} accessibilityRole="button" accessibilityLabel="Back" hitSlop={10}>
            <Icon name="chevron-back" size={24} />
          </Press>
          <View style={{ flex: 1, flexDirection: 'row', gap: 6 }}>
            {[1, 2, 3].map((n) => (
              <View key={n} style={[st.seg, { backgroundColor: n <= step ? color.accent : color.surface3 }]} />
            ))}
          </View>
          <Text style={type.small}>{step}/3</Text>
        </View>
      ) : null}
      <ScrollView contentContainerStyle={st.body} keyboardShouldPersistTaps="handled">
        {step === 0 ? (
          <>
            <View style={st.logo}>
              <GradientFill from={color.heroFrom} to={color.heroTo} />
              <Icon name="school" size={40} color={color.onHero} />
            </View>
            <Text style={[type.display, { textAlign: 'center', marginTop: space.xl }]}>Study Planner</Text>
            <View style={st.made}>
              <View style={st.ribbon}>
                <SAFlag width={22} />
              </View>
              <Text style={st.madeText}>Made for South African students</Text>
            </View>
            <Text style={[type.muted, { textAlign: 'center', marginTop: space.sm, marginBottom: space.xxl }]}>Plan your semester, beat deadlines and study smarter.</Text>
            <View style={{ gap: space.md, marginBottom: space.x3 }}>
              {FEATURES.map((f) => (
                <View key={f.text} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
                  <View style={[st.featIcon, { backgroundColor: f.tint + '26', borderColor: f.tint + '55' }]}>
                    <Icon name={f.icon} size={18} color={f.tint} />
                  </View>
                  <Text style={[type.body, { flex: 1 }]}>{f.text}</Text>
                </View>
              ))}
            </View>
          </>
        ) : step === 1 ? (
          <>
            <Text style={type.title}>Hi! What should we call you?</Text>
            <Text style={[type.small, { marginTop: 4, marginBottom: space.xl }]}>Stays on your phone unless you create an account.</Text>
            <Field label="Your name" value={name} onChangeText={setName} placeholder="e.g. Thandi" maxLength={40} autoFocus autoComplete="given-name" />
            <Field label="Institution (optional)" value={institution} onChangeText={setInstitution} placeholder="e.g. Durban University of Technology" maxLength={80} />
          </>
        ) : step === 2 ? (
          <>
            <Text style={type.title}>Your subjects</Text>
            <Text style={[type.small, { marginTop: 4, marginBottom: space.xl }]}>Add the modules you’re taking. You can add classes and fine-tune them later.</Text>
            {subjects.map((s) => (
              <View key={s.id} style={st.subject}>
                <Dot c={s.color} />
                <Text style={[type.body, { flex: 1 }]}>
                  {s.name}
                  {s.code ? <Text style={type.small}> · {s.code}</Text> : null}
                </Text>
                <Press onPress={() => setSubjects((l) => l.filter((x) => x.id !== s.id))} accessibilityRole="button" accessibilityLabel={`Remove ${s.name}`} hitSlop={10}>
                  <Icon name="close" size={18} color={color.subtle} />
                </Press>
              </View>
            ))}
            <View style={st.addBox}>
              <TextInput value={subName} onChangeText={setSubName} placeholder="Subject name, e.g. Mobile Development" placeholderTextColor={color.subtle} style={st.input} onSubmitEditing={addSubject} maxLength={60} accessibilityLabel="Subject name" />
              <View style={{ flexDirection: 'row', gap: space.sm }}>
                <TextInput value={subCode} onChangeText={setSubCode} placeholder="Code (optional)" placeholderTextColor={color.subtle} style={[st.input, { flex: 1 }]} autoCapitalize="characters" onSubmitEditing={addSubject} maxLength={16} accessibilityLabel="Subject code" />
                <Button title="Add" icon="add" small onPress={addSubject} disabled={!subName.trim()} />
              </View>
            </View>
          </>
        ) : (
          <>
            <Text style={type.title}>How do you like to study?</Text>
            <Text style={[type.small, { marginTop: 4, marginBottom: space.xl }]}>The AI planner uses this to place study blocks. Change it any time in Settings.</Text>
            <Stepper label="Study hours a week (outside class)" value={goal} onChange={setGoal} min={1} max={60} format={(v) => `${v} h`} />
            <Text style={st.label}>When do you focus best?</Text>
            <View style={st.chips}>
              {TIMES.map((t) => (
                <Chip key={t.value} label={t.label} selected={preferred.includes(t.value)} onPress={() => setPreferred(toggle(preferred, t.value))} />
              ))}
            </View>
            <Text style={st.label}>Which days can you study?</Text>
            <View style={st.chips}>
              {DAY_SHORT.map((d, i) => (
                <Chip key={d} label={d} selected={days.includes(i)} onPress={() => setDays(toggle(days, i))} />
              ))}
            </View>
          </>
        )}
      </ScrollView>
      <View style={st.footer}>
        {step === 0 ? (
          <>
            <Button title="Get started" icon="arrow-forward" onPress={() => setStep(1)} testID="start" />
            <Button title="Explore with example data" variant="secondary" icon="flask-outline" onPress={example} testID="example" />
            <Button title="I have an account" variant="ghost" onPress={() => router.push('/account')} />
          </>
        ) : step < 3 ? (
          <Button title={step === 2 && !subjects.length ? 'Skip for now' : 'Continue'} icon="arrow-forward" variant={step === 2 && !subjects.length ? 'secondary' : 'primary'} onPress={() => setStep(step + 1)} testID="next" />
        ) : (
          <Button title="Start planning" icon="checkmark" onPress={finish} disabled={!days.length} testID="finish" />
        )}
      </View>
    </View>
  );
}

const st = themed(() =>
  StyleSheet.create({
    body: { padding: space.xl, paddingTop: space.x3, flexGrow: 1 },
    logo: { alignSelf: 'center', width: 88, height: 88, borderRadius: 28, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', marginTop: space.x3, shadowColor: color.heroFrom, shadowOpacity: 0.5, shadowRadius: 24, shadowOffset: { width: 0, height: 10 }, elevation: 10 },
    made: { flexDirection: 'row', alignItems: 'center', alignSelf: 'center', gap: space.sm, marginTop: space.sm, paddingHorizontal: space.md, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: color.surface, borderWidth: 1, borderColor: color.line },
    ribbon: { borderRadius: 2, overflow: 'hidden' },
    madeText: { fontFamily: font.bodyBold, fontSize: size.small, color: color.muted },
    featIcon: { width: 38, height: 38, borderRadius: radius.md, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
    progress: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingTop: space.md },
    seg: { flex: 1, height: 4, borderRadius: 2 },
    footer: { paddingHorizontal: space.xl, gap: space.sm },
    subject: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, borderBottomWidth: 1, borderBottomColor: color.line },
    addBox: { gap: space.sm, marginTop: space.lg, padding: space.md, borderRadius: radius.lg, backgroundColor: color.surface, borderWidth: 1, borderColor: color.line },
    input: { minHeight: 46, borderRadius: radius.md, backgroundColor: color.surface2, paddingHorizontal: space.md, color: color.text, fontFamily: font.body, fontSize: size.body },
    label: { fontFamily: font.bodySemi, fontSize: size.small, color: color.muted, marginTop: space.lg, marginBottom: space.sm },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  }),
);
