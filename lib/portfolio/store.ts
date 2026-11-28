import 'server-only';
import { createHash, randomUUID } from 'node:crypto';
import { Redis } from '@upstash/redis';
import { CODE_PATTERN, type DashboardCommand, type Holding, type LinkMessage } from './types';

// Upstash Redis (Vercel Marketplace). Keys use a hash of the link code, so the database never
// stores the code itself. Portfolios expire a year after the last change; dashboard commands
// from VoiceOS live for two minutes.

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

/** Ask any dashboard open with this code to show something. */
export async function pushCommand(code: string, command: DashboardCommand): Promise<void> {
  const message: LinkMessage = { id: randomUUID(), at: new Date().toISOString(), command };
  await redis().set(`link:${keyFor(code)}`, message, { ex: 120 });
}

export async function latestCommand(code: string): Promise<LinkMessage | null> {
  return (await redis().get<LinkMessage>(`link:${keyFor(code)}`)) ?? null;
}
