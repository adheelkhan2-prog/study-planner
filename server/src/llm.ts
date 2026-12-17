// Optional language-model layer (Anthropic API). When ANTHROPIC_API_KEY is set, the assistant
// answers in free conversation and insights/plans get a short written coaching note. Without a key
// (or if a call fails) every AI endpoint still works with the built-in engine in shared/ai.
// Only the numbers and titles the student already sees are sent; no email address or name.
import Anthropic from '@anthropic-ai/sdk';

const MODEL = process.env.AI_MODEL || 'claude-opus-5-5';
let client: Anthropic | null | undefined;

export function llmEnabled(): boolean {
  if (process.env.AI_DISABLED === '1') return false;
  return !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
}

function getClient(): Anthropic | null {
  if (client !== undefined) return client;
  client = llmEnabled() ? new Anthropic({ timeout: 45_000, maxRetries: 1 }) : null;
  return client;
}

const SYSTEM = `You are the study coach inside a student study-planner app used by university students in South Africa.
Be warm, specific and brief (at most 120 words unless asked for more). Use plain language and short bullet points when listing.
Base every statement on the student's data provided in the message; never invent marks, dates or tasks.
Recommend evidence-based techniques (active recall, spaced repetition, interleaving, Pomodoro) when relevant.
If the student seems distressed, be kind and suggest campus counselling or someone they trust. Never give medical advice.`;

async function ask(prompt: string, history: { role: 'user' | 'assistant'; content: string }[] = []): Promise<string | null> {
  const c = getClient();
  if (!c) return null;
  try {
    const res = await c.beta.messages.create({
      model: MODEL,
      max_tokens: 2000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'low' },
      system: SYSTEM,
      messages: [...history.slice(-8), { role: 'user', content: prompt }],
    });
    if (res.stop_reason === 'refusal') return null;
    const text = res.content
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')
      .map((b) => b.text)
      .join('\n')
      .trim();
    return text || null;
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) console.error('AI: the API key was rejected; using the built-in engine.');
    else if (e instanceof Anthropic.RateLimitError) console.warn('AI: rate limited; using the built-in engine.');
    else if (e instanceof Anthropic.APIError) console.warn(`AI: API error ${e.status}; using the built-in engine.`);
    else console.warn('AI: request failed; using the built-in engine.');
    return null;
  }
}

export const coachInsights = (summaryJson: string) =>
  ask(`Here are my study analytics as JSON. Write 3 short, specific recommendations for this week, most important first.\n\n${summaryJson}`);

export const coachSchedule = (summaryJson: string) =>
  ask(`Here is the study plan the planner made for me (JSON). In 2-3 sentences, tell me how to get the most out of it and what to watch for.\n\n${summaryJson}`);

export const chat = (message: string, contextJson: string, history: { role: 'user' | 'assistant'; content: string }[]) =>
  ask(`My current study data (JSON, today's date included):\n${contextJson}\n\nMy question: ${message}`, history);
