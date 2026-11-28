'use client';

import { Fragment, type ReactNode } from 'react';
import type { IndexQuote, MoverKind, NewsItem, Quote } from '@/lib/market/types';
import { assetType, compact, money, percent, timeAgo } from '@/lib/format';
import { BigNumber, ChangePill, stagger } from './ui';
import { useIsClient } from './use-is-client';

// ---------- Index tiles ----------

const TILE_ORDER = ['^GSPC', '^IXIC', '^DJI', '^VIX'];

export function IndexTiles({ indices }: { indices: IndexQuote[] }) {
  const tiles = TILE_ORDER.map((s) => indices.find((q) => q.symbol === s)).filter((q): q is IndexQuote => !!q);
  if (tiles.length === 0) {
    return <div className="panel p-6 text-sm text-muted">Index prices are unavailable right now.</div>;
  }
  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {tiles.map((q, i) => (
        <div key={q.symbol} className="panel rise-in lift flex flex-col gap-3 p-4 sm:p-5" style={stagger(i)} title={q.about}>
          <div className="flex items-center justify-between gap-2">
            <span className="eyebrow truncate">{q.label}</span>
            <ChangePill value={q.changePercent} />
          </div>
          <BigNumber value={q.price} className="text-2xl sm:text-[1.9rem]" />
          <p className="line-clamp-2 text-xs leading-relaxed text-dim">{q.about}</p>
        </div>
      ))}
    </div>
  );
}

// ---------- Movers bars ----------

const MOVER_NOTES: Record<MoverKind, string> = {
  gainers: 'Biggest percentage jumps today. Huge one-day moves are often news-driven and can reverse fast.',
  losers: 'Biggest percentage drops today. A falling price is not automatically a bargain.',
  most_active: 'Most shares traded today. Lots of trading means lots of attention, not that a stock is good.',
};

export function MoversBars({ kind, quotes }: { kind: MoverKind; quotes: Quote[] }) {
  const items = quotes.slice(0, 8);
  if (items.length === 0) {
    return <p className="py-10 text-center text-sm text-muted">Today’s movers aren’t available right now.</p>;
  }
  const valueOf = (q: Quote) => (kind === 'most_active' ? (q.volume ?? 0) : Math.abs(q.changePercent ?? 0));
  let max = 0;
  for (const q of items) max = Math.max(max, valueOf(q));
  const fill = kind === 'gainers' ? 'bg-up' : kind === 'losers' ? 'bg-down' : 'bg-accent';

  return (
    <div>
      <div className="flex h-52 items-end gap-2 sm:gap-3">
        {items.map((q, i) => {
          const pct = max > 0 ? Math.max(6, (valueOf(q) / max) * 100) : 6;
          return (
            <div key={q.symbol} className="flex h-full min-w-0 flex-1 flex-col items-center gap-2" title={q.name}>
              <span className="tabular text-[11px] text-muted">
                {kind === 'most_active' ? compact(q.volume) : percent(q.changePercent)}
              </span>
              <div className="relative w-full max-w-11 flex-1 overflow-hidden rounded-full bg-panel-soft">
                <div
                  className={`grow-up absolute inset-x-0 bottom-0 rounded-full transition-[height] duration-700 ease-out ${fill}`}
                  style={{ height: `${pct}%`, ...stagger(i) }}
                />
              </div>
              <span className="w-full truncate text-center text-[11px] font-medium text-silver">{q.symbol}</span>
            </div>
          );
        })}
      </div>
      <p className="mt-4 text-xs leading-relaxed text-dim">{MOVER_NOTES[kind]}</p>
    </div>
  );
}

// ---------- Focus lists ----------

function TypeBadge({ type }: { type: string }) {
  const t = assetType(type);
  return (
    <span title={t.hint} className="rounded-full border border-border px-2 py-px text-[10px] uppercase tracking-wider text-muted">
      {t.label}
    </span>
  );
}

function RangeBar({ low, high, value }: { low: number | null; high: number | null; value: number | null }) {
  if (low == null || high == null || value == null || high <= low) return null;
  const pos = Math.min(100, Math.max(0, ((value - low) / (high - low)) * 100));
  return (
    <div title="Where today’s price sits between the lowest and highest prices of the past year">
      <div className="mb-1.5 flex justify-between text-[10px] text-dim">
        <span>52-week low {low.toLocaleString('en-US', { maximumFractionDigits: 2 })}</span>
        <span>high {high.toLocaleString('en-US', { maximumFractionDigits: 2 })}</span>
      </div>
      <div className="relative h-1 rounded-full bg-panel-raised">
        <div className="grow-x absolute inset-y-0 left-0 rounded-full bg-accent/40" style={{ width: `${pos}%` }} />
        <div
          className="fade-in-late absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent"
          style={{ left: `${pos}%` }}
        />
      </div>
    </div>
  );
}

function Fact({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <span title={hint} className="rounded-full bg-panel-soft px-2.5 py-1 text-[11px] text-muted">
      {label} <span className="tabular text-silver">{value}</span>
    </span>
  );
}

export function QuoteList({ quotes }: { quotes: Quote[] }) {
  if (quotes.length === 0) return <p className="py-6 text-sm text-muted">No prices found for that.</p>;
  return (
    <ul className="divide-y divide-border">
      {quotes.map((q, i) => (
        <li key={q.symbol} className="rise-in space-y-3 py-4 first:pt-0 last:pb-0" style={stagger(i)}>
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-medium tracking-wide">{q.symbol}</span>
                <TypeBadge type={q.type} />
              </div>
              <div className="mt-0.5 truncate text-xs text-muted">{q.name}</div>
            </div>
            <div className="shrink-0 text-right">
              <div className="tabular text-lg font-light">{money(q.price, q.currency)}</div>
              <ChangePill value={q.changePercent} className="mt-1" />
            </div>
          </div>
          <RangeBar low={q.fiftyTwoWeekLow} high={q.fiftyTwoWeekHigh} value={q.price} />
          <div className="flex flex-wrap gap-1.5">
            {q.marketCap != null ? (
              <Fact label="Market cap" value={compact(q.marketCap, '$')} hint="The total value of all the company’s shares." />
            ) : null}
            {q.peRatio != null ? (
              <Fact
                label="P/E"
                value={q.peRatio.toFixed(1)}
                hint="Price-to-earnings: how many dollars investors pay for each $1 of yearly profit."
              />
            ) : null}
            {q.dividendYield != null && q.dividendYield > 0 ? (
              <Fact
                label="Dividend"
                value={percent(q.dividendYield, { sign: false })}
                hint="Cash paid to shareholders each year, as a % of the price."
              />
            ) : null}
            {q.ytdReturn != null ? (
              <Fact label="This year" value={percent(q.ytdReturn)} hint="How much the fund has returned since January 1." />
            ) : null}
            {q.volume != null ? (
              <Fact label="Volume" value={compact(q.volume)} hint="How many shares changed hands today." />
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  );
}

export function NewsList({ items }: { items: NewsItem[] }) {
  const isClient = useIsClient();
  if (items.length === 0) return <p className="py-6 text-sm text-muted">No recent headlines.</p>;
  return (
    <ul className="divide-y divide-border">
      {items.map((n, i) => (
        <li key={n.url} className="rise-in py-3 first:pt-0 last:pb-0" style={stagger(i)}>
          <a
            href={n.url}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm leading-snug text-foreground/90 transition-colors hover:text-accent"
          >
            {n.title}
          </a>
          <div className="mt-1 text-[11px] text-dim">
            {n.publisher ?? 'News'}
            {isClient && n.publishedAt ? ` · ${timeAgo(n.publishedAt)}` : ''}
          </div>
        </li>
      ))}
    </ul>
  );
}

export function TrendingList({ quotes }: { quotes: Quote[] }) {
  if (quotes.length === 0) return <p className="py-6 text-sm text-muted">Nothing is trending right now.</p>;
  return (
    <ul className="divide-y divide-border">
      {quotes.map((q, i) => (
        <li key={q.symbol} className="rise-in flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0" style={stagger(i)}>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-medium tracking-wide">{q.symbol}</span>
              <TypeBadge type={q.type} />
            </div>
            <div className="truncate text-xs text-muted">{q.name}</div>
          </div>
          <div className="shrink-0 text-right">
            <div className="tabular text-sm">{money(q.price, q.currency)}</div>
            <ChangePill value={q.changePercent} className="mt-1" />
          </div>
        </li>
      ))}
    </ul>
  );
}

// ---------- Recent questions timeline ----------

export function RecentQuestions({
  questions,
  selected,
  onSelect,
  expanded,
  onToggleExpanded,
}: {
  questions: { text: string; at: number | null }[];
  selected: number;
  onSelect: (index: number) => void;
  expanded: boolean;
  onToggleExpanded: () => void;
}) {
  const isClient = useIsClient();
  const indexed = questions.map((q, i) => ({ ...q, i })).reverse();
  const shown = expanded ? indexed : indexed.slice(0, 5);
  return (
    <section className="panel p-5 sm:p-6">
      <div className="eyebrow mb-4">Recent questions</div>
      {shown.length === 0 ? (
        <p className="text-sm leading-relaxed text-dim">Questions you ask will show up here so you can revisit the answers.</p>
      ) : (
        <ol className="relative space-y-1 before:absolute before:inset-y-2 before:left-[5px] before:w-px before:bg-border">
          {shown.map((q) => {
            const isSelected = q.i === selected;
            return (
              <li key={q.i} className="rise-in">
                <button
                  type="button"
                  onClick={() => onSelect(q.i)}
                  aria-current={isSelected ? 'true' : undefined}
                  className="group relative flex w-full items-start gap-3 rounded-xl py-1.5 pr-2 text-left"
                >
                  <span
                    className={`relative mt-1.5 size-[11px] shrink-0 rounded-full border-2 border-panel transition-[background-color,transform] duration-300 ${
                      isSelected ? 'scale-125 bg-accent shadow-[0_0_10px_var(--accent)]' : 'bg-panel-raised group-hover:bg-silver'
                    }`}
                  />
                  <span className="min-w-0 flex-1">
                    <span className={`block truncate text-sm ${isSelected ? 'text-foreground' : 'text-muted group-hover:text-foreground'}`}>
                      {q.text}
                    </span>
                    <span className="block text-[11px] text-dim">
                      {isClient && q.at ? timeAgo(new Date(q.at).toISOString()) : ' '}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      )}
      {questions.length > 5 ? (
        <button
          type="button"
          onClick={onToggleExpanded}
          className="mt-4 w-full rounded-full bg-panel-soft py-2.5 text-xs text-muted transition-colors hover:text-foreground"
        >
          {expanded ? 'Show fewer' : `Show all questions (${questions.length})`}
        </button>
      ) : null}
    </section>
  );
}

// ---------- Answer text (plain sentences, "- " bullets, **bold**) ----------

function inline(text: string): ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, i) =>
    part.startsWith('**') && part.endsWith('**') ? (
      <strong key={i} className="font-medium text-foreground">
        {part.slice(2, -2)}
      </strong>
    ) : (
      <Fragment key={i}>{part}</Fragment>
    ),
  );
}

export function AnswerText({ text }: { text: string }) {
  const blocks: { kind: 'p' | 'ul'; lines: string[] }[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const bullet = /^[-*•]\s+/.test(line);
    const content = line.replace(/^[-*•]\s+|^#+\s+/, '');
    const last = blocks[blocks.length - 1];
    if (bullet && last?.kind === 'ul') last.lines.push(content);
    else blocks.push({ kind: bullet ? 'ul' : 'p', lines: [content] });
  }
  return (
    <div className="space-y-3 text-[15px] leading-relaxed text-foreground/85">
      {blocks.map((b, i) =>
        b.kind === 'ul' ? (
          <ul key={i} className="space-y-1.5">
            {b.lines.map((l, j) => (
              <li key={j} className="flex gap-2.5">
                <span className="mt-[0.6em] size-1 shrink-0 rounded-full bg-accent" />
                <span>{inline(l)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p key={i}>{inline(b.lines[0])}</p>
        ),
      )}
    </div>
  );
}
