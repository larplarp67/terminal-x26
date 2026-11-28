'use client';

import { useId, type CSSProperties } from 'react';
import { money, number, percent } from '@/lib/format';
import type { Research, ResearchChart, ResearchMetric, ResearchTicker } from '@/lib/research/types';
import { BigNumber, ChangePill, Panel, stagger } from './ui';

// Nick's stock research (src/index.ts → POST /api/analyze), shown when VoiceOS gets a research
// question: side-by-side numbers, a verdict, strengths and risks, and a reading of each chart.

/** One decimal, no sign: 24.1% */
const pct = (v: number) => `${Number.isFinite(v) ? v.toFixed(1) : '—'}%`;

const METRICS: { key: ResearchMetric; label: string; hint: string; show: (t: ResearchTicker) => string }[] = [
  {
    key: 'revenueGrowth',
    label: 'Revenue growth',
    hint: 'How much more the company sold than a year earlier',
    show: (t) => pct(t.revenueGrowth),
  },
  {
    key: 'margin',
    label: 'Profit margin',
    hint: 'Profit kept from each dollar of sales',
    show: (t) => pct(t.margin),
  },
  {
    key: 'pe',
    label: 'P/E',
    hint: 'Share price ÷ yearly profit per share. Lower means you pay less for each dollar of profit',
    show: (t) => (t.pe > 0 ? `${number(t.pe)}×` : '—'),
  },
];

const TREND: Record<ResearchChart['trend'], { label: string; className: string }> = {
  uptrend: { label: 'Uptrend', className: 'border-up/40 text-up' },
  downtrend: { label: 'Downtrend', className: 'border-down/40 text-down' },
  sideways: { label: 'Sideways', className: 'border-border text-muted' },
};

const SOURCE_NOTE: Record<ResearchTicker['dataSource'], string | null> = {
  live: null,
  'partly live': 'Some sample figures',
  sample: 'Sample figures',
};

/** Six months of closing prices with the 30-day support and resistance levels. */
function PriceLine({ chart, label }: { chart: ResearchChart; label: string }) {
  const gradient = `rs${useId().replace(/[^\w-]/g, '')}`;
  const closes = chart.closes;
  if (closes.length < 2) return null;
  const lo = Math.min(...closes, chart.support);
  const hi = Math.max(...closes, chart.resistance);
  const span = hi - lo || 1;
  const W = 300;
  const H = 84;
  const y = (v: number) => 4 + (1 - (v - lo) / span) * (H - 8);
  const line = closes.map((c, i) => `${((i / (closes.length - 1)) * W).toFixed(1)},${y(c).toFixed(1)}`).join(' ');
  const tone = chart.trend === 'uptrend' ? 'text-up' : chart.trend === 'downtrend' ? 'text-down' : 'text-silver';
  return (
    <div role="img" aria-label={label} className={`relative ${tone}`}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        className="chart-reveal h-20 w-full overflow-visible"
        style={{ '--delay': '450ms' } as CSSProperties}
      >
        <defs>
          <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="currentColor" stopOpacity="0.22" />
            <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[chart.resistance, chart.support].map((v) => (
          <line
            key={v}
            x1="0"
            x2={W}
            y1={y(v)}
            y2={y(v)}
            stroke="var(--dim)"
            strokeDasharray="3 4"
            vectorEffect="non-scaling-stroke"
          />
        ))}
        <polygon points={`0,${H} ${line} ${W},${H}`} fill={`url(#${gradient})`} />
        <polyline
          points={line}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <div className="mt-1 flex justify-between text-[10px] text-dim">
        <span>6 months ago</span>
        <span>
          Support {money(chart.support)} · Resistance {money(chart.resistance)}
        </span>
      </div>
    </div>
  );
}

function CompanyCard({
  t,
  winners,
  compare,
  index,
}: {
  t: ResearchTicker;
  winners: Research['winnerByMetric'];
  compare: boolean;
  index: number;
}) {
  const note = SOURCE_NOTE[t.dataSource];
  const chart = t.chart;
  return (
    <article className="rise-in lift min-w-0 rounded-2xl border border-border bg-panel-soft/60 p-4" style={stagger(index + 2)}>
      <header className="mb-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate text-base font-medium">{t.name}</h3>
          <span className="text-xs text-dim">{t.symbol}</span>
        </div>
        {note ? (
          <span
            className="shrink-0 rounded-full border border-border px-2 py-0.5 text-[10px] text-dim"
            title="Demo fundamentals where live figures weren't available. The price is live."
          >
            {note}
          </span>
        ) : null}
      </header>

      <div className="mb-4 flex flex-wrap items-end gap-x-2 gap-y-1">
        <BigNumber value={t.price} prefix="$" className="text-3xl" />
        {t.stats?.changePct != null ? (
          <>
            <ChangePill value={t.stats.changePct} className="mb-1" />
            <span className="mb-1 text-xs text-dim">today</span>
          </>
        ) : null}
      </div>

      <dl className="mb-4 grid grid-cols-3 gap-2">
        {METRICS.map((m) => {
          const best = compare && winners[m.key] === t.symbol;
          return (
            <div
              key={m.key}
              title={m.hint}
              className={`rounded-xl border px-2.5 py-2 ${best ? 'border-accent/50 bg-accent/10' : 'border-border'}`}
            >
              <dt className="text-[10px] leading-tight text-dim">{m.label}</dt>
              <dd className="mt-0.5 text-sm tabular-nums">
                {m.show(t)}
                {best ? <span className="pop-in ml-1 text-[10px] text-accent">best</span> : null}
              </dd>
            </div>
          );
        })}
      </dl>

      {chart ? (
        <div className="mb-4">
          <div className="mb-2 flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className={`rounded-full border px-2 py-0.5 ${TREND[chart.trend].className}`}>{TREND[chart.trend].label}</span>
            {chart.returns['6M'] != null ? (
              <span className="rounded-full border border-border px-2 py-0.5 text-muted">6M {percent(chart.returns['6M'])}</span>
            ) : null}
            {chart.rsi != null ? (
              <span
                className="rounded-full border border-border px-2 py-0.5 text-muted"
                title="Momentum on a 0–100 scale: above 70 is often called overbought, below 30 oversold"
              >
                RSI {chart.rsi}
              </span>
            ) : null}
          </div>
          <PriceLine chart={chart} label={`${t.name} closing prices over the last 6 months`} />
          <ul className="mt-3 space-y-1.5 text-[13px] leading-relaxed text-muted">
            {chart.summary.slice(0, 2).map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {t.bull.length || t.bear.length ? (
        <div className="grid gap-3 text-[13px] sm:grid-cols-2">
          <div>
            <div className="mb-1 text-[11px] uppercase tracking-wider text-up">Strengths</div>
            <ul className="space-y-1 text-muted">
              {t.bull.map((b) => (
                <li key={b}>+ {b}</li>
              ))}
            </ul>
          </div>
          <div>
            <div className="mb-1 text-[11px] uppercase tracking-wider text-down">Risks</div>
            <ul className="space-y-1 text-muted">
              {t.bear.map((b) => (
                <li key={b}>− {b}</li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}
    </article>
  );
}

export function ResearchPanel({ research, onClose }: { research: Research; onClose: () => void }) {
  const compare = research.tickers.length > 1;
  return (
    <Panel
      id="research"
      eyebrow="Research"
      title={`“${research.question}”`}
      actions={
        <button
          type="button"
          onClick={onClose}
          className="rounded-full border border-border px-3 py-1 text-xs text-muted transition-colors hover:text-foreground"
        >
          Close
        </button>
      }
    >
      {/* Keyed by research id, so a new question replays the entrance. */}
      <div key={research.id} className="space-y-5">
        <p className="rise-in rounded-xl border border-accent/30 bg-accent/5 px-4 py-3 text-[15px] leading-relaxed">
          {research.message ?? research.verdict}
        </p>

        {research.guidance.length ? (
          <ul className="rise-in space-y-1.5 text-sm text-muted" style={stagger(1)}>
            {research.guidance.map((g, i) => (
              <li key={g} className={i === 0 ? 'text-foreground' : 'pl-4'}>
                {i === 0 ? g : `• ${g}`}
              </li>
            ))}
          </ul>
        ) : null}

        {research.tickers.length ? (
          <div className={`grid gap-4 ${compare ? '@2xl:grid-cols-2' : ''}`}>
            {research.tickers.map((t, i) => (
              <CompanyCard key={t.symbol} t={t} winners={research.winnerByMetric} compare={compare} index={i} />
            ))}
          </div>
        ) : null}

        <p className="text-[11px] text-dim">
          Prices and charts from Yahoo Finance; growth, margin and P/E from Financial Modeling Prep where available. For
          learning, not a recommendation to buy or sell.
        </p>
      </div>
    </Panel>
  );
}

/** Compact version for the floating mini window. */
export function ResearchMini({ research }: { research: Research }) {
  return (
    <section className="panel p-4">
      <div className="eyebrow mb-1">Research</div>
      <h2 className="mb-2 text-base">“{research.question}”</h2>
      <p className="mb-3 text-sm leading-relaxed text-muted">{research.message ?? research.verdict}</p>
      <ul className="divide-y divide-border text-sm">
        {research.tickers.map((t) => (
          <li key={t.symbol} className="py-2">
            <div className="flex items-center justify-between gap-3">
              <span className="min-w-0 truncate">
                <span className="font-medium">{t.name}</span>
                <span className="ml-2 text-dim">{t.symbol}</span>
              </span>
              <span className="shrink-0 tabular-nums text-muted">{money(t.price)}</span>
            </div>
            <div className="mt-1 flex flex-wrap gap-x-3 text-[11px] text-dim">
              <span>Growth {pct(t.revenueGrowth)}</span>
              <span>Margin {pct(t.margin)}</span>
              <span>P/E {t.pe > 0 ? number(t.pe) : '—'}</span>
              {t.chart ? <span className={TREND[t.chart.trend].className.split(' ').at(-1)}>{TREND[t.chart.trend].label}</span> : null}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
