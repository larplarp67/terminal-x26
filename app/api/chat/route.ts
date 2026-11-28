import { createAgentUIStreamResponse } from 'ai';
import { createMarketAgent } from '@/lib/agent/market-agent';
import { chatErrorMessage } from '@/lib/agent/chat-errors';
import { isValidCode } from '@/lib/portfolio/store';

// Tool calls plus streaming can take a while on slow upstreams.
export const maxDuration = 60;

export async function POST(request: Request) {
  const { messages } = await request.json();
  const code = request.headers.get('x-portfolio-code');

  return createAgentUIStreamResponse({
    agent: createMarketAgent({ portfolioCode: isValidCode(code) ? code : null }),
    uiMessages: messages,
    abortSignal: request.signal,
    onError: (error) => {
      console.error('[api/chat]', error);
      return chatErrorMessage(error);
    },
  });
}
