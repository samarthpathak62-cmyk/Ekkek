import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { verifyInteraction } from '../lib/discord.js';

// Test keypair banao aur raw (32-byte) public key nikalo - Discord jaisa format.
const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const jwk = publicKey.export({ format: 'jwk' });
const rawPub = Buffer.from(jwk.x, 'base64url').toString('hex');
const rawPrivJwk = privateKey.export({ format: 'jwk' });

function signPayload(timestamp, body) {
  const data = Buffer.from(`${timestamp}${body}`, 'utf8');
  // private key DER se sign
  const priv = privateKey;
  return sign(null, data, priv).toString('hex');
}

test('verifyInteraction: valid signature accept hoti hai', () => {
  const timestamp = '1700000000';
  const body = JSON.stringify({ type: 1, test: 'ping' });
  const signature = signPayload(timestamp, body);
  assert.equal(
    verifyInteraction({ signature, timestamp, rawBody: body, publicKeyHex: rawPub }),
    true,
  );
});

test('verifyInteraction: bad signature reject', () => {
  const timestamp = '1700000000';
  const body = JSON.stringify({ type: 1 });
  const signature = signPayload(timestamp, body);
  assert.equal(
    verifyInteraction({ signature, timestamp, rawBody: body + 'x', publicKeyHex: rawPub }),
    false,
  );
  assert.equal(
    verifyInteraction({ signature: '00'.repeat(64), timestamp, rawBody: body, publicKeyHex: rawPub }),
    false,
  );
});

test('verifyInteraction: missing/garbage inputs reject', () => {
  assert.equal(verifyInteraction({}), false);
  assert.equal(
    verifyInteraction({ signature: 'ab', timestamp: '1', rawBody: '{}', publicKeyHex: 'zz' }),
    false,
  );
  assert.equal(
    verifyInteraction({ signature: 'ab', timestamp: '1', rawBody: '{}', publicKeyHex: 'aabb' }),
    false, //32-byte nahi
  );
});
