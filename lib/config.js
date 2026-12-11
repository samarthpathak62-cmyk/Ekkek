// Serverless (Vercel) mode ka config - gateway bot ke liye alag (src/config.js).

const num = (value, fallback) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};
const bool = (value) => /^(1|true|yes|on)$/i.test(String(value || '').trim());

export const cfg = {
  // dono naam accept karo: naya (DISCORD_BOT_TOKEN) aur .env.example wala (DISCORD_TOKEN)
  botToken: (process.env.DISCORD_BOT_TOKEN || process.env.DISCORD_TOKEN || '').trim(),
  applicationId: (process.env.DISCORD_APPLICATION_ID || '').trim(),
  publicKey: (process.env.DISCORD_PUBLIC_KEY || '').trim(),
  owoBotId: (process.env.OWO_BOT_ID || '').trim(),
  toggleSecret: (process.env.TOGGLE_SECRET || '').trim(),
  cronSecret: (process.env.CRON_SECRET || '').trim(),
  supabaseUrl: (process.env.SUPABASE_URL || '').trim(),
  supabaseKey: (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim(),
  autoCollect: bool(process.env.AUTO_COLLECT),
  autoCollectMin: num(process.env.AUTO_COLLECT_MIN, 50000),
  envOwnerId: (process.env.OWNER_ID || '').trim(),
  defaultChannelId: (process.env.FARM_CHANNEL_ID || '').trim(),
};

/** Discord se judi zaruri env vars available hain? */
export function discordConfigured() {
  return Boolean(cfg.botToken && cfg.applicationId && cfg.publicKey);
}

/** Kya user owner hai? (state me claim kiya hua ya env OWNER_ID) */
export function isOwner(userId, state) {
  if (!userId) return false;
  if (state?.owner_id && userId === state.owner_id) return true;
  if (cfg.envOwnerId && userId === cfg.envOwnerId) return true;
  return false;
}
