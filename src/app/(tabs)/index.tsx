// Today: greeting, quick add, what's on now/next, today's agenda, what's due, exam countdowns and
// the week's study progress.
import { router } from 'expo-router';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { addDays, fmtDate, fmtMinutes, fmtTime, nowHHMM, toMin, todayKey } from '../../../shared/dates';
import { QuickAdd } from '../../components/QuickAdd';
import { TaskRow } from '../../components/TaskRow';
import { Badge, Banner, Button, Card, Dot, Empty, IconButton, Press, ProgressBar, Screen, SectionTitle } from '../../components/ui';
import { agendaFor, examCountdown, greeting, topicProgress, weekMinutes } from '../../lib';
import { useData, useStore } from '../../store';
import { color, font, radius, size, space, themed, type } from '../../theme';

export default function Today() {
  const { state, sync, update, resetAll } = useStore();
  const d = useData();
  const today = todayKey();
  const now = toMin(nowHHMM());
  const agenda = agendaFor(d, today);
  const current = agenda.find((a) => !a.done && toMin(a.start) <= now && a.end && toMin(a.end) > now);
  const next = agenda.find((a) => !a.done && toMin(a.start) > now);
  const due = d.tasks
    .filter((t) => !t.done && t.due && t.due <= addDays(today, 1))
    .sort((a, b) => (a.due! < b.due! ? -1 : a.due === b.due ? (a.priority === 'high' ? -1 : 1) : 1));
  const exams = d.exams.filter((e) => e.score == null && e.date >= today).sort((a, b) => (a.date < b.date ? -1 : 1)).slice(0, 3);
  const wk = weekMinutes(d);
  const goal = d.prefs.weeklyGoalHours * 60;
  const name = state.account?.user.name || d.prefs.displayName;
  const empty = !d.subjects.length && !d.tasks.length && !d.classes.length;

  return (
    <Screen>
      <View style={s.top}>
        <View style={{ flex: 1 }}>
          <Text style={type.label}>{fmtDate(today)}</Text>
          <Text style={type.display} accessibilityRole="header">
            {greeting()}
            {name ? `, ${name}` : ''}
          </Text>
        </View>
        <IconButton name="chatbubbles-outline" label="Study assistant" onPress={() => router.push('/assistant')} filled />
        <IconButton name="settings-outline" label="Settings" onPress={() => router.push('/settings')} filled />
      </View>

      {state.example ? (
        <View style={{ marginBottom: space.md }}>
          <Banner
            text="You're looking at an example semester. Reminders work in the phone app."
            action={
              <Press onPress={() => void resetAll().then(() => update((s) => ({ ...s, onboarded: false })))} accessibilityRole="button" accessibilityLabel="Start fresh">
                <Text style={s.link}>Start fresh</Text>
              </Press>
            }
          />
        </View>
      ) : null}
      {sync.error ? (
        <View style={{ marginBottom: space.md }}>
          <Banner tone="warn" icon="cloud-offline-outline" text={`${sync.error} Your changes are saved on this phone.`} />
        </View>
      ) : null}

      <QuickAdd />

      {empty ? (
        <Card style={{ marginTop: space.lg }}>
          <Empty
            icon="school-outline"
            title="Let's set up your semester"
            text="Add your subjects and timetable first. Then tasks, exams and the AI planner have something to work with."
            action={<Button title="Add subjects" icon="add" onPress={() => router.push('/subjects')} />}
          />
        </Card>
      ) : null}

      {current || next ? (
        <Card style={{ marginTop: space.lg }} accent={d.subjectOf((current ?? next)!.subjectId)?.color ?? color.accent}>
          <Text style={type.label}>{current ? 'Now' : `Next · ${fmtTime(next!.start)}`}</Text>
          <Text style={[type.h2, { marginTop: 4 }]}>{(current ?? next)!.title}</Text>
          <Text style={type.small} numberOfLines={2}>
            {(current ?? next)!.detail}
          </Text>
          {(current ?? next)!.kind === 'study' ? (
            <Button
              title="Start focus session"
              icon="timer-outline"
              small
              style={{ marginTop: space.md, alignSelf: 'flex-start' }}
              onPress={() => router.push({ pathname: '/focus', params: { subjectId: (current ?? next)!.subjectId ?? '', blockId: (current ?? next)!.blockId ?? '' } })}
            />
          ) : null}
        </Card>
      ) : null}

      <SectionTitle right={<Press onPress={() => router.push('/planner')} accessibilityRole="button"><Text style={s.link}>AI plan</Text></Press>}>Today</SectionTitle>
      {agenda.length ? (
        <Card style={{ paddingVertical: space.sm }}>
          {agenda.map((a) => (
            <View key={a.key} style={s.agendaRow}>
              <Text style={s.time}>{fmtTime(a.start)}</Text>
              <Dot c={d.subjectOf(a.subjectId)?.color ?? color.subtle} />
              <View style={{ flex: 1 }}>
                <Text style={[type.body, a.done && { textDecorationLine: 'line-through', color: color.subtle }]} numberOfLines={1}>
                  {a.title}
                </Text>
                <Text style={type.small} numberOfLines={1}>
                  {a.end ? `until ${fmtTime(a.end)} · ` : ''}
                  {a.kind === 'class' ? a.detail : a.kind === 'exam' ? a.detail : 'Study block'}
                </Text>
              </View>
              {a.kind === 'exam' ? <Badge text="Exam" tone="bad" /> : a.kind === 'study' ? <Badge text={a.done ? 'Done' : 'Study'} tone={a.done ? 'good' : 'accent'} /> : null}
            </View>
          ))}
        </Card>
      ) : (
        <Card>
          <Text style={type.muted}>Nothing scheduled today.</Text>
          <Button title="Plan my week with AI" icon="sparkles" variant="secondary" small style={{ marginTop: space.md, alignSelf: 'flex-start' }} onPress={() => router.push('/planner')} />
        </Card>
      )}

      <SectionTitle right={<Press onPress={() => router.push('/tasks')} accessibilityRole="button"><Text style={s.link}>All tasks</Text></Press>}>Due soon</SectionTitle>
      <Card style={{ paddingVertical: 0 }}>
        {due.length ? due.slice(0, 6).map((t) => <TaskRow key={t.id} task={t} />) : <Text style={[type.muted, { paddingVertical: space.lg }]}>Nothing due today or tomorrow. 🎉</Text>}
      </Card>

      {exams.length ? (
        <>
          <SectionTitle>Upcoming exams</SectionTitle>
          <View style={{ gap: space.sm }}>
            {exams.map((e) => {
              const p = topicProgress(e);
              const sub = d.subjectOf(e.subjectId);
              return (
                <Card key={e.id} accent={sub?.color} onPress={() => router.push({ pathname: '/exam/[id]', params: { id: e.id } })} label={`${e.title}, ${examCountdown(e)}`}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
                    <View style={s.count}>
                      <Text style={s.countNum}>{examCountdown(e).split(' ')[0]}</Text>
                      <Text style={s.countLbl}>{/\d/.test(examCountdown(e)) ? 'days' : ''}</Text>
                    </View>
                    <View style={{ flex: 1, gap: 4 }}>
                      <Text style={type.h3} numberOfLines={1}>
                        {e.title}
                      </Text>
                      <Text style={type.small}>
                        {fmtDate(e.date)}
                        {e.time ? ` · ${fmtTime(e.time)}` : ''}
                        {e.venue ? ` · ${e.venue}` : ''}
                      </Text>
                      {p != null ? <ProgressBar value={p} tint={sub?.color} height={6} /> : null}
                    </View>
                  </View>
                </Card>
              );
            })}
          </View>
        </>
      ) : null}

      <SectionTitle>This week</SectionTitle>
      <Card onPress={() => router.push('/progress')} label="Open progress">
        <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
          <Text style={[type.num, { fontSize: size.title }]}>{fmtMinutes(wk)}</Text>
          <Text style={type.small}>of {fmtMinutes(goal)} goal</Text>
        </View>
        <View style={{ marginTop: space.sm }}>
          <ProgressBar value={goal ? wk / goal : 0} />
        </View>
        <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.md }}>
          <Button title="Focus timer" icon="timer-outline" small variant="secondary" onPress={() => router.push('/focus')} style={{ flex: 1 }} />
          <Button title="Log study" icon="create-outline" small variant="secondary" onPress={() => router.push('/log')} style={{ flex: 1 }} />
        </View>
      </Card>
      <View style={{ height: space.lg }} />
    </Screen>
  );
}

const s = themed(() =>
  StyleSheet.create({
    top: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm, marginBottom: space.lg },
    link: { fontFamily: font.bodyBold, fontSize: size.small, color: color.accentText },
    agendaRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm },
    time: { width: 66, fontFamily: font.bodyBold, fontSize: size.small, color: color.muted },
    count: { width: 58, height: 58, borderRadius: radius.md, backgroundColor: color.surface2, alignItems: 'center', justifyContent: 'center' },
    countNum: { fontFamily: font.display, fontSize: size.h2, color: color.text },
    countLbl: { fontFamily: font.bodySemi, fontSize: size.tiny, color: color.subtle },
  }),
);
