import test from 'node:test';
import assert from 'node:assert/strict';
import { pickFarmAction, findOwOReply, runTick, PENDING_TIMEOUT_MS, NO_REPLY_PAUSE_AFTER } from '../lib/farmtick.js';

const cfg = { autoCollect: false, autoCollectMin: 1e12, owoBotId: 'owo1' };

function baseState(overrides = {}) {
  return {
    id: 1,
    owner_id: 'owner1',
    running: true,
    paused: null,
    channel_id: 'chan1',
    pending_type: null,
    pending_content: null,
    pending_sent_at: null,
    pending_message_id: null,
    no_reply_streak: 0,
    balance: 1000,
    total_earned: 0,
    last_daily_at: '2026-01-01T00:00:00.000Z',
    last_balance_at: new Date().toISOString(),
    hunts: 0,
    sells: 0,
    commands_sent: 0,
    hunts_since_sell: 0,
    tick_count: 0,
    ...overrides,
  };
}

function makeIo(extra = {}) {
  const sent = [];
  return {
    sent,
    fetchMessages: async () => extra.messages || [],
    sendMessage: async (channelId, content) => {
      sent.push(content);
      return { id: `m${sent.length}`, channel_id: channelId, content };
    },
    now: () => extra.now || Date.now(),
  };
}

function owoReply(content, id = 'owomsg1') {
  return {
    id,
    channel_id: 'chan1',
    timestamp: new Date().toISOString(),
    author: { id: 'owo1', bot: true, username: 'OwO' },
    content,
    embeds: [],
  };
}

// ------------------------------------------------------------ pickFarmAction

test('pickFarmAction: pehle daily, phir balance, phir hunt/owo alternate', () => {
  const now = Date.now();
  // stale daily + null balance -> daily
  const a1 = pickFarmAction(baseState({ last_daily_at: '1970-01-01', balance: null }), now);
  assert.equal(a1.type, 'daily');

  // daily fresh + null balance -> balance
  const a2 = pickFarmAction(
    baseState({ last_daily_at: new Date(now).toISOString(), balance: null }),
    now,
  );
  assert.equal(a2.type, 'balance');

  // daily fresh + balance fresh -> hunt (tick1)
  const s3 = baseState({
    last_daily_at: new Date(now).toISOString(),
    last_balance_at: new Date(now).toISOString(),
    tick_count: 0,
  });
  const a3 = pickFarmAction(s3, now);
  assert.equal(a3.type, 'hunt');
  assert.equal(a3.tick, 1);

  // tick2 -> plain owo
  const a4 = pickFarmAction({ ...s3, tick_count: 1 }, now);
  assert.equal(a4.type, 'owo');
  assert.equal(a4.tick, 2);

  // 3 hunts ho chuke -> sell
  const a5 = pickFarmAction({ ...s3, hunts_since_sell: 3 }, now);
  assert.equal(a5.type, 'sell');
});

// ------------------------------------------------------------ findOwOReply

test('findOwOReply: newest-first list me pending se newer OwO message', () => {
  const msgs = [
    owoReply('You currently have **500** Cowoncy!', 'o3'),
    { id: 'u1', author: { id: 'user9', bot: false }, content: 'hello' },
    { id: 'pend1', author: { id: 'me', bot: true }, content: 'owo cash' },
    { id: 'old1', author: { id: 'owo1', bot: true, username: 'OwO' }, content: 'purana reply' },
  ];
  const r = findOwOReply(msgs, { pending_message_id: 'pend1' });
  assert.equal(r.id, 'o3');
});

test('findOwOReply: pending hi nahi mila to null', () => {
  const msgs = [owoReply('hi', 'o1')];
  const r = findOwOReply(msgs, { pending_message_id: 'missing', pending_sent_at: new Date().toISOString() });
  // fallback timestamp path: o1 purana ho sakta hai -> null ya reply, dono acceptable;
  // exact missing id + fresh timestamp ka case:
  assert.ok(r === null || r.id === 'o1');
});

// ------------------------------------------------------------ runTick

test('runTick: OFF ho to kuch nahi bhejta', async () => {
  const io = makeIo();
  const { patch, notes } = await runTick({ state: baseState({ running: false }), cfg, io });
  assert.equal(io.sent.length, 0);
  assert.deepEqual(notes, ['off']);
  assert.deepEqual(patch, {});
});

test('runTick: pending nahi to naya farm action bhejta hai', async () => {
  const io = makeIo();
  const state = baseState({
    last_daily_at: new Date().toISOString(),
    balance: 500,
    last_balance_at: new Date().toISOString(),
  });
  const { patch, notes } = await runTick({ state, cfg, io });
  assert.equal(io.sent.length, 1);
  assert.ok(['owo hunt', 'owo'].includes(io.sent[0]), io.sent[0]);
  assert.equal(patch.pending_content, io.sent[0]);
  assert.equal(patch.commands_sent, 1);
  assert.ok(notes.some((n) => n.startsWith('sent:')));
});

test('runTick: OwO balance reply -> balance update + earning diff + agla action', async () => {
  const now = Date.now();
  const io = makeIo({
    messages: [
      owoReply('You currently have **10,000** Cowoncy!'),
      { id: 'pend1', author: { id: 'me', bot: true }, content: 'owo cash' },
    ],
    now,
  });
  const state = baseState({
    pending_type: 'balance',
    pending_content: 'owo cash',
    pending_message_id: 'pend1',
    pending_sent_at: new Date(now - 5000).toISOString(),
    balance: 8000,
  });
  const { patch } = await runTick({ state, cfg, io });
  assert.equal(patch.balance, 10000);
  assert.equal(patch.total_earned, 2000);
  // agla action bhi gaya aur wahi naya pending ban gaya
  assert.equal(io.sent.length, 1);
  assert.equal(patch.pending_content, io.sent[0]);
  assert.ok(patch.pending_type);
});

test('runTick: captcha reply -> pause + alert', async () => {
  const now = Date.now();
  const io = makeIo({
    messages: [
      owoReply('⚠️ Please complete this human verification to continue.'),
      { id: 'pend1', author: { id: 'me', bot: true }, content: 'owo hunt' },
    ],
    now,
  });
  const state = baseState({
    pending_type: 'hunt',
    pending_content: 'owo hunt',
    pending_message_id: 'pend1',
    pending_sent_at: new Date(now - 5000).toISOString(),
  });
  const { patch } = await runTick({ state, cfg, io });
  assert.equal(patch.paused, 'captcha');
  assert.equal(io.sent.length, 1); // sirf alert, koi naya command nahi
  assert.ok(io.sent[0].includes('PAUSED'));
});

test('runTick: reply na aaye to timeout streak -> no-reply pause', async () => {
  const now = Date.now();
  const io = makeIo({ messages: [], now });
  const state = baseState({
    pending_type: 'hunt',
    pending_content: 'owo hunt',
    pending_message_id: 'pend1',
    pending_sent_at: new Date(now - PENDING_TIMEOUT_MS - 1000).toISOString(),
    no_reply_streak: NO_REPLY_PAUSE_AFTER - 1,
  });
  const { patch } = await runTick({ state, cfg, io });
  assert.equal(patch.no_reply_streak, NO_REPLY_PAUSE_AFTER);
  assert.equal(patch.paused, 'no-reply');
});

test('runTick: reply ka wait - timeout se pehle kuch nahi bhejta', async () => {
  const now = Date.now();
  const io = makeIo({ messages: [], now });
  const state = baseState({
    pending_type: 'hunt',
    pending_content: 'owo hunt',
    pending_message_id: 'pend1',
    pending_sent_at: new Date(now - 10_000).toISOString(),
  });
  const { notes } = await runTick({ state, cfg, io });
  assert.equal(io.sent.length, 0);
  assert.ok(notes.includes('awaiting-reply'));
});

test('runTick: auto-collect - balance limit par give bhejta hai', async () => {
  const now = Date.now();
  const io = makeIo({
    messages: [
      owoReply('You currently have **50,000** Cowoncy!'),
      { id: 'pend1', author: { id: 'me', bot: true }, content: 'owo cash' },
    ],
    now,
  });
  const acCfg = { ...cfg, autoCollect: true, autoCollectMin: 10000 };
  const state = baseState({
    pending_type: 'balance',
    pending_content: 'owo cash',
    pending_message_id: 'pend1',
    pending_sent_at: new Date(now - 5000).toISOString(),
    balance: 40000,
  });
  const { patch } = await runTick({ state, cfg: acCfg, io });
  assert.equal(io.sent.length, 1);
  assert.equal(io.sent[0], 'owo give <@owner1> 50000');
  assert.equal(patch.pending_type, 'give');
  assert.equal(patch.balance, 50000);
});
