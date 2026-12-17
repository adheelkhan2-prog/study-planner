// Marks: tests, assignments and exam results per subject, with a weighted average. Marks feed the
// grade model (study hours vs results) and the exam forecasts on the Progress screen.
import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { fmtDate, todayKey } from '../../shared/dates';
import { uuid } from '../../shared/id';
import type { Assessment, AssessmentKind } from '../../shared/types';
import { validateAssessment } from '../../shared/validate';
import { ChoiceRow, DateField, SubjectPicker } from '../components/pickers';
import { Badge, Button, Card, confirm, Dot, Empty, Field, Header, IconButton, Press, Screen, SectionTitle, Stepper } from '../components/ui';
import { haptic } from '../feedback';
import { firstError, weightedAverage } from '../lib';
import { useData, useStore } from '../store';
import { color, font, size, space, themed, type } from '../theme';

const KINDS: { value: AssessmentKind; label: string }[] = [
  { value: 'test', label: 'Test' },
  { value: 'assignment', label: 'Assignment' },
  { value: 'project', label: 'Project' },
  { value: 'quiz', label: 'Quiz' },
  { value: 'exam', label: 'Exam' },
];

const tone = (s: number) => (s >= 75 ? 'good' : s >= 50 ? 'accent' : 'bad');

export default function Grades() {
  const d = useData();
  const { save, remove } = useStore();
  const blank = (): Assessment & { scoreText: string } => ({ id: uuid(), subjectId: d.subjects[0]?.id ?? null, title: '', kind: 'test', date: todayKey(), score: 0, weight: 10, updatedAt: Date.now(), scoreText: '' });
  const [draft, setDraft] = useState<(Assessment & { scoreText: string }) | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (p: Partial<Assessment & { scoreText: string }>) => setDraft((x) => (x ? { ...x, ...p } : x));

  const submit = () => {
    if (!draft) return;
    const { scoreText, ...rest } = draft;
    const r = validateAssessment({ ...rest, score: scoreText.trim() === '' ? null : Number(scoreText), updatedAt: Date.now() });
    if (!r.ok) {
      setErrors(r.errors);
      haptic.warn();
      return;
    }
    save('assessments', r.value);
    haptic.done();
    setDraft(null);
    setErrors({});
  };

  const bySubject = [...d.subjects.map((s) => ({ id: s.id as string | null, name: s.name, color: s.color })), { id: null, name: 'No subject', color: color.subtle }]
    .map((s) => ({ ...s, list: d.assessments.filter((a) => a.subjectId === s.id).sort((a, b) => (a.date < b.date ? 1 : -1)) }))
    .filter((s) => s.list.length);
  const overall = weightedAverage(d.assessments);

  return (
    <Screen header={<Header title="Marks" right={!draft ? <IconButton name="add" label="Add a mark" onPress={() => setDraft(blank())} /> : undefined} />}>
      {draft ? (
        <Card style={{ marginBottom: space.lg }}>
          <Text style={[type.h3, { marginBottom: space.md }]}>{d.assessments.some((a) => a.id === draft.id) ? 'Edit mark' : 'Add a mark'}</Text>
          <Field label="What was it?" value={draft.title} onChangeText={(title) => set({ title })} placeholder="e.g. Assignment 1: Wireframes" error={errors.title} maxLength={120} />
          <SubjectPicker subjects={d.subjects} value={draft.subjectId} onChange={(subjectId) => set({ subjectId })} />
          <ChoiceRow label="Type" options={KINDS} value={draft.kind} onChange={(kind) => set({ kind })} />
          <DateField label="Date" value={draft.date} onChange={(date) => date && set({ date })} quick={false} />
          <Field label="Mark (%)" value={draft.scoreText} onChangeText={(t) => set({ scoreText: t.replace(/[^0-9.]/g, '') })} keyboardType="decimal-pad" placeholder="e.g. 72" error={errors.score} />
          <Stepper label="Weight in the module" value={draft.weight} onChange={(weight) => set({ weight })} min={0} max={100} step={5} format={(v) => `${v}%`} />
          {Object.keys(errors).length ? <Text style={[type.small, { color: color.bad, marginTop: space.sm }]}>{firstError(errors)}</Text> : null}
          <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.md }}>
            <Button title="Cancel" variant="ghost" style={{ flex: 1 }} onPress={() => (setDraft(null), setErrors({}))} />
            <Button title="Save" icon="checkmark" style={{ flex: 1 }} onPress={submit} testID="save" />
          </View>
        </Card>
      ) : null}

      {overall != null ? (
        <Card>
          <Text style={type.label}>Weighted average</Text>
          <Text style={[st.big, { color: overall >= 75 ? color.good : overall >= 50 ? color.text : color.bad }]}>{overall.toFixed(1)}%</Text>
          <Text style={type.small}>Across {d.assessments.length} marks. 50% is a pass, 75% a distinction.</Text>
        </Card>
      ) : !draft ? (
        <Card>
          <Empty icon="ribbon-outline" title="No marks yet" text="Add your test and assignment results. The AI uses them to predict exam marks and spot subjects at risk." action={<Button title="Add a mark" icon="add" onPress={() => setDraft(blank())} />} />
        </Card>
      ) : null}

      {bySubject.map((s) => {
        const avg = weightedAverage(s.list);
        return (
          <View key={s.id ?? 'none'}>
            <SectionTitle right={avg != null ? <Badge text={`${avg.toFixed(0)}%`} tone={tone(avg)} /> : undefined}>{s.name}</SectionTitle>
            <Card style={{ paddingVertical: space.xs }}>
              {s.list.map((a) => (
                <Press
                  key={a.id}
                  onPress={() => setDraft({ ...a, scoreText: String(a.score) })}
                  onLongPress={() => confirm('Delete mark?', a.title, 'Delete', () => remove('assessments', a.id))}
                  style={st.row}
                  accessibilityRole="button"
                  accessibilityLabel={`${a.title}, ${a.score}%. Tap to edit, hold to delete`}
                >
                  <Dot c={s.color} sz={8} />
                  <View style={{ flex: 1 }}>
                    <Text style={type.body} numberOfLines={1}>
                      {a.title}
                    </Text>
                    <Text style={type.small}>
                      {a.kind} · {fmtDate(a.date)} · weight {a.weight}%
                    </Text>
                  </View>
                  <Badge text={`${a.score}%`} tone={tone(a.score)} />
                </Press>
              ))}
            </Card>
          </View>
        );
      })}
      {d.assessments.length ? <Text style={[type.small, { textAlign: 'center', marginTop: space.lg }]}>Tap a mark to edit it, hold to delete.</Text> : null}
    </Screen>
  );
}

const st = themed(() =>
  StyleSheet.create({
    big: { fontFamily: font.display, fontSize: size.numXL, marginVertical: 4 },
    row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, borderBottomWidth: 1, borderBottomColor: color.line },
  }),
);
