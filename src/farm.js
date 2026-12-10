import {
  collectText,
  extractBalance,
  isCaptcha,
  isSlowDown,
  isGiveError,
  isOwOAuthor,
} from './owoparser.js';

const rand = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;

/**
 * Farming controller.
 *
 * Sab kuch ek queue se guzarta hai (human-like pacing ke saath):
 *   farm actions (hunt/sell/daily/cash) + user actions (balance/collect/test)
 * OwO ka reply aate hi agla action schedule hota hai; reply na aaye to
 * timeout ke baad aage badhta hai.
 *
 * States: OFF -> RUNNING <-> PAUSED (captcha waghera) -> OFF
 */
export class FarmController {
  constructor(client, cfg) {
    this.client = client;
    this.cfg = cfg;

    this.channel = null;      // farm channel
    this.running = false;
    this.paused = false;
    this.pauseReason = null;

    this.queue = [];          // pending items
    this.current = null;      // item jiske reply ka wait ho raha hai
    this.timer = null;        // pacing timer (farm gap / small gap)

    this.stats = { commandsSent: 0, hunts: 0, sells: 0, startedAt: null };
    this.balance = null;
    this.totalEarned = 0;
    this.lastBalanceAt = 0;
    this.lastDailyAt = 0;
    this.huntsSinceSell = 0;
    this.tickCount = 0;
    this.backoff = 0;         // slowdown ke baad extra delay (ms)
    this.autoCollecting = false;
  }

  // ---------------------------------------------------------------- queue

  enqueue(item, options = {}) {
    const immediate = options.immediate === true || item.immediate === true;
    return new Promise((resolve) => {
      this.queue.push({ resolve, timeout: 9000, ...item });
      if (!this.current) {
        clearTimeout(this.timer);
        // user actions thoda jaldi, farm actions apne pacing par
        this.timer = setTimeout(() => this.process(), immediate ? rand(600, 1400) : rand(800, 2000));
      }
    });
  }

  async process() {
    if (this.current) return;
    const item = this.queue.shift();
    if (!item) {
      this.armNext();
      return;
    }
    const channel = item.channel || this.channel;
    if (!channel) {
      item.resolve?.({ ok: false, error: 'Koi channel set nahi hai. Pehle `on` command chalao.' });
      this.armNext();
      return;
    }
    // farm items ke paas resolve nahi hota - default noop, user items apna resolve layenge
    this.current = { timeout: 9000, resolve: () => {}, ...item, channel };
    try {
      await channel.send(item.content);
      this.stats.commandsSent += 1;
      if (item.type === 'hunt') this.stats.hunts += 1;
      if (item.type === 'sell') this.stats.sells += 1;
    } catch (err) {
      this.current = null;
      item.resolve?.({ ok: false, error: `Message bhejne me error: ${err.message}` });
      this.armNext();
      return;
    }
    this.current.timer = setTimeout(() => {
      // OwO ne reply hi nahi kiya
      this.finish({ ok: false, timeout: true });
    }, this.current.timeout);
  }

  finish(result) {
    const item = this.current;
    if (!item) return;
    clearTimeout(item.timer);
    this.current = null;
    try {
      item.resolve?.(result);
    } catch {
      /* resolver throw kare to ignore */
    }
    this.armNext();
  }

  /** Agla farm action schedule karo (agar ON hai). */
  armNext() {
    if (this.current) return;
    clearTimeout(this.timer);

    if (this.running && !this.paused && this.queue.length === 0) {
      const delay = rand(this.cfg.minDelay, this.cfg.maxDelay) + this.backoff;
      this.backoff = Math.max(0, this.backoff - 2000);
      this.timer = setTimeout(() => {
        this.queue.push(this.makeFarmItem());
        this.process();
      }, delay);
      return;
    }
    if (this.queue.length > 0) {
      this.timer = setTimeout(() => this.process(), rand(1000, 2500));
    }
  }

  makeFarmItem() {
    const now = Date.now();
    const channel = this.channel;

    // daily (hourly check)
    if (now - this.lastDailyAt > 60 * 60 * 1000) {
      this.lastDailyAt = now;
      return { type: 'daily', content: 'owo daily', channel };
    }
    // balance check (5 min me ek baar) - earning track isi se hoti hai
    if (this.balance === null || now - this.lastBalanceAt > 5 * 60 * 1000) {
      return { type: 'balance', content: 'owo cash', channel };
    }
    // hunt ke baad bech do
    if (this.huntsSinceSell >= 3) {
      this.huntsSinceSell = 0;
      return { type: 'sell', content: 'owo sell all', channel };
    }
    // alternate: free "owo" cash vs hunt
    this.tickCount += 1;
    if (this.tickCount % 2 === 0) {
      return { type: 'owo', content: 'owo', channel };
    }
    this.huntsSinceSell += 1;
    return { type: 'hunt', content: 'owo hunt', channel };
  }

  // ------------------------------------------------------------- OwO reply

  handleOwO(message) {
    const text = collectText(message);

    // Captcha tabhi matter karta hai jab farm chal raha ho
    if (this.running && isCaptcha(text)) {
      this.pause('captcha', text, message);
      return;
    }

    if (isSlowDown(text)) {
      this.backoff = Math.min(this.backoff + 7000, 45000);
    }

    const item = this.current;
    if (!item) return;
    // reply usi channel se aana chahiye jisme command gayi thi
    if (message.channelId !== item.channel.id) return;

    if (item.type === 'balance') {
      const balance = extractBalance(text);
      if (balance !== null) this.recordBalance(balance);
      this.finish({ ok: balance !== null, balance, text });
      return;
    }
    if (item.type === 'give') {
      if (isGiveError(text)) this.finish({ ok: false, error: text });
      else this.finish({ ok: true, text });
      return;
    }
    // hunt / sell / daily / owo / test -> koi bhi OwO reply = success
    this.finish({ ok: true, text });
  }

  recordBalance(balance) {
    const prev = this.balance;
    this.balance = balance;
    this.lastBalanceAt = Date.now();
    if (prev !== null && balance > prev) {
      this.totalEarned += balance - prev;
    }
    if (
      this.cfg.autoCollect &&
      this.cfg.ownerId &&
      balance >= this.cfg.autoCollectMin &&
      !this.autoCollecting
    ) {
      this.autoCollecting = true;
      this.dmOwner(`Auto-collect: ${balance} cowoncy owner ko bhej raha hoon...`);
      this.enqueue(
        { type: 'give', content: `owo give <@${this.cfg.ownerId}> ${balance}`, immediate: true },
      ).then((r) => {
        this.autoCollecting = false;
        this.dmOwner(r.ok ? `Auto-collect: ${balance} cash transfer ho gaya.` : `Auto-collect fail: ${r.error || r.text || 'unknown'}`);
      });
    }
  }

  // ------------------------------------------------------------- lifecycle

  async start(channel) {
    this.stop();
    this.channel = channel;
    this.running = true;
    this.paused = false;
    this.pauseReason = null;
    this.backoff = 0;
    this.huntsSinceSell = 0;
    this.lastDailyAt = 0;
    this.stats = { commandsSent: 0, hunts: 0, sells: 0, startedAt: Date.now() };
    this.enqueue({ type: 'balance', content: 'owo cash', channel, immediate: true });
  }

  stop() {
    const wasRunning = this.running;
    this.running = false;
    this.paused = false;
    this.pauseReason = null;
    clearTimeout(this.timer);
    this.timer = null;
    if (this.current) {
      clearTimeout(this.current.timer);
      const cur = this.current;
      this.current = null;
      cur.resolve?.({ ok: false, stopped: true });
    }
    while (this.queue.length) {
      this.queue.shift().resolve?.({ ok: false, stopped: true });
    }
    return wasRunning;
  }

  pause(reason, detail, message) {
    if (this.paused) return;
    this.paused = true;
    this.pauseReason = reason;
    clearTimeout(this.timer);
    this.timer = null;
    if (this.current) {
      clearTimeout(this.current.timer);
      const cur = this.current;
      this.current = null;
      cur.resolve?.({ ok: false, captcha: true, text: detail });
    }
    while (this.queue.length) {
      this.queue.shift().resolve?.({ ok: false, paused: true });
    }
    const owner = this.cfg.ownerId ? `<@${this.cfg.ownerId}> ` : '';
    this.alert(
      `${owner}⚠️ Farming PAUSED - OwO ne captcha/verification bheja. ` +
        `Jaake channel me captcha solve karo, phir \`${this.cfg.prefix} on\` se resume karo. ` +
        `(Detail: ${String(detail).slice(0, 150)})`,
    );
    this.dmOwner('OwO captcha aa gaya - farming pause kar di. Solve karke on se resume karo.');
  }

  // ------------------------------------------------------------- commands

  requestBalance(channel) {
    return this.enqueue({ type: 'balance', content: 'owo cash', channel, immediate: true, timeout: 10000 });
  }

  async test(channel) {
    const r = await this.enqueue({ type: 'test', content: 'owo cash', channel, immediate: true, timeout: 10000 });
    return r;
  }

  async collect(channel, targetId, amount) {
    if (!targetId) return { ok: false, error: 'Target user chahiye.' };
    const bal = await this.enqueue({ type: 'balance', content: 'owo cash', channel, immediate: true, timeout: 10000 });
    if (bal.balance === null || bal.balance === undefined) {
      return { ok: false, error: `OwO se balance nahi mil paya: ${bal.error || bal.text || 'no reply'}` };
    }
    const giveAmount = Number.isFinite(amount) && amount > 0 ? Math.min(amount, bal.balance) : bal.balance;
    if (giveAmount < 1) return { ok: false, error: 'Balance kam hai (0).' };
    const r = await this.enqueue({
      type: 'give',
      content: `owo give <@${targetId}> ${giveAmount}`,
      channel,
      immediate: true,
      timeout: 10000,
    });
    if (r.ok) {
      // balance refresh
      this.enqueue({ type: 'balance', content: 'owo cash', channel }).then((b) => {
        if (b.balance !== null && b.balance !== undefined) this.balance = b.balance;
      });
      return { ok: true, amount: giveAmount, text: r.text };
    }
    return { ok: false, error: r.error || r.text || 'give fail' };
  }

  status() {
    const state = !this.running ? 'OFF' : this.paused ? `PAUSED (${this.pauseReason})` : 'RUNNING';
    const started = this.stats.startedAt
      ? `<t:${Math.floor(this.stats.startedAt / 1000)}:R>`
      : '-';
    return {
      state,
      channel: this.channel ? `<#${this.channel.id}>` : '-',
      balance: this.balance !== null ? this.balance : 'unknown',
      earned: this.totalEarned,
      commands: this.stats.commandsSent,
      hunts: this.stats.hunts,
      sells: this.stats.sells,
      started,
      backoff: this.backoff,
    };
  }

  // ------------------------------------------------------------- helpers

  /** Farm channel + owner DM dono ko bhejo (pause jaise alerts ke liye). */
  alert(text) {
    if (this.channel) this.channel.send(text).catch(() => {});
    this.dmOwner(text);
  }

  dmOwner(text) {
    if (this.cfg.ownerId) this.tryDM(this.cfg.ownerId, text);
  }

  async tryDM(userId, text) {
    if (!userId) return;
    try {
      const user = await this.client.users.fetch(userId);
      await user.send(text);
    } catch {
      /* DMs off ho sakti hain - ignore */
    }
  }

  /** Gateway se aaya message - kya ye OwO ka hai? */
  onMessage(message) {
    if (message.author?.id === this.client.user?.id) return;
    if (!isOwOAuthor(message.author, this.cfg)) return;
    this.handleOwO(message);
  }
}
