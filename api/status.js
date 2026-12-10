// Dashboard ke liye state JSON. Auth: x-toggle-secret header ya ?secret=
import { cfg, discordConfigured } from '../lib/config.js';
import { getState } from '../lib/db.js';

export default async function handler(req, res) {
  const secret = req.headers['x-toggle-secret'] || new URL(req.url, 'http://x').searchParams.get('secret');
  if (!cfg.toggleSecret || secret !== cfg.toggleSecret) {
    return res.status(401).json({ error: 'secret galat hai' });
  }
  try {
    const state = await getState();
    return res.status(200).json({
      ok: true,
      discord_configured: discordConfigured(),
      state: state || null,
    });
  } catch (err) {
    return res.status(500).json({ error: String(err.message || err) });
  }
}
