'use client';

import { useRef, useState, type FormEvent } from 'react';
import type { MarketAgentUIMessage } from '@/lib/agent/market-agent';
import { displayChatError } from '@/lib/agent/chat-errors';
import { AnswerText } from './panels';
import { Icons, stagger } from './ui';
import { stopSpeaking, useRecognitionSupported, useSpeakAnswers, useSpeechRecognition } from './use-speech';

const SUGGESTIONS = [
  'How is the market today?',
  'Pull up my portfolio',
  'What is an ETF?',
  'How has Apple done this year?',
  'What’s trending right now?',
  'Show me the S&P 500 over 5 years',
  'What were today’s biggest losers?',
];

const TOOL_LABELS: Record<string, string> = {
  getMarketOverview: 'Checking the market',
  getQuote: 'Looking up prices',
  searchSymbol: 'Finding the ticker',
  getPriceHistory: 'Pulling price history',
  getMarketMovers: 'Finding today’s movers',
  getNews: 'Reading headlines',
  getTrending: 'Seeing what’s trending',
  getPortfolio: 'Opening your portfolio',
  updatePortfolio: 'Updating your portfolio',
};

export function messageText(message: MarketAgentUIMessage | null): string {
  if (!message) return '';
  let text = '';
  for (const part of message.parts) if (part.type === 'text') text += part.text;
  return text.trim();
}

function toolSteps(message: MarketAgentUIMessage | null) {
  if (!message) return [];
  const steps: { id: string; label: string; state: 'running' | 'done' | 'failed' }[] = [];
  for (const part of message.parts) {
    if (!part.type.startsWith('tool-') || !('toolCallId' in part)) continue;
    const name = part.type.slice(5);
    steps.push({
      id: part.toolCallId,
      label: TOOL_LABELS[name] ?? 'Gathering data',
      state: part.state === 'output-available' ? 'done' : part.state === 'output-error' ? 'failed' : 'running',
    });
  }
  return steps;
}

export function AssistantPanel({
  question,
  answer,
  isLatest,
  busy,
  error,
  onAsk,
  onStop,
  onRetry,
}: {
  question: string | null;
  answer: MarketAgentUIMessage | null;
  isLatest: boolean;
  busy: boolean;
  error: Error | undefined;
  onAsk: (text: string) => void;
  onStop: () => void;
  onRetry: () => void;
}) {
  const [draft, setDraft] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const supported = useRecognitionSupported();
  const [speakOn, setSpeakOn] = useSpeakAnswers();
  const mic = useSpeechRecognition(onAsk);

  const text = messageText(answer);
  const steps = toolSteps(answer);
  const thinking = isLatest && busy;
  const showError = isLatest && !busy && !!error;
  const errorInfo = error ? displayChatError(error) : { message: '', canRetry: false };

  const onOrb = () => {
    if (mic.listening) return mic.stop();
    if (busy) return onStop();
    if (!supported) return inputRef.current?.focus();
    stopSpeaking();
    mic.start();
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const value = draft.trim();
    if (!value || busy) return;
    setDraft('');
    onAsk(value);
  };

  const status = mic.listening
    ? 'Listening… ask your question'
    : thinking
      ? text
        ? 'Answering…'
        : 'Looking that up…'
      : mic.error
        ? mic.error
        : supported
          ? 'Tap the orb and ask anything about the market'
          : 'Voice works in Chrome, Edge and Safari. Type your question below.';

  return (
    <section id="ask" className="panel relative scroll-mt-6 overflow-hidden p-5 sm:p-6">
      <div
        aria-hidden
        className="pointer-events-none absolute -top-24 left-1/2 h-64 w-[130%] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(157,136,255,0.22),transparent)]"
      />

      <div className="relative flex items-center justify-between gap-3">
        <span className="eyebrow">Ask out loud</span>
        <button
          type="button"
          onClick={() => setSpeakOn(!speakOn)}
          aria-pressed={speakOn}
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] transition-colors ${
            speakOn ? 'border-accent/40 text-accent' : 'border-border text-muted hover:text-foreground'
          }`}
        >
          {speakOn ? Icons.speaker : Icons.speakerOff}
          {speakOn ? 'Reads answers aloud' : 'Silent'}
        </button>
      </div>

      <div className="relative mt-6 flex flex-col items-center text-center">
        <div className={`relative size-28 ${mic.listening || thinking ? '' : 'orb-breathe'}`}>
          {thinking ? <div aria-hidden className="thinking-ring absolute -inset-2 rounded-full" /> : null}
          <button
            type="button"
            onClick={onOrb}
            aria-label={mic.listening ? 'Stop listening' : busy ? 'Stop answering' : 'Ask with your voice'}
            className={`relative grid size-full place-items-center rounded-full text-accent-foreground transition-transform active:scale-95 ${
              mic.listening ? 'orb-listening listening-ring' : 'orb'
            }`}
          >
            {mic.listening || busy ? Icons.stop : Icons.micLarge}
          </button>
        </div>
        <p className={`mt-5 min-h-5 text-sm ${mic.error ? 'text-down' : 'text-muted'}`} aria-live="polite">
          {status}
        </p>
        {mic.listening && mic.interim ? (
          <p className="mt-2 text-base font-light text-foreground">“{mic.interim}”</p>
        ) : null}
      </div>

      {question ? (
        <div key={question} className="rise-in relative mt-6 border-t border-border pt-5">
          <p className="mb-3 text-sm text-muted">
            <span className="text-dim">You asked </span>“{question}”
          </p>
          {steps.length > 0 ? (
            <ul className="mb-4 flex flex-wrap gap-1.5" aria-label="What the assistant looked up">
              {steps.map((s) => (
                <li
                  key={s.id}
                  className={`rise-in inline-flex items-center gap-1.5 rounded-full bg-panel-soft px-2.5 py-1 text-[11px] ${
                    s.state === 'failed' ? 'text-down' : 'text-muted'
                  }`}
                >
                  <span
                    className={`size-1.5 rounded-full ${
                      s.state === 'done' ? 'bg-up' : s.state === 'failed' ? 'bg-down' : 'animate-pulse bg-accent'
                    }`}
                  />
                  {s.label}
                </li>
              ))}
            </ul>
          ) : null}
          {text ? (
            <div aria-live={isLatest ? 'polite' : undefined} className="panel-in max-h-[42vh] overflow-y-auto pr-1 scroll-thin">
              <AnswerText text={text} />
            </div>
          ) : thinking ? (
            <div className="space-y-2" aria-hidden>
              <div className="h-3 w-11/12 animate-pulse rounded-full bg-panel-soft" />
              <div className="h-3 w-3/4 animate-pulse rounded-full bg-panel-soft" />
            </div>
          ) : null}
          {showError ? (
            <div className="mt-3 flex items-center justify-between gap-3 rounded-2xl bg-down-soft px-4 py-3 text-sm leading-relaxed text-down">
              <span>{errorInfo.message}</span>
              {errorInfo.canRetry ? (
                <button type="button" onClick={onRetry} className="shrink-0 rounded-full border border-down/40 px-3 py-1 text-xs">
                  Try again
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : (
        <div className="relative mt-6">
          <div className="eyebrow mb-3 text-center">Try asking</div>
          <div className="flex flex-wrap justify-center gap-2">
            {SUGGESTIONS.map((s, i) => (
              <button
                key={s}
                type="button"
                onClick={() => onAsk(s)}
                style={stagger(i + 2)}
                className="rise-in rounded-full border border-border px-3 py-1.5 text-xs text-muted transition-colors hover:border-accent/50 hover:text-foreground"
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      )}

      <form onSubmit={onSubmit} className="relative mt-6 flex items-center gap-2 rounded-full border border-border bg-shell p-1.5 pl-4 focus-within:border-accent/50">
        <label htmlFor="ask-input" className="sr-only">
          Type a question
        </label>
        <input
          ref={inputRef}
          id="ask-input"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Or type a question…"
          autoComplete="off"
          maxLength={300}
          className="min-w-0 flex-1 bg-transparent text-sm text-foreground placeholder:text-dim focus:outline-none"
        />
        <button
          type="submit"
          disabled={!draft.trim() || busy}
          aria-label="Send question"
          className="grid size-9 shrink-0 place-items-center rounded-full bg-accent text-accent-foreground transition-opacity disabled:opacity-30"
        >
          {Icons.send}
        </button>
      </form>

      <p className="relative mt-4 text-center text-[11px] leading-relaxed text-dim">
        For learning only — not financial advice. Prices may be delayed.
      </p>
    </section>
  );
}
