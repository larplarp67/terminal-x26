// User-facing messages for chat failures. Shared by the API route (which picks one)
// and the browser (which only shows messages from this list).

export const CHAT_ERRORS = {
  setup:
    'The AI assistant isn’t switched on yet: the site owner needs to finish AI Gateway setup on Vercel. The market panels still work.',
  credits: 'The AI assistant is out of credits for now. The market panels still work.',
  busy: 'Lots of questions right now. Wait a few seconds and try again.',
  generic: 'Something went wrong getting that answer.',
} as const;

const KNOWN = new Set<string>(Object.values(CHAT_ERRORS));

export function chatErrorMessage(error: unknown): string {
  const text = error instanceof Error ? `${error.message} ${String(error.cause ?? '')}` : String(error);
  if (/credit card|customer_verification_required|unauthori[sz]ed|authentication/i.test(text)) return CHAT_ERRORS.setup;
  if (/insufficient|quota|budget|out of credits/i.test(text)) return CHAT_ERRORS.credits;
  if (/rate.?limit|too many requests|\b429\b/i.test(text)) return CHAT_ERRORS.busy;
  return CHAT_ERRORS.generic;
}

/** Message to show for an error that reached the browser. */
export function displayChatError(error: Error): { message: string; canRetry: boolean } {
  const message = KNOWN.has(error.message) ? error.message : CHAT_ERRORS.generic;
  return { message, canRetry: message === CHAT_ERRORS.busy || message === CHAT_ERRORS.generic };
}
