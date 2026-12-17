// Log study time done away from the timer (library, group work...).
import React, { useState } from 'react';
import { Text } from 'react-native';
import { fmtMinutes, nowHHMM, todayKey } from '../../shared/dates';
import { uuid } from '../../shared/id';
import type { StudySession } from '../../shared/types';
import { validateSession } from '../../shared/validate';
import { DateField, Rating, SubjectPicker, TimeField } from '../components/pickers';
import { Button, Header, Screen, Stepper } from '../components/ui';
import { haptic } from '../feedback';
import { firstError, goBack } from '../lib';
import { useData, useStore } from '../store';
import { color, space, type } from '../theme';

export default function LogSession() {
  const d = useData();
  const { save } = useStore();
  const [draft, setDraft] = useState<StudySession>(() => {
    const n = Date.now();
    return { id: uuid(), subjectId: d.subjects[0]?.id ?? null, taskId: null, date: todayKey(), start: nowHHMM(), minutes: 60, focus: 4, source: 'manual', createdAt: n, updatedAt: n };
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (p: Partial<StudySession>) => setDraft((x) => ({ ...x, ...p }));
  const submit = () => {
    if (draft.date > todayKey()) {
      setErrors({ date: "You can't log study in the future" });
      haptic.warn();
      return;
    }
    const r = validateSession({ ...draft });
    if (!r.ok) {
      setErrors(r.errors);
      haptic.warn();
      return;
    }
    save('sessions', r.value);
    haptic.done();
    goBack();
  };
  return (
    <Screen header={<Header title="Log study time" />}>
      <SubjectPicker subjects={d.subjects} value={draft.subjectId} onChange={(subjectId) => set({ subjectId })} />
      <DateField label="Day" value={draft.date} onChange={(date) => date && set({ date })} quick={false} />
      <TimeField label="Started at" value={draft.start} onChange={(start) => start && set({ start })} />
      <Stepper label="How long?" value={draft.minutes} onChange={(minutes) => set({ minutes })} min={5} max={720} step={5} format={fmtMinutes} />
      <Rating label="How focused were you?" value={draft.focus ?? 3} onChange={(focus) => set({ focus })} low="Distracted" high="In the zone" />
      {Object.keys(errors).length ? <Text style={[type.small, { color: color.bad, marginTop: space.md }]}>{firstError(errors)}</Text> : null}
      <Button title="Save session" icon="checkmark" onPress={submit} style={{ marginTop: space.lg }} testID="save" />
    </Screen>
  );
}
