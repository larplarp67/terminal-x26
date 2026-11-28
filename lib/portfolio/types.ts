// Shared (browser + server) portfolio and dashboard-link shapes.

import type { MarketAgentUIMessage } from '@/lib/agent/market-agent';

export type Holding = { symbol: string; shares: number };

export const PORTFOLIO_RANGES = ['1w', '1m', '3m', '1y'] as const;
export type PortfolioRange = (typeof PORTFOLIO_RANGES)[number];

export const MAX_HOLDINGS = 20;

/** A private, random link code: 22+ URL-safe characters. Anyone with it can see the portfolio. */
export const CODE_PATTERN = /^[A-Za-z0-9_-]{22,64}$/;

export type PeriodReturn = {
  range: PortfolioRange;
  startValue: number;
  change: number;
  changePercent: number | null;
};

export type HoldingPerformance = {
  symbol: string;
  name: string;
  type: string;
  shares: number;
  price: number | null;
  currency: string | null;
  value: number | null;
  dayChange: number | null;
  dayChangePercent: number | null;
  /** Percent change of this holding's price over each period. */
  returns: Record<PortfolioRange, number | null>;
};

export type PortfolioPerformance = {
  holdings: HoldingPerformance[];
  totalValue: number;
  dayChange: number;
  dayChangePercent: number | null;
  periods: PeriodReturn[];
  /** Daily total value for about a year (only in the full API response, not tool results). */
  series?: { t: string; close: number }[];
  /** True when holdings trade in different currencies, so totals mix currencies. */
  mixedCurrency: boolean;
  source: 'Yahoo Finance';
  asOf: string;
};

/** What VoiceOS (or another device) asked the open dashboard to show. */
export type DashboardCommand =
  | { kind: 'portfolio' }
  | { kind: 'market' }
  | { kind: 'history'; symbol: string; range: '1w' | '1m' | '3m' | '6m' | '1y' | '5y' }
  | { kind: 'quote'; symbols: string[] }
  | { kind: 'news'; query: string | null }
  | { kind: 'movers'; moverKind: 'gainers' | 'losers' | 'most_active' }
  | { kind: 'trending' }
  /** A question asked by voice was answered; fetch the recent voice exchanges and show them in the chat. */
  | { kind: 'chat' }
  /** Nick's stock research ran; fetch it with /api/link?research=1 and show the Research panel. */
  | { kind: 'research' };

export type LinkMessage = { id: string; at: string; command: DashboardCommand };

/** A question asked through VoiceOS and the dashboard assistant's answer, as chat messages. */
export type VoiceExchange = { id: string; at: string; messages: MarketAgentUIMessage[] };
