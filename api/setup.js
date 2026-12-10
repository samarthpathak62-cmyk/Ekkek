// One-time setup: slash commands register + interactions endpoint URL set.
// Visit: GET /api/setup?secret=<TOGGLE_SECRET> (deploy ke baad, env vars ke saath).
import { cfg, discordConfigured } from '../lib/config.js';
import { registerGlobalCommands, setInteractionsUrl } from '../lib/discord.js';
import { FARM_COMMAND } from '../lib/commands.js';

export const maxDuration = 30;

export default async function handler(req, res) {
  const secret = new URL(req.url, 'http://x').searchParams.get('secret') || req.headers['x-toggle-secret'];
  if (!cfg.toggleSecret || secret !== cfg.toggleSecret) {
    return res.status(401).json({ error: 'secret galat hai: /api/setup?secret=TOGGLE_SECRET' });
  }
  if (!discordConfigured()) {
    return res.status(503).json({
      error: 'Pehle Vercel env vars set karo: DISCORD_BOT_TOKEN, DISCORD_APPLICATION_ID, DISCORD_PUBLIC_KEY',
    });
  }

  const host = req.headers['x-forwarded-host'] || req.headers.host;
  const proto = req.headers['x-forwarded-proto'] || 'https';
  const interactionsUrl = `${proto}://${host}/api/interactions`;

  const report = {};
  try {
    await registerGlobalCommands([FARM_COMMAND], cfg.applicationId, cfg.botToken);
    report.commands = 'registered';
  } catch (err) {
    report.commands = `FAILED: ${err.message}`;
  }
  try {
    await setInteractionsUrl(interactionsUrl, cfg.applicationId, cfg.botToken);
    report.interactions_url = `set → ${interactionsUrl}`;
  } catch (err) {
    report.interactions_url = `FAILED: ${err.message} (manually Developer Portal → General → Interactions Endpoint URL me daal do)`;
  }

  const ok = report.commands === 'registered';
  return res.status(ok ? 200 : 500).json({
    ok,
    ...report,
    next: ok
      ? 'Ab Discord me /farm claim → /farm on chalao.'
      : 'Kuch fail hua - upar ka error dekho.',
  });
}
