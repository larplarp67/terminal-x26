# terminal-x26 for VoiceOS

A VoiceOS plugin that answers market questions with live data from the terminal-x26 web app and drives your open dashboard.

| Say | VoiceOS shows | Your open dashboard |
| --- | --- | --- |
| "How is the market today?" | Indexes, market status, latest headlines | Refreshes indexes and headlines, scrolls to them |
| "Pull up my portfolio" | Total value, today / past month / past year, holdings | Scrolls to My portfolio with 1W/1M/3M/1Y stats |
| "Add 3 shares of Apple to my portfolio" / "I sold 1 Nvidia" / "Remove Tesla" | What changed, then the updated portfolio | Updates My portfolio |
| "How is Tesla doing today?" | Price, 52-week range, market cap | Shows the quote |
| "How has Apple done this year?" | Line chart and change | Switches the trend chart |
| "What are today's biggest losers?" | List | Switches the movers panel |
| "What's the latest market news?" / "What's trending?" | List | Shows headlines / trending |

## How it connects

```
You speak → VoiceOS (Agent Mode)
          → https://terminal-x26.vercel.app/api/mcp  (tools, live Yahoo Finance data)
             with "Authorization: Bearer <your link code>"
          → Upstash Redis: "show the portfolio" for your link code (kept 10 minutes)
          → your dashboard tab polls /api/link every 4 s and switches panels
```

VoiceOS's own AI picks a tool and speaks the answer. The web app's AI assistant isn't involved, so this works even before AI Gateway is set up.

Keep the dashboard window on screen while you talk. A browser tab can't bring itself to the front, and Chrome pauses a tab that's minimized or fully covered by another window. A paused dashboard switches as soon as you bring it back (within 10 minutes), and VoiceOS is told whether a dashboard was on screen, so it can say so.

## Install (VoiceOS desktop app)

1. In VoiceOS: **Apps → App Store → Custom → Build anything → Create**.
2. Paste `https://terminal-x26.vercel.app/api/mcp` and press **Generate**. VoiceOS says "Terminal X26 connected, 8 actions are ready" and lists it under **My Apps**.
3. Open the dashboard at https://terminal-x26.vercel.app → **My portfolio** → **Connect VoiceOS or another device** → **Copy for VoiceOS**. This copies `Bearer <your link code>`.
4. In VoiceOS: **My Apps → Terminal X26 → Edit**, paste into **Authorization (optional)**, and **Save**.
5. Keep the dashboard open in your browser, hold your Agent Mode shortcut and say "Pull up my portfolio".

Market questions work without step 3–4; your portfolio and dashboard switching need the code. The link code is private: anyone with it can see your holdings.

## Alternative: local bridge

`voiceos.integration.json` and `bridge.mjs` package the same tools as a local integration (with voice intents, speech vocabulary and a link-code setup field) for VoiceOS builds that offer **Install from folder**, or the **Command** tab in an app's settings (`node <path>\bridge.mjs`, Node.js 18+). The bridge reads the code from `TERMINAL_X26_LINK_CODE` and the address from `TERMINAL_X26_URL`.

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
