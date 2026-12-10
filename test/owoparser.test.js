import test from 'node:test';
import assert from 'node:assert/strict';
import {
  collectText,
  extractBalance,
  isCaptcha,
  isSlowDown,
  isGiveError,
  isOwOAuthor,
} from '../src/owoparser.js';

test('extractBalance: "You currently have **12,345** Cowoncy!"', () => {
  assert.equal(extractBalance('You currently have **12,345** Cowoncy!'), 12345);
});

test('extractBalance: "Cowoncy: 5,000"', () => {
  assert.equal(extractBalance('Cowoncy: 5,000'), 5000);
});

test('extractBalance: abbreviations like 12.5k', () => {
  assert.equal(extractBalance('You have 12.5k Cowoncy'), 12500);
});

test('extractBalance: no number -> null', () => {
  assert.equal(extractBalance('You have no cowoncy yet.'), null);
  assert.equal(extractBalance(''), null);
  assert.equal(extractBalance(null), null);
});

test('isCaptcha detects verification prompts', () => {
  assert.equal(isCaptcha('⚠️ Please complete this human verification to continue.'), true);
  assert.equal(isCaptcha('Are you a human? Solve this captcha.'), true);
  assert.equal(isCaptcha('You hunted a dog!'), false);
});

test('isSlowDown detects anti-spam warnings', () => {
  assert.equal(isSlowDown('Slow down! You are sending commands too fast.'), true);
  assert.equal(isSlowDown('Whoa, cooldown active. Wait a bit.'), true);
  assert.equal(isSlowDown('You found 3 animals!'), false);
});

test('isGiveError detects give failures', () => {
  assert.equal(isGiveError('You cannot give cowoncy unless you are level 10!'), true);
  assert.equal(isGiveError('Not enough cowoncy in your balance.'), true);
  assert.equal(isGiveError('You gave 500 cowoncy to @someone!'), false);
});

test('collectText includes embed description and fields', () => {
  const msg = {
    content: 'header',
    embeds: [
      {
        title: 'Balance',
        description: 'desc here',
        fields: [{ name: 'Cowoncy', value: '9,999' }],
        footer: { text: 'footer text' },
      },
    ],
  };
  const text = collectText(msg);
  assert.match(text, /header/);
  assert.match(text, /Balance/);
  assert.match(text, /desc here/);
  assert.match(text, /9,999/);
  assert.match(text, /footer text/);
});

test('isOwOAuthor: bot flag + name, aur ID override', () => {
  const author = { bot: true, username: 'OwO', discriminator: '0', id: '111' };
  assert.equal(isOwOAuthor(author, {}), true);
  assert.equal(isOwOAuthor(author, { owoBotId: '111' }), true);
  assert.equal(isOwOAuthor(author, { owoBotId: '222' }), false);
  assert.equal(isOwOAuthor({ bot: false, username: 'OwO', id: '111' }, {}), false);
  assert.equal(isOwOAuthor({ bot: true, username: 'MEE6', id: '333' }, {}), false);
  assert.equal(isOwOAuthor(null, {}), false);
});
