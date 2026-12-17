// Add or edit a weekly class (lecture, tutorial, practical...).
import { useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Text } from 'react-native';
import { DAY_SHORT, fmtMinutes, fromMin, toMin } from '../../../shared/dates';
import { uuid } from '../../../shared/id';
import type { ClassKind, ClassSlot } from '../../../shared/types';
import { validateClass } from '../../../shared/validate';
import { Missing } from '../../components/Missing';
import { ChoiceRow, SubjectPicker, TimeField } from '../../components/pickers';
import { Button, confirm, Field, Header, Screen } from '../../components/ui';
import { haptic } from '../../feedback';
import { firstError, goBack } from '../../lib';
import { useData, useStore } from '../../store';
import { color, space, type } from '../../theme';

const KINDS: { value: ClassKind; label: string }[] = [
  { value: 'lecture', label: 'Lecture' },
  { value: 'tutorial', label: 'Tutorial' },
  { value: 'practical', label: 'Practical' },
  { value: 'study', label: 'Study group' },
  { value: 'other', label: 'Other' },
];

export default function ClassEditor() {
  const { id, day } = useLocalSearchParams<{ id: string; day?: string }>();
  const d = useData();
  const { save, remove } = useStore();
  const existing = d.classes.find((c) => c.id === id);
  const [draft, setDraft] = useState<ClassSlot>(
    () => existing ?? { id: uuid(), subjectId: d.subjects[0]?.id ?? null, title: '', kind: 'lecture', day: Math.min(6, Math.max(0, Number(day) || 0)), start: '08:00', end: '09:30', location: '', updatedAt: Date.now() },
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  if (id !== 'new' && !existing) return <Missing />;
  const set = (p: Partial<ClassSlot>) => setDraft((x) => ({ ...x, ...p }));
  const clash = d.classes.find((c) => c.id !== draft.id && c.day === draft.day && toMin(c.start) < toMin(draft.end) && toMin(draft.start) < toMin(c.end));

  const submit = () => {
    const r = validateClass({ ...draft, updatedAt: Date.now() });
    if (!r.ok) {
      setErrors(r.errors);
      haptic.warn();
      return;
    }
    save('classes', r.value);
    haptic.done();
    goBack();
  };

  return (
    <Screen header={<Header title={existing ? 'Edit class' : 'New class'} />}>
      <SubjectPicker subjects={d.subjects} value={draft.subjectId} onChange={(subjectId) => set({ subjectId })} />
      <Field label={draft.subjectId ? 'Name (optional)' : 'Name'} value={draft.title} onChangeText={(title) => set({ title })} placeholder="e.g. Lab session" error={errors.title} maxLength={60} />
      <ChoiceRow label="Type" options={KINDS} value={draft.kind} onChange={(kind) => set({ kind })} />
      <ChoiceRow label="Day" options={DAY_SHORT.map((l, i) => ({ value: i, label: l }))} value={draft.day} onChange={(v) => set({ day: v })} />
      <TimeField
        label="Starts"
        value={draft.start}
        onChange={(t) => {
          if (!t) return;
          const len = toMin(draft.end) - toMin(draft.start);
          set({ start: t, end: fromMin(Math.min(23 * 60 + 59, toMin(t) + (len > 0 ? len : 90))) });
        }}
      />
      <TimeField label="Ends" value={draft.end} onChange={(t) => t && set({ end: t })} />
      {errors.end ? <Text style={[type.small, { color: color.bad, marginTop: -space.sm, marginBottom: space.md }]}>{errors.end}</Text> : null}
      {toMin(draft.end) > toMin(draft.start) ? <Text style={[type.small, { marginBottom: space.md }]}>Lasts {fmtMinutes(toMin(draft.end) - toMin(draft.start))}</Text> : null}
      <Field label="Venue (optional)" value={draft.location} onChangeText={(location) => set({ location })} placeholder="e.g. S4 Lab 2, Steve Biko campus" maxLength={60} />
      {clash ? <Text style={[type.small, { color: color.warn }]}>Overlaps with {d.subjectOf(clash.subjectId)?.name ?? clash.title} ({clash.start}–{clash.end}).</Text> : null}
      {Object.keys(errors).length ? <Text style={[type.small, { color: color.bad, marginTop: space.md }]}>{firstError(errors)}</Text> : null}
      <Button title="Save class" icon="checkmark" onPress={submit} style={{ marginTop: space.lg }} testID="save" />
      {existing ? (
        <Button
          title="Delete class"
          icon="trash-outline"
          variant="danger"
          style={{ marginTop: space.sm }}
          onPress={() =>
            confirm('Delete class?', 'It will be removed from every week.', 'Delete', () => {
              remove('classes', draft.id);
              goBack();
            })
          }
        />
      ) : null}
    </Screen>
  );
}
