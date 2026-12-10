# Ekkek — OwO Cash Farm Bot

Ye ek **normal Discord bot** hai jo `!owo on` command se start hoti hai aur OwO bot ke commands
(`owo hunt`, `owo sell all`, `owo daily`, plain `owo`, `owo cash`) apne aap chala kar **OwO cash (cowoncy)**
jama karti hai. `!owo collect` se wo cash tumhare account me transfer ho jata hai.

> **Selfbot nahi hai.** Ye bot normal *bot token* se chalta hai — apna Discord user token kabhi
> kisi script me mat daalo (Discord ToS ke against hai aur account permanent ban ho sakta hai).

---

## ⚠️ Pehle ye padh lo (honest disclaimer)

1. **OwO macros/bots detect karta hai.** OwO ki official FAQ ke hisaab se bots/macros detect karke
   temporary ya permanent ban lagta hai. Is project ka pura risk tumhara hai. Default intervals
   deliberately slow rakhe hain (14–22s randomized) — unhe chhota mat karo.
2. **OwO dusre bots ko reply karna band kar sakta hai** (anti-loop). Isliye pehle `!owo test`
   chalao. Agar test fail ho to farming kaam nahi karegi — aise me official **OwO Huntbot**
   (`owo hb`) apne account se use karo, wo allowed hai.
3. **OwO ke `owo give` par apni requirements ho sakti hain** (level waghera). Agar `collect` fail
   ho to OwO ka error message padho.
4. Ek **dedicated channel** use karo (jaise `#owo-farm`) — farming messages + OwO ke replies se
   channel bhhar jayega.

---

## Setup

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

## Commands (sirf OWNER_ID wale user ke liye)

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
src/
  index.js      — client + command handling (!owo ...)
  farm.js       — farming queue engine (start/stop/pause/collect)
  owoparser.js  — OwO ke messages parse karna (pure functions)
  config.js     — .env se config
test/
  owoparser.test.js
```
