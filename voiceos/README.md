# terminal-x26 for VoiceOS

A VoiceOS plugin that answers market questions with the terminal-x26 dashboard's own assistant and live data, and drives your open dashboard.

Questions go through `ask_terminal_x26`: VoiceOS passes your exact words to the same AI assistant the dashboard chat uses, speaks its answer, and the question and answer (with its tiles and charts) appear in the dashboard chat. This needs AI Gateway to be set up on Vercel; until then VoiceOS falls back to the direct tools below and writes the answer itself.

| Say | VoiceOS shows | Your open dashboard |
| --- | --- | --- |
| Any market or portfolio question | The assistant's answer | The same question and answer in the chat, plus the panels it used |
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

For `ask_terminal_x26` the web app's AI assistant writes the answer. For the other tools VoiceOS's own AI reads the data and speaks, so those work even before AI Gateway is set up.

### Pulling up the dashboard

A browser tab can't bring itself to the front, and Chrome pauses a tab that's minimized or fully covered by another window. So install the dashboard as its own app: in Chrome, open https://terminal-x26.vercel.app and press **Install app** at the top (or **⋮ → Cast, save and share → Install page as app**). It appears in the Start menu as **terminal x26**. When no dashboard is on screen, every tool tells VoiceOS to open that app, and you can also say "Open terminal x26". The window catches up on anything you asked in the last 10 minutes as soon as it's in front.

To keep it in view while you work in other windows, press **Pop out** (Chrome and Edge on a computer). A small window stays on top of everything and shows whatever VoiceOS pulled up last: your question and answer, your portfolio, a quote, a chart or today's movers. It keeps following VoiceOS while the main dashboard is covered or minimized; close it with the button or its ✕.

## Install (VoiceOS desktop app)

1. In VoiceOS: **Apps → App Store → Custom → Build anything → Create**.
2. Paste `https://terminal-x26.vercel.app/api/mcp` and press **Generate**. VoiceOS says "Terminal X26 connected, 9 actions are ready" and lists it under **My Apps**.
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
