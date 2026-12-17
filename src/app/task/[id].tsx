// Add or edit a task (assignment, reading, practice...).
import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { fmtMinutes, todayKey } from '../../../shared/dates';
import { uuid } from '../../../shared/id';
import type { Priority, Task } from '../../../shared/types';
import { validateTask } from '../../../shared/validate';
import { Missing } from '../../components/Missing';
import { ChoiceRow, DateField, SubjectPicker, TimeField } from '../../components/pickers';
import { Button, confirm, Field, Header, Screen, Stepper, ToggleRow } from '../../components/ui';
import { haptic } from '../../feedback';
import { firstError, goBack } from '../../lib';
import { useData, useStore } from '../../store';
import { color, space, type } from '../../theme';

const PRIORITIES: { value: Priority; label: string }[] = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
];

export default function TaskEditor() {
  const { id, subjectId } = useLocalSearchParams<{ id: string; subjectId?: string }>();
  const d = useData();
  const { save, remove } = useStore();
  const existing = d.tasks.find((t) => t.id === id);
  const [draft, setDraft] = useState<Task>(() => {
    const now = Date.now();
    return existing ?? { id: uuid(), title: '', subjectId: subjectId && d.subjectOf(subjectId) ? subjectId : null, due: todayKey(), dueTime: null, priority: 'medium', estMinutes: 60, done: false, doneAt: null, notes: '', createdAt: now, updatedAt: now };
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  if (id !== 'new' && !existing) return <Missing />;
  const set = (p: Partial<Task>) => setDraft((x) => ({ ...x, ...p }));
  const spent = existing ? d.sessions.filter((s) => s.taskId === existing.id).reduce((a, s) => a + s.minutes, 0) : 0;
  const planned = existing ? d.plan.filter((b) => b.taskId === existing.id && !b.done).length : 0;

  const submit = () => {
    const r = validateTask({ ...draft, doneAt: draft.done ? (draft.doneAt ?? Date.now()) : null, updatedAt: Date.now() });
    if (!r.ok) {
      setErrors(r.errors);
      haptic.warn();
      return;
    }
    save('tasks', r.value);
    haptic.done();
    goBack();
  };

  return (
    <Screen header={<Header title={existing ? 'Edit task' : 'New task'} />}>
      <Field label="What needs doing?" value={draft.title} onChangeText={(title) => set({ title })} placeholder="e.g. ERD for the library system" error={errors.title} maxLength={120} autoFocus={!existing} />
      <SubjectPicker subjects={d.subjects} value={draft.subjectId} onChange={(v) => set({ subjectId: v })} />
      <DateField label="Due" value={draft.due} onChange={(due) => set({ due })} optional />
      {draft.due ? <TimeField label="Due time (optional)" value={draft.dueTime} onChange={(dueTime) => set({ dueTime })} optional /> : null}
      <ChoiceRow label="Priority" options={PRIORITIES} value={draft.priority} onChange={(priority) => set({ priority })} />
      <Stepper label="How long will it take?" value={draft.estMinutes} onChange={(estMinutes) => set({ estMinutes })} min={0} max={1440} step={15} format={fmtMinutes} />
      <Field label="Notes (optional)" value={draft.notes} onChangeText={(notes) => set({ notes })} placeholder="Requirements, links, page numbers…" multiline maxLength={2000} inputStyle={{ minHeight: 90, textAlignVertical: 'top', paddingTop: 12 }} />
      {existing ? <ToggleRow label="Done" value={draft.done} onChange={(done) => set({ done, doneAt: done ? Date.now() : null })} /> : null}
      {existing && (spent || planned) ? (
        <Text style={[type.small, { marginTop: space.sm }]}>
          {spent ? `${fmtMinutes(spent)} studied on this. ` : ''}
          {planned ? `${planned} study block${planned === 1 ? '' : 's'} planned.` : ''}
        </Text>
      ) : null}
      {Object.keys(errors).length ? <Text style={[type.small, { color: color.bad, marginTop: space.md }]}>{firstError(errors)}</Text> : null}
      <Button title="Save task" icon="checkmark" onPress={submit} style={{ marginTop: space.lg }} testID="save" />
      {existing ? (
        <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.sm }}>
          <Button title="Focus on it" icon="timer-outline" variant="secondary" style={{ flex: 1 }} onPress={() => router.push({ pathname: '/focus', params: { subjectId: draft.subjectId ?? '', taskId: draft.id } })} />
          <Button
            title="Delete"
            icon="trash-outline"
            variant="danger"
            style={{ flex: 1 }}
            onPress={() =>
              confirm('Delete task?', 'This cannot be undone. Study time you logged for it is kept.', 'Delete', () => {
                remove('tasks', draft.id);
                goBack();
              })
            }
          />
        </View>
      ) : null}
    </Screen>
  );
}
