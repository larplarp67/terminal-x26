// Formatting helpers shared by the UI cards. Hoisted formatters avoid re-creating Intl objects.

const compactFmt = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 });
const numberFmt = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const moneyFmts = new Map<string, Intl.NumberFormat>();

export function money(value: number | null, currency: string | null = 'USD'): string {
  if (value == null) return '—';
  const code = currency || 'USD';
  let fmt = moneyFmts.get(code);
  if (!fmt) {
    try {
      fmt = new Intl.NumberFormat('en-US', { style: 'currency', currency: code, maximumFractionDigits: value < 1 ? 4 : 2 });
    } catch {
      fmt = numberFmt;
    }
    moneyFmts.set(code, fmt);
  }
  return fmt.format(value);
}

export const number = (value: number | null) => (value == null ? '—' : numberFmt.format(value));

export const compact = (value: number | null, prefix = '') =>
  value == null ? '—' : `${prefix}${compactFmt.format(value)}`;

export function percent(value: number | null, { sign = true } = {}): string {
  if (value == null) return '—';
  const s = sign && value > 0 ? '+' : '';
  return `${s}${value.toFixed(2)}%`;
}

export function signedNumber(value: number | null): string {
  if (value == null) return '—';
  return `${value > 0 ? '+' : ''}${numberFmt.format(value)}`;
}

/** Tailwind text color for a gain, loss, or flat move. */
export function trendClass(value: number | null): string {
  if (value == null || value === 0) return 'text-muted';
  return value > 0 ? 'text-up' : 'text-down';
}

const rtf = new Intl.RelativeTimeFormat('en-US', { numeric: 'auto' });

export function timeAgo(iso: string | null): string {
  if (!iso) return '';
  const diffSeconds = (new Date(iso).getTime() - Date.now()) / 1000;
  const steps: [Intl.RelativeTimeFormatUnit, number][] = [
    ['day', 86_400],
    ['hour', 3_600],
    ['minute', 60],
  ];
  for (const [unit, size] of steps) {
    if (Math.abs(diffSeconds) >= size) return rtf.format(Math.round(diffSeconds / size), unit);
  }
  return 'just now';
}

const shortDateFmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
export const shortDate = (iso: string | null) => (iso ? shortDateFmt.format(new Date(iso)) : '');

// Market times are shown in New York time so the server render and the browser agree.
const ET = 'America/New_York';
const marketTimeFmt = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  timeZone: ET,
});
export const marketTime = (iso: string | null) => (iso ? `${marketTimeFmt.format(new Date(iso))} ET` : '');

const longDateFmt = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: ET });
export const longDate = (iso: string | null) => (iso ? longDateFmt.format(new Date(iso)) : '');

const axisDayFmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: ET });
const axisMonthFmt = new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric', timeZone: ET });
const pointDayFmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: ET });
const pointHourFmt = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  timeZone: ET,
});

/** Short label for a chart's x axis. */
export const axisDate = (iso: string, range: string) =>
  (range === '1y' || range === '5y' ? axisMonthFmt : axisDayFmt).format(new Date(iso));

/** Full label for one point on a chart (tooltip). */
export const pointDate = (iso: string, range: string) =>
  range === '1w' ? `${pointHourFmt.format(new Date(iso))} ET` : pointDayFmt.format(new Date(iso));

const RANGE_LABELS: Record<string, string> = {
  '1w': 'past week',
  '1m': 'past month',
  '3m': 'past 3 months',
  '6m': 'past 6 months',
  '1y': 'past year',
  '5y': 'past 5 years',
};
export const rangeLabel = (range: string) => RANGE_LABELS[range] ?? range;

const TYPE_LABELS: Record<string, { label: string; hint: string }> = {
  EQUITY: { label: 'Stock', hint: 'A small piece of ownership in one company.' },
  ETF: { label: 'ETF', hint: 'A fund that holds many investments and trades like a stock.' },
  MUTUALFUND: { label: 'Mutual fund', hint: 'A pool of money invested by a manager; priced once a day.' },
  INDEX: { label: 'Index', hint: 'A scoreboard that tracks a group of stocks. You can’t buy it directly.' },
  CRYPTOCURRENCY: { label: 'Crypto', hint: 'A digital currency. Prices can swing a lot.' },
  FUTURE: { label: 'Future', hint: 'A contract to buy or sell something later. Advanced and risky.' },
};

export const assetType = (type: string) => TYPE_LABELS[type] ?? { label: type.toLowerCase(), hint: '' };

export function marketStateLabel(state: string | null): { label: string; open: boolean } {
  switch (state) {
    case 'REGULAR':
      return { label: 'Market open', open: true };
    case 'PRE':
    case 'PREPRE':
      return { label: 'Pre-market', open: false };
    case 'POST':
    case 'POSTPOST':
      return { label: 'After hours', open: false };
    case 'CLOSED':
      return { label: 'Market closed', open: false };
    default:
      return { label: 'Market status unknown', open: false };
  }
}
