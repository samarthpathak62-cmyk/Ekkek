// Discord REST helpers - gateway ki zarurat nahi (Vercel serverless ke liye).
import { createPublicKey, verify as cryptoVerify } from 'node:crypto';

const API = 'https://discord.com/api/v10';

/** Discord API call with basic429 retry. token = bot token (ya interact token ke liye null). */
export async function discordApi(method, path, body, { token = null, bot = true } = {}) {
  const doFetch = async (attempt = 0) => {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = bot ? `Bot ${token}` : token;
    let res;
    try {
      res = await fetch(`${API}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (err) {
      // transient network error (connection reset/DNS) -2 quick retries
      if (attempt < 2) {
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
        return doFetch(attempt + 1);
      }
      const e = new Error(`Discord API ${method} ${path}: ${err.message}`);
      e.cause = err;
      throw e;
    }
    if (res.status === 429) {
      const data = await res.json().catch(() => ({}));
      const wait = Math.min(Number(data.retry_after) || 1, 10);
      await new Promise((r) => setTimeout(r, wait * 1000));
      return doFetch();
    }
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = { raw: text };
    }
    if (!res.ok) {
      const msg = data?.message || `${res.status} ${res.statusText}`;
      const err = new Error(`Discord API ${method} ${path}: ${msg}`);
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  };
  return doFetch();
}

export function sendMessage(channelId, content, token) {
  return discordApi('POST', `/channels/${channelId}/messages`, { content }, { token });
}

/** Newest-first messages (Discord default order). */
export function fetchMessages(channelId, limit = 50, token) {
  return discordApi('GET', `/channels/${channelId}/messages?limit=${limit}`, undefined, { token });
}

export function getChannel(channelId, token) {
  return discordApi('GET', `/channels/${channelId}`, undefined, { token });
}

/** Bulk overwrite global slash commands. */
export function registerGlobalCommands(commands, appId, token) {
  return discordApi('PUT', `/applications/${appId}/commands`, commands, { token });
}

/** Application ka interactions endpoint URL set karo. */
export function setInteractionsUrl(url, appId, token) {
  return discordApi('PATCH', `/applications/${appId}`, { interactions_endpoint_url: url }, { token });
}

/** Slash command ka deferred reply complete karo. */
export function editOriginal(token, appId, interactionToken, data) {
  return discordApi(
    'PATCH',
    `/webhooks/${appId}/${interactionToken}/messages/@original`,
    data,
    { token, bot: false },
  );
}

export function createFollowup(token, appId, interactionToken, data) {
  return discordApi('POST', `/webhooks/${appId}/${interactionToken}`, data, { token, bot: false });
}

/**
 * Discord interaction signature verify (Ed25519).
 * signature: hex header, timestamp: header, rawBody: exact request body.
 */
export function verifyInteraction({ signature, timestamp, rawBody, publicKeyHex }) {
  try {
    if (!signature || !timestamp || !rawBody || !publicKeyHex) return false;
    const keyBytes = Buffer.from(publicKeyHex, 'hex');
    if (keyBytes.length !== 32) return false;
    // raw32-byte ed25519 public key -> SPKI DER wrap
    const der = Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), keyBytes]);
    const key = createPublicKey({ key: der, format: 'der', type: 'spki' });
    const data = Buffer.from(`${timestamp}${rawBody}`, 'utf8');
    const sig = Buffer.from(signature, 'hex');
    if (sig.length !== 64) return false;
    return cryptoVerify(null, data, key, sig);
  } catch {
    return false;
  }
}
