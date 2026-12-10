// OwO bot ke messages parse karne ke pure functions.
// Inhe kisi Discord dependency ke bagair test kiya ja sakta hai (test/ folder).

const NUM = '([0-9][0-9,]*(?:\\.[0-9]+)?)\\s*([kKmMbB])?';

function parseNum(raw, suffix) {
  if (!raw) return null;
  const n = Number(String(raw).replace(/,/g, ''));
  if (!Number.isFinite(n)) return null;
  const s = (suffix || '').toLowerCase();
  if (s === 'k') return Math.round(n * 1e3);
  if (s === 'm') return Math.round(n * 1e6);
  if (s === 'b') return Math.round(n * 1e9);
  return Math.round(n);
}

/** Message + embeds ka combined text nikalta hai. */
export function collectText(message) {
  if (!message) return '';
  const parts = [];
  if (message.content) parts.push(message.content);
  for (const embed of message.embeds || []) {
    if (embed.title) parts.push(embed.title);
    if (embed.description) parts.push(embed.description);
    for (const field of embed.fields || []) {
      parts.push(`${field.name || ''} ${field.value || ''}`);
    }
    if (embed.footer?.text) parts.push(embed.footer.text);
  }
  return parts.join('\n');
}

/**
 * OwO "cash/balance" reply se cowoncy amount nikalta hai.
 * e.g. "You currently have **12,345** Cowoncy!" ya "Cowoncy: 5,000"
 */
export function extractBalance(text) {
  if (!text) return null;
  const p1 = new RegExp(`(?:cowoncy|cash|balance|money)\\s*[:\\-]?\\s*\\**\\s*${NUM}`, 'i');
  const p2 = new RegExp(`\\**\\s*${NUM}\\s*\\**\\s*(?:cowoncy)`, 'i');
  const m = text.match(p1) || text.match(p2);
  if (!m) return null;
  return parseNum(m[1], m[2]);
}

/** Captcha / human-verification ka signal? */
export function isCaptcha(text) {
  if (!text) return false;
  return /captcha|human\s*verification|verify\s*(?:that\s*)?you|are\s+you\s+(?:a\s+)?human|please\s+verify|verification\s+required|human\s+check/i.test(text);
}

/** OwO ka anti-spam / cooldown warning? */
export function isSlowDown(text) {
  if (!text) return false;
  return /slow\s*down|calm\s*down|whoa|not\s+so\s+fast|too\s+(?:fast|many|quick)|wait\s+(?:a|for)\s+(?:bit|moment|second|minute)|spam|rate\s*limit|cooldown|spamming/i.test(text);
}

/** `owo give` fail hua (level/requirement/not-enough-wager)? */
export function isGiveError(text) {
  if (!text) return false;
  return /cannot|can't|unable|not\s+enough|insufficient|must\s+(?:be|have|reach)|requires?|level\s*[0-9]+|too\s+low|don't\s+have/i.test(text);
}

/**
 * Kya ye message OwO bot ka hai?
 * config.owoBotId diya ho to ID se, warna naam (bot flag ke saath) se.
 */
export function isOwOAuthor(author, config = {}) {
  if (!author || author.bot !== true) return false;
  if (config.owoBotId) return author.id === config.owoBotId;
  const name = `${author.username || ''}#${author.discriminator || ''}`.toLowerCase();
  return name.includes('owo');
}
