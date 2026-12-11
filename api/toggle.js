// Dashboard se farming on/off. Auth: body.secret (ya header) === TOGGLE_SECRET
import { cfg } from '../lib/config.js';
import { getState, patchState } from '../lib/db.js';
import { getChannel, sendMessage } from '../lib/discord.js';

function readSecret(req, body) {
  return (
    body?.secret ||
    req.headers['x-toggle-secret'] ||
    new URL(req.url, 'http://x').searchParams.get('secret') ||
    ''
  );
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST chahiye' });
  if (!cfg.toggleSecret) return res.status(503).json({ error: 'TOGGLE_SECRET set nahi hai' });

  const body = typeof req.body === 'object' && req.body ? req.body : {};
  if (readSecret(req, body) !== cfg.toggleSecret) {
    return res.status(401).json({ error: 'secret galat hai' });
  }

  const action = String(body.action || '').toLowerCase();
  try {
    const state = (await getState()) || {};

    if (action === 'off') {
      const patch = {
        running: false,
        paused: null,
        pending_content: null,
        pending_type: null,
        pending_message_id: null,
        pending_sent_at: null,
      };
      const next = await patchState(patch);
      return res.status(200).json({ ok: true, state: next });
    }

    if (action === 'on') {
      if (!cfg.botToken) {
        return res.status(503).json({ error: 'DISCORD_BOT_TOKEN (ya DISCORD_TOKEN) set nahi hai' });
      }
      const channelId = String(
        body.channel_id || state.channel_id || cfg.defaultChannelId || '',
      ).trim();
      if (!/^\d{15,25}$/.test(channelId)) {
        return res.status(400).json({ error: 'channel_id chahiye (17-19 digit ID ya FARM_CHANNEL_ID env)' });
      }
      // channel validate + ON confirmation bhejo (permission check bhi ho jayega)
      let channel;
      try {
        channel = await getChannel(channelId, cfg.botToken);
      } catch {
        return res.status(400).json({ error: 'channel nahi mila / bot usme nahi hai' });
      }
      if (channel.type !== 0) {
        return res.status(400).json({ error: 'sirf text channel chahiye' });
      }
      try {
        await sendMessage(
          channelId,
          `✅ OwO farming ON (dashboard). Har minute ek command jayegi. Band: dashboard OFF ya \`/farm off\`.`,
          cfg.botToken,
        );
      } catch (err) {
        return res.status(400).json({ error: `channel me message nahi ja raha: ${err.message}` });
      }

      const patch = {
        running: true,
        paused: null,
        channel_id: channelId,
        pending_content: null,
        pending_type: null,
        pending_message_id: null,
        pending_sent_at: null,
        no_reply_streak: 0,
        last_daily_at: '1970-01-01T00:00:00.000Z',
      };
      const next = await patchState(patch);
      return res.status(200).json({ ok: true, state: next });
    }

    return res.status(400).json({ error: 'action on|off hona chahiye' });
  } catch (err) {
    return res.status(500).json({ error: String(err.message || err) });
  }
}
