// Admin console (role: admin): usage figures, user list with search, change role, disable or delete
// a user. Every admin action is written to the server's audit log.
import { router } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { fmtMinutes } from '../../shared/dates';
import { api, ApiError, type AdminUser } from '../api';
import { Badge, Banner, Button, Card, confirm, Empty, Header, Icon, notify, Screen, SectionTitle } from '../components/ui';
import { useStore } from '../store';
import { color, font, radius, size, space, themed, type } from '../theme';

const LABELS: Record<string, string> = { users: 'Users', admins: 'Admins', disabled: 'Disabled', activeThisWeek: 'Active this week', newThisWeek: 'New this week', tasks: 'Tasks', tasksDone: 'Tasks done', exams: 'Exams', notes: 'Notes', studyMinutes: 'Study time', planBlocks: 'Plan blocks' };

export default function Admin() {
  const { state } = useStore();
  const acc = state.account;
  const [stats, setStats] = useState<Record<string, number> | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [q, setQ] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!acc) return;
    setBusy(true);
    try {
      const [s, u] = await Promise.all([api.admin.stats(acc.serverUrl), api.admin.users(acc.serverUrl, q.trim())]);
      setStats(s);
      setUsers(u);
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load');
    } finally {
      setBusy(false);
    }
  }, [acc, q]);

  useEffect(() => {
    const t = setTimeout(() => void load(), 250);
    return () => clearTimeout(t);
  }, [load]);

  if (!acc || acc.user.role !== 'admin')
    return (
      <Screen header={<Header title="Admin" />}>
        <Empty icon="lock-closed-outline" title="Admins only" text="Sign in with an admin account to manage users." action={<Button title="Account" onPress={() => router.replace('/account')} />} />
      </Screen>
    );

  const act = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
      await load();
    } catch (e) {
      notify('Not done', e instanceof ApiError ? e.message : 'Something went wrong');
    }
  };

  return (
    <Screen header={<Header title="Admin" />}>
      {error ? <Banner tone="bad" icon="alert-circle" text={error} /> : null}
      {stats ? (
        <View style={st.grid}>
          {Object.entries(stats).map(([k, v]) => (
            <View key={k} style={st.stat}>
              <Text style={st.num}>{k === 'studyMinutes' ? fmtMinutes(v) : v}</Text>
              <Text style={type.small}>{LABELS[k] ?? k}</Text>
            </View>
          ))}
        </View>
      ) : null}

      <SectionTitle right={busy ? <Text style={type.small}>Loading…</Text> : undefined}>Users</SectionTitle>
      <View style={st.search}>
        <Icon name="search" size={18} color={color.subtle} />
        <TextInput value={q} onChangeText={setQ} placeholder="Search name or email" placeholderTextColor={color.subtle} style={st.input} autoCapitalize="none" accessibilityLabel="Search users" />
      </View>
      <View style={{ gap: space.sm, marginTop: space.md }}>
        {users.map((u) => {
          const me = u.id === acc.user.id;
          return (
            <Card key={u.id}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
                <View style={{ flex: 1 }}>
                  <Text style={type.h3} numberOfLines={1}>
                    {u.name}
                    {me ? ' (you)' : ''}
                  </Text>
                  <Text style={type.small} numberOfLines={1}>
                    {u.email}
                  </Text>
                </View>
                {u.disabled ? <Badge text="Disabled" tone="bad" /> : null}
                <Badge text={u.role} tone={u.role === 'admin' ? 'warn' : 'accent'} />
              </View>
              <Text style={[type.small, { marginTop: space.sm }]}>
                {u.tasks} tasks · {fmtMinutes(u.studyMinutes)} studied · joined {new Date(u.createdAt).toLocaleDateString('en-ZA')}
                {u.lastLoginAt ? ` · last in ${new Date(u.lastLoginAt).toLocaleDateString('en-ZA')}` : ''}
              </Text>
              {!me ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.md }}>
                  <Button title={u.role === 'admin' ? 'Make student' : 'Make admin'} small variant="secondary" onPress={() => void act(() => api.admin.update(acc.serverUrl, u.id, { role: u.role === 'admin' ? 'student' : 'admin' }))} />
                  <Button title={u.disabled ? 'Enable' : 'Disable'} small variant="secondary" onPress={() => void act(() => api.admin.update(acc.serverUrl, u.id, { disabled: !u.disabled }))} />
                  <Button title="Delete" small variant="danger" onPress={() => confirm(`Delete ${u.name}?`, 'Their account and all their study data are deleted for good.', 'Delete', () => void act(() => api.admin.remove(acc.serverUrl, u.id)))} />
                </View>
              ) : null}
            </Card>
          );
        })}
        {!users.length && !busy ? <Text style={type.muted}>No users match.</Text> : null}
      </View>
    </Screen>
  );
}

const st = themed(() =>
  StyleSheet.create({
    grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
    stat: { width: '48%', flexGrow: 1, backgroundColor: color.surface, borderRadius: radius.md, padding: space.md, borderWidth: 1, borderColor: color.line },
    num: { fontFamily: font.display, fontSize: size.h2, color: color.text },
    search: { flexDirection: 'row', alignItems: 'center', gap: space.sm, backgroundColor: color.surface2, borderRadius: radius.md, paddingHorizontal: space.md, minHeight: 46 },
    input: { flex: 1, color: color.text, fontFamily: font.body, fontSize: size.body, minHeight: 44 },
  }),
);
