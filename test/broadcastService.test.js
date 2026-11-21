const test = require('node:test');
const assert = require('node:assert/strict');
const { sendBroadcast } = require('../services/broadcastService');

test('sendBroadcast sends to unique users and tracks failures and blocks', async () => {
  const delivered = [];
  const bot = {
    async sendMessage(userId, text) {
      if (userId === 2) {
        const err = new Error('Forbidden: bot was blocked by the user');
        err.response = { statusCode: 403 };
        throw err;
      }
      if (userId === 3) {
        throw new Error('Network timeout');
      }
      delivered.push({ userId, text });
    }
  };

  const report = await sendBroadcast({
    bot,
    targetUserIds: [1, 2, 3, 1, 4],
    messageText: 'تحديث جديد للخدمة',
    delayMs: 0
  });

  assert.equal(report.total, 4);
  assert.equal(report.sent, 2);
  assert.equal(report.failed, 2);
  assert.equal(report.blockedByUser, 1);
  assert.equal(delivered.length, 2);
  assert.match(delivered[0].text, /تحديث جديد للخدمة/);
});
