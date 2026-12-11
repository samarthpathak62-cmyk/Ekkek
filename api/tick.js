// Scheduler target: har minute Supabase pg_cron/pg_net (ya Vercel cron/external) ise call karega.
// Auth: Authorization: Bearer <CRON_SECRET>
import { cfg } from '../lib/config.js';
import { getState, patchState, acquireTickLock } from '../lib/db.js';
import { runTick } from '../lib/farmtick.js';
import { fetchMessages, sendMessage } from '../lib/discord.js';

export const maxDuration = 60;

export default async function handler(req, res) {
  if (req.method !== 'POST' && req.method !== 'GET') {
    return res.status(405).json({ error: 'method not allowed' });
  }
  if (!cfg.cronSecret) {
    return res.status(503).json({ error: 'CRON_SECRET set nahi hai' });
  }
  const auth = req.headers.authorization || '';
  if (auth !== `Bearer ${cfg.cronSecret}`) {
    return res.status(401).json({ error: 'unauthorized' });
  }

  try {
    // lock: pichle45s me koi aur tick na chala ho
    const cutoff = new Date(Date.now() - 45_000).toISOString();
    const locked = await acquireTickLock(cutoff);
    if (!locked) return res.status(200).json({ ok: true, skipped: 'locked' });

    let state = await getState();
    if (!state) return res.status(200).json({ ok: true, skipped: 'no-state' });
    if (!state.running) return res.status(200).json({ ok: true, skipped: 'off' });
    if (state.paused) return res.status(200).json({ ok: true, skipped: `paused:${state.paused}` });

    if (!cfg.botToken) {
      return res.status(503).json({ error: 'DISCORD_BOT_TOKEN (ya DISCORD_TOKEN) set nahi hai' });
    }

    const io = {
      fetchMessages: (channelId) => fetchMessages(channelId, 50, cfg.botToken),
      sendMessage: (channelId, content) => sendMessage(channelId, content, cfg.botToken),
      now: () => Date.now(),
    };

    const { patch, notes } = await runTick({ state, cfg, io });
    if (Object.keys(patch).length > 0) {
      await patchState(patch);
    }
    return res.status(200).json({ ok: true, notes });
  } catch (err) {
    console.error('tick error', err);
    // error ko state me durusti se record karna best-effort hai
    try {
      await patchState({ last_error: String(err.message || err).slice(0, 300) });
    } catch {
      /* ignore */
    }
    return res.status(500).json({ error: String(err.message || err) });
  }
}
