// Progress: productivity score, streak, study time against the weekly goal, a 4-week activity map,
// per-subject balance and risk, exam forecasts from the grade model, and AI insights. When signed in
// to a server with an AI key, an AI coach can add a written review.
import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { computeInsights } from '../../../shared/ai/insights';
import { DAY_SHORT, fmtDate, fmtMinutes, keyOf, weekdayOf } from '../../../shared/dates';
import { ActivityGrid, Bars, Ring } from '../../components/charts';
import { api, ApiError } from '../../api';
import { Badge, Button, Card, Dot, Empty, Icon, IconButton, type IconName, ProgressBar, Screen, SectionTitle } from '../../components/ui';
import { plural } from '../../lib';
import { useData, useStore } from '../../store';
import { color, font, radius, size, space, themed, type } from '../../theme';

const TONE: Record<string, { icon: IconName; c: () => string }> = {
  positive: { icon: 'trending-up', c: () => color.good },
  warning: { icon: 'alert-circle', c: () => color.warn },
  tip: { icon: 'bulb', c: () => color.accentText },
};

export default function Progress() {
  const d = useData();
  const { state } = useStore();
  const ins = useMemo(() => computeInsights(d), [d]);
  const [coach, setCoach] = useState<{ text: string | null; busy: boolean; error: string | null }>({ text: null, busy: false, error: null });
  const last7 = ins.daily.slice(-7);
  const hasData = d.sessions.length > 0 || d.tasks.length > 0;

  const askCoach = async () => {
    if (!state.account) return;
    setCoach({ text: null, busy: true, error: null });
    try {
      const r = await api.insights(state.account.serverUrl);
      setCoach({ text: r.coach ?? 'The server has no AI key set, so it used the built-in analysis shown on this screen.', busy: false, error: null });
    } catch (e) {
      setCoach({ text: null, busy: false, error: e instanceof ApiError ? e.message : 'Could not reach the AI coach' });
    }
  };

  if (!hasData)
    return (
      <Screen>
        <Text style={[type.display, { marginBottom: space.lg }]}>Progress</Text>
        <Card>
          <Empty
            icon="stats-chart-outline"
            title="Your progress shows up here"
            text="Study with the focus timer or log sessions, and tick off tasks. After a few days the AI spots patterns and predicts exam marks."
            action={<Button title="Start a focus session" icon="timer-outline" onPress={() => router.push('/focus')} />}
          />
        </Card>
      </Screen>
    );

  return (
    <Screen>
      <View style={s.top}>
        <View style={{ flex: 1 }}>
          <Text style={type.label}>Last 4 weeks</Text>
          <Text style={type.display} accessibilityRole="header">
            Progress
          </Text>
        </View>
        <IconButton name="add-circle-outline" label="Log a study session" onPress={() => router.push('/log')} filled />
        <IconButton name="ribbon-outline" label="Marks and grades" onPress={() => router.push('/grades')} filled />
      </View>

      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.lg }}>
          <Ring value={ins.score / 100} label={String(ins.score)} sub="score" tint={ins.score >= 70 ? color.good : ins.score >= 45 ? color.accent : color.warn} />
          <View style={{ flex: 1, gap: space.sm }}>
            <Stat icon="flame" tint={color.warn} value={plural(ins.streak, 'day')} label="study streak" />
            <Stat icon="time" tint={color.accentText} value={fmtMinutes(ins.minutesThisWeek)} label={`this week${ins.trendPct != null ? ` (${ins.trendPct >= 0 ? '+' : ''}${ins.trendPct}%)` : ''}`} />
            <Stat icon="checkmark-done" tint={color.good} value={ins.completionRate != null ? `${Math.round(ins.completionRate * 100)}%` : '–'} label="tasks done on time" />
          </View>
        </View>
        <Text style={[type.small, { marginTop: space.md }]}>{ins.summary}</Text>
      </Card>

      <SectionTitle right={<Text style={s.meta}>Goal {fmtMinutes(ins.goalMinutes)}</Text>}>This week</SectionTitle>
      <Card>
        <ProgressBar value={ins.goalMinutes ? ins.minutesThisWeek / ins.goalMinutes : 0} />
        <Text style={[type.small, { marginTop: space.sm, marginBottom: space.lg }]}>
          {fmtMinutes(ins.minutesThisWeek)} of {fmtMinutes(ins.goalMinutes)} · last week {fmtMinutes(ins.minutesLastWeek)}
        </Text>
        <Bars data={last7.map((x) => ({ label: DAY_SHORT[weekdayOf(x.date)].slice(0, 2), value: Math.round((x.minutes / 60) * 10) / 10 }))} goal={ins.goalMinutes / 60 / 7} unit="h" />
      </Card>

      <SectionTitle>AI insights</SectionTitle>
      <View style={{ gap: space.sm }}>
        {ins.insights.map((i) => {
          const t = TONE[i.tone] ?? TONE.tip;
          return (
            <Card key={i.id}>
              <View style={{ flexDirection: 'row', gap: space.md }}>
                <Icon name={t.icon} size={20} color={t.c()} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={type.h3}>{i.title}</Text>
                  <Text style={type.small}>{i.detail}</Text>
                </View>
              </View>
            </Card>
          );
        })}
        {state.account ? (
          <Card>
            <Text style={type.h3}>AI coach</Text>
            {coach.text ? <Text style={[type.body, { marginTop: space.sm }]}>{coach.text}</Text> : <Text style={[type.small, { marginTop: 4 }]}>A written review of your last 4 weeks from the server’s AI model.</Text>}
            {coach.error ? <Text style={[type.small, { color: color.bad, marginTop: 4 }]}>{coach.error}</Text> : null}
            <Button title={coach.text ? 'Ask again' : 'Get my review'} icon="sparkles" small variant="secondary" loading={coach.busy} onPress={askCoach} style={{ alignSelf: 'flex-start', marginTop: space.md }} />
          </Card>
        ) : null}
      </View>

      {ins.forecasts.length ? (
        <>
          <SectionTitle>Exam forecasts</SectionTitle>
          <View style={{ gap: space.sm }}>
            {ins.forecasts.map((f) => (
              <Card key={f.examId} onPress={() => router.push({ pathname: '/exam/[id]', params: { id: f.examId } })} label={`${f.title}: predicted ${f.predicted}%`}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={type.h3}>{f.title}</Text>
                    <Text style={type.small}>
                      {fmtDate(f.date)} · {plural(f.daysLeft, 'day')} · {fmtMinutes(f.prepMinutes)} prepared
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={[s.big, { color: f.predicted >= 75 ? color.good : f.predicted >= 50 ? color.text : color.bad }]}>{f.predicted}%</Text>
                    <Text style={s.meta}>
                      {f.low}–{f.high}%
                    </Text>
                  </View>
                </View>
                <Text style={[type.small, { marginTop: space.sm }]}>{f.basis}</Text>
              </Card>
            ))}
          </View>
        </>
      ) : null}

      {ins.subjects.length ? (
        <>
          <SectionTitle>Subjects</SectionTitle>
          <Card style={{ paddingVertical: space.xs }}>
            {ins.subjects.map((x) => (
              <View key={x.subjectId} style={s.subjRow}>
                <Dot c={x.color} />
                <View style={{ flex: 1, gap: 4 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Text style={type.body} numberOfLines={1}>
                      {x.name}
                    </Text>
                    <Text style={s.meta}>
                      {fmtMinutes(x.minutes7)} / {fmtMinutes(x.targetMinutes7)}
                    </Text>
                  </View>
                  <ProgressBar value={x.targetMinutes7 ? x.minutes7 / x.targetMinutes7 : 0} tint={x.color} height={6} />
                  <Text style={type.small}>
                    {x.average != null ? `Average ${Math.round(x.average)}%` : 'No marks yet'}
                    {x.trend != null ? ` · ${x.trend >= 0 ? '▲' : '▼'} ${Math.abs(Math.round(x.trend))} pts` : ''}
                  </Text>
                </View>
                <Badge text={`${x.risk} risk`} tone={x.risk === 'high' ? 'bad' : x.risk === 'medium' ? 'warn' : 'good'} />
              </View>
            ))}
          </Card>
        </>
      ) : null}

      <SectionTitle>Activity</SectionTitle>
      <Card>
        <ActivityGrid days={ins.daily} />
        <View style={s.facts}>
          {ins.bestTime ? <Fact label="Best time" value={ins.bestTime} /> : null}
          {ins.bestDay ? <Fact label="Best day" value={ins.bestDay} /> : null}
          {ins.averageFocus != null ? <Fact label="Avg focus" value={`${ins.averageFocus.toFixed(1)} / 5`} /> : null}
        </View>
      </Card>

      {ins.model ? (
        <>
          <SectionTitle>Grade model</SectionTitle>
          <Card>
            <Text style={type.body}>
              Each extra hour of study a week goes with about <Text style={{ fontFamily: font.bodyBold }}>{ins.model.slopePerHour >= 0 ? '+' : ''}{ins.model.slopePerHour.toFixed(1)} percentage points</Text> on your marks.
            </Text>
            <Text style={[type.small, { marginTop: space.sm }]}>
              Linear regression over {plural(ins.model.n, 'mark')} (R² {ins.model.r2.toFixed(2)}). {ins.model.n < 6 ? 'More marks will make it more reliable.' : ''}
            </Text>
          </Card>
        </>
      ) : null}

      <SectionTitle right={<Text style={s.link} onPress={() => router.push('/log')}>Log one</Text>}>Recent sessions</SectionTitle>
      <Card style={{ paddingVertical: space.xs }}>
        {[...d.sessions]
          .sort((a, b) => (a.date + a.start < b.date + b.start ? 1 : -1))
          .slice(0, 8)
          .map((x) => {
            const sub = d.subjectOf(x.subjectId);
            return (
              <View key={x.id} style={s.subjRow}>
                <Dot c={sub?.color ?? color.subtle} />
                <Text style={[type.body, { flex: 1 }]} numberOfLines={1}>
                  {sub?.name ?? 'General study'}
                </Text>
                <Text style={s.meta}>{fmtDate(x.date)}</Text>
                <Text style={[s.meta, { width: 54, textAlign: 'right', color: color.text }]}>{fmtMinutes(x.minutes)}</Text>
              </View>
            );
          })}
        {!d.sessions.length ? <Text style={[type.muted, { paddingVertical: space.md }]}>No sessions yet.</Text> : null}
      </Card>
      <Text style={[type.small, { textAlign: 'center', marginTop: space.lg }]}>Updated {fmtDate(keyOf(new Date()))}</Text>
    </Screen>
  );
}

function Stat({ icon, tint, value, label }: { icon: IconName; tint: string; value: string; label: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
      <Icon name={icon} size={18} color={tint} />
      <Text style={type.small}>
        <Text style={{ fontFamily: font.bodyBold, color: color.text }}>{value}</Text> {label}
      </Text>
    </View>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View style={s.fact}>
      <Text style={type.label}>{label}</Text>
      <Text style={[type.h3, { textTransform: 'capitalize' }]}>{value}</Text>
    </View>
  );
}

const s = themed(() =>
  StyleSheet.create({
    top: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm, marginBottom: space.lg },
    meta: { fontFamily: font.bodySemi, fontSize: size.small, color: color.subtle },
    link: { fontFamily: font.bodyBold, fontSize: size.small, color: color.accentText },
    big: { fontFamily: font.display, fontSize: size.title },
    subjRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, borderBottomWidth: 1, borderBottomColor: color.line },
    facts: { flexDirection: 'row', gap: space.sm, marginTop: space.lg },
    fact: { flex: 1, backgroundColor: color.surface2, borderRadius: radius.md, padding: space.md, gap: 4 },
  }),
);
