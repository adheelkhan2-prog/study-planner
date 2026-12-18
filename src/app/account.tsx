// Optional account on a Study Planner server: sign in or register (with POPIA consent), choose
// whether this phone's data or the account's data wins, sync, change password, sign out, delete.
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Platform, Text, View } from 'react-native';
import { EMAIL, passwordProblem } from '../../shared/validate';
import { api, ApiError, normaliseUrl } from '../api';
import { Badge, Banner, Button, Card, confirm, Field, Header, notify, Screen, SectionTitle, Segmented, ToggleRow } from '../components/ui';
import { haptic } from '../feedback';
import { plural } from '../lib';
import { useStore } from '../store';
import { color, space, type } from '../theme';

const DEFAULT_URL = process.env.EXPO_PUBLIC_API_URL || (Platform.OS === 'android' ? 'http://10.0.2.2:4000' : 'http://localhost:4000');

export default function Account() {
  const { state } = useStore();
  return <Screen header={<Header title="Account" />}>{state.account ? <SignedIn /> : <SignInForm />}</Screen>;
}

  function SignedIn() {
    const { state, signOut, syncNow, sync } = useStore();
    const acc = state.account;
    const [current, setCurrent] = useState('');
    const [next, setNext] = useState('');
    const [pwBusy, setPwBusy] = useState(false);
    const [pwMsg, setPwMsg] = useState<{ ok: boolean; text: string } | null>(null);
    const [delPw, setDelPw] = useState('');
    if (!acc) return null;
    const last = state.lastSync ? new Date(state.lastSync).toLocaleString('en-ZA', { hour12: false }) : 'never';

    const change = async () => {
      const prob = passwordProblem(next);
      if (prob) return setPwMsg({ ok: false, text: prob });
      setPwBusy(true);
      try {
        await api.changePassword(acc.serverUrl, current, next);
        setPwMsg({ ok: true, text: 'Password changed.' });
        setCurrent('');
        setNext('');
      } catch (e) {
        setPwMsg({ ok: false, text: e instanceof ApiError ? e.message : 'Could not change password' });
      } finally {
        setPwBusy(false);
      }
    };

    const del = () =>
      confirm('Delete your account?', 'Your account and everything stored on the server are deleted for good. Data on this phone stays until you delete it in Settings.', 'Delete account', async () => {
        try {
          await api.deleteAccount(acc.serverUrl, delPw);
          await signOut(true);
          notify('Account deleted', 'Your data was removed from the server.');
        } catch (e) {
          notify('Could not delete account', e instanceof ApiError ? e.message : 'Try again later');
        }
      });

    return (
      <>
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <Text style={[type.h3, { flex: 1 }]}>{acc.user.name}</Text>
            <Badge text={acc.user.role === 'admin' ? 'Admin' : 'Student'} tone={acc.user.role === 'admin' ? 'warn' : 'accent'} />
          </View>
          <Text style={type.small}>{acc.user.email}</Text>
          <Text style={[type.small, { marginTop: space.sm }]}>Server: {acc.serverUrl}</Text>
          <Text style={type.small}>
            Last sync: {last}
            {state.outbox.length ? ` · ${plural(state.outbox.length, 'change')} waiting` : ''}
          </Text>
          {sync.error ? <Text style={[type.small, { color: color.bad, marginTop: 4 }]}>{sync.error}</Text> : null}
          <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.md }}>
            <Button title="Sync now" icon="sync" small loading={sync.busy} onPress={() => void syncNow()} style={{ flex: 1 }} />
            {acc.user.role === 'admin' ? <Button title="Admin" icon="shield-checkmark-outline" small variant="secondary" onPress={() => router.push('/admin')} style={{ flex: 1 }} /> : null}
          </View>
        </Card>

        <SectionTitle>Change password</SectionTitle>
        <Field label="Current password" value={current} onChangeText={setCurrent} secureTextEntry autoComplete="current-password" />
        <Field label="New password" value={next} onChangeText={setNext} secureTextEntry autoComplete="new-password" hint="8+ characters with letters and a number" />
        {pwMsg ? <Text style={[type.small, { color: pwMsg.ok ? color.good : color.bad, marginBottom: space.sm }]}>{pwMsg.text}</Text> : null}
        <Button title="Change password" variant="secondary" loading={pwBusy} disabled={!current || !next} onPress={change} />

        <SectionTitle>Sign out</SectionTitle>
        <Button title="Sign out, keep data on this phone" variant="secondary" icon="log-out-outline" onPress={() => void signOut(true)} />
        <Button
          title="Sign out and remove data from this phone"
          variant="ghost"
          style={{ marginTop: space.sm }}
          onPress={() => confirm('Sign out and clear?', 'Your data stays in your account on the server.', 'Sign out', () => void signOut(false))}
        />

        <SectionTitle>Delete account</SectionTitle>
        <Field label="Password to confirm" value={delPw} onChangeText={setDelPw} secureTextEntry />
        <Button title="Delete my account" variant="danger" icon="trash-outline" disabled={!delPw} onPress={del} />
      </>
    );
  }

  function SignInForm() {
    const { state, signIn } = useStore();
    const [mode, setMode] = useState<'login' | 'register'>('login');
    const [url, setUrl] = useState(DEFAULT_URL);
    const [name, setName] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [consent, setConsent] = useState(false);
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [busy, setBusy] = useState(false);
    const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
    const [choose, setChoose] = useState<{ token: string; user: { id: string; email: string; name: string; role: 'student' | 'admin'; createdAt: number }; base: string } | null>(null);
    const hasLocal = state.data.subjects.length + state.data.tasks.length + state.data.notes.length + state.data.sessions.length > 0 && !state.example;

    const test = async () => {
      setStatus(null);
      try {
        const h = await api.health(url);
        setStatus({ ok: true, text: `Connected. AI: ${h.ai === 'llm' ? 'language model' : 'built-in engine'}.` });
      } catch (e) {
        setStatus({ ok: false, text: e instanceof ApiError ? e.message : 'Not reachable' });
      }
    };

    const submit = async () => {
      const errs: Record<string, string> = {};
      if (mode === 'register' && !name.trim()) errs.name = 'Required';
      if (!EMAIL.test(email.trim())) errs.email = 'Enter a valid email address';
      if (mode === 'register') {
        const p = passwordProblem(password);
        if (p) errs.password = p;
        if (!consent) errs.consent = 'Please agree so we can store your data';
      } else if (!password) errs.password = 'Required';
      setErrors(errs);
      if (Object.keys(errs).length) return void haptic.warn();
      setBusy(true);
      setStatus(null);
      try {
        const base = normaliseUrl(url);
        const r = mode === 'login' ? await api.login(base, { email: email.trim(), password }) : await api.register(base, { name: name.trim(), email: email.trim(), password, consent });
        // Use the token for the next calls (saved securely in signIn).
        if (hasLocal) setChoose({ token: r.token, user: r.user, base });
        else await finish(base, r.token, r.user, 'download');
      } catch (e) {
        if (e instanceof ApiError) {
          if (e.fields) setErrors(e.fields);
          setStatus({ ok: false, text: e.message });
        } else setStatus({ ok: false, text: 'Something went wrong' });
        haptic.warn();
      } finally {
        setBusy(false);
      }
    };

    const finish = async (base: string, token: string, user: NonNullable<typeof choose>['user'], m: 'upload' | 'download') => {
      setBusy(true);
      try {
        await signIn(base, token, user, m);
        haptic.done();
        if (router.canGoBack()) router.back();
        else router.replace('/');
      } catch (e) {
        setStatus({ ok: false, text: e instanceof ApiError ? e.message : 'Sync failed' });
      } finally {
        setBusy(false);
      }
    };

    if (choose)
      return (
        <Card>
          <Text style={type.h3}>You have data on this phone</Text>
          <Text style={[type.small, { marginTop: 4 }]}>Add it to your account, or replace it with what’s already in your account?</Text>
          <Button title="Add this phone's data to my account" icon="cloud-upload-outline" loading={busy} onPress={() => void finish(choose.base, choose.token, choose.user, 'upload')} style={{ marginTop: space.lg }} />
          <Button title="Use my account's data" icon="cloud-download-outline" variant="secondary" disabled={busy} onPress={() => void finish(choose.base, choose.token, choose.user, 'download')} style={{ marginTop: space.sm }} />
          {status ? <Text style={[type.small, { color: color.bad, marginTop: space.sm }]}>{status.text}</Text> : null}
        </Card>
      );

    return (
      <>
        <Banner icon="information-circle" text="An account is optional: the app works fully offline. Sign in to back up, sync between devices and use the server's AI model." />
        <View style={{ height: space.lg }} />
        <Segmented
          options={[
            { value: 'login', label: 'Sign in' },
            { value: 'register', label: 'Create account' },
          ]}
          value={mode}
          onChange={(m) => (setMode(m), setErrors({}), setStatus(null))}
        />
        <View style={{ height: space.lg }} />
        <Field label="Server address" value={url} onChangeText={setUrl} autoCapitalize="none" autoCorrect={false} keyboardType="url" hint="Where the Study Planner API runs, e.g. http://192.168.1.20:4000" onBlur={() => setUrl(normaliseUrl(url))} />
        <Button title="Test connection" small variant="ghost" onPress={test} style={{ alignSelf: 'flex-start', marginTop: -space.sm, marginBottom: space.md }} />
        {mode === 'register' ? <Field label="Name" value={name} onChangeText={setName} error={errors.name} autoComplete="name" maxLength={60} /> : null}
        <Field label="Email" value={email} onChangeText={setEmail} error={errors.email} autoCapitalize="none" autoComplete="email" keyboardType="email-address" maxLength={120} testID="email" />
        <Field label="Password" value={password} onChangeText={setPassword} error={errors.password} secureTextEntry autoComplete={mode === 'login' ? 'current-password' : 'new-password'} hint={mode === 'register' ? '8+ characters with letters and a number' : undefined} testID="password" />
        {mode === 'register' ? (
          <>
            <ToggleRow label="I agree to the privacy notice" detail="Your study data is stored on this server to sync it. You can export or delete it at any time." value={consent} onChange={setConsent} />
            <Button title="Read the privacy notice" variant="ghost" small onPress={() => router.push('/privacy')} style={{ alignSelf: 'flex-start' }} />
            {errors.consent ? <Text style={[type.small, { color: color.bad }]}>{errors.consent}</Text> : null}
          </>
        ) : null}
        {status ? <Text style={[type.small, { color: status.ok ? color.good : color.bad, marginTop: space.sm }]}>{status.text}</Text> : null}
        <Button title={mode === 'login' ? 'Sign in' : 'Create account'} icon="log-in-outline" loading={busy} onPress={submit} style={{ marginTop: space.lg }} testID="submit" />
      </>
    );
  }
