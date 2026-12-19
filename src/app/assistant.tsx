// Study assistant chat. Answers questions about your own schedule ("what's due this week?", "what
// should I study now?"), adds tasks from plain sentences, and gives study-technique tips. It runs
// on the phone (intent classification + your data); signed in to a server with an AI key, answers
// come from the language model instead, grounded in the same data.
import React, { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, type ScrollViewInstance, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { assistantReply, type AssistantReply } from '../../shared/ai/assistant';
import type { QuickAdd } from '../../shared/ai/nlp';
import { fmtDate, fmtTime } from '../../shared/dates';
import { uuid } from '../../shared/id';
import { api } from '../api';
import { Badge, Button, Chip, confirm, Header, IconButton, Press, Icon, Backdrop } from '../components/ui';
import { haptic } from '../feedback';
import { recordFromQuickAdd } from '../lib';
import { type ChatMessage, useData, useStore } from '../store';
import { color, font, radius, size, space, themed, type } from '../theme';

const STARTERS = ['What should I study now?', "What's due this week?", 'When is my next exam?', 'How am I doing?', 'Add: read chapter 4 for NETW301 tomorrow', 'Give me a study tip'];

export default function Assistant() {
  const d = useData();
  const { state, update, save } = useStore();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<{ msgId: string; item: QuickAdd } | null>(null);
  const [suggestions, setSuggestions] = useState<string[]>(STARTERS);
  const scroll = useRef<ScrollViewInstance>(null);
  const insets = useSafeAreaInsets();
  const chat = state.chat;

  useEffect(() => {
    const t = setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 50);
    return () => clearTimeout(t);
  }, [chat.length, busy]);

  const push = (m: ChatMessage) => update((s) => ({ ...s, chat: [...s.chat, m].slice(-60) }));

  const send = async (raw: string) => {
    const message = raw.trim().slice(0, 500);
    if (!message || busy) return;
    setText('');
    setPending(null);
    push({ id: uuid(), role: 'user', text: message });
    setBusy(true);
    let reply: AssistantReply & { engine: 'llm' | 'local' };
    try {
      reply = state.account
        ? await api.assistant(
            state.account.serverUrl,
            message,
            chat.slice(-8).map((m) => ({ role: m.role, content: m.text })),
          )
        : { ...assistantReply(message, d), engine: 'local' };
    } catch {
      reply = { ...assistantReply(message, d), engine: 'local' };
    }
    const id = uuid();
    push({ id, role: 'assistant', text: reply.text, engine: reply.engine });
    if (reply.action?.type === 'add') setPending({ msgId: id, item: reply.action.item });
    setSuggestions(reply.suggestions?.length ? reply.suggestions : STARTERS);
    setBusy(false);
  };

  const accept = () => {
    if (!pending) return;
    const r = recordFromQuickAdd(pending.item);
    if (r.collection === 'exams') save('exams', r.record);
    else save('tasks', r.record);
    haptic.done();
    push({ id: uuid(), role: 'assistant', text: `Added ${r.collection === 'exams' ? 'exam' : 'task'} “${r.record.title}”.`, engine: 'local' });
    setPending(null);
  };

  return (
    <View style={{ flex: 1, backgroundColor: color.bg, paddingTop: insets.top }}>
      <Backdrop />
      <Header
        title="Study assistant"
        right={chat.length ? <IconButton name="trash-outline" label="Clear chat" onPress={() => confirm('Clear chat?', 'The conversation is deleted from this phone.', 'Clear', () => (update((s) => ({ ...s, chat: [] })), setPending(null)))} /> : undefined}
      />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView ref={scroll} contentContainerStyle={st.list} keyboardShouldPersistTaps="handled">
          {!chat.length ? (
            <View style={st.intro}>
              <View style={st.avatar}>
                <Icon name="sparkles" size={26} color={color.accentText} />
              </View>
              <Text style={[type.h2, { textAlign: 'center' }]}>Ask about your studies</Text>
              <Text style={[type.small, { textAlign: 'center' }]}>
                I know your timetable, tasks, exams and study history. {state.account ? 'Answers come from the AI model on your server.' : 'Everything runs on this phone.'}
              </Text>
            </View>
          ) : null}
          {chat.map((m) => (
            <View key={m.id} style={[st.bubble, m.role === 'user' ? st.mine : st.theirs]}>
              <Text style={[type.body, m.role === 'user' && { color: color.onAccent }]}>{m.text}</Text>
              {pending?.msgId === m.id ? (
                <View style={st.action}>
                  <Badge text={pending.item.kind === 'exam' ? 'Exam' : 'Task'} tone="accent" />
                  <Text style={[type.h3, { marginTop: 4 }]}>{pending.item.title}</Text>
                  <Text style={type.small}>
                    {pending.item.due ? fmtDate(pending.item.due) : 'No due date'}
                    {pending.item.dueTime ? ` · ${fmtTime(pending.item.dueTime)}` : ''}
                    {pending.item.subjectId ? ` · ${d.subjectOf(pending.item.subjectId)?.name ?? ''}` : ''}
                  </Text>
                  <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.sm }}>
                    <Button title="Add it" icon="add" small onPress={accept} />
                    <Button title="No thanks" small variant="ghost" onPress={() => setPending(null)} />
                  </View>
                </View>
              ) : null}
              {m.role === 'assistant' && m.engine === 'llm' ? <Text style={st.engine}>AI model</Text> : null}
            </View>
          ))}
          {busy ? (
            <View style={[st.bubble, st.theirs]}>
              <Text style={type.muted}>Thinking…</Text>
            </View>
          ) : null}
        </ScrollView>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.sugs} keyboardShouldPersistTaps="handled" style={{ flexGrow: 0 }}>
          {suggestions.map((s) => (
            <Chip key={s} label={s} onPress={() => void send(s)} />
          ))}
        </ScrollView>
        <View style={[st.composer, { paddingBottom: Math.max(insets.bottom, space.sm) }]}>
          <TextInput
            value={text}
            onChangeText={setText}
            onSubmitEditing={() => void send(text)}
            placeholder="Ask or tell me something to add…"
            placeholderTextColor={color.subtle}
            style={st.input}
            returnKeyType="send"
            maxLength={500}
            accessibilityLabel="Message"
            testID="chat-input"
          />
          <Press onPress={() => void send(text)} style={[st.send, !text.trim() && { opacity: 0.4 }]} disabled={!text.trim() || busy} accessibilityRole="button" accessibilityLabel="Send">
            <Icon name="arrow-up" size={22} color={color.onAccent} />
          </Press>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const st = themed(() =>
  StyleSheet.create({
    list: { padding: space.lg, gap: space.sm, flexGrow: 1 },
    intro: { alignItems: 'center', gap: space.sm, paddingVertical: space.x4, paddingHorizontal: space.lg },
    avatar: { width: 60, height: 60, borderRadius: 30, backgroundColor: color.accentDim, alignItems: 'center', justifyContent: 'center' },
    bubble: { maxWidth: '86%', borderRadius: radius.lg, paddingHorizontal: space.md, paddingVertical: space.sm + 2 },
    mine: { alignSelf: 'flex-end', backgroundColor: color.accent, borderBottomRightRadius: 4 },
    theirs: { alignSelf: 'flex-start', backgroundColor: color.surface, borderWidth: 1, borderColor: color.line, borderBottomLeftRadius: 4 },
    action: { marginTop: space.sm, padding: space.md, borderRadius: radius.md, backgroundColor: color.surface2 },
    engine: { fontFamily: font.bodyBold, fontSize: size.tiny, color: color.subtle, marginTop: 4, textTransform: 'uppercase' },
    sugs: { gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.sm },
    composer: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, paddingTop: space.sm, borderTopWidth: 1, borderTopColor: color.line, backgroundColor: color.bgRaised },
    input: { flex: 1, minHeight: 46, borderRadius: radius.pill, backgroundColor: color.surface2, paddingHorizontal: space.lg, color: color.text, fontFamily: font.body, fontSize: size.body },
    send: { width: 46, height: 46, borderRadius: 23, backgroundColor: color.accent, alignItems: 'center', justifyContent: 'center' },
  }),
);
