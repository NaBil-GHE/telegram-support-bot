// معالج الرسائل الواردة من المستخدمين والأدمن
const formatters = require('../utils/formatters');

/**
 * التحقق مما إذا كانت الرسالة تحتوي على وسائط (صورة، ملف، صوت، فيديو، إلخ)
 * @param {Object} msg
 * @returns {boolean}
 */
function hasMediaAttachment(msg) {
  return Boolean(
    msg.photo ||
    msg.video ||
    msg.document ||
    msg.audio ||
    msg.voice ||
    msg.sticker ||
    msg.animation ||
    msg.video_note ||
    msg.location ||
    msg.contact
  );
}

/**
 * إنشاء معالج الرسائل
 * @param {Object} ctx سياق البوت المشترك
 */
function createMessageHandler(ctx) {
  const {
    bot,
    config,
    userService,
    settingsService,
    ticketService,
    uiService,
    rateLimiter,
    stats,
    state,
    safeSendMessage,
    sendBotInfoMessage,
    sendStatsMessage,
    sendFaqMessage
  } = ctx;

  async function sendReplyToUser(adminChatId, targetUserId, msg) {
    const text = (msg.text || '').trim();
    const isMedia = hasMediaAttachment(msg);

    if (!text && !isMedia) {
      await safeSendMessage(adminChatId, 'الرجاء إرسال نص أو وسائط صالحة للرد على المستخدم.');
      return false;
    }

    try {
      if (text && !isMedia) {
        await bot.sendMessage(targetUserId, `${config.messages.adminPrefix}${text}`);
      } else {
        await bot.copyMessage(targetUserId, adminChatId, msg.message_id);
      }

      stats.messagesSent += 1;
      await safeSendMessage(adminChatId, config.messages.replySent);
      return true;
    } catch (error) {
      console.error('خطأ في إرسال رد الأدمن:', error.message);
      const isBlockedByUser =
        error?.response?.statusCode === 403 ||
        /blocked by the user|chat not found|user is deactivated/i.test(error.message || '');

      const errMsg = isBlockedByUser
        ? 'تعذر إرسال الرد لأن المستخدم قام بحظر البوت أو أوقف المحادثة.'
        : 'تعذر إرسال الرد حالياً. حاول مرة أخرى.';

      await safeSendMessage(adminChatId, errMsg);
      return false;
    }
  }

  async function handleAdminMessage(msg) {
    const chatId = msg.chat.id;

    // 1) التحقق من الرد المباشر (Native Telegram Reply) على رسالة مستخدم
    const repliedMsgId = msg.reply_to_message?.message_id;
    const nativeTargetUserId = repliedMsgId
      ? state.getTrackedUserForAdminMessage(chatId, repliedMsgId)
      : null;

    if (nativeTargetUserId) {
      await sendReplyToUser(chatId, nativeTargetUserId, msg);
      return;
    }

    // 2) التحقق مما إذا كان الأدمن في وضع انتظار الرد عبر زر "رد عليه"
    const pendingTargetUserId = state.getReplyTarget(chatId);
    if (pendingTargetUserId) {
      const sent = await sendReplyToUser(chatId, pendingTargetUserId, msg);
      if (sent) {
        state.clearReplyTarget(chatId);
      }
      return;
    }

    // 3) رسالة عادية من الأدمن خارج وضع الرد
    const isAway = settingsService ? settingsService.isAwayMode() : false;
    await safeSendMessage(chatId, config.messages.adminWelcome, {
      reply_markup: uiService.createUserManagementKeyboard(isAway)
    });
  }

  async function handleUserMessage(msg, userInfo) {
    const chatId = msg.chat.id;
    const userId = userInfo.id;

    // تجاهل المستخدمين المحظورين بصمت
    if (userService.isUserBlocked(userId)) {
      return;
    }

    // تطبيق حد معدل الرسائل للحماية من السبام
    const rateCheck = rateLimiter.check(userId);
    if (!rateCheck.allowed) {
      await safeSendMessage(chatId, config.messages.rateLimited);
      return;
    }

    const text = msg.text || msg.caption || '';
    const isMedia = hasMediaAttachment(msg);

    if (!text.trim() && !isMedia) {
      return;
    }

    // تحديث ملف المستخدم وإحصائياته
    userService.upsertUserProfile(userInfo, { incrementMessages: true });

    // فتح تذكرة جديدة أو ربط الرسالة بالتذكرة المفتوحة الحالية
    const ticketResult = ticketService ? ticketService.getOrCreateOpenTicket(userId) : null;
    const ticket = ticketResult?.ticket || null;

    // إرسال تأكيد الاستلام أو رسالة وضع الغياب للمستخدم
    let ackMessage = settingsService?.isAwayMode()
      ? settingsService.getAwayMessage()
      : config.messages.messageSent;
    if (ticketResult?.isNew && ticket) {
      ackMessage = `🎫 تم فتح التذكرة #${ticket.id}\n${ackMessage}`;
    }
    await safeSendMessage(chatId, ackMessage);

    // تجهيز رسالة الأدمن مع الأزرار التفاعلية
    const adminMessage = formatters.formatAdminIncomingMessage(userInfo, text, isMedia, ticket);
    const username = userInfo.username !== 'غير متوفر' ? userInfo.username : null;
    const isBlocked = userService.isUserBlocked(userId);
    const targetAdmins = config.adminIds?.length ? config.adminIds : [config.adminId];

    // إرسال الرسالة لجميع الأدمنز المهيّئين
    for (const adminChatId of targetAdmins) {
      const sentHeader = await safeSendMessage(adminChatId, adminMessage, {
        parse_mode: 'HTML',
        reply_markup: uiService.createAdminKeyboard(userId, username, isBlocked, ticket?.id || null)
      });

      if (sentHeader?.message_id) {
        state.trackAdminMessage(adminChatId, sentHeader.message_id, userId);
      }

      if (isMedia) {
        try {
          const forwarded = await bot.forwardMessage(adminChatId, chatId, msg.message_id);
          if (forwarded?.message_id) {
            state.trackAdminMessage(adminChatId, forwarded.message_id, userId);
          }
        } catch (error) {
          console.error(`خطأ في تمرير وسائط المستخدم للأدمن (${adminChatId}):`, error.message);
        }
      }
    }

    stats.messagesSent += 1;
  }

  return async function onMessage(msg) {
    try {
      // تجاهل الرسائل القادمة من خارج المحادثات الخاصة
      if (!msg || msg.chat?.type !== 'private') {
        return;
      }

      // تجاهل الأوامر التي تعالج عبر bot.onText
      if (msg.text && msg.text.startsWith('/')) {
        return;
      }

      const chatId = msg.chat.id;
      const text = msg.text || '';
      const isAdmin = config.isAdmin ? config.isAdmin(chatId) : chatId === config.adminId;
      const userInfo = userService.getUserInfo(msg);

      if (!userInfo) {
        return;
      }

      // معالجة أزرار القائمة الثابتة
      if (text === 'الأسئلة الشائعة' && sendFaqMessage) {
        await sendFaqMessage(chatId);
        return;
      }

      if (text === 'المساعدة') {
        await safeSendMessage(chatId, formatters.formatHelpMessage(isAdmin), {
          parse_mode: 'HTML'
        });
        return;
      }

      if (text === 'حول البوت') {
        await safeSendMessage(chatId, formatters.formatAboutMessage(config.version), {
          parse_mode: 'HTML'
        });
        return;
      }

      if (text === 'معلومات البوت') {
        await sendBotInfoMessage(chatId);
        return;
      }

      if (isAdmin && text === 'إدارة المستخدمين') {
        const isAway = settingsService ? settingsService.isAwayMode() : false;
        await safeSendMessage(chatId, '<b>إدارة المستخدمين</b> 👥', {
          parse_mode: 'HTML',
          reply_markup: uiService.createUserManagementKeyboard(isAway)
        });
        return;
      }

      if (isAdmin && text === 'إحصائيات') {
        await sendStatsMessage(chatId);
        return;
      }

      stats.messagesReceived += 1;

      if (isAdmin) {
        await handleAdminMessage(msg);
        return;
      }

      await handleUserMessage(msg, userInfo);
    } catch (error) {
      console.error('خطأ في معالجة الرسالة:', error.message);
    }
  };
}

module.exports = {
  createMessageHandler,
  hasMediaAttachment
};
