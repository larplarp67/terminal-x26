import 'server-only';
import { createHash, randomUUID } from 'node:crypto';
import { Redis } from '@upstash/redis';
import { CODE_PATTERN, type DashboardCommand, type Holding, type LinkMessage, type VoiceExchange } from './types';
import type { Research } from '@/lib/research/types';
import { APP_BUILD } from '@/lib/build';

// Upstash Redis (Vercel Marketplace). Keys use a hash of the link code, so the database never
// stores the code itself. Portfolios expire a year after the last change. A dashboard command
// from VoiceOS waits ten minutes, so a dashboard behind another window catches up when it's
// brought back; a short-lived "seen" key says whether a dashboard is on screen right now.

let client: Redis | null = null;
function redis(): Redis {
  client ??= Redis.fromEnv();
  return client;
}

export const isValidCode = (code: string | null | undefined): code is string => !!code && CODE_PATTERN.test(code);

const keyFor = (code: string) => createHash('sha256').update(code).digest('base64url').slice(0, 32);

const YEAR = 365 * 24 * 60 * 60;

type Stored = { holdings: Holding[]; updatedAt: string };

export async function readHoldings(code: string): Promise<Holding[]> {
  const stored = await redis().get<Stored>(`pf:${keyFor(code)}`);
  return stored?.holdings ?? [];
}

export async function writeHoldings(code: string, holdings: Holding[]): Promise<void> {
  const value: Stored = { holdings, updatedAt: new Date().toISOString() };
  await redis().set(`pf:${keyFor(code)}`, value, { ex: YEAR });
}

export const COMMAND_TTL_MINUTES = 10;
// A dashboard polls every 4 s while its tab is visible, so no poll for 15 s means none is on screen.
const SEEN_TTL = 15;

/**
 * What the student's screen shows for this code:
 * - none: no dashboard on screen
 * - current: a dashboard running this version
 * - updating: an older version that reloads itself on its next poll
 * - outdated: a version from before self-updating existed; the student has to reload it
 */
export type DashboardScreen = 'none' | 'current' | 'updating' | 'outdated';

const BUILD_PATTERN = /^[\w.-]{1,64}$/;

function screenFor(seen: unknown): DashboardScreen {
  if (seen == null) return 'none';
  // Stored as "b:<build>" (a bare commit hash could be read back as a number).
  const build = typeof seen === 'string' && seen.startsWith('b:') ? seen.slice(2) : 'old';
  if (build === 'old') return 'outdated';
  if (build === 'unknown' || APP_BUILD === 'unknown' || build === APP_BUILD) return 'current';
  return 'updating';
}

/** Ask any dashboard open with this code to show something, and say what's on screen. */
export async function pushCommand(code: string, command: DashboardCommand): Promise<{ screen: DashboardScreen }> {
  const key = keyFor(code);
  const message: LinkMessage = { id: randomUUID(), at: new Date().toISOString(), command };
  const [, seen] = await redis()
    .pipeline()
    .set(`link:${key}`, message, { ex: COMMAND_TTL_MINUTES * 60 })
    .get(`seen:${key}`)
    .exec<[unknown, unknown]>();
  return { screen: screenFor(seen) };
}

/**
 * A visible dashboard's poll: the latest command, and a note that this dashboard is on screen
 * and which version it runs (`build`, from its x-app-build header; pages too old to send one
 * count as 'old').
 */
export async function pollCommand(code: string, build: string | null): Promise<LinkMessage | null> {
  const key = keyFor(code);
  const seen = build == null ? 'old' : BUILD_PATTERN.test(build) ? build : 'unknown';
  const [message] = await redis()
    .pipeline()
    .get<LinkMessage>(`link:${key}`)
    .set(`seen:${key}`, `b:${seen}`, { ex: SEEN_TTL })
    .exec<[LinkMessage | null, unknown]>();
  return message ?? null;
}

// The last few questions asked by voice, newest first, kept as long as dashboard commands.
const VOICE_KEEP = 5;

export async function saveVoiceExchange(code: string, exchange: VoiceExchange): Promise<void> {
  const key = `vx:${keyFor(code)}`;
  await redis()
    .pipeline()
    .lpush(key, exchange)
    .ltrim(key, 0, VOICE_KEEP - 1)
    .expire(key, COMMAND_TTL_MINUTES * 60)
    .exec();
}

/** The latest research asked for by voice, kept as long as dashboard commands (also used for follow-ups). */
export async function saveResearch(code: string, research: Research): Promise<void> {
  await redis().set(`rs:${keyFor(code)}`, research, { ex: COMMAND_TTL_MINUTES * 60 });
}

export async function latestResearch(code: string): Promise<Research | null> {
  return (await redis().get<Research>(`rs:${keyFor(code)}`)) ?? null;
}

/** Oldest first, so the dashboard can append them to its chat in order. */
export async function recentVoiceExchanges(code: string): Promise<VoiceExchange[]> {
  const items = await redis().lrange<VoiceExchange>(`vx:${keyFor(code)}`, 0, VOICE_KEEP - 1);
  return items.reverse();
}
