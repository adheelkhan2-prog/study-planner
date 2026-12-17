// AI study schedule generator. Looks at free time around classes, deadlines, exam dates, how hard each
// subject is and your preferences, then proposes study blocks with a reason for each. Nothing changes
// until you press "Use this plan". Signed in to a server with an AI key, an AI coach also comments.
import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { generateSchedule, type ScheduleResult } from '../../shared/ai/scheduler';
import { addDays, fmtDate, fmtMinutes, fmtTime, todayKey } from '../../shared/dates';
import { api, ApiError } from '../api';
import { Badge, Banner, Button, Card, Chip, Dot, Empty, Header, Screen, SectionTitle } from '../components/ui';
import { haptic } from '../feedback';
import { goBack, plural } from '../lib';
import { useData, useStore } from '../store';
import { color, font, size, space, themed, type } from '../theme';

const RANGES = [
  { days: 3, label: '3 days' },
  { days: 7, label: 'Week' },
  { days: 14, label: '2 weeks' },
];

export default function Planner() {
  const d = useData();
  const { state, applyPlan } = useStore();
  const today = todayKey();
  const [days, setDays] = useState(7);
  const [from, setFrom] = useState<'today' | 'tomorrow'>('today');
  const [result, setResult] = useState<(ScheduleResult & { coach?: string | null; engine: 'llm' | 'local' }) | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const start = from === 'today' ? today : addDays(today, 1);
  const existing = d.plan.filter((b) => !b.done && b.date >= start && b.date < addDays(start, days)).length;

  const generate = async () => {
    setBusy(true);
    setError(null);
    haptic.tap();
    try {
      if (state.account) {
        try {
          const r = await api.schedule(state.account.serverUrl, start, days);
          setResult(r);
          return;
        } catch (e) {
          // Offline or server trouble: fall back to the same engine on the phone.
          if (e instanceof ApiError && e.status !== 0 && e.status < 500) throw e;
        }
      }
      setResult({ ...generateSchedule(d, { from: start, days }), engine: 'local' });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not make a plan');
    } finally {
      setBusy(false);
    }
  };

  const byDay = useMemo(() => {
    const m = new Map<string, ScheduleResult['blocks']>();
    for (const b of result?.blocks ?? []) m.set(b.date, [...(m.get(b.date) ?? []), b]);
    return [...m.entries()].sort(([a], [b]) => (a < b ? -1 : 1));
  }, [result]);

  const use = () => {
    if (!result) return;
    applyPlan(result.blocks, result.from, result.to);
    haptic.done();
    setResult(null);
    if (router.canGoBack()) goBack();
    else router.replace('/timetable');
  };

  const nothing = !d.subjects.length;

  return (
    <Screen header={<Header title="AI study planner" />}>
      {nothing ? (
        <Card>
          <Empty icon="sparkles-outline" title="Add your subjects first" text="The planner needs to know your subjects, timetable, tasks and exams to make a plan." action={<Button title="Add subjects" icon="add" onPress={() => router.push('/subjects')} />} />
        </Card>
      ) : (
        <>
          <Card>
            <Text style={type.h3}>Plan my study time</Text>
            <Text style={[type.small, { marginTop: 4 }]}>
              Fits study blocks into free time around your classes ({d.prefs.dayStart}–{d.prefs.dayEnd}, max {fmtMinutes(d.prefs.maxDailyMinutes)} a day), puts urgent and hard work first, and spaces exam revision out 1, 3 and 7 days before each exam.
            </Text>
            <Text style={[type.label, { marginTop: space.lg, marginBottom: space.sm }]}>Plan for</Text>
            <View style={st.row}>
              {RANGES.map((r) => (
                <Chip key={r.days} label={r.label} selected={days === r.days} onPress={() => setDays(r.days)} />
              ))}
            </View>
            <Text style={[type.label, { marginTop: space.md, marginBottom: space.sm }]}>Starting</Text>
            <View style={st.row}>
              <Chip label="Today" selected={from === 'today'} onPress={() => setFrom('today')} />
              <Chip label="Tomorrow" selected={from === 'tomorrow'} onPress={() => setFrom('tomorrow')} />
            </View>
            <Button title={result ? 'Make a new plan' : 'Generate plan'} icon="sparkles" loading={busy} onPress={generate} style={{ marginTop: space.lg }} testID="generate" />
            <Text style={[type.small, { marginTop: space.sm, textAlign: 'center' }]}>
              Settings → Study preferences changes your hours and session length.
            </Text>
          </Card>
          {error ? (
            <View style={{ marginTop: space.md }}>
              <Banner tone="bad" icon="alert-circle" text={error} />
            </View>
          ) : null}
        </>
      )}

      {result ? (
        <>
          <SectionTitle right={<Badge text={result.engine === 'llm' ? 'AI model' : 'On-device AI'} tone="accent" />}>Proposed plan</SectionTitle>
          <Card>
            <Text style={type.body}>{result.summary}</Text>
            <View style={st.stats}>
              <Stat value={String(result.blocks.length)} label="sessions" />
              <Stat value={fmtMinutes(result.totalMinutes)} label="study" />
              <Stat value={String(Object.keys(result.perDay).length)} label="days" />
            </View>
            {Object.entries(result.perSubject).length ? (
              <View style={{ gap: 6, marginTop: space.md }}>
                {Object.entries(result.perSubject)
                  .sort((a, b) => b[1] - a[1])
                  .map(([sid, min]) => {
                    const sub = d.subjectOf(sid);
                    return (
                      <View key={sid} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
                        <Dot c={sub?.color ?? color.subtle} sz={8} />
                        <Text style={[type.small, { flex: 1 }]}>{sub?.name ?? 'Other'}</Text>
                        <Text style={[type.small, { color: color.text }]}>{fmtMinutes(min)}</Text>
                      </View>
                    );
                  })}
              </View>
            ) : null}
          </Card>
          {result.coach ? (
            <Card style={{ marginTop: space.sm }} accent={color.accent}>
              <Text style={type.label}>AI coach</Text>
              <Text style={[type.body, { marginTop: 4 }]}>{result.coach}</Text>
            </Card>
          ) : null}
          {result.shortfalls.length ? (
            <View style={{ marginTop: space.sm, gap: space.sm }}>
              {result.shortfalls.map((s) => (
                <Banner key={s.kind + s.id} tone="warn" icon="warning-outline" text={`Not enough free time for “${s.title}”: about ${fmtMinutes(s.missingMinutes)} short. Free up time or raise your daily limit.`} />
              ))}
            </View>
          ) : null}

          {byDay.map(([day, blocks]) => (
            <View key={day}>
              <SectionTitle right={<Text style={st.meta}>{fmtMinutes(result.perDay[day] ?? 0)}</Text>}>{fmtDate(day)}</SectionTitle>
              <Card style={{ paddingVertical: space.xs }}>
                {blocks.map((b) => {
                  const sub = d.subjectOf(b.subjectId);
                  return (
                    <View key={b.id} style={st.block}>
                      <View style={{ width: 62 }}>
                        <Text style={st.time}>{fmtTime(b.start)}</Text>
                        <Text style={st.meta}>{fmtTime(b.end)}</Text>
                      </View>
                      <View style={[st.bar, { backgroundColor: sub?.color ?? color.accent }]} />
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={type.body}>{b.title}</Text>
                        <Text style={type.small}>{b.reason}</Text>
                      </View>
                      {b.kind === 'review' ? <Badge text="Review" tone="warn" /> : b.kind === 'task' ? <Badge text="Task" /> : null}
                    </View>
                  );
                })}
              </Card>
            </View>
          ))}
          {!result.blocks.length ? (
            <Card style={{ marginTop: space.sm }}>
              <Text style={type.muted}>Nothing to plan: no open tasks or upcoming exams, and your subject goals are met. Add tasks or exams and try again.</Text>
            </Card>
          ) : (
            <>
              <Button title="Use this plan" icon="checkmark-circle" onPress={use} style={{ marginTop: space.lg }} testID="use-plan" />
              <Text style={[type.small, { textAlign: 'center', marginTop: space.sm }]}>
                {existing ? `Replaces ${plural(existing, 'unfinished block')} in these days. ` : ''}Finished blocks are kept. You get a reminder 5 minutes before each one.
              </Text>
            </>
          )}
        </>
      ) : null}
    </Screen>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={{ flex: 1 }}>
      <Text style={[type.num, { fontSize: size.h2 }]}>{value}</Text>
      <Text style={type.small}>{label}</Text>
    </View>
  );
}

const st = themed(() =>
  StyleSheet.create({
    row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
    stats: { flexDirection: 'row', marginTop: space.md, gap: space.sm },
    block: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, paddingVertical: space.md, borderBottomWidth: 1, borderBottomColor: color.line },
    bar: { width: 4, alignSelf: 'stretch', borderRadius: 2 },
    time: { fontFamily: font.bodyBold, fontSize: size.small, color: color.text },
    meta: { fontFamily: font.bodySemi, fontSize: size.small, color: color.subtle },
  }),
);
