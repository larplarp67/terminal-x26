import 'server-only';
import { randomUUID } from 'node:crypto';
import { createAgentUIStream } from 'ai';
import { chatErrorMessage } from './chat-errors';
import { createMarketAgent, type MarketAgentUIMessage } from './market-agent';

export type AskResult =
  | { ok: true; text: string; question: MarketAgentUIMessage; answer: MarketAgentUIMessage }
  | { ok: false; error: string };

/**
 * Answer one question with the same agent the dashboard chat uses (VoiceOS calls this), and keep
 * the full chat messages so the dashboard can show the exchange with its tiles and charts
 * without asking the model again.
 */
export async function askAssistant(questionText: string, portfolioCode: string | null): Promise<AskResult> {
  const question: MarketAgentUIMessage = { id: randomUUID(), role: 'user', parts: [{ type: 'text', text: questionText }] };
  let answer: MarketAgentUIMessage | null = null;
  let streamError: string | null = null;

  const stream = await createAgentUIStream({
    agent: createMarketAgent({ portfolioCode }),
    uiMessages: [question],
    generateMessageId: randomUUID,
    // VoiceOS is waiting on the line; give up well before the function limit.
    timeout: { totalMs: 40_000 },
    onError: (error) => {
      console.error('[ask]', error);
      return chatErrorMessage(error);
    },
    onEnd: ({ responseMessage }) => {
      // Same agent and tools as the dashboard chat, so the message has the dashboard's shape.
      answer = responseMessage as MarketAgentUIMessage;
    },
  });
  for await (const chunk of stream) {
    if (chunk.type === 'error') streamError = chunk.errorText;
  }

  const final = answer as MarketAgentUIMessage | null;
  const text = final ? answerText(final) : '';
  if (!final || !text) return { ok: false, error: streamError ?? chatErrorMessage(null) };
  return { ok: true, text, question, answer: final };
}

/** The answer's words, without markdown bold markers (they'd be read out loud). */
function answerText(message: MarketAgentUIMessage): string {
  return message.parts
    .map((part) => (part.type === 'text' ? part.text : ''))
    .join('')
    .replace(/\*\*/g, '')
    .trim();
}
