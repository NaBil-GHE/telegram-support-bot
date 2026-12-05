// معالج نقرات الأزرار التفاعلية (Callback Queries)
const formatters = require('../utils/formatters');

/**
 * إنشاء معالج نقرات الأزرار
 * @param {Object} ctx سياق البوت المشترك
 */
function createCallbackHandler(ctx) {
  const {
    bot,
    config,
    userService,
    settingsService,
    ticketService,
    broadcastService,
    uiService,
    stats,
    state,
    safeSendMessage,
    safeAnswerCallbackQuery,
    sendStatsMessage,
    sendBlockedListMessage
  } = ctx;

  function isAdminUser(userId) {
    return config.isAdmin ? config.isAdmin(userId) : userId === config.adminId;
  }

  async function refreshAdminMessageKeyboard(msg, userId) {
    if (!msg?.chat?.id || !msg?.message_id) {
      return;
    }

    const profile = userService.getUserProfile(userId);
    const username = profile?.username && profile.username !== 'غير متوفر' ? profile.username : null;
    const isBlocked = userService.isUserBlocked(userId);
    const openTicket = ticketService ? ticketService.getOpenTicketByUser(userId) : null;

    try {
      await bot.editMessageReplyMarkup(
        uiService.createAdminKeyboard(userId, username, isBlocked, openTicket?.id || null),
        {
          chat_id: msg.chat.id,
          message_id: msg.message_id
        }
      );
    } catch {
      // تجاهل أخطاء التعديل إذا كانت الرسالة قديمة أو الأزرار لم تتغير
    }
  }

  async function handleUserCallback(callbackQuery) {
    const queryId = callbackQuery.id;
    const action = callbackQuery.data;
    const chatId = callbackQuery.message?.chat?.id;

    if (!chatId) {
      await safeAnswerCallbackQuery(queryId);
      return;
    }

    if (action === 'help') {
      await safeAnswerCallbackQuery(queryId, { text: 'عرض المساعدة' });
      await safeSendMessage(chatId, formatters.formatHelpMessage(false), {
        parse_mode: 'HTML'
      });
      return;
    }

    if (action === 'about') {
      await safeAnswerCallbackQuery(queryId, { text: 'حول البوت' });
      await safeSendMessage(chatId, formatters.formatAboutMessage(config.version), {
        parse_mode: 'HTML'
      });
      return;
    }

    const faqMatch = /^faq_([a-zA-Z0-9_-]+)$/.exec(action || '');
    if (faqMatch && settingsService) {
      const faq = settingsService.getFaqById(faqMatch[1]);
      if (faq) {
        await safeAnswerCallbackQuery(queryId, { text: 'الأسئلة الشائعة' });
        await safeSendMessage(
          chatId,
          `❓ <b>${formatters.escapeHtml(faq.question)}</b>\n\n${formatters.escapeHtml(faq.answer)}`,
          { parse_mode: 'HTML' }
        );
        return;
      }
    }

    const rateMatch = /^rate_(\d+)_([1-5])$/.exec(action || '');
    if (rateMatch && ticketService) {
      const ticketId = Number(rateMatch[1]);
      const score = Number(rateMatch[2]);
      const userId = callbackQuery.from?.id;
      const result = ticketService.rateTicket(ticketId, userId, score);

      if (!result.ok) {
        const msgText =
          result.reason === 'already_rated'
            ? 'لقد قمت بتقييم هذه التذكرة مسبقاً، شكراً لك!'
            : 'تعذر حفظ التقييم لهذه التذكرة.';
        await safeAnswerCallbackQuery(queryId, { text: msgText, show_alert: true });
        return;
      }

      await safeAnswerCallbackQuery(queryId, { text: `شكراً لتقييمك (${score}/5) ⭐` });
      try {
        await bot.editMessageReplyMarkup(
          { inline_keyboard: [] },
          { chat_id: chatId, message_id: callbackQuery.message.message_id }
        );
      } catch {
        // تجاهل خطأ تعديل الأزرار
      }
      await safeSendMessage(
        chatId,
        `🙏 شكراً لك! تم تسجيل تقييمك للتذكرة <b>#${ticketId}</b>: ${'⭐'.repeat(score)} (${score}/5).`,
        { parse_mode: 'HTML' }
      );

      // إشعار الأدمنز بالتقييم الجديد
      const targetAdmins = config.adminIds?.length ? config.adminIds : [config.adminId];
      for (const adminChatId of targetAdmins) {
        await safeSendMessage(
          adminChatId,
          `⭐ تقييم جديد للتذكرة <b>#${ticketId}</b> من المستخدم <code>${userId}</code>: <b>${score}/5</b>`,
          { parse_mode: 'HTML' }
        );
      }
      return;
    }

    await safeAnswerCallbackQuery(queryId);
  }

  async function handleAdminCallback(callbackQuery) {
    const queryId = callbackQuery.id;
    const action = callbackQuery.data || '';
    const msg = callbackQuery.message;
    const chat = msg?.chat;
    const chatId = chat?.id;

    if (!chatId || chat?.type !== 'private' || !isAdminUser(chatId)) {
      await safeAnswerCallbackQuery(queryId);
      return;
    }

    // إغلاق تذكرة مفتوحة وطلب تقييم من المستخدم
    const closeTicketMatch = /^close_ticket_(\d+)$/.exec(action);
    if (closeTicketMatch && ticketService) {
      const ticketId = Number(closeTicketMatch[1]);
      const closed = ticketService.closeTicket(ticketId, callbackQuery.from?.id || chatId);

      if (!closed) {
        await safeAnswerCallbackQuery(queryId, {
          text: 'التذكرة مغلقة بالفعل أو غير موجودة',
          show_alert: true
        });
        return;
      }

      await safeAnswerCallbackQuery(queryId, { text: `تم إغلاق التذكرة #${ticketId}` });
      await safeSendMessage(
        chatId,
        `✅ تم إغلاق التذكرة <b>#${ticketId}</b> وإرسال طلب التقييم للمستخدم (<code>${closed.userId}</code>).`,
        { parse_mode: 'HTML' }
      );

      await safeSendMessage(
        closed.userId,
        `✅ تم إغلاق تذكرتك رقم <b>#${ticketId}</b>.\nكيف تقيّم جودة الدعم الفني؟`,
        {
          parse_mode: 'HTML',
          reply_markup: uiService.createRatingKeyboard(ticketId)
        }
      );
      return;
    }

    // إرسال رد سريع جاهز لمستخدم محدد
    const quickSendMatch = /^sendqr_(\d+)_([a-zA-Z0-9_-]+)$/.exec(action);
    if (quickSendMatch && settingsService) {
      const [, rawUserId, templateId] = quickSendMatch;
      const numericUserId = userService.normalizeUserId(rawUserId);
      const template = settingsService.getQuickReplyById(templateId);

      if (numericUserId === null || !template) {
        await safeAnswerCallbackQuery(queryId, {
          text: 'القالب غير موجود أو المعرّف غير صالح',
          show_alert: true
        });
        return;
      }

      try {
        await bot.sendMessage(numericUserId, `${config.messages.adminPrefix}${template.text}`);
        if (stats) stats.messagesSent += 1;
        await safeSendMessage(
          chatId,
          `⚡ تم إرسال الرد الجاهز «<b>${formatters.escapeHtml(template.title)}</b>» إلى <code>${numericUserId}</code>.`,
          { parse_mode: 'HTML' }
        );
        await safeAnswerCallbackQuery(queryId, { text: 'تم إرسال الرد الجاهز' });
      } catch (error) {
        console.error('خطأ في إرسال الرد الجاهز:', error.message);
        await safeSendMessage(chatId, 'تعذر إرسال الرد الجاهز للمستخدم.');
        await safeAnswerCallbackQuery(queryId, { text: 'فشل الإرسال', show_alert: true });
      }
      return;
    }

    // أزرار مرتبطة بمستخدم محدد
    const userActionMatch = /^(reply|quick|block|unblock|info)_(\d+)$/.exec(action);
    if (userActionMatch) {
      const [, command, rawUserId] = userActionMatch;
      const numericUserId = userService.normalizeUserId(rawUserId);

      if (numericUserId === null) {
        await safeAnswerCallbackQuery(queryId, {
          text: 'معرّف المستخدم غير صالح',
          show_alert: true
        });
        return;
      }

      if (command === 'reply') {
        state.setReplyTarget(chatId, numericUserId);
        const profile = userService.getUserProfile(numericUserId);
        const label = profile?.displayName
          ? `${formatters.escapeHtml(profile.displayName)} (<code>${numericUserId}</code>)`
          : `<code>${numericUserId}</code>`;

        await safeSendMessage(
          chatId,
          `${formatters.escapeHtml(config.messages.replyPrompt)}\nالمستلم: ${label}`,
          {
            parse_mode: 'HTML',
            reply_markup: uiService.createCancelReplyKeyboard()
          }
        );
        await safeAnswerCallbackQuery(queryId, { text: 'الرجاء كتابة ردك الآن' });
        return;
      }

      if (command === 'quick' && settingsService) {
        const templates = settingsService.getQuickReplies();
        if (!templates.length) {
          await safeSendMessage(chatId, 'لا توجد ردود جاهزة حالياً. أضف قالباً باستخدام /addtemplate.');
          await safeAnswerCallbackQuery(queryId, { text: 'لا توجد قوالب' });
          return;
        }

        await safeSendMessage(
          chatId,
          `⚡ <b>اختر رداً جاهزاً لإرساله إلى</b> <code>${numericUserId}</code>:`,
          {
            parse_mode: 'HTML',
            reply_markup: uiService.createQuickRepliesKeyboard(numericUserId, templates)
          }
        );
        await safeAnswerCallbackQuery(queryId, { text: 'اختر الرد الجاهز' });
        return;
      }

      if (command === 'block') {
        if (isAdminUser(numericUserId)) {
          await safeAnswerCallbackQuery(queryId, {
            text: 'لا يمكنك حظر حساب أدمن!',
            show_alert: true
          });
          return;
        }

        userService.blockUser(numericUserId);
        await refreshAdminMessageKeyboard(msg, numericUserId);
        await safeSendMessage(chatId, `🚫 تم حظر المستخدم (<code>${numericUserId}</code>) بنجاح.`, {
          parse_mode: 'HTML'
        });
        await safeAnswerCallbackQuery(queryId, { text: 'تم حظر المستخدم' });
        return;
      }

      if (command === 'unblock') {
        const result = userService.unblockUser(numericUserId);
        if (result) {
          await refreshAdminMessageKeyboard(msg, numericUserId);
        }
        const feedback = result
          ? `🔓 تم إلغاء حظر المستخدم (<code>${numericUserId}</code>) بنجاح.`
          : `المستخدم (<code>${numericUserId}</code>) غير محظور بالفعل.`;

        await safeSendMessage(chatId, feedback, { parse_mode: 'HTML' });
        await safeAnswerCallbackQuery(queryId, {
          text: result ? 'تم إلغاء الحظر' : 'غير محظور'
        });
        return;
      }

      if (command === 'info') {
        const profile = userService.getUserProfile(numericUserId);
        const isBlocked = userService.isUserBlocked(numericUserId);
        await safeSendMessage(
          chatId,
          formatters.formatUserInfoMessage(numericUserId, profile, isBlocked),
          { parse_mode: 'HTML' }
        );
        await safeAnswerCallbackQuery(queryId, { text: 'تم عرض معلومات المستخدم' });
        return;
      }
    }

    // أزرار عامة للأدمن
    const adminFaqMatch = /^faq_([a-zA-Z0-9_-]+)$/.exec(action);
    if (adminFaqMatch && settingsService) {
      const faq = settingsService.getFaqById(adminFaqMatch[1]);
      if (faq) {
        await safeAnswerCallbackQuery(queryId, { text: 'الأسئلة الشائعة' });
        await safeSendMessage(
          chatId,
          `❓ <b>${formatters.escapeHtml(faq.question)}</b>\n\n${formatters.escapeHtml(faq.answer)}`,
          { parse_mode: 'HTML' }
        );
        return;
      }
    }

    if (action === 'confirm_broadcast' && broadcastService) {
      const draft = state.getPendingBroadcast?.(chatId);
      if (!draft) {
        await safeAnswerCallbackQuery(queryId, {
          text: 'لا يوجد بث جماعي بانتظار التأكيد',
          show_alert: true
        });
        return;
      }

      state.clearPendingBroadcast(chatId);
      const targetUserIds = userService
        .getAllUserIds()
        .filter((id) => !userService.isUserBlocked(id) && !isAdminUser(id));

      await safeAnswerCallbackQuery(queryId, { text: 'جارٍ إرسال البث الجماعي...' });
      await safeSendMessage(chatId, `📢 جارٍ إرسال البث إلى <b>${targetUserIds.length}</b> مستخدم...`, {
        parse_mode: 'HTML'
      });

      const report = await broadcastService.sendBroadcast({
        bot,
        targetUserIds,
        messageText: draft
      });

      if (stats) stats.messagesSent += report.sent;

      await safeSendMessage(
        chatId,
        `✅ <b>اكتمل البث الجماعي</b>\n` +
          `👥 المستهدفون: <b>${report.total}</b>\n` +
          `📤 تم الإرسال: <b>${report.sent}</b>\n` +
          `❌ فشل الإرسال: <b>${report.failed}</b>\n` +
          `🚫 حظروا البوت: <b>${report.blockedByUser}</b>`,
        { parse_mode: 'HTML' }
      );
      return;
    }

    if (action === 'cancel_broadcast') {
      if (state.getPendingBroadcast?.(chatId)) {
        state.clearPendingBroadcast(chatId);
        await safeSendMessage(chatId, '❌ تم إلغاء البث الجماعي.');
        await safeAnswerCallbackQuery(queryId, { text: 'تم إلغاء البث' });
      } else {
        await safeAnswerCallbackQuery(queryId, { text: 'لا يوجد بث قيد الانتظار' });
      }
      return;
    }

    if (action === 'cancel_reply') {
      if (state.getReplyTarget(chatId)) {
        state.clearReplyTarget(chatId);
        await safeSendMessage(chatId, config.messages.replyCancelled);
        await safeAnswerCallbackQuery(queryId, { text: 'تم إلغاء الرد' });
      } else {
        await safeAnswerCallbackQuery(queryId, { text: 'لا يوجد رد قيد الانتظار' });
      }
      return;
    }

    if (action === 'toggle_away' && settingsService) {
      const { awayMode, awayMessage } = settingsService.toggleAwayMode();
      const statusText = awayMode
        ? `🌙 تم <b>تفعيل وضع الغياب</b>.\nالرسالة التلقائية:\n<i>${formatters.escapeHtml(awayMessage)}</i>`
        : '☀️ تم <b>إيقاف وضع الغياب</b>. البوت يعمل بالوضع الطبيعي الآن.';
      await safeSendMessage(chatId, statusText, {
        parse_mode: 'HTML',
        reply_markup: uiService.createUserManagementKeyboard(awayMode)
      });
      await safeAnswerCallbackQuery(queryId, {
        text: awayMode ? 'تم تفعيل وضع الغياب' : 'تم إيقاف وضع الغياب'
      });
      return;
    }

    if (action === 'manage_users') {
      const isAway = settingsService ? settingsService.isAwayMode() : false;
      await safeSendMessage(chatId, '<b>إدارة المستخدمين</b> 👥', {
        parse_mode: 'HTML',
        reply_markup: uiService.createUserManagementKeyboard(isAway)
      });
      await safeAnswerCallbackQuery(queryId, { text: 'إدارة المستخدمين' });
      return;
    }

    if (action === 'list_blocked') {
      await sendBlockedListMessage(chatId);
      await safeAnswerCallbackQuery(queryId, { text: 'تم عرض قائمة المحظورين' });
      return;
    }

    if (action === 'stats') {
      await sendStatsMessage(chatId);
      await safeAnswerCallbackQuery(queryId, { text: 'إحصائيات البوت' });
      return;
    }

    if (action === 'back') {
      await safeSendMessage(chatId, 'تم الرجوع للقائمة الرئيسية.', {
        reply_markup: uiService.createAdminMenuKeyboard()
      });
      await safeAnswerCallbackQuery(queryId, { text: 'رجوع' });
      return;
    }

    await safeAnswerCallbackQuery(queryId);
  }

  return async function onCallbackQuery(callbackQuery) {
    try {
      const senderId = callbackQuery?.from?.id;
      if (!isAdminUser(senderId)) {
        await handleUserCallback(callbackQuery);
        return;
      }

      await handleAdminCallback(callbackQuery);
    } catch (error) {
      console.error('خطأ في معالجة نقرة الزر:', error.message);
    }
  };
}

module.exports = {
  createCallbackHandler
};
