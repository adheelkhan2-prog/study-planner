// Tasks and exams. Tasks are grouped by when they're due (late, today, tomorrow, this week, later)
// and can be filtered by subject; exams show a countdown, topic progress and results.
import { router } from 'expo-router';
import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { addDays, fmtDate, fmtTime, todayKey } from '../../../shared/dates';
import type { Task } from '../../../shared/types';
import { TaskRow } from '../../components/TaskRow';
import { Badge, Card, Chip, Empty, Fab, IconButton, ProgressBar, Screen, SectionTitle, Segmented } from '../../components/ui';
import { examCountdown, plural, topicProgress } from '../../lib';
import { useData } from '../../store';
import { color, font, size, space, themed, type } from '../../theme';

type Show = 'open' | 'done';

function groups(tasks: Task[], today: string) {
  const week = addDays(today, 7);
  const g: { title: string; items: Task[] }[] = [
    { title: 'Late', items: [] },
    { title: 'Today', items: [] },
    { title: 'Tomorrow', items: [] },
    { title: 'Next 7 days', items: [] },
    { title: 'Later', items: [] },
    { title: 'No due date', items: [] },
  ];
  for (const t of tasks) {
    if (!t.due) g[5].items.push(t);
    else if (t.due < today) g[0].items.push(t);
    else if (t.due === today) g[1].items.push(t);
    else if (t.due === addDays(today, 1)) g[2].items.push(t);
    else if (t.due <= week) g[3].items.push(t);
    else g[4].items.push(t);
  }
  const rank = { high: 0, medium: 1, low: 2 };
  for (const x of g) x.items.sort((a, b) => (a.due ?? '9') + (a.dueTime ?? '') < (b.due ?? '9') + (b.dueTime ?? '') ? -1 : a.due === b.due ? rank[a.priority] - rank[b.priority] : 1);
  return g.filter((x) => x.items.length);
}

export default function Tasks() {
  const d = useData();
  const today = todayKey();
  const [tab, setTab] = useState<'tasks' | 'exams'>('tasks');
  const [show, setShow] = useState<Show>('open');
  const [subject, setSubject] = useState<string | null>(null);

  const tasks = d.tasks.filter((t) => (show === 'open' ? !t.done : t.done) && (!subject || t.subjectId === subject));
  const open = d.tasks.filter((t) => !t.done);
  const late = open.filter((t) => t.due && t.due < today).length;
  const upcoming = d.exams.filter((e) => e.score == null && e.date >= today).sort((a, b) => (a.date < b.date ? -1 : 1));
  const past = d.exams.filter((e) => e.score != null || e.date < today).sort((a, b) => (a.date < b.date ? 1 : -1));

  return (
    <Screen
      overlay={
        <Fab
          label={tab === 'tasks' ? 'Add task' : 'Add exam'}
          onPress={() => (tab === 'tasks' ? router.push({ pathname: '/task/[id]', params: { id: 'new', subjectId: subject ?? '' } }) : router.push({ pathname: '/exam/[id]', params: { id: 'new' } }))}
        />
      }
    >
      <View style={s.top}>
        <View style={{ flex: 1 }}>
          <Text style={type.label}>
            {plural(open.length, 'open task')}
            {late ? ` · ${late} late` : ''}
          </Text>
          <Text style={type.display} accessibilityRole="header">
            {tab === 'tasks' ? 'Tasks' : 'Exams'}
          </Text>
        </View>
        <IconButton name="ribbon-outline" label="Marks and grades" onPress={() => router.push('/grades')} filled />
      </View>
      <Segmented
        options={[
          { value: 'tasks', label: `Tasks (${open.length})` },
          { value: 'exams', label: `Exams (${upcoming.length})` },
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === 'tasks' ? (
        <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips} style={{ marginHorizontal: -space.lg }}>
            <Chip label="To do" selected={show === 'open'} onPress={() => setShow('open')} />
            <Chip label="Done" selected={show === 'done'} onPress={() => setShow('done')} icon="checkmark-done" />
            <View style={s.sep} />
            <Chip label="All subjects" selected={!subject} onPress={() => setSubject(null)} />
            {d.subjects.map((sub) => (
              <Chip key={sub.id} label={sub.code || sub.name} dot={sub.color} selected={subject === sub.id} onPress={() => setSubject(subject === sub.id ? null : sub.id)} />
            ))}
          </ScrollView>

          {tasks.length ? (
            show === 'open' ? (
              groups(tasks, today).map((g) => (
                <View key={g.title}>
                  <SectionTitle right={<Text style={[s.count, g.title === 'Late' && { color: color.bad }]}>{g.items.length}</Text>}>{g.title}</SectionTitle>
                  <Card style={{ paddingVertical: 0 }}>
                    {g.items.map((t) => (
                      <TaskRow key={t.id} task={t} />
                    ))}
                  </Card>
                </View>
              ))
            ) : (
              <Card style={{ paddingVertical: 0, marginTop: space.lg }}>
                {tasks
                  .sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0))
                  .slice(0, 60)
                  .map((t) => (
                    <TaskRow key={t.id} task={t} />
                  ))}
              </Card>
            )
          ) : (
            <Card style={{ marginTop: space.lg }}>
              <Empty
                icon={show === 'open' ? 'checkmark-done-circle-outline' : 'list-outline'}
                title={show === 'open' ? 'All caught up' : 'Nothing finished yet'}
                text={show === 'open' ? 'Add assignments, readings and practice with the + button or type them on the Today screen.' : 'Tick a task off and it moves here.'}
              />
            </Card>
          )}
        </>
      ) : (
        <>
          <SectionTitle>Coming up</SectionTitle>
          {upcoming.length ? (
            <View style={{ gap: space.sm }}>
              {upcoming.map((e) => {
                const sub = d.subjectOf(e.subjectId);
                const p = topicProgress(e);
                const cd = examCountdown(e, today);
                return (
                  <Card key={e.id} accent={sub?.color} onPress={() => router.push({ pathname: '/exam/[id]', params: { id: e.id } })} label={`${e.title}, ${cd}`}>
                    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.md }}>
                      <View style={{ flex: 1, gap: 4 }}>
                        <Text style={type.h3}>{e.title}</Text>
                        <Text style={type.small}>
                          {sub ? `${sub.name} · ` : ''}
                          {fmtDate(e.date)}
                          {e.time ? ` · ${fmtTime(e.time)}` : ''}
                        </Text>
                      </View>
                      <Badge text={cd} tone={cd === 'Today' || cd === 'Tomorrow' ? 'bad' : parseInt(cd, 10) <= 7 ? 'warn' : 'accent'} />
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.md }}>
                      <View style={{ flex: 1 }}>
                        <ProgressBar value={p ?? 0} tint={sub?.color} height={6} />
                      </View>
                      <Text style={type.small}>{p == null ? 'No topics yet' : `${Math.round(p * 100)}% revised`}</Text>
                    </View>
                    <Text style={[type.small, { marginTop: 6 }]}>Ready: {'●'.repeat(e.confidence)}{'○'.repeat(5 - e.confidence)} · {e.weight}% of final mark</Text>
                  </Card>
                );
              })}
            </View>
          ) : (
            <Card>
              <Empty icon="flag-outline" title="No exams coming up" text="Add tests and exams to get reminders, a revision checklist and study time from the AI planner." />
            </Card>
          )}
          {past.length ? (
            <>
              <SectionTitle>Past</SectionTitle>
              <Card style={{ paddingVertical: space.xs }}>
                {past.map((e) => (
                  <View key={e.id} style={s.pastRow}>
                    <Text style={[type.body, { flex: 1 }]} onPress={() => router.push({ pathname: '/exam/[id]', params: { id: e.id } })}>
                      {e.title}
                    </Text>
                    <Text style={type.small}>{fmtDate(e.date)}</Text>
                    {e.score != null ? <Badge text={`${e.score}%`} tone={e.score >= 75 ? 'good' : e.score >= 50 ? 'accent' : 'bad'} /> : <Badge text="Add mark" tone="warn" />}
                  </View>
                ))}
              </Card>
            </>
          ) : null}
        </>
      )}
    </Screen>
  );
}

const s = themed(() =>
  StyleSheet.create({
    top: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm, marginBottom: space.lg },
    chips: { gap: space.sm, paddingHorizontal: space.lg, paddingTop: space.md, alignItems: 'center' },
    sep: { width: 1, height: 22, backgroundColor: color.border, marginHorizontal: 2 },
    count: { fontFamily: font.bodyBold, fontSize: size.small, color: color.subtle },
    pastRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, borderBottomWidth: 1, borderBottomColor: color.line },
  }),
);
