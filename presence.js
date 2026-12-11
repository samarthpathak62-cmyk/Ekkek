// Presence keeper - bot ko Discord member list me ONLINE dikhata hai.
// Ye SIRF gateway connection + heartbeat rakhta hai, koi message/command handle nahi karta.
// Vercel farming ke saath safely chal sakta hai (Vercel sirf REST call karta hai, koi gateway nahi).
//
// Chalane ke liye (PC ya koi bhi always-on machine pe):
//   DISCORD_TOKEN=<bot token> node presence.js   (ya .env file me DISCORD_TOKEN)
//   / npm run presence
import 'dotenv/config';
import { Client, GatewayIntentBits } from 'discord.js';

const token = (process.env.DISCORD_BOT_TOKEN || process.env.DISCORD_TOKEN || '').trim();
if (!token) {
  console.error('❌ DISCORD_TOKEN (ya DISCORD_BOT_TOKEN) set karo, phir chalao: node presence.js');
  process.exit(1);
}

const client = new Client({ intents: [GatewayIntentBits.Guilds] });

client.once('ready', (c) => {
  console.log(`✅ ${c.user.tag} ab ONLINE hai — Discord member list me green dikhega.`);
  console.log('   Band karne ke liye Ctrl+C (bot turant offline ho jayega).');
});

client.on('error', (err) => console.error('gateway error:', err.message));
client.on('shardError', (err) => console.error('shard error:', err.message));

client.login(token).catch((err) => {
  console.error('❌ Login fail:', err.message);
  process.exit(1);
});
