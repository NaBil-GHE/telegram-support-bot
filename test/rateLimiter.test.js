const test = require('node:test');
const assert = require('node:assert/strict');
const { createRateLimiter } = require('../utils/rateLimiter');

test('rateLimiter allows up to maxMessages within windowMs and blocks excess', () => {
  const limiter = createRateLimiter({ maxMessages: 3, windowMs: 10000 });
  const userId = 1001;

  assert.equal(limiter.check(userId, 1000).allowed, true);
  assert.equal(limiter.check(userId, 2000).allowed, true);
  assert.equal(limiter.check(userId, 3000).allowed, true);

  const blocked = limiter.check(userId, 4000);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.retryAfterMs, 7000);

  // بعد انتهاء النافذة الزمنية لأقدم رسالة يسمح مجدداً
  assert.equal(limiter.check(userId, 11001).allowed, true);
});

test('rateLimiter isolates users independently', () => {
  const limiter = createRateLimiter({ maxMessages: 1, windowMs: 5000 });
  assert.equal(limiter.check(1, 1000).allowed, true);
  assert.equal(limiter.check(1, 1500).allowed, false);
  assert.equal(limiter.check(2, 1500).allowed, true);
});
