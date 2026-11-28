'use client';

import { useEffect, useRef, useState } from 'react';

const intFmt = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const DURATION = 750;

type Tween = { from: number; target: number; current: number };

/**
 * Large light numeral with dimmed decimals, e.g. 7,297.49. When the value changes (a live
 * price refresh, a holding added by voice) it counts from the old value to the new one and
 * flashes green or red. Frames come from the window the number is in, so it also animates in
 * the pop-out window.
 */
export function BigNumber({ value, prefix = '', className = '' }: { value: number | null; prefix?: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [last, setLast] = useState(value);
  const [tween, setTween] = useState<Tween | null>(null);

  // A new value starts counting from what's on screen now, in the same render, so the new
  // number never flashes up before the count begins.
  if (value !== last) {
    setLast(value);
    const shownNow = tween ? tween.current : last;
    setTween(value != null && shownNow != null && shownNow !== value ? { from: shownNow, target: value, current: shownNow } : null);
  }

  const from = tween?.from;
  const target = tween?.target;
  useEffect(() => {
    if (from == null || target == null) return;
    const el = ref.current;
    const doc = el?.ownerDocument;
    const win = doc?.defaultView;
    const finish = () => setTween(null);
    if (!el || !win || win.matchMedia('(prefers-reduced-motion: reduce)').matches || doc.visibilityState !== 'visible') {
      const id = setTimeout(finish, 0);
      return () => clearTimeout(id);
    }

    const tint = getComputedStyle(el).getPropertyValue(target > from ? '--up' : '--down').trim();
    if (tint) el.animate([{ color: tint }, { color: getComputedStyle(el).color }], { duration: 1400, easing: 'ease-out' });

    const start = win.performance.now();
    let frame = 0;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / DURATION);
      if (t >= 1) return finish();
      const eased = 1 - (1 - t) ** 3;
      setTween({ from, target, current: from + (target - from) * eased });
      frame = win.requestAnimationFrame(step);
    };
    frame = win.requestAnimationFrame(step);
    // Frames stop while the window is hidden; land on the real value regardless.
    const safety = win.setTimeout(finish, DURATION + 250);
    return () => {
      win.cancelAnimationFrame(frame);
      win.clearTimeout(safety);
    };
  }, [from, target]);

  if (value == null) return <span className={`text-dim ${className}`}>—</span>;
  const shown = tween ? tween.current : value;
  const fixed = Math.abs(shown).toFixed(2);
  const [, decimals] = fixed.split('.');
  const whole = intFmt.format(Math.trunc(Math.abs(shown)));
  return (
    <span ref={ref} className={`tabular font-light tracking-tight ${className}`}>
      {shown < 0 ? '−' : ''}
      {prefix}
      {whole}
      <span className="text-dim">.{decimals}</span>
    </span>
  );
}
