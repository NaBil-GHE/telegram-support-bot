// أدوات تنسيق الرسائل والنصوص بشكل آمن لوضع HTML في تليغرام

/**
 * تهريب محارف HTML الخاصة لمنع أخطاء تنسيق تليغرام أو حقن الوسوم
 * @param {unknown} value
 * @returns {string}
 */
function escapeHtml(value) {
  if (value === null || value === undefined) {
    return '';
  }

  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * تنسيق مدة التشغيل بصيغة عربية مقروءة
 * @param {Date} startTime
 * @param {Date} [now]
 * @returns {string}
 */
function formatUptime(startTime, now = new Date()) {
  const totalMinutes = Math.max(0, Math.floor((now.getTime() - startTime.getTime()) / 60000));
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;

  const parts = [];
  if (days > 0) parts.push(`${days} يوم`);
  if (hours > 0) parts.push(`${hours} ساعة`);
  if (minutes > 0 || parts.length === 0) parts.push(`${minutes} دقيقة`);

  return parts.join(' و ');
}

/**
 * رسالة المساعدة الموحدة
 * @param {boolean} [isAdmin=false]
 * @returns {string}
 */
function formatHelpMessage(isAdmin = false) {
  const adminCommands = isAdmin
    ? `\n\n🔐 <b>أوامر الإدارة</b>\n/stats - عرض إحصائيات البوت\n/tickets - عرض التذاكر المفتوحة\n/blocked - عرض قائمة المحظورين\n/broadcast - إرسال بث جماعي للمستخدمين\n/away - تفعيل أو إيقاف وضع الغياب\n/templates - إدارة الردود الجاهزة\n/backup - تحميل نسخة احتياطية للبيانات\n/cancel - إلغاء وضع الرد الحالي\n\n💡 <i>تلميح: يمكنك أيضاً الرد مباشرة (Reply) على أي رسالة واردة من مستخدم لإرسال الرد إليه فوراً.</i>`
    : '';

  return (
    `📝 <b>كيفية استخدام البوت</b>\n` +
    `- أرسل رسالتك (نص، صورة، ملف، أو رسالة صوتية) وسنقوم بتوصيلها للإدارة\n` +
    `- ستتلقى رد الإدارة مباشرة عبر هذا البوت\n\n` +
    `🛠 <b>الأوامر المتاحة</b>\n` +
    `/start - بدء استخدام البوت\n` +
    `/faq - الأسئلة الشائعة\n` +
    `/help - عرض هذه المساعدة\n` +
    `/about - حول البوت\n` +
    `/botinfo - معلومات البوت` +
    adminCommands
  );
}

/**
 * رسالة حول البوت الموحدة
 * @param {string} [version='1.2.0']
 * @returns {string}
 */
function formatAboutMessage(version = '1.2.0') {
  return (
    `<b>بوت التواصل مع الإدارة</b> 📱\n\n` +
    `هذا البوت يسهل التواصل بين المستخدمين والإدارة.\n` +
    `الإصدار: <code>${escapeHtml(version)}</code>\n` +
    `<b>المطور:</b> @B_NBL\n` +
    `<b>للتواصل:</b> https://t.me/B_NBL`
  );
}

/**
 * تنسيق معلومات البوت من Telegram API
 * @param {Object} botInfo
 * @returns {string}
 */
function formatBotInfoMessage(botInfo) {
  const username = botInfo?.username ? `@${botInfo.username}` : 'غير متوفر';
  const botName = botInfo?.first_name || 'غير متوفر';
  const botId = botInfo?.id ?? 'غير متوفر';

  return (
    `🤖 <b>معلومات البوت</b>\n` +
    `الاسم: ${escapeHtml(botName)}\n` +
    `المعرّف: <code>${escapeHtml(botId)}</code>\n` +
    `اسم المستخدم: ${escapeHtml(username)}\n\n` +
    `📌 <b>ماذا يفعل؟</b>\n` +
    `يستقبل رسائل المستخدمين ويرسلها إلى الأدمن، ثم يوصّل رد الأدمن إلى المستخدم.\n\n` +
    `<b>الأوامر:</b>\n` +
    `/start - بدء الاستخدام\n` +
    `/help - طريقة الاستخدام\n` +
    `/about - معلومات المطور\n` +
    `/botinfo - بيانات البوت من Telegram`
  );
}

/**
 * تنسيق إحصائيات البوت
 * @param {{ messagesReceived: number, messagesSent: number, startTime: Date }} stats
 * @param {number} blockedCount
 * @param {number} totalUsers
 * @returns {string}
 */
function formatStatsMessage(stats, blockedCount = 0, totalUsers = 0, ticketMetrics = null) {
  const uptime = formatUptime(stats.startTime);

  let ticketSection = '';
  if (ticketMetrics) {
    const ratingLine =
      ticketMetrics.averageRating !== null
        ? `\n⭐ متوسط التقييم: <b>${ticketMetrics.averageRating} / 5</b> (${ticketMetrics.ratingsCount} تقييم)`
        : '';
    ticketSection =
      `\n🎫 التذاكر المفتوحة: <b>${ticketMetrics.open}</b> (المغلقة: ${ticketMetrics.closed})` +
      ratingLine;
  }

  return (
    `📊 <b>إحصائيات البوت</b>\n` +
    `📨 الرسائل المستلمة: <b>${stats.messagesReceived}</b>\n` +
    `📤 الرسائل المرسلة: <b>${stats.messagesSent}</b>\n` +
    `👥 إجمالي المستخدمين: <b>${totalUsers}</b>\n` +
    `🚫 المستخدمون المحظورون: <b>${blockedCount}</b>` +
    ticketSection +
    `\n⏱ وقت التشغيل: <b>${escapeHtml(uptime)}</b>`
  );
}

/**
 * تنسيق رسالة المستخدم الواردة للأدمن
 * @param {Object} userInfo
 * @param {string} text
 * @param {boolean} hasMedia
 * @param {Object|null} [ticket]
 * @returns {string}
 */
function formatAdminIncomingMessage(userInfo, text, hasMedia = false, ticket = null) {
  const trimmedText = (text || '').trim();
  let body;

  if (trimmedText && hasMedia) {
    body = `${escapeHtml(trimmedText)}\n\n<i>📎 توجد وسائط مرفقة أدناه.</i>`;
  } else if (trimmedText) {
    body = escapeHtml(trimmedText);
  } else {
    body = '<i>📎 رسالة غير نصية مرفقة أدناه.</i>';
  }

  const ticketLine = ticket ? `\n🎫 التذكرة: <b>#${escapeHtml(ticket.id)}</b>` : '';

  return (
    `📨 <b>رسالة جديدة من:</b> ${escapeHtml(userInfo.displayName)}\n` +
    `🆔 <code>${escapeHtml(userInfo.id)}</code>` +
    ticketLine +
    `\n\n<b>الرسالة:</b>\n${body}`
  );
}

/**
 * تنسيق بطاقة معلومات المستخدم للأدمن
 * @param {number} userId
 * @param {Object|null} profile
 * @param {boolean} isBlocked
 * @returns {string}
 */
function formatUserInfoMessage(userId, profile, isBlocked) {
  const status = isBlocked ? '🚫 محظور' : '✅ نشط';

  if (!profile) {
    return (
      `📊 <b>معلومات المستخدم</b>\n` +
      `🆔 المعرّف: <code>${escapeHtml(userId)}</code>\n` +
      `📌 الحالة: ${status}\n` +
      `ℹ️ لا تتوفر تفاصيل إضافية محفوظة لهذا المستخدم بعد.`
    );
  }

  const lastSeen = profile.lastSeen
    ? new Date(profile.lastSeen).toLocaleString('ar-EG', { hour12: false })
    : 'غير متوفر';

  return (
    `📊 <b>معلومات المستخدم</b>\n` +
    `🆔 المعرّف: <code>${escapeHtml(userId)}</code>\n` +
    `👤 الاسم: ${escapeHtml(profile.fullName || 'غير متوفر')}\n` +
    `🔗 اسم المستخدم: ${escapeHtml(profile.username || 'غير متوفر')}\n` +
    `🌐 اللغة: ${escapeHtml(profile.languageCode || 'غير متوفر')}\n` +
    `📌 الحالة: ${status}\n` +
    `💬 عدد الرسائل: <b>${profile.messageCount || 0}</b>\n` +
    `🕒 آخر نشاط: ${escapeHtml(lastSeen)}`
  );
}

module.exports = {
  escapeHtml,
  formatUptime,
  formatHelpMessage,
  formatAboutMessage,
  formatBotInfoMessage,
  formatStatsMessage,
  formatAdminIncomingMessage,
  formatUserInfoMessage
};
