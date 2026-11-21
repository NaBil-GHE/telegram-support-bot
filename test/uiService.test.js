const test = require('node:test');
const assert = require('node:assert/strict');
const uiService = require('../services/uiService');

test('createAdminKeyboard toggles block/unblock and includes direct contact for username', () => {
  const activeKb = uiService.createAdminKeyboard(123, '@alice_dev', false);
  const flatActive = activeKb.inline_keyboard.flat();

  assert.ok(flatActive.some((btn) => btn.callback_data === 'reply_123'));
  assert.ok(flatActive.some((btn) => btn.callback_data === 'block_123'));
  assert.ok(!flatActive.some((btn) => btn.callback_data === 'unblock_123'));
  assert.ok(flatActive.some((btn) => btn.url === 'https://t.me/alice_dev'));

  const blockedKb = uiService.createAdminKeyboard(123, null, true);
  const flatBlocked = blockedKb.inline_keyboard.flat();

  assert.ok(flatBlocked.some((btn) => btn.callback_data === 'unblock_123'));
  assert.ok(!flatBlocked.some((btn) => btn.url));
});

test('createBlockedUsersKeyboard generates unblock buttons and back button', () => {
  const kb = uiService.createBlockedUsersKeyboard([10, 20], (id) =>
    id === 10 ? { displayName: '@spammer' } : null
  );

  assert.equal(kb.inline_keyboard.length, 3);
  assert.equal(kb.inline_keyboard[0][0].callback_data, 'unblock_10');
  assert.match(kb.inline_keyboard[0][0].text, /@spammer/);
  assert.equal(kb.inline_keyboard[1][0].callback_data, 'unblock_20');
  assert.equal(kb.inline_keyboard[2][0].callback_data, 'manage_users');
});

test('createCancelReplyKeyboard includes cancel_reply callback', () => {
  const kb = uiService.createCancelReplyKeyboard();
  assert.equal(kb.inline_keyboard[0][0].callback_data, 'cancel_reply');
});
