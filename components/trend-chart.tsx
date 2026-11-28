'use client';

import { useId, useMemo, useState, type PointerEvent } from 'react';
import type { PricePoint } from '@/lib/market/types';
import { axisDate, money, pointDate } from '@/lib/format';

// Smooth line chart drawn in a 0..W x 0..H box and stretched to fit. Strokes use
// non-scaling-stroke so they stay crisp; dots and labels are HTML so they never distort.
const W = 640;
const H = 220;
const PAD_Y = 16;

const tickFmt = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const tickFmtSmall = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });

/** Catmull-Rom spline through every point, emitted as cubic Béziers. */
function smoothPath(xs: number[], ys: number[]): string {
  let d = `M${xs[0].toFixed(1)},${ys[0].toFixed(1)}`;
  for (let i = 0; i < xs.length - 1; i++) {
    const x0 = xs[i - 1] ?? xs[i];
    const y0 = ys[i - 1] ?? ys[i];
    const x3 = xs[i + 2] ?? xs[i + 1];
    const y3 = ys[i + 2] ?? ys[i + 1];
    const c1x = xs[i] + (xs[i + 1] - x0) / 6;
    const c1y = ys[i] + (ys[i + 1] - y0) / 6;
    const c2x = xs[i + 1] - (x3 - xs[i]) / 6;
    const c2y = ys[i + 1] - (y3 - ys[i]) / 6;
    d += `C${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${xs[i + 1].toFixed(1)},${ys[i + 1].toFixed(1)}`;
  }
  return d;
}

function geometry(points: PricePoint[]) {
  const values = points.map((p) => p.close);
  let min = Infinity;
  let max = -Infinity;
  for (const v of values) {
    if (v < min) min = v;
    if (v > max) max = v;
  }
  const span = max - min || Math.abs(max) * 0.01 || 1;
  const lo = min - span * 0.08;
  const hi = max + span * 0.08;
  const toY = (v: number) => PAD_Y + (1 - (v - lo) / (hi - lo)) * (H - PAD_Y * 2);
  const xs = values.map((_, i) => (i / (values.length - 1)) * W);
  const ys = values.map(toY);
  const line = smoothPath(xs, ys);
  const fmt = hi - lo > 20 ? tickFmt : tickFmtSmall;
  const ticks = [0, 1, 2, 3].map((i) => {
    const v = hi - ((hi - lo) * (i + 0.5)) / 4;
    return { y: toY(v), label: fmt.format(v) };
  });
  return { xs, ys, line, area: `${line}L${W},${H}L0,${H}Z`, ticks };
}

export function TrendChart({
  points,
  range,
  currency,
  label,
}: {
  points: PricePoint[];
  range: string;
  currency: string | null;
  label: string;
}) {
  const gradientId = `trend${useId().replace(/[^\w-]/g, '')}`;
  const [hover, setHover] = useState<number | null>(null);
  const geo = useMemo(() => (points.length > 1 ? geometry(points) : null), [points]);

  if (!geo) {
    return <div className="grid h-56 place-items-center text-sm text-muted sm:h-64">No chart data for this period.</div>;
  }

  const n = points.length;
  const active = hover ?? n - 1;
  const left = (geo.xs[active] / W) * 100;
  const top = (geo.ys[active] / H) * 100;
  const labelIdx = [0, Math.round((n - 1) / 3), Math.round(((n - 1) * 2) / 3), n - 1];

  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const f = (e.clientX - rect.left) / rect.width;
    setHover(Math.max(0, Math.min(n - 1, Math.round(f * (n - 1)))));
  };

  return (
    <div>
      <div className="flex gap-3">
        <div
          role="img"
          aria-label={label}
          className="relative h-56 flex-1 touch-pan-y sm:h-64"
          onPointerMove={onMove}
          onPointerDown={onMove}
          onPointerLeave={() => setHover(null)}
        >
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
            {geo.ticks.map((t) => (
              <line
                key={t.label}
                x1="0"
                x2={W}
                y1={t.y}
                y2={t.y}
                stroke="var(--border)"
                strokeDasharray="2 5"
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </svg>
          {/* The line and its fill draw in from the left each time a new chart mounts. */}
          <svg
            viewBox={`0 0 ${W} ${H}`}
            preserveAspectRatio="none"
            className="chart-reveal absolute inset-0 h-full w-full overflow-visible"
          >
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.28" />
                <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
              </linearGradient>
            </defs>
            <path d={geo.area} fill={`url(#${gradientId})`} />
            <path
              d={geo.line}
              fill="none"
              stroke="var(--accent)"
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
              style={{ filter: 'drop-shadow(0 6px 14px rgba(157, 136, 255, 0.35))' }}
            />
          </svg>

          {hover !== null ? (
            <div
              className="pointer-events-none absolute inset-y-0 w-px bg-gradient-to-b from-transparent via-silver/40 to-transparent transition-[left] duration-200 ease-out motion-reduce:transition-none"
              style={{ left: `${left}%` }}
            />
          ) : null}

          <div
            className="fade-in-late pointer-events-none absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-background bg-accent shadow-[0_0_0_6px_rgba(182,165,255,0.18)] transition-[left,top] duration-200 ease-out motion-reduce:transition-none"
            style={{ left: `${left}%`, top: `${top}%` }}
          />

          {hover !== null ? (
            <div
              className="pointer-events-none absolute z-10 whitespace-nowrap rounded-full bg-foreground px-3 py-1.5 text-center text-background shadow-lg transition-[left,top] duration-200 ease-out motion-reduce:transition-none"
              style={{ left: `${Math.min(88, Math.max(12, left))}%`, top: `${top}%`, transform: 'translate(-50%, calc(-100% - 14px))' }}
            >
              <div className="tabular text-xs font-semibold">{money(points[active].close, currency)}</div>
              <div className="text-[10px] opacity-70">{pointDate(points[active].t, range)}</div>
            </div>
          ) : null}
        </div>

        <div className="relative hidden w-14 shrink-0 sm:block" aria-hidden>
          {geo.ticks.map((t) => (
            <span
              key={t.label}
              className="tabular absolute right-0 -translate-y-1/2 text-[11px] text-dim"
              style={{ top: `${(t.y / H) * 100}%` }}
            >
              {t.label}
            </span>
          ))}
        </div>
      </div>

      <div className="mt-3 flex justify-between pr-0 text-[11px] text-dim sm:pr-[4.25rem]" aria-hidden>
        {labelIdx.map((i, k) => (
          <span key={k}>{axisDate(points[i].t, range)}</span>
        ))}
      </div>
    </div>
  );
}
