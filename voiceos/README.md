# project T3M for VoiceOS

A VoiceOS plugin that answers market questions with the project T3M dashboard's own assistant and live data, runs stock research with Nick's analyst, and drives your open dashboard.

General questions go through `ask_project_t3m`: VoiceOS passes your exact words to the same AI assistant the dashboard chat uses, speaks its answer, and the question and answer (with its tiles and charts) appear in the dashboard chat. This needs AI Gateway to be set up on Vercel; until then VoiceOS falls back to the direct tools below and writes the answer itself.

Research questions go through `research_stocks`, which runs Nick's analyst (`POST /api/analyze` in `src/index.ts`) and opens a **Research** panel at the top of the dashboard. It doesn't need AI Gateway.

| Say | VoiceOS shows | Your open dashboard |
| --- | --- | --- |
| Any market or portfolio question | The assistant's answer | The same question and answer in the chat, plus the panels it used |
| "Compare Apple and Microsoft" / "Should I invest in Nvidia?" / "Research Shopify" | The verdict and each company's numbers | Research panel: price, revenue growth, profit margin, P/E (best of each marked), strengths and risks, a 6-month chart with trend, RSI, support and resistance |
| "Now add Google" / "Which one is cheaper?" | The updated comparison | Research panel with the companies from the last research plus the new one |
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
          → https://terminal-x26.vercel.app/api/mcp  (tools, live Yahoo Finance data, Nick's research)
             with "Authorization: Bearer <your link code>"
          → Upstash Redis: "show the portfolio" for your link code (kept 10 minutes)
          → your dashboard polls /api/link every 4 s and switches panels
```

The web address keeps the old name (`terminal-x26.vercel.app`) so existing VoiceOS setups and the installed app keep working.

For `ask_project_t3m` the web app's AI assistant writes the answer. For the other tools VoiceOS's own AI reads the data and speaks, so those work even before AI Gateway is set up.

### Pulling up the dashboard

A browser tab can't bring itself to the front, and Chrome pauses a tab that's minimized or fully covered by another window. So install the dashboard as its own app: in Chrome, open https://terminal-x26.vercel.app and press **Install app** at the top (or **⋮ → Cast, save and share → Install page as app**). It appears in the Start menu as **project T3M**. When no dashboard is on screen, every tool tells VoiceOS to open that app, and you can also say "Open project T3M". The window catches up on anything you asked in the last 10 minutes as soon as it's in front.

Installed it before the rename? It's the same app. Chrome shows the new name after you approve its "app update" prompt; until then it's still called **terminal x26** in the Start menu, and VoiceOS is told both names.

To keep it in view while you work in other windows, press **Pop out** (Chrome and Edge on a computer). A small window stays on top of everything and shows whatever VoiceOS pulled up last: your question and answer, research, your portfolio, a quote, a chart or today's movers. It keeps following VoiceOS while the main dashboard is covered or minimized; close it with the button or its ✕.

## Install (VoiceOS desktop app)

Do this once on each computer that has VoiceOS (Windows or Mac). Nothing is installed from this repo: VoiceOS talks to the web app at `https://terminal-x26.vercel.app`, so a computer only needs VoiceOS, Chrome (or Edge) and an internet connection. The dashboard shows the same steps, with copy buttons, under **My portfolio → Set up VoiceOS on this computer**.

1. Open https://terminal-x26.vercel.app in Chrome on that computer and press **Install app** at the top. It appears as **project T3M** in the Start menu (Windows) or Launchpad (Mac).
2. In VoiceOS: **Apps → App Store → Custom → Build anything → Create**. Paste `https://terminal-x26.vercel.app/api/mcp` and press **Generate**. VoiceOS says it's connected with 10 actions and lists it under **My Apps**. Name it **project T3M**.
3. In the dashboard: **My portfolio → Set up VoiceOS on this computer → Copy for VoiceOS**. This copies `Bearer <your link code>`.
4. In VoiceOS: **My Apps → project T3M → Edit**, paste into **Authorization (optional)**, and **Save**.
5. Keep the dashboard open, hold your Agent Mode shortcut and say "Pull up my portfolio".

Market questions and research work without steps 3–4; your portfolio and dashboard switching need the code. The link code is private: anyone with it can see your holdings.

### Several computers or students

- **Each browser has its own link code and portfolio.** A classmate who sets this up on their computer gets their own empty portfolio; nothing is shared.
- **VoiceOS and the dashboard must use the same code.** Copy it from the dashboard on the same computer (step 3). If VoiceOS has another computer's code, it reads and switches that computer's dashboard instead.
- **Same portfolio on two computers:** on the second one, paste the first computer's code into **Link code from another computer**, press **Use**, then copy it into that computer's VoiceOS again (steps 3–4). Both dashboards then follow either computer's VoiceOS.
- **Dashboard doesn't switch?** If VoiceOS says the dashboard is an older version, click into the dashboard window and press Ctrl+R (Cmd+R on a Mac) once. Newer versions update themselves after each deploy.

## Alternative: local bridge

`voiceos.integration.json` and `bridge.mjs` package the same tools as a local integration (with voice intents, speech vocabulary and a link-code setup field) for VoiceOS builds that offer **Install from folder**, or the **Command** tab in an app's settings (`node <path>\bridge.mjs`, Node.js 18+). The bridge reads the code from `TERMINAL_X26_LINK_CODE` and the address from `TERMINAL_X26_URL` (names kept from before the rename).

## Local testing

Run the app with `npm run dev`, set **Dashboard address** to `http://localhost:3000`, and add `localhost` to `permissions[0].domains` in `voiceos.integration.json`. You can also drive the bridge by hand:

```powershell
$env:TERMINAL_X26_URL = 'http://localhost:3000'
'{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"market_overview","arguments":{}}}' | node bridge.mjs
```

Locally, research uses Nick's sample figures for growth, margin and P/E unless `FMP_API_KEY` is set; production has it.

## Files

| File | Purpose |
| --- | --- |
| `voiceos.integration.json` | Manifest: tools, voice intents, speech vocabulary, the link-code setting |
| `bridge.mjs` | Zero-dependency stdio ↔ HTTP MCP bridge that adds the link code header |
| `icon.svg` | Plugin icon |

The tool list must match `app/api/mcp/route.ts`. When you add a tool there, add it to the manifest too.
