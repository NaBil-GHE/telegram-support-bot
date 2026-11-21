// محدد معدل الرسائل لحماية الأدمن من الرسائل المزعجة (Spam)

/**
 * إنشاء محدد معدل رسائل بنظام النافذة المنزلقة لكل مستخدم
 * @param {{ maxMessages?: number, windowMs?: number }} [options]
 */
function createRateLimiter({ maxMessages = 5, windowMs = 10000 } = {}) {
  const userTimestamps = new Map();
  let checksCount = 0;

  function pruneExpired(now) {
    for (const [userId, timestamps] of userTimestamps.entries()) {
      const active = timestamps.filter((ts) => now - ts < windowMs);
      if (active.length === 0) {
        userTimestamps.delete(userId);
      } else {
        userTimestamps.set(userId, active);
      }
    }
  }

  /**
   * التحقق مما إذا كان مسموحاً للمستخدم بإرسال رسالة الآن
   * @param {number|string} userId
   * @param {number} [now]
   * @returns {{ allowed: boolean, retryAfterMs: number }}
   */
  function check(userId, now = Date.now()) {
    checksCount += 1;
    if (checksCount % 100 === 0) {
      pruneExpired(now);
    }

    const existing = userTimestamps.get(userId) || [];
    const recent = existing.filter((ts) => now - ts < windowMs);

    if (recent.length >= maxMessages) {
      userTimestamps.set(userId, recent);
      const oldest = recent[0];
      const retryAfterMs = Math.max(0, windowMs - (now - oldest));
      return { allowed: false, retryAfterMs };
    }

    recent.push(now);
    userTimestamps.set(userId, recent);
    return { allowed: true, retryAfterMs: 0 };
  }

  function reset(userId) {
    if (userId !== undefined) {
      userTimestamps.delete(userId);
    } else {
      userTimestamps.clear();
    }
  }

  return { check, reset };
}

module.exports = {
  createRateLimiter
};
