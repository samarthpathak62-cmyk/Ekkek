import {
  Client,
  GatewayIntentBits,
  Partials,
  EmbedBuilder,
} from 'discord.js';
import { config, isAuthorized } from './config.js';
import { FarmController } from './farm.js';

if (!config.token) {
  console.error('❌ DISCORD_TOKEN nahi mila. .env file banao (.env.example copy karke) aur token daalo.');
  process.exit(1);
}
if (!config.ownerId && config.allowedUsers.length === 0) {
  console.warn('⚠️ OWNER_ID set nahi hai - koi bhi commands nahi chala payega. .env me OWNER_ID daalo.');
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent, // prefix commands ke liye zaruri (Developer Portal me enable karo)
    GatewayIntentBits.DirectMessages,
  ],
  partials: [Partials.Channel],
});

const farm = new FarmController(client, config);

client.once('ready', () => {
  console.log(`✅ Logged in as ${client.user.tag}`);
  console.log(`   Prefix: ${config.prefix} | Owner: ${config.ownerId || '(unset)'}`);
  console.log('   Commands: on, off, status, balance, collect, test, help');
});

client.on('messageCreate', async (message) => {
  if (message.author.bot) return;

  // OwO ke replies farming engine tak pahunchao
  if (message.author.id !== client.user.id) farm.onMessage(message);

  if (!isAuthorized(message.author.id)) return;
  const content = message.content.trim();
  const prefix = config.prefix;
  if (!content.toLowerCase().startsWith(prefix)) return;

  const args = content.slice(prefix.length).trim().split(/\s+/).filter(Boolean);
  const sub = (args.shift() || 'help').toLowerCase();

  try {
    switch (sub) {
      case 'on':
      case 'start':
        await cmdOn(message, args);
        break;
      case 'off':
      case 'stop': {
        const was = farm.stop();
        await message.reply(was ? '🛑 OwO farming band.' : 'Pehle se hi OFF tha.');
        break;
      }
      case 'status':
      case 'stats':
        await message.reply({ embeds: [statusEmbed()] });
        break;
      case 'balance':
      case 'cash':
        await cmdBalance(message);
        break;
      case 'collect':
        await cmdCollect(message, args);
        break;
      case 'test':
        await cmdTest(message);
        break;
      case 'help':
      default:
        await message.reply({ embeds: [helpEmbed()] });
        break;
    }
  } catch (err) {
    console.error(err);
    await message.reply(`❌ Error: ${err.message}`).catch(() => {});
  }
});

// ------------------------------------------------------------------ commands

async function resolveChannel(message, arg) {
  // 1) argument: <#id> ya raw id
  if (arg) {
    const id = arg.replace(/[<#>]/g, '');
    if (/^\d{15,25}$/.test(id)) {
      try {
        const ch = await client.channels.fetch(id);
        if (ch && ch.isTextBased() && !ch.isDMBased()) return ch;
      } catch {
        /* neeche fallback */
      }
    }
    return null;
  }
  // 2) jahan command aaya wahi channel
  if (message.channel && !message.channel.isDMBased() && message.channel.isTextBased()) {
    return message.channel;
  }
  // 3) .env ka default
  if (config.defaultChannelId) {
    try {
      const ch = await client.channels.fetch(config.defaultChannelId);
      if (ch && ch.isTextBased() && !ch.isDMBased()) return ch;
    } catch {
      /* ignore */
    }
  }
  return null;
}

async function cmdOn(message, args) {
  const channel = await resolveChannel(message, args[0]);
  if (!channel) {
    await message.reply(
      '❌ Farm channel nahi mila. Kisi text channel me `on` bhejo, ya `on <#channel-id>` likho, ya .env me FARM_CHANNEL_ID set karo.',
    );
    return;
  }
  const perms = channel.permissionsFor(client.user);
  const missing = ['ViewChannel', 'SendMessages'].filter((p) => !perms?.has(p));
  if (missing.length) {
    await message.reply(`❌ <#${channel.id}> me permissions nahi hain: ${missing.join(', ')}`);
    return;
  }
  farm.start(channel);
  await message.reply(`✅ Farming ON → <#${channel.id}>. Status: \`status\` | Band: \`off\``);
}

async function cmdBalance(message) {
  const channel = farm.channel || (message.channel.isDMBased() ? null : message.channel);
  if (!channel) {
    await message.reply('❌ Pehle ek channel me `on` chalao ya command kisi server channel me bhejo.');
    return;
  }
  await message.reply('⏳ OwO se balance pooch raha hoon...');
  const r = await farm.requestBalance(channel);
  if (r.balance === null || r.balance === undefined) {
    await message.reply(`❌ OwO se balance nahi mila: ${r.error || r.text || 'no reply'}`);
    return;
  }
  await message.reply(`💰 OwO cash balance: **${r.balance.toLocaleString('en-US')}** cowoncy`);
}

async function cmdCollect(message, args) {
  const channel = farm.channel || (message.channel.isDMBased() ? null : message.channel);
  if (!channel) {
    await message.reply('❌ Pehle kisi server channel me `on` chalao.');
    return;
  }
  const target = message.mentions.users.first();
  const targetId = target?.id || config.ownerId;
  if (!targetId) {
    await message.reply('❌ Target user batao: `collect @user [amount]` (default: owner).');
    return;
  }
  // amount: 1-9 digit number (Discord user IDs 17+ digit hote hain, takrayenge nahi)
  let amount = null;
  for (const a of args) {
    const clean = a.replace(/[<@!>]/g, '');
    if (/^\d{1,9}$/.test(clean)) amount = Number(clean);
  }
  const amountNote = amount ? ` amount ${amount}` : ' (pura balance)';
  await message.reply(`⏳ OwO cash transfer kar raha hoon → <@${targetId}>${amountNote} ...`);
  const r = await farm.collect(channel, targetId, amount);
  if (r.ok) {
    await message.reply(`✅ **${r.amount.toLocaleString('en-US')}** cowoncy bhej diye <@${targetId}> ko.`);
  } else {
    const err = String(r.error || 'unknown').replace(/`/g, "'").slice(0, 300);
    await message.reply(`❌ Collect fail: ${err}\nOwO ki "give" requirement alag ho sakti hai - error zaroor padho.`);
  }
}

async function cmdTest(message) {
  const channel = message.channel.isDMBased() ? farm.channel : message.channel;
  if (!channel) {
    await message.reply('❌ Test ke liye kisi server channel me command bhejo.');
    return;
  }
  await message.reply('🧪 `owo cash` bhej raha hoon... 10 second me OwO ka reply check hoga.');
  const r = await farm.test(channel);
  if (r.ok) {
    await message.reply('✅ OwO ne reply kiya! Matlab tumhara bot OwO ko commands bhej sakta hai - farming kaam karegi.');
  } else {
    await message.reply(
      '❌ OwO ne reply nahi kiya. Aam taur par iska matlab OwO dusre bots ko ignore karta hai (anti-loop). ' +
        'Aise me yeh farm kaam nahi karegi - official OwO Huntbot (`owo hb`) apne account se use karo, wo allowed hai.',
    );
  }
}

// ------------------------------------------------------------------ embeds

function statusEmbed() {
  const s = farm.status();
  const color = s.state === 'RUNNING' ? 0x2ecc71 : s.state.startsWith('PAUSED') ? 0xe67e22 : 0x95a5a6;
  return new EmbedBuilder()
    .setTitle('OwO Farm Status')
    .setColor(color)
    .addFields(
      { name: 'State', value: s.state, inline: true },
      { name: 'Channel', value: s.channel, inline: true },
      {
        name: 'Balance',
        value: typeof s.balance === 'number' ? s.balance.toLocaleString('en-US') : String(s.balance),
        inline: true,
      },
      { name: 'Total earned', value: s.earned.toLocaleString('en-US'), inline: true },
      { name: 'Commands sent', value: String(s.commands), inline: true },
      { name: 'Hunts / Sells', value: `${s.hunts} / ${s.sells}`, inline: true },
      { name: 'Started', value: s.started, inline: true },
      { name: 'Backoff', value: `${(s.backoff / 1000).toFixed(0)}s`, inline: true },
    )
    .setFooter({ text: `prefix: ${config.prefix}` });
}

function helpEmbed() {
  return new EmbedBuilder()
    .setTitle('OwO Cash Farm - Commands')
    .setColor(0x5865f2)
    .addFields(
      { name: `${config.prefix} on [#channel]`, value: 'Farming start (jahan command bhejo wahi channel, ya mention karo)' },
      { name: `${config.prefix} off`, value: 'Farming band' },
      { name: `${config.prefix} status`, value: 'State, balance, earnings' },
      { name: `${config.prefix} balance`, value: 'OwO cash balance check' },
      { name: `${config.prefix} collect [@user] [amount]`, value: 'Farm hua cash give karo (default: owner, pura balance)' },
      { name: `${config.prefix} test`, value: 'Check karo ki OwO tumhare bot ko reply karta hai' },
      { name: `${config.prefix} help`, value: 'Ye list' },
    )
    .setFooter({ text: 'Sab commands sirf OWNER_ID wale user chala sakta hai.' });
}

client.login(config.token);
