// Stateless farm tick - har scheduler invocation me ek step.
// io injectable hai taaki tests me mock ho (Discord calls na lagein).
import {
  collectText,
  extractBalance,
  isCaptcha,
  isSlowDown,
  isGiveError,
  isOwOAuthor,
} from '../src/owoparser.js';

const HOUR = 60 * 60 * 1000;
const MIN5 = 5 * 60 * 1000;
export const PENDING_TIMEOUT_MS = 3 * 60 * 1000; // reply na aaye to
export const NO_REPLY_PAUSE_AFTER = 2; // lagatar itne timeouts -> pause

/**
 * Agla farm action choose karo (rotation).
 * state: DB row, now: ms timestamp.
 */
export function pickFarmAction(state, now) {
  const lastDaily = Date.parse(state.last_daily_at || '1970-01-01') || 0;
  const lastBal = Date.parse(state.last_balance_at || '') || 0;

  if (now - lastDaily >= HOUR) return { type: 'daily', content: 'owo daily' };
  if (state.balance === null || state.balance === undefined || now - lastBal >= MIN5) {
    return { type: 'balance', content: 'owo cash' };
  }
  if ((state.hunts_since_sell || 0) >= 3) return { type: 'sell', content: 'owo sell all' };
  const tick = (state.tick_count || 0) + 1;
  if (tick % 2 === 0) return { type: 'owo', content: 'owo', tick };
  return { type: 'hunt', content: 'owo hunt', tick, hunts: (state.hunts_since_sell || 0) + 1 };
}

/** OwO ka reply dhundo: hamare pending message se NEWER OwO message (newest-first list). */
export function findOwOReply(messages, pending) {
  if (!Array.isArray(messages)) return null;
  let idx = -1;
  if (pending.pending_message_id) {
    idx = messages.findIndex((m) => m.id === pending.pending_message_id);
  }
  if (idx === -1) {
    // fallback: timestamp
    const sentAt = Date.parse(pending.pending_sent_at || '') || 0;
    idx = messages.findIndex(
      (m) => !m.author?.bot && Date.parse(m.timestamp || '') >= sentAt,
    );
    if (idx === -1) idx = messages.length; // sab purane
    // is index se PEHLE (newer) messages check karo
    return messages.slice(0, idx).find((m) => isOwOAuthor(m.author, {})) || null;
  }
  // messages[idx] = hamara pending; uske NEWER = slice(0, idx)
  return messages.slice(0, idx).find((m) => isOwOAuthor(m.author, {})) || null;
}

/**
 * Ek tick chalao.
 * @param state DB row (running/pending/stats...)
 * @param cfg   lib/config.js cfg (autoCollect, owoBotId...)
 * @param io    { fetchMessages(channelId), sendMessage(channelId, content), now() }
 * @returns { patch, notes, send? } - patch DB me apply karna hai
 */
export async function runTick({ state, cfg, io }) {
  const notes = [];
  const patch = {};
  if (!state) return { patch, notes: ['no state'] };
  if (!state.running) return { patch, notes: ['off'] };
  if (state.paused) return { patch, notes: [`paused:${state.paused}`] };

  const now = io.now();
  const channelId = state.channel_id;

  // ---------- Step1: pending command ka reply process karo ----------
  if (state.pending_content) {
    const age = now - (Date.parse(state.pending_sent_at || '') || 0);
    let messages = [];
    try {
      messages = await io.fetchMessages(channelId);
    } catch (err) {
      patch.last_error = `fetch: ${err.message}`.slice(0, 300);
      return { patch, notes: [...notes, patch.last_error] };
    }

    const reply = findOwOReply(messages, state);
    if (reply) {
      const text = collectText(reply);
      notes.push(`reply[${state.pending_type}]: ${text.slice(0, 80)}`);

      if (isCaptcha(text)) {
        patch.paused = 'captcha';
        patch.pending_content = null;
        patch.pending_type = null;
        patch.pending_message_id = null;
        patch.pending_sent_at = null;
        patch.no_reply_streak = 0;
        patch.last_log = 'CAPTCHA - farming paused';
        const mention = state.owner_id ? `<@${state.owner_id}> ` : '';
        try {
          await io.sendMessage(
            channelId,
            `${mention}⚠️ OwO ne captcha/verification bheja - farming PAUSED. Solve karke \`/farm on\` se resume karo.`,
          );
        } catch {
          /* ignore */
        }
        return { patch, notes: [...notes, 'captcha'] };
      }

      if (isSlowDown(text)) notes.push('slowdown-detected');

      if (state.pending_type === 'balance') {
        const bal = extractBalance(text);
        if (bal !== null) {
          const prev = state.balance;
          patch.balance = bal;
          patch.last_balance_at = new Date(now).toISOString();
          if (prev !== null && prev !== undefined && bal > prev) {
            patch.total_earned = (state.total_earned || 0) + (bal - prev);
          }
          notes.push(`balance=${bal}`);
          // auto-collect
          if (
            cfg.autoCollect &&
            state.owner_id &&
            bal >= cfg.autoCollectMin &&
            state.pending_type === 'balance'
          ) {
            const giveAmount = bal;
            try {
              const sent = await io.sendMessage(
                channelId,
                `owo give <@${state.owner_id}> ${giveAmount}`,
              );
              patch.pending_type = 'give';
              patch.pending_content = `owo give <@${state.owner_id}> ${giveAmount}`;
              patch.pending_message_id = sent.id;
              patch.pending_sent_at = new Date(now).toISOString();
              patch.last_log = `auto-collect ${giveAmount}`;
              notes.push(`auto-give ${giveAmount}`);
              patch.no_reply_streak = 0;
              patch.last_error = null;
              return { patch, notes };
            } catch (err) {
              patch.last_error = `auto-give: ${err.message}`.slice(0, 300);
            }
          }
        } else {
          notes.push('balance-unparsed');
        }
      } else if (state.pending_type === 'give') {
        if (isGiveError(text)) {
          patch.last_error = `give: ${text}`.slice(0, 300);
          notes.push('give-failed');
        } else {
          patch.last_log = 'give ok';
          notes.push('give-ok');
        }
      } else if (state.pending_type === 'hunt') {
        patch.hunts = (state.hunts || 0) + 1;
      } else if (state.pending_type === 'sell') {
        patch.sells = (state.sells || 0) + 1;
      }

      // pending clear + streak reset
      patch.pending_content = null;
      patch.pending_type = null;
      patch.pending_message_id = null;
      patch.pending_sent_at = null;
      patch.no_reply_streak = 0;
      patch.last_error = null;
    } else if (age > PENDING_TIMEOUT_MS) {
      const streak = (state.no_reply_streak || 0) + 1;
      patch.no_reply_streak = streak;
      patch.pending_content = null;
      patch.pending_type = null;
      patch.pending_message_id = null;
      patch.pending_sent_at = null;
      notes.push(`timeout x${streak}`);
      if (streak >= NO_REPLY_PAUSE_AFTER) {
        patch.paused = 'no-reply';
        patch.last_log = 'OwO reply nahi de raha - paused (shayad bots ignore karta hai)';
        const mention = state.owner_id ? `<@${state.owner_id}> ` : '';
        try {
          await io.sendMessage(
            channelId,
            `${mention}⚠️ OwO lagatar reply nahi de raha - farming PAUSED. \`/farm test\` chalao, phir \`/farm on\` se resume.`,
          );
        } catch {
          /* ignore */
        }
        return { patch, notes: [...notes, 'paused:no-reply'] };
      }
      // warna agle tick naya action chalega
    } else {
      // abhi reply ka wait hai - kuch mat bhejo
      return { patch, notes: [...notes, 'awaiting-reply'] };
    }
  }

  // ---------- Step2: agla farm action bhejo ----------
  const action = pickFarmAction({ ...state, ...patch }, now);
  try {
    const sent = await io.sendMessage(channelId, action.content);
    patch.pending_type = action.type;
    patch.pending_content = action.content;
    patch.pending_message_id = sent.id;
    patch.pending_sent_at = new Date(now).toISOString();
    patch.commands_sent = (state.commands_sent || 0) + 1;
    if (action.tick) patch.tick_count = action.tick;
    if (action.hunts !== undefined) patch.hunts_since_sell = action.hunts;
    if (action.type === 'daily') patch.last_daily_at = new Date(now).toISOString();
    if (action.type === 'sell') patch.hunts_since_sell = 0;
    patch.last_error = null;
    notes.push(`sent:${action.type}`);
  } catch (err) {
    patch.last_error = `send: ${err.message}`.slice(0, 300);
    notes.push(patch.last_error);
  }

  return { patch, notes };
}
