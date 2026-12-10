# Ekkek — OwO Cash Farm Bot

Ye OwO cash (cowoncy) farm karta hai — OwO bot ke commands (`owo hunt`, `owo sell all`, `owo daily`,
plain `owo`, `owo cash`) apne aap chala kar. **Do modes hain:**

| | **Vercel mode (serverless)** | **Gateway mode (traditional bot)** |
|---|---|---|
| Kahan chalta hai | Vercel (serverless functions) | Koi bhi always-on host (Railway/Render/VPS) |
| DC command | `/farm on`, `/farm off`, `/farm status`… (slash) | `!owo on`, `!owo off`… (prefix) |
| Control | Dashboard + slash commands | Discord messages |
| State | Supabase (har minute scheduler) | Bot process ki memory |
| Pacing | ~1 action / minute | 14–22s randomized |

> **Selfbot nahi.** Dono modes normal *bot token* se chalte hain — apna Discord user token kabhi
> kisi script me mat daalo (Discord ToS ke against hai aur account permanent ban ho sakta hai).

---

## Mode 1: Vercel (serverless) — kaise kaam karta hai

> **🟢 Deployed:** <https://ekkek-owofarm.vercel.app> (project `ekkek-owofarm`,
> Supabase project: *TurboCraft Launcher* me `owofarm_state` table,
> scheduler: Supabase pg_cron `owofarm-tick` har 1 min → `/api/tick`)

Vercel pe **persistent Discord gateway nahi chal sakta** (serverless functions short-lived hain),
isliye ye mode bina gateway ke kaam karta hai:

```
Supabase pg_cron (har 1 min) ──POST──► https://<app>.vercel.app/api/tick
                                            │
                     Discord REST se: OwO ka last reply padho → parse
                     (balance / captcha / give-error) → agla command bhejo
                     (owo hunt / owo / owo sell all / owo daily / owo cash)

Discord /farm slash ──webhook──► /api/interactions  (on/off/status/collect/test/claim)
Dashboard (index.html) ────────► /api/status + /api/toggle
State ─────────────────────────► Supabase table `owofarm_state`
```

**Vercel Hobby plan pe built-in cron sirf daily chalta hai** — isliye scheduler Supabase
`pg_cron + pg_net` se aata hai (free, har minute). Vercel Pro ho to `vercel.json` me crons bhi laga sakte ho.

### Vercel setup (deploy ke baad)

1. **Env vars Vercel project me daalo** (Settings → Environment Variables):
   `DISCORD_BOT_TOKEN`, `DISCORD_APPLICATION_ID`, `DISCORD_PUBLIC_KEY` (Developer Portal se),
   plus `OWO_BOT_ID` (recommended) — baaki (`SUPABASE_*`, `CRON_SECRET`, `TOGGLE_SECRET`) deploy ke waqt set ho chuke hote hain.
2. Env daalne ke baad **ek baar redeploy** karo (env variables deployment ke saath bind hoti hain).
3. Ek baar visit karo: `https://<app>.vercel.app/api/setup?secret=<TOGGLE_SECRET>`
   — ye slash commands register + Interactions Endpoint URL set kar deta hai.
4. Discord me: **`/farm claim`** (owner banne ke liye) → **`/farm on`** → farming start.
5. Pehle zaroor **`/farm test`** chalao (OwO tumhare bot ko reply karta hai ya nahi).

### Slash commands (Vercel mode)

| Command | Kaam |
|---|---|
| `/farm claim` | Pehli baar apne aap ko owner banao |
| `/farm on [channel]` | Farming ON (default: jahan command chalai) |
| `/farm off` | Farming band (ya captcha se resume bhi) |
| `/farm status` | State, balance, earnings, errors |
| `/farm test` | OwO reply check (25s poll) |
| `/farm collect [user] [amount]` | OwO cash `owo give` se transfer |

Dashboard: `https://<app>.vercel.app/` — secret daalo → status + ON/OFF buttons.

### Tick kya karta hai (har minute)

1. Lock lete hai (do tick ek saath na chalein).
2. Agar pending command hai → channel ke recent messages me **OwO ka reply** dhundho:
   - **captcha** → PAUSED + channel alert
   - **balance** → parse, earning = balance diff, auto-collect (optional)
   - **give error** → `last_error` me
   - **reply hi nahi** (3 min baad timeout) → lagatar2 timeouts ke baad PAUSED (OwO bots ignore kar raha)
3. Agla farm action bhejo: `owo daily` (hourly) → `owo cash` (5 min) → `owo hunt` ⇄ `owo` alternate → har 3 hunt ke baad `owo sell all`.

---

## ⚠️ Pehle ye padh lo (honest disclaimer)

1. **OwO macros/bots detect karta hai.** OwO ki official FAQ ke hisaab se bots/macros detect karke
   temporary ya permanent ban lagta hai. Is project ka pura risk tumhara hai. Default intervals
   deliberately slow rakhe hain (14–22s randomized) — unhe chhota mat karo.
2. **OwO dusre bots ko reply karna band kar sakta hai** (anti-loop). Isliye pehle `!owo test`
   (gateway) ya `/farm test` (Vercel) chalao. Agar test fail ho to farming kaam nahi karegi —
   aise me official **OwO Huntbot** (`owo hb`) apne account se use karo, wo allowed hai.
3. **OwO ke `owo give` par apni requirements ho sakti hain** (level waghera). Agar `collect` fail
   ho to OwO ka error message padho.
4. Ek **dedicated channel** use karo (jaise `#owo-farm`) — farming messages + OwO ke replies se
   channel bhhar jayega.

---

## Setup — Gateway mode (traditional bot)

### 1. Discord Developer Portal

1. <https://discord.com/developers/applications> → **New Application** → naam do (e.g. `Ekkek Farm`).
2. **Bot** tab → **Reset Token** → token copy karo (ye `DISCORD_TOKEN` hai).
3. Bot tab ke andar **Privileged Gateway Intents** me **MESSAGE CONTENT INTENT** ON karo
   (prefix commands ke liye zaruri hai).
4. **OAuth2 → URL Generator** me scopes `bot` + `applications.commands`, permissions me
   `View Channels`, `Send Messages`, `Embed Links`, `Read Message History` → invite link se
   apne server me add karo.

### 2. .env file

```bash
cp .env.example .env
```

`.env` me kam se kam:

```env
DISCORD_TOKEN=*** ka token)
OWNER_ID=1987654321098765432   # apna user ID (profile pe right-click → Copy User ID)
OWO_BOT_ID=123456789012345678  # OwO bot ki user ID (OwO pe right-click → Copy User ID) - recommended
```

### 3. Chalao

```bash
npm install
npm start
```

Console me `✅ Logged in as ...` dikhna chahiye.

---

## Commands — Gateway mode (`!owo` prefix, sirf OWNER_ID wale user ke liye)

| Command | Kaam |
|---|---|
| `!owo on` | Farming ON — jis channel me bhejo wahi farm channel ban jayega |
| `!owo on <#channel-id>` | Kisi specific channel ko farm channel banao |
| `!owo off` | Farming band |
| `!owo status` | State, balance, total earned, commands count |
| `!owo balance` | OwO cash balance check (`owo cash`) |
| `!owo collect [@user] [amount]` | Farmed cash `owo give` se transfer karo (default: owner, pura balance) |
| `!owo test` | Check karo ki OwO tumhare bot ko reply karta hai |
| `!owo help` | Ye list |

---

## Ye kaise kaam karta hai

```
!owo on  →  queue engine start
              │
              ├─ (har 5 min)  owo cash      → balance track, earning = balance ka difference
              ├─ (har 1 ghanta) owo daily   → daily claim
              ├─ alternate:   owo hunt  /  plain "owo" (free cash)
              ├─ har 3 hunt:  owo sell all  → animals bech kar cash
              │
              └─ OwO ka reply aate hi agla action random delay (14–22s) ke baad
                 • captcha dikha  → farming PAUSED + owner ko DM alert
                 • "slow down" dikha → delay automatically badh jata hai (backoff)
                 • reply na aaya → 10s timeout ke baad aage
```

- **Earning track** `owo cash` ke balance differences se hoti hai (positive diffs jodte hain).
- **Auto-collect** (optional): `.env` me `AUTO_COLLECT=true` + `AUTO_COLLECT_MIN=50000` — balance
  us limit se upar jaate hi apne aap owner ko `owo give` chala deta hai.
- Sab kuch ek **action queue** se guzarta hai, ek saath do commands nahi jaate — human-like pacing.

## `.env` options

| Variable | Default | Matlab |
|---|---|---|
| `DISCORD_TOKEN` | — | Bot token (required) |
| `OWNER_ID` | — | Jiska account cash jayega + jo commands chalayega |
| `ALLOWED_USERS` | *(khaali)* | Extra user IDs, comma separated |
| `COMMAND_PREFIX` | `!owo` | Command prefix |
| `OWO_BOT_ID` | *(auto naam se)* | OwO bot ki user ID (recommended) |
| `FARM_CHANNEL_ID` | *(khaali)* | Default farm channel |
| `MIN_DELAY_MS` / `MAX_DELAY_MS` | `14000` / `22000` | Farming delay (random range) |
| `AUTO_COLLECT` | `false` | Balance limit par auto `owo give` |
| `AUTO_COLLECT_MIN` | `50000` | Auto-collect threshold |

## Troubleshooting

| Problem | Fix |
|---|---|
| `!owo test` → OwO reply nahi karta | OwO dusre bots ko ignore kar raha hai. Farm kaam nahi karegi; `owo hb` (Huntbot) use karo. |
| Commands ka koi reply nahi | Developer Portal me **Message Content Intent** ON karo; bot ko channel me `Send Messages` permission do. |
| Captcha aaya → farming PAUSED | Channel me OwO ka captcha solve karo, phir `!owo on` se resume. |
| `collect` fail | OwO ka error padho — `owo give` ko level/requirement lag sakti hai. |
| Bot ON hi nahi hota | `.env` ka token/`OWNER_ID` check karo; console ka error dekho. |

## Tests

```bash
npm test
```

Parser ke unit tests chalte hain (balance/captcha/slowdown detection).

## Folder structure

```
src/            — Gateway mode (traditional bot)
  index.js      — client + command handling (!owo ...)
  farm.js       — farming queue engine (start/stop/pause/collect)
  owoparser.js  — OwO ke messages parse karna (pure functions, dono modes)
  config.js     — .env se config (gateway)
lib/            — Vercel serverless mode
  config.js     — serverless env config
  discord.js    — Discord REST + Ed25519 interaction verify
  db.js         — Supabase state store + tick lock
  farmtick.js   — stateless har-minute tick engine
  commands.js   — /farm slash command definition
api/            — Vercel functions
  tick.js       — scheduler target (Supabase pg_cron → har1 min)
  interactions.js — Discord /farm slash webhook
  status.js / toggle.js — dashboard API
  setup.js      — one-time slash register + interactions URL
index.html      — dashboard
supabase/schema.sql — state table + scheduler docs
test/           — parser, farm queue, tick, signature tests (30 tests)
```
