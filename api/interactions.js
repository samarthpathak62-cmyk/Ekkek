// Discord Interactions webhook - /farm slash commands (Vercel pe "DC command").
import { cfg, discordConfigured, isOwner } from '../lib/config.js';
import { getState, patchState } from '../lib/db.js';
import { verifyInteraction, sendMessage, fetchMessages, getChannel, editOriginal } from '../lib/discord.js';
import { findOwOReply } from '../lib/farmtick.js';
import { extractBalance, isGiveError, collectText } from '../src/owoparser.js';

export const maxDuration = 60;

const EPHEMERAL = 64;

function rawBodyOf(req) {
  if (typeof req.rawBody === 'string') return req.rawBody;
  if (Buffer.isBuffer(req.rawBody)) return req.rawBody.toString('utf8');
  if (req.body && typeof req.body === 'object') return JSON.stringify(req.body);
  return '';
}

const reply = (content, ephemeral = true) => ({
  type: 4,
  data: { content, flags: ephemeral ? EPHEMERAL : undefined },
});

/** OwO ka reply poll karo (hamare message ke baad). */
async function waitOwOReply(channelId, ourMsgId, timeoutMs, token) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const msgs = await fetchMessages(channelId, 30, token);
      const r = findOwOReply(msgs, { pending_message_id: ourMsgId });
      if (r) return r;
    } catch {
      /* retry */
    }
    await new Promise((res) => setTimeout(res, 2500));
  }
  return null;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST chahiye' });
  if (!discordConfigured()) return res.status(503).json({ error: 'Discord env vars set nahi hain' });

  const signature = req.headers['x-signature-ed25519'];
  const timestamp = req.headers['x-signature-timestamp'];
  const rawBody = rawBodyOf(req);

  if (!verifyInteraction({ signature, timestamp, rawBody, publicKeyHex: cfg.publicKey })) {
    return res.status(401).json({ error: 'invalid request signature' });
  }

  let interaction;
  try {
    interaction = JSON.parse(rawBody);
  } catch {
    return res.status(400).json({ error: 'bad json' });
  }

  // PING
  if (interaction.type === 1) return res.status(200).json({ type: 1 });
  // APPLICATION_COMMAND
  if (interaction.type !== 2) return res.status(200).json({ type: 1 });

  const userId = interaction.member?.user?.id || interaction.user?.id || '';
  const sub = (interaction.data?.options?.[0]?.name || '').toLowerCase();
  const args = interaction.data?.options?.[0]?.options || [];
  const arg = (name) => args.find((o) => o.name === name)?.value;
  const token = interaction.token;
  const appId = cfg.applicationId;

  const finish = async (content) => {
    try {
      await editOriginal(cfg.botToken, appId, token, { content, flags: EPHEMERAL });
    } catch (err) {
      console.error('followup failed', err);
    }
  };

  try {
    const state = (await getState()) || {};

    // ---------- claim ----------
    if (sub === 'claim') {
      if (state.owner_id && state.owner_id !== userId) {
        return res.status(200).json(reply(`❌ Owner pehle se set hai (<@${state.owner_id}>).`));
      }
      if (cfg.envOwnerId && cfg.envOwnerId !== userId) {
        return res.status(200).json(reply('❌ OWNER_ID env me dusra user set hai.'));
      }
      await patchState({ owner_id: userId });
      return res.status(200).json(reply('✅ Tum ab owner ho. Ab `/farm on` chalao.'));
    }

    if (!isOwner(userId, state)) {
      return res.status(200).json(
        reply('❌ Sirf owner ye command chala sakta hai. Pehle `/farm claim` (agar owner set nahi).'),
      );
    }

    // ---------- status ----------
    if (sub === 'status') {
      const s = state;
      const st = !s.running ? 'OFF' : s.paused ? `PAUSED (${s.paused})` : 'RUNNING';
      const content = [
        `**OwO Farm Status:** \`${st}\``,
        `Channel: ${s.channel_id ? `<#${s.channel_id}>` : '-'}`,
        `Balance: ${s.balance ?? 'unknown'} | Earned: ${s.total_earned ?? 0}`,
        `Commands: ${s.commands_sent ?? 0} | Hunts: ${s.hunts ?? 0} | Sells: ${s.sells ?? 0}`,
        `Owner: ${s.owner_id ? `<@${s.owner_id}>` : 'unset'}`,
        s.last_error ? `⚠️ Last error: ${s.last_error}` : '',
      ]
        .filter(Boolean)
        .join('\n');
      return res.status(200).json(reply(content));
    }

    // ---------- on ----------
    if (sub === 'on') {
      const channelId = String(
        arg('channel') || (interaction.guild_id ? interaction.channel_id : '') || cfg.defaultChannelId || '',
      ).trim();
      if (!/^\d{15,25}$/.test(channelId)) {
        return res.status(200).json(
          reply('❌ Valid channel chahiye (server me chalao, `channel:` do, ya FARM_CHANNEL_ID env set ho).'),
        );
      }
      const channel = await getChannel(channelId, cfg.botToken);
      if (channel.type !== 0) return res.status(200).json(reply('❌ Sirf text channel.'));
      await sendMessage(
        channelId,
        '✅ OwO farming ON (slash). Har minute ek command jayegi. Band: `/farm off`.',
        cfg.botToken,
      );
      await patchState({
        running: true,
        paused: null,
        channel_id: channelId,
        pending_content: null,
        pending_type: null,
        pending_message_id: null,
        pending_sent_at: null,
        no_reply_streak: 0,
        last_daily_at: '1970-01-01T00:00:00.000Z',
      });
      return res.status(200).json(reply(`✅ Farming ON → <#${channelId}>`));
    }

    // ---------- off ----------
    if (sub === 'off') {
      await patchState({
        running: false,
        paused: null,
        pending_content: null,
        pending_type: null,
        pending_message_id: null,
        pending_sent_at: null,
      });
      return res.status(200).json(reply('🛑 Farming OFF.'));
    }

    // ---------- test / collect: deferred (REST polling lambi hai) ----------
    if (sub === 'test' || sub === 'collect') {
      // pehle defer karo (3s limit)
      res.status(200).json({ type: 5, data: { flags: EPHEMERAL } });

      const channelId = interaction.channel_id;
      if (!channelId) return; // DM - already deferred, finish se batayenge

      if (sub === 'test') {
        try {
          const sent = await sendMessage(channelId, 'owo cash', cfg.botToken);
          const r = await waitOwOReply(channelId, sent.id, 25000, cfg.botToken);
          if (r) {
            await finish(`✅ OwO ne reply kiya: "${collectText(r).slice(0, 150)}"\nFarming kaam karegi.`);
          } else {
            await finish(
              '❌ OwO ne reply nahi kiya (25s). Shayad OwO dusre bots ko ignore karta hai (anti-loop). ' +
                'Aise me Vercel farm kaam nahi karegi - official `owo hb` Huntbot use karo.',
            );
          }
        } catch (err) {
          await finish(`❌ Error: ${err.message}`);
        }
        return;
      }

      // collect
      try {
        const targetId = String(arg('user') || state.owner_id || userId);
        const sentBal = await sendMessage(channelId, 'owo cash', cfg.botToken);
        const balReply = await waitOwOReply(channelId, sentBal.id, 20000, cfg.botToken);
        const balance = balReply ? extractBalance(collectText(balReply)) : null;
        if (balance === null) {
          await finish('❌ OwO se balance nahi mil paya (kya OwO bot ko reply karta hai? `/farm test`).');
          return;
        }
        const amount = Math.min(Number(arg('amount')) || balance, balance);
        if (amount < 1) {
          await finish(`❌ Balance kam hai (${balance}).`);
          return;
        }
        const giveContent = `owo give <@${targetId}> ${amount}`;
        const sentGive = await sendMessage(channelId, giveContent, cfg.botToken);
        const giveReply = await waitOwOReply(channelId, sentGive.id, 20000, cfg.botToken);
        if (!giveReply) {
          await finish('❌ OwO ne give par reply hi nahi diya.');
          return;
        }
        const gtext = collectText(giveReply);
        if (isGiveError(gtext)) {
          await finish(`❌ Give fail: ${gtext.slice(0, 250)}`);
          return;
        }
        await finish(`✅ **${amount.toLocaleString('en-US')}** cowoncy → <@${targetId}> (balance: ${balance})`);
        try {
          await patchState({ balance });
        } catch {
          /* ignore - tick agle minute balance refresh kar lega */
        }
      } catch (err) {
        await finish(`❌ Collect error: ${err.message}`);
      }
      return;
    }

    return res.status(200).json(reply('Unknown subcommand.'));
  } catch (err) {
    console.error('interaction error', err);
    // deferred ho chuka ho to followup, warna sync reply
    if (!res.headersSent) {
      return res.status(200).json(reply(`❌ Error: ${String(err.message || err).slice(0, 200)}`));
    }
    try {
      await editOriginal(cfg.botToken, appId, token, {
        content: `❌ Error: ${String(err.message || err).slice(0, 200)}`,
        flags: EPHEMERAL,
      });
    } catch {
      /* ignore */
    }
    return;
  }
}
