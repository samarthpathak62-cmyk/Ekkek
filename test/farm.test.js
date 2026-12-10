import test from 'node:test';
import assert from 'node:assert/strict';
import { FarmController } from '../src/farm.js';

// --------------------------------------------------------------- test utils

const FARM_CMDS = ['owo hunt', 'owo', 'owo daily', 'owo sell all'];

function makeMocks(overrides = {}) {
  const sent = [];
  const channel = {
    id: 'chan1',
    name: 'owo-farm',
    send: async (content) => {
      sent.push(content);
      return { content };
    },
  };
  const client = {
    user: { id: 'botid' },
    users: { fetch: async () => ({ send: async () => {} }) },
  };
  const cfg = {
    minDelay: 5,
    maxDelay: 10,
    ownerId: 'owner1',
    owoBotId: 'owo1',
    autoCollect: false,
    autoCollectMin: 1e12,
    prefix: '!owo',
    ...overrides,
  };
  return { sent, channel, client, cfg };
}

function owoMsg(content, channelId = 'chan1') {
  return {
    author: { id: 'owo1', bot: true, username: 'OwO', discriminator: '0' },
    channelId,
    content,
    embeds: [],
  };
}

async function waitFor(predicate, timeoutMs = 5000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (predicate()) return true;
    await new Promise((r) => setTimeout(r, 10));
  }
  return false;
}

/** Farm commands (hunt/owo/daily/sell) ka auto-reply - OwO ki tarah. */
function autoReply(farm, sent) {
  let handled = 0;
  const iv = setInterval(() => {
    while (handled < sent.length) {
      const cmd = sent[handled++];
      if (FARM_CMDS.includes(cmd)) farm.onMessage(owoMsg('Done!'));
    }
  }, 5);
  return () => clearInterval(iv);
}

// --------------------------------------------------------------- tests

test('start -> owo cash -> reply balance -> farm actions chalte hain', async () => {
  const { sent, channel, client, cfg } = makeMocks();
  const farm = new FarmController(client, cfg);
  const stopAuto = autoReply(farm, sent);
  try {
    farm.start(channel);
    assert.equal(await waitFor(() => sent.includes('owo cash')), true, 'pehla command owo cash hona chahiye');

    farm.onMessage(owoMsg('You currently have **10,000** Cowoncy!'));
    assert.equal(farm.balance, 10000);

    assert.equal(await waitFor(() => sent.length >= 2), true, 'dusra farm action aana chahiye');
    assert.ok(FARM_CMDS.includes(sent[1]), `unexpected second command: ${sent[1]}`);
    assert.equal(farm.running, true);
  } finally {
    stopAuto();
    farm.stop();
  }
  assert.equal(farm.running, false);
});

test('balance diff se earning track hoti hai', async () => {
  const { sent, channel, client, cfg } = makeMocks();
  const farm = new FarmController(client, cfg);
  const stopAuto = autoReply(farm, sent);
  try {
    farm.start(channel);
    await waitFor(() => sent.includes('owo cash'));
    farm.onMessage(owoMsg('You currently have **10,000** Cowoncy!'));
    assert.equal(farm.balance, 10000);

    // doosra balance check manually trigger karo
    farm.requestBalance(channel);
    await waitFor(() => sent.filter((s) => s === 'owo cash').length >= 2);
    farm.onMessage(owoMsg('You currently have **15,500** Cowoncy!'));
    assert.equal(farm.totalEarned, 5500);

    // balance girne par earning nahi ghatni chahiye (give ke baad)
    farm.requestBalance(channel);
    await waitFor(() => sent.filter((s) => s === 'owo cash').length >= 3);
    farm.onMessage(owoMsg('You currently have **500** Cowoncy!'));
    assert.equal(farm.totalEarned, 5500);
    assert.equal(farm.balance, 500);
  } finally {
    stopAuto();
    farm.stop();
  }
});

test('captcha aate hi farming PAUSED + alert jata hai', async () => {
  const { sent, channel, client, cfg } = makeMocks();
  const farm = new FarmController(client, cfg);
  const stopAuto = autoReply(farm, sent);
  try {
    farm.start(channel);
    await waitFor(() => sent.includes('owo cash'));
    farm.onMessage(owoMsg('You currently have **100** Cowoncy!'));
    await waitFor(() => sent.length >= 2);

    farm.onMessage(owoMsg('⚠️ Please complete this human verification to continue.'));
    assert.equal(farm.paused, true);
    assert.equal(farm.pauseReason, 'captcha');
    assert.equal(
      await waitFor(() => sent.some((s) => s.includes('PAUSED'))),
      true,
      'channel me pause alert chahiye',
    );

    // paused state me koi naya farm command nahi jaana chahiye
    await new Promise((r) => setTimeout(r, 50));
    const count = sent.length;
    await new Promise((r) => setTimeout(r, 80));
    assert.equal(sent.length, count, 'paused state me koi command nahi gaya');
  } finally {
    stopAuto();
    farm.stop();
  }
});

test('slowdown reply par backoff badhta hai', async () => {
  const { sent, channel, client, cfg } = makeMocks();
  const farm = new FarmController(client, cfg);
  try {
    farm.start(channel);
    await waitFor(() => sent.includes('owo cash'));

    farm.onMessage(owoMsg('Slow down! You are sending commands too fast.'));
    // +7000 slowdown se, phir next scheduling par -2000 decay -> kam se kam 4000 bachna chahiye
    assert.ok(farm.backoff >= 4000, `backoff badhna chahiye, got ${farm.backoff}`);
  } finally {
    farm.stop();
  }
});

test('OwO reply na aaye to timeout ke baad item resolve hota hai', async () => {
  const { channel, client, cfg } = makeMocks();
  const farm = new FarmController(client, cfg);
  try {
    farm.channel = channel;
    const r = await farm.enqueue({ type: 'hunt', content: 'owo hunt', channel, timeout: 60 });
    assert.equal(r.ok, false);
    assert.equal(r.timeout, true);
  } finally {
    farm.stop();
  }
});

test('stop pending items ko resolve karta hai', async () => {
  const { channel, client, cfg } = makeMocks();
  const farm = new FarmController(client, cfg);
  farm.start(channel);
  const p = farm.enqueue({ type: 'hunt', content: 'owo hunt', channel });
  farm.stop();
  const r = await p;
  assert.equal(r.ok, false);
  assert.equal(r.stopped, true);
});

test('give error -> collect fail', async () => {
  const { sent, channel, client, cfg } = makeMocks();
  const farm = new FarmController(client, cfg);
  const stopAuto = autoReply(farm, sent);
  try {
    farm.start(channel);
    await waitFor(() => sent.includes('owo cash'));
    farm.onMessage(owoMsg('You currently have **5,000** Cowoncy!'));

    const p = farm.collect(channel, 'owner1', null);
    // collect pehle ek aur balance request bhejega
    await waitFor(() => sent.filter((s) => s === 'owo cash').length >= 2);
    farm.onMessage(owoMsg('You currently have **5,000** Cowoncy!'));

    // ab give jayega
    await waitFor(() => sent.some((s) => s.startsWith('owo give')));
    farm.onMessage(owoMsg('You cannot give cowoncy unless you are level 10!'));
    const r = await p;
    assert.equal(r.ok, false);
    assert.match(String(r.error), /level 10/);
  } finally {
    stopAuto();
    farm.stop();
  }
});

test('auto-collect: balance limit par apne aap give', async () => {
  const { sent, channel, client, cfg } = makeMocks({ autoCollect: true, autoCollectMin: 1000 });
  const farm = new FarmController(client, cfg);
  const stopAuto = autoReply(farm, sent);
  try {
    farm.start(channel);
    await waitFor(() => sent.includes('owo cash'));
    farm.onMessage(owoMsg('You currently have **5,000** Cowoncy!'));

    assert.equal(await waitFor(() => sent.some((s) => s.startsWith('owo give <@owner1>'))), true,
      'auto give command jaana chahiye');
    farm.onMessage(owoMsg('You gave 5,000 cowoncy to owner!'));
    assert.equal(await waitFor(() => !farm.autoCollecting, 3000), true, 'autoCollecting reset hona chahiye');
  } finally {
    stopAuto();
    farm.stop();
  }
});
