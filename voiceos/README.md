# terminal-x26 for VoiceOS

A VoiceOS plugin that answers market questions with live data from the terminal-x26 web app and drives your open dashboard.

| Say | VoiceOS shows | Your open dashboard |
| --- | --- | --- |
| "How is the market today?" | Indexes, market status, latest headlines | Refreshes indexes and headlines, scrolls to them |
| "Pull up my portfolio" | Total value, today / past month / past year, holdings | Scrolls to My portfolio with 1W/1M/3M/1Y stats |
| "How is Tesla doing today?" | Price, 52-week range, market cap | Shows the quote |
| "How has Apple done this year?" | Line chart and change | Switches the trend chart |
| "What are today's biggest losers?" | List | Switches the movers panel |
| "What's the latest market news?" / "What's trending?" | List | Shows headlines / trending |

## How it connects

```
You speak → VoiceOS (Agent Mode) → bridge.mjs (runs on your computer)
          → https://terminal-x26.vercel.app/api/mcp  (tools, live Yahoo Finance data)
          → Upstash Redis: "show the portfolio" for your link code
          → your dashboard tab polls /api/link every 4 s and switches panels
```

VoiceOS's own AI picks a tool and speaks the answer. The web app's AI assistant isn't involved, so this works even before AI Gateway is set up.

## Install

1. Install [Node.js](https://nodejs.org) 18 or newer (`node --version` to check). VoiceOS runs `node bridge.mjs`.
2. Open the dashboard at https://terminal-x26.vercel.app → **My portfolio** → **Connect VoiceOS or another device** → **Copy** your link code.
3. In VoiceOS: **Settings → Agent Mode → Integrations → Install from folder**, and pick this `voiceos` folder.
4. When VoiceOS asks for **Dashboard link code**, paste the code. Leave **Dashboard address** as it is.
5. Keep the dashboard open in your browser and say "Pull up my portfolio".

After editing files here, press **Reload** on the integration in VoiceOS.

The link code is private: anyone with it can see your holdings. Market questions work without a code; portfolio and dashboard switching need it.

## Local testing

Run the app with `npm run dev`, set **Dashboard address** to `http://localhost:3000`, and add `localhost` to `permissions[0].domains` in `voiceos.integration.json`. You can also drive the bridge by hand:

```powershell
$env:TERMINAL_X26_URL = 'http://localhost:3000'
'{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"market_overview","arguments":{}}}' | node bridge.mjs
```

## Files

| File | Purpose |
| --- | --- |
| `voiceos.integration.json` | Manifest: tools, voice intents, speech vocabulary, the link-code setting |
| `bridge.mjs` | Zero-dependency stdio ↔ HTTP MCP bridge that adds the link code header |
| `icon.svg` | Plugin icon |

The tool list must match `app/api/mcp/route.ts`. When you add a tool there, add it to the manifest too.
