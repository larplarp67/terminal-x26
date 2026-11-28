/**
 * The git commit this code was built from, baked into both the page and the server at build time
 * (next.config.ts). An open dashboard compares it with the server's on every poll and reloads
 * itself after a deploy, so it never runs code that can't show a new kind of VoiceOS command.
 * 'unknown' outside Vercel, which turns the check off.
 */
export const APP_BUILD: string = process.env.APP_BUILD || 'unknown';
