// خدمة البث الجماعي للمستخدمين مع مراعاة حدود تليغرام

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * إرسال رسالة بث جماعي لقائمة من المستخدمين مع تأخير لطيف بين الرسائل
 * @param {{
 *   bot: Object,
 *   targetUserIds: number[],
 *   messageText: string,
 *   prefix?: string,
 *   delayMs?: number
 * }} options
 * @returns {Promise<{ total: number, sent: number, failed: number, blockedByUser: number }>}
 */
async function sendBroadcast({
  bot,
  targetUserIds,
  messageText,
  prefix = '📢 إشعار من الإدارة:\n\n',
  delayMs = 40
}) {
  const uniqueTargets = [...new Set(targetUserIds)];
  const result = {
    total: uniqueTargets.length,
    sent: 0,
    failed: 0,
    blockedByUser: 0
  };

  const payload = `${prefix}${messageText}`;

  for (let i = 0; i < uniqueTargets.length; i += 1) {
    const userId = uniqueTargets[i];
    try {
      await bot.sendMessage(userId, payload);
      result.sent += 1;
    } catch (error) {
      result.failed += 1;
      const isBlocked =
        error?.response?.statusCode === 403 ||
        /blocked by the user|chat not found|user is deactivated/i.test(error.message || '');
      if (isBlocked) {
        result.blockedByUser += 1;
      }
    }

    if (delayMs > 0 && i < uniqueTargets.length - 1) {
      await sleep(delayMs);
    }
  }

  return result;
}

module.exports = {
  sendBroadcast
};
