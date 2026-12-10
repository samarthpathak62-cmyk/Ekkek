import 'dotenv/config';

const num = (value, fallback) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

const bool = (value) => /^(1|true|yes|on)$/i.test(String(value || '').trim());

export const config = {
  token: (process.env.DISCORD_TOKEN || '').trim(),
  prefix: (process.env.COMMAND_PREFIX || '!owo').trim().toLowerCase(),
  ownerId: (process.env.OWNER_ID || '').trim(),
  allowedUsers: (process.env.ALLOWED_USERS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  owoBotId: (process.env.OWO_BOT_ID || '').trim(),
  defaultChannelId: (process.env.FARM_CHANNEL_ID || '').trim(),
  minDelay: num(process.env.MIN_DELAY_MS, 14000),
  maxDelay: num(process.env.MAX_DELAY_MS, 22000),
  autoCollect: bool(process.env.AUTO_COLLECT),
  autoCollectMin: num(process.env.AUTO_COLLECT_MIN, 50000),
};

export function isAuthorized(userId) {
  if (!userId) return false;
  if (config.ownerId && userId === config.ownerId) return true;
  return config.allowedUsers.includes(userId);
}
