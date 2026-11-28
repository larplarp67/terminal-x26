// VoiceOS "glance" cards (docs.voiceos.com/integrations/reference/glance-blocks).
// A tool result's JSON may carry { _voiceos_glance: { blocks } }; VoiceOS strips it before its
// model reads the result and draws the blocks in the notch. Rules: 1-3 blocks, at most one chart,
// every string non-empty and within its length limit. Invalid blocks are dropped, so clamp here.

export type Tone = 'neutral' | 'good' | 'bad';

type Glyph = 'chart' | 'dollar' | 'list' | 'star' | 'sparkle' | 'file' | 'clock';

export type GlanceBlock =
  | { type: 'header'; icon?: Glyph; title: string; trailing?: string }
  | { type: 'stats'; items: { label: string; value: string; delta?: string; tone?: Tone }[] }
  | { type: 'line'; title?: string; points: number[]; start?: string; end?: string; unit?: string; tone?: Tone }
  | {
      type: 'list';
      header?: string;
      rows: { title: string; subtitle?: string; trailing?: string; badge?: { text: string; tone?: Tone } }[];
    }
  | { type: 'keyValue'; pairs: [string, string][] };

/** Trim and clamp to `max` chars; VoiceOS drops blocks with empty or over-long strings. */
export const clip = (text: string, max: number) => {
  const t = text.replace(/\s+/g, ' ').trim();
  return t.length <= max ? t : `${t.slice(0, max - 1).trimEnd()}…`;
};

export const toneOf = (n: number | null | undefined): Tone =>
  n == null || n === 0 ? 'neutral' : n > 0 ? 'good' : 'bad';

export const delta = (pct: number | null | undefined) =>
  pct == null ? undefined : clip(`${pct > 0 ? '+' : ''}${pct.toFixed(2)}%`, 12);

/** MCP tool result: JSON for the VoiceOS model, plus a glance card it never sees. */
export function glanceResult(data: unknown, blocks: GlanceBlock[]) {
  const payload = { ...(data as object), _voiceos_glance: { blocks: blocks.slice(0, 3) } };
  return { content: [{ type: 'text' as const, text: JSON.stringify(payload) }] };
}
