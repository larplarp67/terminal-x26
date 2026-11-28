'use client';

import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport } from 'ai';
import { useEffect, useEffectEvent, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { MarketAgentUIMessage } from '@/lib/agent/market-agent';
import type {
  HistoryRange,
  MarketOverview,
  MoverKind,
  Movers,
  News,
  PriceHistory,
  Quotes,
  Trending,
} from '@/lib/market/types';
import type { DashboardCommand, LinkMessage, VoiceExchange } from '@/lib/portfolio/types';
import { longDate, marketStateLabel, marketTime, rangeLabel } from '@/lib/format';
import { AssistantPanel, messageText } from './assistant-panel';
import { AnswerText, IndexTiles, MoversBars, NewsList, QuoteList, RecentQuestions, TrendingList } from './panels';
import { MiniPortfolio, openPopOut, PopOutPortal, useInstallApp, usePopOutSupported } from './pop-out';
import { PortfolioPanel } from './portfolio-panel';
import { ResearchMini, ResearchPanel } from './research-panel';
import type { Research } from '@/lib/research/types';
import { APP_BUILD } from '@/lib/build';

const RELOADED_FOR = 'project-t3m:reloaded-for-build';
import { TrendChart } from './trend-chart';
import { BigNumber, ChangePill, Panel, Segmented } from './ui';
import { readPortfolioCode, usePortfolioCode } from './use-portfolio-code';
import { isSpeakAnswersOn, speak, stopSpeaking } from './use-speech';

type Stamped<T> = { data: T; order: number };
type Focus = { kind: 'quotes'; data: Quotes } | { kind: 'news'; data: News } | { kind: 'trending'; data: Trending };
type SectionId = 'overview' | 'portfolio' | 'trend' | 'movers' | 'focus' | 'research';

/**
 * Walk the conversation and keep the newest result of each tool. `order` counts tool
 * results, so a manual choice (range toggle, movers tab, VoiceOS command) made after
 * result N wins until the assistant produces a newer one.
 */
function collectOutputs(messages: MarketAgentUIMessage[]) {
  let count = 0;
  let overview: Stamped<MarketOverview> | null = null;
  let history: Stamped<PriceHistory> | null = null;
  let movers: Stamped<Movers> | null = null;
  let focus: Stamped<Focus> | null = null;
  let portfolio: number | null = null;
  let last: SectionId | null = null;
  for (const message of messages) {
    if (message.role !== 'assistant') continue;
    for (const part of message.parts) {
      switch (part.type) {
        case 'tool-getMarketOverview':
          if (part.state === 'output-available') {
            const order = count++;
            const { headlines, ...data } = part.output;
            overview = { data, order };
            if (headlines.length) {
              focus = { data: { kind: 'news', data: { query: null, items: headlines, source: data.source, asOf: data.asOf } }, order };
            }
            last = 'overview';
          }
          break;
        case 'tool-getPriceHistory':
          if (part.state === 'output-available') {
            history = { data: part.output, order: count++ };
            last = 'trend';
          }
          break;
        case 'tool-getMarketMovers':
          if (part.state === 'output-available') {
            movers = { data: part.output, order: count++ };
            last = 'movers';
          }
          break;
        case 'tool-getQuote':
          if (part.state === 'output-available') {
            focus = { data: { kind: 'quotes', data: part.output }, order: count++ };
            last = 'focus';
          }
          break;
        case 'tool-getNews':
          if (part.state === 'output-available') {
            focus = { data: { kind: 'news', data: part.output }, order: count++ };
            last = 'focus';
          }
          break;
        case 'tool-getTrending':
          if (part.state === 'output-available') {
            focus = { data: { kind: 'trending', data: part.output }, order: count++ };
            last = 'focus';
          }
          break;
        case 'tool-getPortfolio':
        case 'tool-updatePortfolio':
          if (part.state === 'output-available') {
            portfolio = count++;
            last = 'portfolio';
          }
          break;
      }
    }
  }
  return { overview, history, movers, focus, portfolio, last, count };
}

function newest(...items: (MarketOverview | null | undefined)[]): MarketOverview | null {
  let best: MarketOverview | null = null;
  for (const o of items) if (o && (!best || o.asOf > best.asOf)) best = o;
  return best;
}

/** Scroll a panel into view and give it a short glow so the student sees what changed. */
function reveal(id: SectionId) {
  const el = document.getElementById(id);
  if (!el) return;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  if (reduce) return;
  el.animate(
    [
      { boxShadow: '0 0 0 0 rgba(182, 165, 255, 0)' },
      { boxShadow: '0 0 0 1px rgba(182, 165, 255, 0.65), 0 0 48px -8px rgba(157, 136, 255, 0.55)' },
      { boxShadow: '0 0 0 0 rgba(182, 165, 255, 0)' },
    ],
    { duration: 1800, easing: 'ease-out' },
  );
}

async function getJson<T>(url: string, headers?: Record<string, string>): Promise<T | null> {
  try {
    const res = await fetch(url, { cache: 'no-store', headers });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

const RANGE_OPTIONS: { value: HistoryRange; label: string }[] = [
  { value: '1w', label: '1W' },
  { value: '1m', label: '1M' },
  { value: '3m', label: '3M' },
  { value: '1y', label: '1Y' },
  { value: '5y', label: '5Y' },
];

const MOVER_OPTIONS: { value: MoverKind; label: string }[] = [
  { value: 'gainers', label: 'Gainers' },
  { value: 'losers', label: 'Losers' },
  { value: 'most_active', label: 'Most traded' },
];

const MOVER_TITLES: Record<MoverKind, string> = {
  gainers: 'Biggest gainers',
  losers: 'Biggest losers',
  most_active: 'Most traded',
};

const MOVER_KEY = { gainers: 'gainers', losers: 'losers', most_active: 'mostActive' } as const;

function focusHeading(focus: Focus): { eyebrow: string; title: string } {
  switch (focus.kind) {
    case 'quotes':
      return {
        eyebrow: 'Lookup',
        title: focus.data.quotes.length === 1 ? focus.data.quotes[0].name : 'Your lookup',
      };
    case 'news':
      return { eyebrow: 'Headlines', title: focus.data.query ? `News about ${focus.data.query}` : 'Market headlines' };
    case 'trending':
      return { eyebrow: 'Trending', title: 'What people are watching' };
  }
}

// The link code rides along with every chat request so the assistant can read "my portfolio".
const chatTransport = new DefaultChatTransport<MarketAgentUIMessage>({
  api: '/api/chat',
  headers: () => ({ 'x-portfolio-code': readPortfolioCode() }),
});

export function Dashboard({
  initialOverview,
  initialHistory,
  initialNews,
}: {
  initialOverview: MarketOverview | null;
  initialHistory: PriceHistory | null;
  initialNews: News | null;
}) {
  const code = usePortfolioCode();
  const { messages, setMessages, sendMessage, status, stop, error, regenerate, clearError } = useChat<MarketAgentUIMessage>({
    transport: chatTransport,
    onFinish: ({ message, isAbort, isError }) => {
      if (isAbort || isError || !isSpeakAnswersOn()) return;
      const text = messageText(message);
      if (text) speak(text);
    },
  });
  const busy = status === 'submitted' || status === 'streaming';

  const outputs = useMemo(() => collectOutputs(messages), [messages]);
  const exchanges = useMemo(() => {
    const list: { question: string; answer: MarketAgentUIMessage | null }[] = [];
    for (const m of messages) {
      if (m.role === 'user') list.push({ question: messageText(m), answer: null });
      else if (m.role === 'assistant' && list.length > 0) list[list.length - 1].answer = m;
    }
    return list;
  }, [messages]);

  const [askedAt, setAskedAt] = useState<number[]>([]);
  const [viewing, setViewing] = useState<number | null>(null);
  const [showAllQuestions, setShowAllQuestions] = useState(false);

  // ---- Overview: newest of server render, background refresh, or the assistant's lookup ----
  const [polled, setPolled] = useState<MarketOverview | null>(null);
  const overview = newest(initialOverview, polled, outputs.overview?.data);
  const marketOpen = overview?.marketState === 'REGULAR';

  useEffect(() => {
    if (!marketOpen) return;
    const id = setInterval(async () => {
      if (document.visibilityState !== 'visible') return;
      const fresh = await getJson<MarketOverview>('/api/market/overview');
      if (fresh) setPolled(fresh);
    }, 60_000);
    return () => clearInterval(id);
  }, [marketOpen]);

  // ---- Trend chart ----
  const [manualHistory, setManualHistory] = useState<{ data: PriceHistory; after: number } | null>(null);
  const [loadingRange, setLoadingRange] = useState<HistoryRange | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const historyRequest = useRef(0);
  const agentHistory = outputs.history;
  const history =
    agentHistory && (!manualHistory || agentHistory.order >= manualHistory.after)
      ? agentHistory.data
      : (manualHistory?.data ?? initialHistory);

  const loadHistory = async (symbol: string, range: HistoryRange) => {
    const id = ++historyRequest.current;
    setLoadingRange(range);
    setHistoryError(null);
    const data = await getJson<PriceHistory>(`/api/market/history?symbol=${encodeURIComponent(symbol)}&range=${range}`);
    if (id !== historyRequest.current) return;
    if (data) setManualHistory({ data, after: outputs.count });
    else setHistoryError('Couldn’t load that period. Try again in a moment.');
    setLoadingRange(null);
  };

  // ---- Movers ----
  const [moverPick, setMoverPick] = useState<{ kind: MoverKind; after: number } | null>(null);
  const agentMovers = outputs.movers;
  const agentMoversWin = !!agentMovers && (!moverPick || agentMovers.order >= moverPick.after);
  const moverKind: MoverKind = agentMoversWin ? agentMovers.data.kind : (moverPick?.kind ?? 'gainers');
  const moverQuotes = agentMoversWin ? agentMovers.data.quotes : overview ? overview[MOVER_KEY[moverKind]] : [];

  // ---- Focus (latest lookup, news or trending) ----
  const [manualFocus, setManualFocus] = useState<{ data: Focus; after: number } | null>(null);
  const agentFocus = outputs.focus;
  const focus: Focus | null =
    agentFocus && (!manualFocus || agentFocus.order >= manualFocus.after)
      ? agentFocus.data
      : (manualFocus?.data ?? (initialNews ? { kind: 'news', data: initialNews } : null));
  const focusKey = agentFocus && focus === agentFocus.data ? `a${agentFocus.order}` : manualFocus ? `m${manualFocus.after}` : 'initial';
  const heading = focus ? focusHeading(focus) : null;

  // ---- Portfolio: refetch after the assistant reads/changes it or VoiceOS asks for it ----
  const [linkRefresh, setLinkRefresh] = useState(0);
  const portfolioKey = `${outputs.portfolio ?? 'none'}-${linkRefresh}`;

  // ---- Floating mini dashboard: shows the panel VoiceOS or the assistant touched last ----
  const [pip, setPip] = useState<Window | null>(null);
  const popOutSupported = usePopOutSupported();
  const installApp = useInstallApp();
  const [installHelp, setInstallHelp] = useState(false);
  const onInstall = async () => {
    if (!(await installApp.install())) setInstallHelp((open) => !open); // no dialog ready: explain Chrome's menu
  };
  const [commandSection, setCommandSection] = useState<{ id: SectionId; after: number } | null>(null);

  // ---- Research: Nick's analyst, asked through VoiceOS ("compare Apple and Microsoft") ----
  const [research, setResearch] = useState<Research | null>(null);
  const researchId = research?.id;
  useEffect(() => {
    if (researchId) reveal('research'); // the panel exists only once research has arrived
  }, [researchId]);
  const latestSection: SectionId =
    outputs.last && (!commandSection || outputs.count > commandSection.after)
      ? outputs.last
      : (commandSection?.id ?? 'overview');

  const togglePopOut = async () => {
    if (pip) {
      pip.close();
      return;
    }
    const opened = await openPopOut();
    if (!opened) return;
    opened.addEventListener('pagehide', () => setPip(null), { once: true });
    setPip(opened);
  };

  // Bring the panel the assistant just updated into view (desktop: the answer stays pinned on the right).
  const seenOutputs = useRef(0);
  useEffect(() => {
    const fresh = outputs.count > seenOutputs.current;
    seenOutputs.current = outputs.count;
    if (fresh && outputs.last && window.matchMedia('(min-width: 1024px)').matches) reveal(outputs.last);
  }, [outputs.count, outputs.last]);

  // ---- Voice questions: VoiceOS asked this dashboard's assistant; add the exchange to the chat ----
  // The answer arrives complete (text plus tool results), so the panels update from it without
  // asking the model again. VoiceOS speaks it, so the dashboard doesn't.
  const appliedVoice = useRef(new Set<string>());
  const voicePending = useRef(false);
  const addVoiceExchanges = useEffectEvent(async () => {
    if (!code) return;
    if (busy) {
      voicePending.current = true; // don't replace a typed answer that's still streaming
      return;
    }
    const data = await getJson<{ exchanges: VoiceExchange[] }>('/api/link?voice=1', { 'x-portfolio-code': code });
    const known = new Set(messages.map((m) => m.id));
    const fresh = (data?.exchanges ?? []).filter(
      (x) => x.messages.length > 0 && !appliedVoice.current.has(x.id) && !known.has(x.messages[0].id),
    );
    if (!fresh.length) return;
    for (const x of fresh) appliedVoice.current.add(x.id);
    stopSpeaking();
    setViewing(null);
    setAskedAt((prev) => [...prev, ...fresh.map((x) => Date.parse(x.at))]);
    setMessages((prev) => [...prev, ...fresh.flatMap((x) => x.messages)]);
  });

  useEffect(() => {
    if (busy || !voicePending.current) return;
    voicePending.current = false;
    void addVoiceExchanges();
  }, [busy]);

  // ---- Live link: follow "show me ..." commands that VoiceOS sends with this browser's code ----
  const applyCommand = useEffectEvent(async (command: DashboardCommand) => {
    const after = outputs.count;
    const show = (id: SectionId) => {
      reveal(id);
      setCommandSection({ id, after });
    };
    switch (command.kind) {
      case 'chat':
        await addVoiceExchanges();
        break;
      case 'research': {
        if (!code) break;
        const data = await getJson<{ research: Research | null }>('/api/link?research=1', { 'x-portfolio-code': code });
        if (data?.research) {
          setResearch(data.research);
          setCommandSection({ id: 'research', after });
        }
        break;
      }
      case 'portfolio':
        setLinkRefresh((n) => n + 1);
        show('portfolio');
        break;
      case 'market': {
        show('overview');
        const [fresh, news] = await Promise.all([
          getJson<MarketOverview>('/api/market/overview'),
          getJson<News>('/api/market/news'),
        ]);
        if (fresh) setPolled(fresh);
        if (news) setManualFocus({ data: { kind: 'news', data: news }, after });
        break;
      }
      case 'history':
        show('trend');
        await loadHistory(command.symbol, command.range);
        break;
      case 'movers':
        setMoverPick({ kind: command.moverKind, after });
        show('movers');
        break;
      case 'quote': {
        const data = await getJson<Quotes>(`/api/market/quote?symbols=${command.symbols.map(encodeURIComponent).join(',')}`);
        if (data) setManualFocus({ data: { kind: 'quotes', data }, after });
        show('focus');
        break;
      }
      case 'news': {
        const data = await getJson<News>(`/api/market/news${command.query ? `?q=${encodeURIComponent(command.query)}` : ''}`);
        if (data) setManualFocus({ data: { kind: 'news', data }, after });
        show('focus');
        break;
      }
      case 'trending': {
        const data = await getJson<Trending>('/api/market/trending');
        if (data) setManualFocus({ data: { kind: 'trending', data }, after });
        show('focus');
        break;
      }
    }
  });

  // After a deploy, reload into the new version (once per version, never mid-answer), so the page
  // can always show every kind of command VoiceOS sends. A pending command is picked up again
  // by the reloaded page's first poll.
  const reloadIfOutdated = useEffectEvent((serverBuild: string | undefined): boolean => {
    if (!serverBuild || serverBuild === 'unknown' || APP_BUILD === 'unknown' || serverBuild === APP_BUILD || busy) return false;
    try {
      if (sessionStorage.getItem(RELOADED_FOR) === serverBuild) return false; // tried already; don't loop
      sessionStorage.setItem(RELOADED_FOR, serverBuild);
    } catch {
      return false;
    }
    window.location.reload();
    return true;
  });

  // Polls while the tab is visible (Chrome also counts a window covered by another app as hidden)
  // or the floating window is open, and right away when the tab comes back, so a command spoken
  // meanwhile shows up then. With the floating window open, its timer drives the polling: the
  // floating window stays visible, so Chrome doesn't slow its timers down like a hidden tab's.
  useEffect(() => {
    if (!code) return;
    const openedAt = Date.now();
    let lastId: string | null | undefined; // undefined until the first poll
    let stopped = false;
    let polling = false;
    const poll = async () => {
      if (polling || (document.visibilityState !== 'visible' && !pip)) return;
      polling = true;
      try {
        const res = await fetch('/api/link', {
          headers: { 'x-portfolio-code': code, 'x-app-build': APP_BUILD },
          cache: 'no-store',
        });
        if (!res.ok || stopped) return;
        const { message, build } = (await res.json()) as { message: LinkMessage | null; build?: string };
        if (reloadIfOutdated(build)) return;
        const isNew = message && message.id !== lastId;
        // On the first poll, skip a command left over from before this page opened, except recent
        // voice answers and research: opening the dashboard right after asking should show the answer.
        const recentEnough =
          lastId !== undefined ||
          (message &&
            (message.command.kind === 'chat' ||
              message.command.kind === 'research' ||
              Date.parse(message.at) > openedAt - 15_000));
        lastId = message?.id ?? lastId ?? null;
        if (isNew && recentEnough) void applyCommand(message.command);
      } catch {
        // offline or link unavailable; try again on the next tick
      } finally {
        polling = false;
      }
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') void poll();
    };
    void poll();
    const timers = pip ?? window;
    const id = timers.setInterval(poll, 4_000);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopped = true;
      timers.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [code, pip]);

  // ---- Asking ----
  const ask = (text: string) => {
    if (busy) return;
    stopSpeaking();
    clearError();
    setViewing(null);
    setAskedAt((prev) => [...prev, Date.now()]);
    void sendMessage({ text });
  };

  const retry = () => {
    clearError();
    void regenerate();
  };

  const selected = viewing ?? exchanges.length - 1;
  const current = exchanges[selected] ?? null;
  const state = marketStateLabel(overview?.marketState ?? null);
  const pricesAsOf = overview?.indices[0]?.time ?? null;
  const isIndex = history?.symbol.startsWith('^') ?? true;

  return (
    <>
      <header className="rise-in flex flex-wrap items-end justify-between gap-4 px-1 pb-5 pt-1">
        <div>
          <div className="text-[12px] font-light uppercase tracking-[0.42em] text-silver">Project T3M</div>
          <h1 className="mt-2 text-2xl font-extralight tracking-tight sm:text-[2rem]">
            {overview ? longDate(overview.asOf) : 'Market dashboard'}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-2 rounded-full border border-border bg-panel px-3 py-1.5 text-xs text-muted">
            <span className={`size-1.5 rounded-full ${state.open ? 'bg-up shadow-[0_0_8px_var(--up)]' : 'bg-dim'}`} />
            {state.label}
          </span>
          {installApp.show ? (
            <button
              type="button"
              onClick={() => void onInstall()}
              aria-expanded={installHelp}
              title="Install the dashboard as its own app, so VoiceOS can open it by name"
              className="rounded-full border border-border px-3 py-1.5 text-xs text-muted transition-colors hover:text-foreground"
            >
              Install app
            </button>
          ) : null}
          {popOutSupported ? (
            <button
              type="button"
              onClick={() => void togglePopOut()}
              aria-pressed={!!pip}
              title="A small window that stays on top of your other windows and follows VoiceOS"
              className={`rounded-full border px-3 py-1.5 text-xs transition-colors hover:text-foreground ${
                pip ? 'border-accent/60 text-foreground' : 'border-border text-muted'
              }`}
            >
              {pip ? 'Close mini window' : 'Pop out'}
            </button>
          ) : null}
          <a
            href="#about"
            className="rounded-full border border-border px-3 py-1.5 text-xs text-dim transition-colors hover:text-foreground"
          >
            Not financial advice
          </a>
        </div>
        {installHelp && installApp.show ? (
          <p className="basis-full rounded-xl border border-border bg-panel px-4 py-3 text-sm text-muted">
            In Chrome, open the <span className="text-foreground">⋮</span> menu (top right) →{' '}
            <span className="text-foreground">Cast, save and share</span> →{' '}
            <span className="text-foreground">Install page as app</span>, then press Install. In Edge:{' '}
            <span className="text-foreground">⋯ → Apps → Install this site as an app</span>. Already installed? Open{' '}
            <span className="text-foreground">project T3M</span> from the Start menu (Windows) or Launchpad (Mac).
          </p>
        ) : null}
      </header>

      {pip ? (
        <PopOutPortal pip={pip}>
          <div className="@container space-y-3 p-3">
            <header className="flex items-center justify-between gap-2 px-1 pt-1">
              <span className="text-[11px] font-light uppercase tracking-[0.38em] text-silver">Project T3M</span>
              <span className="inline-flex items-center gap-2 rounded-full border border-border bg-panel px-2.5 py-1 text-[11px] text-muted">
                <span className={`size-1.5 rounded-full ${state.open ? 'bg-up' : 'bg-dim'}`} />
                {state.label}
              </span>
            </header>

            {current ? (
              <section className="panel p-4">
                <div className="eyebrow mb-1">You asked</div>
                <p className="mb-3 text-sm text-muted">“{current.question}”</p>
                {messageText(current.answer) ? (
                  <AnswerText text={messageText(current.answer)} />
                ) : (
                  <p className="text-sm text-dim">{busy ? 'Thinking…' : 'No answer yet.'}</p>
                )}
              </section>
            ) : null}

            <div key={`${latestSection}-${outputs.count}`} className="panel-in">
              {latestSection === 'portfolio' ? (
                <MiniPortfolio code={code} refreshKey={portfolioKey} />
              ) : latestSection === 'research' && research ? (
                <ResearchMini research={research} />
              ) : latestSection === 'trend' && history ? (
                <section className="panel p-4">
                  <div className="eyebrow mb-1">Trend</div>
                  <h2 className="mb-3 truncate text-base">{history.name}</h2>
                  <div className="mb-3 flex flex-wrap items-end gap-x-3 gap-y-1">
                    <BigNumber value={history.endPrice} prefix={!isIndex && history.currency === 'USD' ? '$' : ''} className="text-3xl" />
                    <ChangePill value={history.changePercent} className="mb-1" />
                    <span className="mb-1 text-xs text-dim">over the {rangeLabel(history.range)}</span>
                  </div>
                  <TrendChart
                    points={history.points}
                    range={history.range}
                    currency={history.currency}
                    label={`${history.name} over the ${rangeLabel(history.range)}`}
                  />
                </section>
              ) : latestSection === 'movers' ? (
                <section className="panel p-4">
                  <div className="eyebrow mb-3">{MOVER_TITLES[moverKind]}</div>
                  <MoversBars kind={moverKind} quotes={moverQuotes} />
                </section>
              ) : latestSection === 'focus' && focus ? (
                <section className="panel p-4">
                  <div className="eyebrow mb-1">{heading?.eyebrow}</div>
                  <h2 className="mb-3 truncate text-base">{heading?.title}</h2>
                  {focus.kind === 'quotes' ? (
                    <QuoteList quotes={focus.data.quotes} />
                  ) : focus.kind === 'trending' ? (
                    <TrendingList quotes={focus.data.quotes} />
                  ) : (
                    <NewsList items={focus.data.items.slice(0, 5)} />
                  )}
                </section>
              ) : (
                <section className="panel p-4">
                  <div className="eyebrow mb-3">Major indexes</div>
                  <IndexTiles indices={overview?.indices ?? []} />
                </section>
              )}
            </div>
            <p className="px-1 pb-1 text-[11px] text-dim">Follows VoiceOS. Not financial advice.</p>
          </div>
        </PopOutPortal>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(340px,390px)]">
        <aside
          className="stagger-children space-y-4 lg:sticky lg:top-4 lg:col-start-2 lg:row-start-1 lg:self-start"
          style={{ '--base': '120ms' } as CSSProperties}
        >
          <AssistantPanel
            question={current?.question ?? null}
            answer={current?.answer ?? null}
            isLatest={selected === exchanges.length - 1}
            busy={busy}
            error={error}
            onAsk={ask}
            onStop={() => void stop()}
            onRetry={retry}
          />
          <RecentQuestions
            questions={exchanges.map((e, i) => ({ text: e.question, at: askedAt[i] ?? null }))}
            selected={selected}
            onSelect={(i) => setViewing(i === exchanges.length - 1 ? null : i)}
            expanded={showAllQuestions}
            onToggleExpanded={() => setShowAllQuestions((v) => !v)}
          />
        </aside>

        <main className="@container stagger-children min-w-0 space-y-4 lg:col-start-1 lg:row-start-1">
          {research ? <ResearchPanel research={research} onClose={() => setResearch(null)} /> : null}

          <section id="overview" className="scroll-mt-6 space-y-3 rounded-[22px]">
            <div className="flex flex-wrap items-baseline justify-between gap-2 px-1">
              <span className="eyebrow">Major indexes</span>
              {pricesAsOf ? <span className="text-[11px] text-dim">Prices as of {marketTime(pricesAsOf)}</span> : null}
            </div>
            <IndexTiles indices={overview?.indices ?? []} />
          </section>

          <PortfolioPanel code={code} refreshKey={portfolioKey} onAsk={ask} />

          <Panel
            id="trend"
            eyebrow="Trend"
            title={
              <span className="flex flex-wrap items-center gap-2">
                {history?.name ?? 'S&P 500'}
                {history && history.symbol !== '^GSPC' ? (
                  <button
                    type="button"
                    onClick={() => void loadHistory('^GSPC', history.range)}
                    className="rounded-full border border-border px-2 py-0.5 text-[11px] text-muted hover:text-foreground"
                  >
                    Back to S&amp;P 500
                  </button>
                ) : null}
              </span>
            }
            actions={
              <Segmented
                label="Time period"
                options={RANGE_OPTIONS}
                value={loadingRange ?? history?.range ?? '1m'}
                onChange={(range) => void loadHistory(history?.symbol ?? '^GSPC', range)}
              />
            }
          >
            {history ? (
              <div key={`${history.symbol}-${history.range}`} className={`panel-in transition-opacity ${loadingRange ? 'opacity-50' : ''}`}>
                <div className="mb-5 flex flex-wrap items-end gap-x-3 gap-y-1">
                  <BigNumber
                    value={history.endPrice}
                    prefix={!isIndex && history.currency === 'USD' ? '$' : ''}
                    className="text-4xl sm:text-5xl"
                  />
                  <ChangePill value={history.changePercent} className="mb-1.5" />
                  <span className="mb-1.5 text-xs text-dim">over the {rangeLabel(history.range)}</span>
                </div>
                <TrendChart
                  points={history.points}
                  range={history.range}
                  currency={history.currency}
                  label={`${history.name} over the ${rangeLabel(history.range)}`}
                />
              </div>
            ) : (
              <p className="py-16 text-center text-sm text-muted">The chart is unavailable right now.</p>
            )}
            {historyError ? <p className="mt-3 text-xs text-down">{historyError}</p> : null}
          </Panel>

          <div className="grid gap-4 @3xl:grid-cols-2">
            <Panel
              id="movers"
              eyebrow="Today’s movers"
              title={MOVER_TITLES[moverKind]}
              actions={
                <Segmented
                  label="Movers"
                  options={MOVER_OPTIONS}
                  value={moverKind}
                  onChange={(kind) => setMoverPick({ kind, after: outputs.count })}
                />
              }
            >
              <MoversBars key={moverKind} kind={moverKind} quotes={moverQuotes} />
            </Panel>

            <Panel id="focus" eyebrow={heading?.eyebrow ?? 'Headlines'} title={heading?.title ?? 'Market headlines'}>
              <div key={focusKey} className="panel-in max-h-[460px] overflow-y-auto pr-1 scroll-thin">
                {focus?.kind === 'quotes' ? (
                  <QuoteList quotes={focus.data.quotes} />
                ) : focus?.kind === 'trending' ? (
                  <TrendingList quotes={focus.data.quotes} />
                ) : (
                  <NewsList items={focus?.kind === 'news' ? focus.data.items : []} />
                )}
              </div>
            </Panel>
          </div>
        </main>
      </div>
    </>
  );
}
