// Exam detail: date, venue, weight, how ready you feel, a revision checklist of topics, reminders,
// and the result once you have it. The AI planner reads all of this when it schedules revision.
import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { examNeedMinutes } from '../../../shared/ai/scheduler';
import { fmtMinutes, todayKey } from '../../../shared/dates';
import { uuid } from '../../../shared/id';
import type { Exam } from '../../../shared/types';
import { validateExam } from '../../../shared/validate';
import { Missing } from '../../components/Missing';
import { DateField, Rating, SubjectPicker, TimeField } from '../../components/pickers';
import { Button, Chip, confirm, Field, Header, Icon, Press, ProgressBar, Screen, SectionTitle, Stepper } from '../../components/ui';
import { haptic } from '../../feedback';
import { examCountdown, firstError, goBack, topicProgress } from '../../lib';
import { useData, useStore } from '../../store';
import { color, font, radius, size, space, themed, type } from '../../theme';

const REMINDERS = [
  { m: 60 * 24 * 14, label: '2 weeks' },
  { m: 60 * 24 * 7, label: '1 week' },
  { m: 60 * 24 * 3, label: '3 days' },
  { m: 60 * 24, label: '1 day' },
  { m: 120, label: '2 hours' },
  { m: 30, label: '30 min' },
];

export default function ExamEditor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const d = useData();
  const { save, remove } = useStore();
  const existing = d.exams.find((e) => e.id === id);
  const [draft, setDraft] = useState<Exam>(() => {
    const now = Date.now();
    return (
      existing ?? { id: uuid(), subjectId: d.subjects[0]?.id ?? null, title: '', date: todayKey(), time: '09:00', venue: '', durationMin: 120, weight: 50, confidence: 3, topics: [], reminders: [60 * 24 * 7, 60 * 24, 120], score: null, createdAt: now, updatedAt: now }
    );
  });
  const [topic, setTopic] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  if (id !== 'new' && !existing) return <Missing />;
  const set = (p: Partial<Exam>) => setDraft((x) => ({ ...x, ...p }));
  const past = draft.date < todayKey();
  const progress = topicProgress(draft);
  const need = examNeedMinutes(draft, d.subjectOf(draft.subjectId));
  const studied = d.sessions.filter((s) => s.subjectId && s.subjectId === draft.subjectId && s.date >= new Date(draft.createdAt).toISOString().slice(0, 10)).reduce((a, s) => a + s.minutes, 0);

  const addTopic = () => {
    const name = topic.trim();
    if (!name) return;
    set({ topics: [...draft.topics, { id: uuid(), name: name.slice(0, 80), done: false }] });
    setTopic('');
  };
  const toggleTopic = (tid: string) => {
    const topics = draft.topics.map((t) => (t.id === tid ? { ...t, done: !t.done } : t));
    set({ topics });
    // On an existing exam, ticking a topic saves straight away.
    if (existing) save('exams', { ...draft, topics });
  };

  const submit = () => {
    const r = validateExam({ ...draft, updatedAt: Date.now() });
    if (!r.ok) {
      setErrors(r.errors);
      haptic.warn();
      return;
    }
    save('exams', r.value);
    haptic.done();
    goBack();
  };

  return (
    <Screen header={<Header title={existing ? draft.title || 'Exam' : 'New exam'} />}>
      {existing ? (
        <View style={st.hero}>
          <Text style={st.count}>{examCountdown(draft)}</Text>
          <Text style={type.small}>{past ? 'This exam is over. Add your mark below.' : `About ${fmtMinutes(need)} of revision suggested for this exam.`}</Text>
          {progress != null ? (
            <View style={{ width: '100%', marginTop: space.md, gap: 6 }}>
              <ProgressBar value={progress} tint={d.subjectOf(draft.subjectId)?.color} />
              <Text style={type.small}>{Math.round(progress * 100)}% of topics revised</Text>
            </View>
          ) : null}
          {!past ? (
            <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.md }}>
              <Button title="Revise now" icon="timer-outline" small onPress={() => router.push({ pathname: '/focus', params: { subjectId: draft.subjectId ?? '' } })} />
              <Button title="Plan revision" icon="sparkles" small variant="secondary" onPress={() => router.push('/planner')} />
            </View>
          ) : null}
        </View>
      ) : null}

      <Field label="Exam or test" value={draft.title} onChangeText={(title) => set({ title })} placeholder="e.g. DBMS301 Semester Test 2" error={errors.title} maxLength={120} autoFocus={!existing} />
      <SubjectPicker subjects={d.subjects} value={draft.subjectId} onChange={(subjectId) => set({ subjectId })} />
      <DateField label="Date" value={draft.date} onChange={(date) => date && set({ date })} />
      <TimeField label="Start time" value={draft.time} onChange={(time) => set({ time })} optional />
      <Field label="Venue (optional)" value={draft.venue} onChangeText={(venue) => set({ venue })} placeholder="e.g. Exam hall B" maxLength={80} />
      <Stepper label="Duration" value={draft.durationMin} onChange={(durationMin) => set({ durationMin })} min={15} max={600} step={15} format={fmtMinutes} />
      <Stepper label="Weight of final mark" value={draft.weight} onChange={(weight) => set({ weight })} min={0} max={100} step={5} format={(v) => `${v}%`} />
      <Rating label="How ready do you feel?" value={draft.confidence} onChange={(confidence) => set({ confidence })} low="Not at all" high="Fully ready" />

      <SectionTitle>Topics to revise</SectionTitle>
      {draft.topics.map((t) => (
        <View key={t.id} style={st.topic}>
          <Press onPress={() => toggleTopic(t.id)} style={[st.check, t.done && { backgroundColor: color.good, borderColor: color.good }]} accessibilityRole="checkbox" accessibilityState={{ checked: t.done }} accessibilityLabel={t.name}>
            {t.done ? <Icon name="checkmark" size={14} color="#FFFFFF" /> : null}
          </Press>
          <Text style={[type.body, { flex: 1 }, t.done && { color: color.subtle, textDecorationLine: 'line-through' }]}>{t.name}</Text>
          <Press onPress={() => set({ topics: draft.topics.filter((x) => x.id !== t.id) })} accessibilityRole="button" accessibilityLabel={`Remove ${t.name}`} hitSlop={10}>
            <Icon name="close" size={18} color={color.subtle} />
          </Press>
        </View>
      ))}
      <View style={st.addRow}>
        <TextInput value={topic} onChangeText={setTopic} onSubmitEditing={addTopic} placeholder="Add a topic, e.g. Normalisation" placeholderTextColor={color.subtle} style={st.input} returnKeyType="done" maxLength={80} accessibilityLabel="New topic" />
        <Button title="Add" small variant="secondary" onPress={addTopic} />
      </View>
      {errors.topics ? <Text style={[type.small, { color: color.bad }]}>{errors.topics}</Text> : null}

      <SectionTitle>Remind me before</SectionTitle>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {REMINDERS.map((r) => {
          const on = draft.reminders.includes(r.m);
          return <Chip key={r.m} label={r.label} icon={on ? 'notifications' : 'notifications-outline'} selected={on} onPress={() => set({ reminders: on ? draft.reminders.filter((x) => x !== r.m) : [...draft.reminders, r.m].sort((a, b) => b - a) })} />;
        })}
      </View>

      {past || draft.score != null ? (
        <>
          <SectionTitle>Result</SectionTitle>
          <Field
            label="Your mark (%)"
            value={draft.score == null ? '' : String(draft.score)}
            onChangeText={(t) => {
              const n = t.replace(/[^0-9.]/g, '');
              set({ score: n === '' ? null : Math.min(100, Number(n)) });
            }}
            keyboardType="decimal-pad"
            placeholder="e.g. 68"
            error={errors.score}
            hint="Marks train the grade model on the Progress screen."
          />
        </>
      ) : null}

      {Object.keys(errors).length ? <Text style={[type.small, { color: color.bad, marginTop: space.md }]}>{firstError(errors)}</Text> : null}
      <Button title="Save exam" icon="checkmark" onPress={submit} style={{ marginTop: space.lg }} testID="save" />
      {existing ? (
        <Button
          title="Delete exam"
          icon="trash-outline"
          variant="danger"
          style={{ marginTop: space.sm }}
          onPress={() =>
            confirm('Delete exam?', 'Its reminders are cancelled too.', 'Delete', () => {
              remove('exams', draft.id);
              goBack();
            })
          }
        />
      ) : null}
      {existing && studied ? <Text style={[type.small, { textAlign: 'center', marginTop: space.lg }]}>{fmtMinutes(studied)} studied for this subject since you added the exam.</Text> : null}
    </Screen>
  );
}

const st = themed(() =>
  StyleSheet.create({
    hero: { alignItems: 'center', backgroundColor: color.surface, borderRadius: radius.lg, padding: space.lg, marginBottom: space.lg, borderWidth: 1, borderColor: color.line },
    count: { fontFamily: font.display, fontSize: size.numXL, color: color.text },
    topic: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm },
    check: { width: 24, height: 24, borderRadius: 7, borderWidth: 2, borderColor: color.subtle, alignItems: 'center', justifyContent: 'center' },
    addRow: { flexDirection: 'row', gap: space.sm, alignItems: 'center', marginTop: space.xs },
    input: { flex: 1, minHeight: 44, borderRadius: radius.md, backgroundColor: color.surface2, paddingHorizontal: space.md, color: color.text, fontFamily: font.body, fontSize: size.body },
  }),
);
