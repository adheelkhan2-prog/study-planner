// Settings: profile, appearance, study preferences (used by the AI planner), reminders, account and
// sync, backups, privacy, and deleting everything.
import Constants from 'expo-constants';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Platform, Text, View } from 'react-native';
import { DAY_SHORT, fmtMinutes, toMin } from '../../shared/dates';
import type { Prefs, TimeOfDay } from '../../shared/types';
import { api, ApiError } from '../api';
import { exportBackup, parseBackup, pickBackup } from '../backup';
import { TimeField } from '../components/pickers';
import { Button, Card, Chip, confirm, Field, Header, ListRow, notify, Screen, SectionTitle, Segmented, Stepper, ToggleRow } from '../components/ui';
import { plural } from '../lib';
import { type ThemeSetting, useStore } from '../store';
import { color, space, type } from '../theme';

const TIMES: { value: TimeOfDay; label: string }[] = [
  { value: 'morning', label: 'Morning' },
  { value: 'afternoon', label: 'Afternoon' },
  { value: 'evening', label: 'Evening' },
  { value: 'night', label: 'Night' },
];

export default function Settings() {
  const { state, update, setPrefs, resetAll, syncNow, sync } = useStore();
  const p = state.data.prefs;
  const [busy, setBusy] = useState(false);
  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const n = (k: keyof Prefs['notify']) => (v: boolean) => setPrefs({ notify: { ...p.notify, [k]: v } });
  const acc = state.account;
  const counts = state.data.subjects.length + state.data.tasks.length + state.data.exams.length + state.data.notes.length + state.data.sessions.length;

  const restore = async () => {
    try {
      const text = await pickBackup();
      if (!text) return;
      const { data, skipped } = parseBackup(text);
      confirm(
        'Restore this backup?',
        `It has ${plural(data.subjects.length, 'subject')}, ${plural(data.tasks.length, 'task')} and ${plural(data.sessions.length, 'study session')}. It replaces what's on this phone${acc ? ' and in your account' : ''}.${skipped ? ` ${skipped} damaged records will be skipped.` : ''}`,
        'Restore',
        async () => {
          update((s) => ({ ...s, data, example: false, onboarded: true, outbox: [] }));
          if (acc) {
            setBusy(true);
            try {
              await api.importData(acc.serverUrl, data, 'replace');
              await syncNow();
            } catch (e) {
              notify('Restored on this phone', `Could not update your account: ${e instanceof ApiError ? e.message : 'unknown error'}`);
            } finally {
              setBusy(false);
            }
          }
        },
      );
    } catch (e) {
      notify('Could not restore', (e as Error).message);
    }
  };

  return (
    <Screen header={<Header title="Settings" />}>
      <SectionTitle style={{ marginTop: 0 }}>Profile</SectionTitle>
      <Field label="Your name" value={p.displayName} onChangeText={(displayName) => setPrefs({ displayName })} placeholder="What should we call you?" maxLength={40} />
      <Field label="Institution" value={p.institution} onChangeText={(institution) => setPrefs({ institution })} placeholder="e.g. Durban University of Technology" maxLength={80} />

      <SectionTitle>Appearance</SectionTitle>
      <Segmented<ThemeSetting>
        options={[
          { value: 'system', label: 'Auto' },
          { value: 'dark', label: 'Dark' },
          { value: 'light', label: 'Light' },
        ]}
        value={state.theme}
        onChange={(theme) => update((s) => ({ ...s, theme }))}
      />

      <SectionTitle>Study preferences</SectionTitle>
      <Card>
        <Stepper label="Weekly study goal" value={p.weeklyGoalHours} onChange={(weeklyGoalHours) => setPrefs({ weeklyGoalHours })} min={1} max={80} format={(v) => `${v} h`} />
        <Stepper label="Session length" value={p.sessionMinutes} onChange={(sessionMinutes) => setPrefs({ sessionMinutes })} min={15} max={180} step={5} format={fmtMinutes} />
        <Stepper label="Break between sessions" value={p.breakMinutes} onChange={(breakMinutes) => setPrefs({ breakMinutes })} min={0} max={60} step={5} format={(v) => `${v} min`} />
        <Stepper label="Most study in one day" value={p.maxDailyMinutes} onChange={(maxDailyMinutes) => setPrefs({ maxDailyMinutes })} min={30} max={720} step={30} format={fmtMinutes} />
        <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.md }}>
          <View style={{ flex: 1 }}>
            <TimeField label="Day starts" value={p.dayStart} onChange={(t) => t && toMin(p.dayEnd) - toMin(t) >= 60 && setPrefs({ dayStart: t })} />
          </View>
          <View style={{ flex: 1 }}>
            <TimeField label="Day ends" value={p.dayEnd} onChange={(t) => t && toMin(t) - toMin(p.dayStart) >= 60 && setPrefs({ dayEnd: t })} />
          </View>
        </View>
        <Text style={[type.small, { marginBottom: space.sm }]}>Best time to study</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {TIMES.map((t) => (
            <Chip key={t.value} label={t.label} selected={p.preferred.includes(t.value)} onPress={() => setPrefs({ preferred: toggle(p.preferred, t.value) })} />
          ))}
        </View>
        <Text style={[type.small, { marginTop: space.lg, marginBottom: space.sm }]}>Study days</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {DAY_SHORT.map((label, i) => (
            <Chip key={label} label={label} selected={p.studyDays.includes(i)} onPress={() => p.studyDays.length > 1 || !p.studyDays.includes(i) ? setPrefs({ studyDays: toggle(p.studyDays, i).sort() }) : undefined} />
          ))}
        </View>
      </Card>

      <SectionTitle>Reminders</SectionTitle>
      <Card>
        {Platform.OS === 'web' ? <Text style={[type.small, { marginBottom: space.sm, color: color.warn }]}>Reminders work in the Android and iOS app, not in the browser.</Text> : null}
        <ToggleRow label="Exams" detail="At the times you pick on each exam" value={p.notify.exams} onChange={n('exams')} />
        <ToggleRow label="Task deadlines" detail="Morning of the due date and an hour before" value={p.notify.tasks} onChange={n('tasks')} />
        <ToggleRow label="Classes" detail="10 minutes before each class" value={p.notify.classes} onChange={n('classes')} />
        <ToggleRow label="Study blocks" detail="5 minutes before each planned block" value={p.notify.plan} onChange={n('plan')} />
        <ToggleRow label="Daily summary" detail="What's on today" value={p.notify.daily} onChange={n('daily')} />
        {p.notify.daily ? <TimeField label="Daily summary at" value={p.dailyTime} onChange={(t) => t && setPrefs({ dailyTime: t })} /> : null}
      </Card>

      <SectionTitle>Account & sync</SectionTitle>
      <Card style={{ paddingVertical: space.xs }}>
        <ListRow
          icon={acc ? 'cloud-done-outline' : 'cloud-outline'}
          title={acc ? acc.user.email : 'Sign in to sync'}
          detail={acc ? (sync.busy ? 'Syncing…' : sync.error ? sync.error : state.outbox.length ? `${plural(state.outbox.length, 'change')} waiting to sync` : 'Up to date') : 'Optional. Back up to a server and use more than one device.'}
          onPress={() => router.push('/account')}
        />
        {acc?.user.role === 'admin' ? <ListRow icon="shield-checkmark-outline" title="Admin" detail="Users, roles and audit log" onPress={() => router.push('/admin')} /> : null}
        <ListRow icon="library-outline" title="Subjects" detail={plural(state.data.subjects.length, 'subject')} onPress={() => router.push('/subjects')} />
      </Card>

      <SectionTitle>Your data</SectionTitle>
      <Card style={{ paddingVertical: space.xs }}>
        <ListRow icon="download-outline" title="Export a backup" detail="All your data as a JSON file" onPress={() => void exportBackup(state.data).catch((e) => notify('Export failed', String(e?.message ?? e)))} />
        <ListRow icon="push-outline" title="Restore a backup" detail="Replace your data from a backup file" onPress={() => void restore()} />
        <ListRow icon="shield-outline" title="Privacy (POPIA)" detail="What we store and your rights" onPress={() => router.push('/privacy')} />
      </Card>
      <Button
        title="Delete all data on this phone"
        icon="trash-outline"
        variant="danger"
        loading={busy}
        style={{ marginTop: space.lg }}
        onPress={() =>
          confirm(
            'Delete everything?',
            `${plural(counts, 'item')} on this phone will be deleted and you'll be signed out.${acc ? ' Your account on the server is not deleted: use Account → Delete account for that.' : ''} Export a backup first if you might want it back.`,
            'Delete all',
            () => void resetAll().then(() => router.replace('/onboarding')),
          )
        }
      />
      <Text style={[type.small, { textAlign: 'center', marginTop: space.xl }]}>
        Study Planner {Constants.expoConfig?.version ?? '1.0.0'} · PBDV301 Group 29 & 17
      </Text>
    </Screen>
  );
}
