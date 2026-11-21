// خدمات واجهة المستخدم (الأزرار والقوائم)

/**
 * إنشاء لوحة المفاتيح الخاصة برسائل المستخدمين الواردة للأدمن
 * @param {number} userId معرف المستخدم
 * @param {string|null} [username] اسم المستخدم إن وجد
 * @param {boolean} [isBlocked=false] هل المستخدم محظور حالياً
 * @returns {Object} كائن يمثل لوحة المفاتيح
 */
function createAdminKeyboard(userId, username = null, isBlocked = false, ticketId = null) {
  const blockToggleButton = isBlocked
    ? { text: '🔓 إلغاء الحظر', callback_data: `unblock_${userId}` }
    : { text: '🚫 حظر المستخدم', callback_data: `block_${userId}` };

  const keyboard = {
    inline_keyboard: [
      [
        { text: '💬 رد عليه', callback_data: `reply_${userId}` },
        { text: '⚡ رد سريع', callback_data: `quick_${userId}` }
      ],
      [
        blockToggleButton,
        { text: 'ℹ️ معلومات المستخدم', callback_data: `info_${userId}` }
      ]
    ]
  };

  if (ticketId) {
    keyboard.inline_keyboard.push([
      { text: `✅ إغلاق التذكرة #${ticketId}`, callback_data: `close_ticket_${ticketId}` }
    ]);
  }

  keyboard.inline_keyboard.push([
    { text: '👥 إدارة المستخدمين', callback_data: 'manage_users' }
  ]);

  // إضافة زر "تواصل مباشر" إذا كان لدى المستخدم اسم مستخدم
  if (username && username !== 'غير متوفر') {
    const cleanUsername = username.replace(/^@/, '');
    if (cleanUsername) {
      keyboard.inline_keyboard.push([
        { text: '✉️ تواصل مباشر', url: `https://t.me/${cleanUsername}` }
      ]);
    }
  }

  return keyboard;
}

/**
 * إنشاء زر إلغاء وضع الرد للأدمن
 * @returns {Object}
 */
function createCancelReplyKeyboard() {
  return {
    inline_keyboard: [
      [{ text: '❌ إلغاء الرد', callback_data: 'cancel_reply' }]
    ]
  };
}

/**
 * إنشاء قائمة ثابتة للمستخدم تظهر أسفل خانة الكتابة
 * @returns {Object}
 */
function createUserMenuKeyboard() {
  return {
    keyboard: [
      [{ text: 'الأسئلة الشائعة' }, { text: 'المساعدة' }],
      [{ text: 'حول البوت' }, { text: 'معلومات البوت' }]
    ],
    resize_keyboard: true,
    is_persistent: true
  };
}

/**
 * إنشاء قائمة ثابتة للأدمن تظهر أسفل خانة الكتابة
 * @returns {Object}
 */
function createAdminMenuKeyboard() {
  return {
    keyboard: [
      [{ text: 'إدارة المستخدمين' }, { text: 'إحصائيات' }],
      [{ text: 'معلومات البوت' }, { text: 'المساعدة' }]
    ],
    resize_keyboard: true,
    is_persistent: true
  };
}

/**
 * إنشاء لوحة مفاتيح إدارة المستخدمين
 * @param {boolean} [isAway=false]
 * @returns {Object}
 */
function createUserManagementKeyboard(isAway = false) {
  const awayLabel = isAway ? '☀️ إيقاف وضع الغياب (مفعّل)' : '🌙 تفعيل وضع الغياب';
  return {
    inline_keyboard: [
      [{ text: '🚫 عرض المستخدمين المحظورين', callback_data: 'list_blocked' }],
      [{ text: awayLabel, callback_data: 'toggle_away' }],
      [
        { text: '📊 إحصائيات', callback_data: 'stats' },
        { text: '🔙 رجوع', callback_data: 'back' }
      ]
    ]
  };
}

/**
 * إنشاء لوحة الردود الجاهزة لمستخدم محدد
 * @param {number} userId
 * @param {Array<{ id: string, title: string, text: string }>} quickReplies
 * @returns {Object}
 */
function createQuickRepliesKeyboard(userId, quickReplies) {
  const rows = quickReplies.slice(0, 12).map((tpl) => [
    { text: `⚡ ${tpl.title}`, callback_data: `sendqr_${userId}_${tpl.id}` }
  ]);

  rows.push([{ text: '💬 كتابة رد مخصص', callback_data: `reply_${userId}` }]);
  return { inline_keyboard: rows };
}

/**
 * إنشاء لوحة مفاتيح لقائمة المحظورين مع أزرار سريعة لإلغاء الحظر
 * @param {number[]} blockedUsers
 * @param {(userId: number) => Object|null} [getUserProfile]
 * @returns {Object}
 */
function createBlockedUsersKeyboard(blockedUsers, getUserProfile = () => null) {
  const rows = blockedUsers.slice(0, 20).map((userId) => {
    const profile = getUserProfile(userId);
    const label = profile?.displayName ? `${profile.displayName} (${userId})` : String(userId);
    return [{ text: `🔓 إلغاء حظر ${label}`, callback_data: `unblock_${userId}` }];
  });

  rows.push([{ text: '🔙 رجوع', callback_data: 'manage_users' }]);

  return { inline_keyboard: rows };
}

/**
 * إنشاء لوحة الأسئلة الشائعة للمستخدمين
 * @param {Array<{ id: string, question: string, answer: string }>} faqs
 * @returns {Object}
 */
function createFaqKeyboard(faqs) {
  return {
    inline_keyboard: faqs.map((faq) => [
      { text: `❓ ${faq.question}`, callback_data: `faq_${faq.id}` }
    ])
  };
}

/**
 * إنشاء أزرار تأكيد البث الجماعي للأدمن
 * @param {number} recipientCount
 * @returns {Object}
 */
function createBroadcastConfirmKeyboard(recipientCount) {
  return {
    inline_keyboard: [
      [
        { text: `✅ تأكيد الإرسال (${recipientCount})`, callback_data: 'confirm_broadcast' },
        { text: '❌ إلغاء', callback_data: 'cancel_broadcast' }
      ]
    ]
  };
}

/**
 * إنشاء أزرار تقييم الخدمة بعد إغلاق التذكرة (1 إلى 5 نجوم)
 * @param {number} ticketId
 * @returns {Object}
 */
function createRatingKeyboard(ticketId) {
  return {
    inline_keyboard: [
      [1, 2, 3, 4, 5].map((score) => ({
        text: `⭐ ${score}`,
        callback_data: `rate_${ticketId}_${score}`
      }))
    ]
  };
}

module.exports = {
  createAdminKeyboard,
  createCancelReplyKeyboard,
  createUserMenuKeyboard,
  createAdminMenuKeyboard,
  createUserManagementKeyboard,
  createQuickRepliesKeyboard,
  createFaqKeyboard,
  createBroadcastConfirmKeyboard,
  createRatingKeyboard,
  createBlockedUsersKeyboard
};
