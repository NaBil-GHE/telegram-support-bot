/**
 * بوت تليغرام للتواصل بين المستخدمين والإدارة
 * يسمح بإرسال الرسائل والوسائط، الرد المباشر، وإدارة المستخدمين
 */
const crypto = require('crypto');
const TelegramBot = require('node-telegram-bot-api');
const express = require('express');
const config = require('./config');
const { createUserService } = require('./services/userService');
const { createSettingsService } = require('./services/settingsService');
const { createTicketService } = require('./services/ticketService');
const broadcastService = require('./services/broadcastService');
const uiService = require('./services/uiService');
const formatters = require('./utils/formatters');
const { createRateLimiter } = require('./utils/rateLimiter');
const { createMessageHandler } = require('./handlers/messageHandler');
const { createCallbackHandler } = require('./handlers/callbackHandler');

// تهيئة الخدمات
const bot = new TelegramBot(config.token, config.botOptions);
const userService = createUserService({
  blockedUsersFile: config.blockedUsersFile,
  usersFile: config.usersFile
});
const settingsService = createSettingsService({
  settingsFile: config.settingsFile
});
const ticketService = createTicketService({
  ticketsFile: config.ticketsFile
});
const rateLimiter = createRateLimiter(config.rateLimit);

// إحصائيات البوت
const stats = {
  messagesReceived: 0,
  messagesSent: 0,
  startTime: new Date()
};

// حالة المحادثة والردود لكل أدمن بشكل مستقل
const MAX_TRACKED_MESSAGES = 1000;
const state = {
  replyTargetsByAdmin: new Map(),
  pendingBroadcastsByAdmin: new Map(),
  adminMessageUserMap: new Map(),
  trackAdminMessage(adminChatId, messageId, userId) {
    const key = `${adminChatId}:${messageId}`;
    this.adminMessageUserMap.set(key, userId);
    if (this.adminMessageUserMap.size > MAX_TRACKED_MESSAGES) {
      const oldestKey = this.adminMessageUserMap.keys().next().value;
      this.adminMessageUserMap.delete(oldestKey);
    }
  },
  getTrackedUserForAdminMessage(adminChatId, messageId) {
    return this.adminMessageUserMap.get(`${adminChatId}:${messageId}`) || null;
  },
  setReplyTarget(adminChatId, userId) {
    this.replyTargetsByAdmin.set(adminChatId, userId);
  },
  getReplyTarget(adminChatId) {
    return this.replyTargetsByAdmin.get(adminChatId) || null;
  },
  clearReplyTarget(adminChatId) {
    this.replyTargetsByAdmin.delete(adminChatId);
  },
  setPendingBroadcast(adminChatId, text) {
    this.pendingBroadcastsByAdmin.set(adminChatId, text);
  },
  getPendingBroadcast(adminChatId) {
    return this.pendingBroadcastsByAdmin.get(adminChatId) || null;
  },
  clearPendingBroadcast(adminChatId) {
    this.pendingBroadcastsByAdmin.delete(adminChatId);
  }
};

let cachedBotInfo = null;

async function safeSendMessage(chatId, text, options = {}) {
  try {
    return await bot.sendMessage(chatId, text, options);
  } catch (error) {
    console.error(`خطأ في إرسال رسالة إلى (${chatId}):`, error.message);
    return null;
  }
}

async function safeAnswerCallbackQuery(queryId, options = {}) {
  try {
    await bot.answerCallbackQuery(queryId, options);
  } catch (error) {
    console.error('خطأ في الرد على نقرة الزر:', error.message);
  }
}

async function sendBotInfoMessage(chatId) {
  try {
    if (!cachedBotInfo) {
      cachedBotInfo = await bot.getMe();
    }
    await safeSendMessage(chatId, formatters.formatBotInfoMessage(cachedBotInfo), {
      parse_mode: 'HTML'
    });
  } catch (error) {
    console.error('خطأ في جلب معلومات البوت:', error.message);
    await safeSendMessage(chatId, 'تعذر جلب معلومات البوت حالياً. حاول مرة أخرى.');
  }
}

async function sendStatsMessage(chatId) {
  const blockedCount = userService.getBlockedUsers().length;
  const totalUsers = userService.getUsersCount();
  const ticketMetrics = ticketService.getMetrics();
  await safeSendMessage(
    chatId,
    formatters.formatStatsMessage(stats, blockedCount, totalUsers, ticketMetrics),
    { parse_mode: 'HTML' }
  );
}

async function sendBlockedListMessage(chatId) {
  const blockedUsers = userService.getBlockedUsers();
  if (!blockedUsers.length) {
    await safeSendMessage(chatId, 'لا يوجد مستخدمون محظورون حالياً.');
    return;
  }

  const lines = blockedUsers.map((id) => {
    const profile = userService.getUserProfile(id);
    const label = profile?.displayName
      ? `${formatters.escapeHtml(profile.displayName)} (<code>${id}</code>)`
      : `<code>${id}</code>`;
    return `• ${label}`;
  });

  await safeSendMessage(
    chatId,
    `🚫 <b>المستخدمون المحظورون (${blockedUsers.length})</b>\n\n${lines.join('\n')}`,
    {
      parse_mode: 'HTML',
      reply_markup: uiService.createBlockedUsersKeyboard(blockedUsers, userService.getUserProfile)
    }
  );
}

async function sendFaqMessage(chatId) {
  const faqs = settingsService.getFaqs();
  if (!faqs.length) {
    await safeSendMessage(chatId, 'لا توجد أسئلة شائعة مضافة حالياً.');
    return;
  }

  await safeSendMessage(chatId, '❓ <b>الأسئلة الشائعة</b>\nاختر سؤالاً لعرض الإجابة:', {
    parse_mode: 'HTML',
    reply_markup: uiService.createFaqKeyboard(faqs)
  });
}

const ctx = {
  bot,
  config,
  userService,
  settingsService,
  ticketService,
  broadcastService,
  uiService,
  rateLimiter,
  stats,
  state,
  safeSendMessage,
  safeAnswerCallbackQuery,
  sendBotInfoMessage,
  sendStatsMessage,
  sendBlockedListMessage,
  sendFaqMessage
};

// تسجيل الأوامر في واجهة تليغرام
bot
  .setMyCommands([
    { command: 'start', description: 'بدء استخدام البوت' },
    { command: 'faq', description: 'الأسئلة الشائعة' },
    { command: 'help', description: 'طريقة الاستخدام والأوامر' },
    { command: 'about', description: 'حول البوت والمطور' },
    { command: 'botinfo', description: 'معلومات البوت من Telegram' }
  ])
  .catch((error) => {
    console.error('تعذر تسجيل قائمة الأوامر في تليغرام:', error.message);
  });

// معالجة أمر /start
bot.onText(/^\/start(?:@\w+)?$/, async (msg) => {
  if (msg.chat?.type !== 'private') return;
  const chatId = msg.chat.id;

  if (config.isAdmin(chatId)) {
    await safeSendMessage(chatId, config.messages.adminWelcome, {
      reply_markup: uiService.createAdminMenuKeyboard()
    });
    return;
  }

  const userInfo = userService.getUserInfo(msg);
  if (userInfo) {
    userService.upsertUserProfile(userInfo);
  }

  await safeSendMessage(chatId, config.messages.welcome, {
    reply_markup: uiService.createUserMenuKeyboard()
  });
});

// معالجة أمر /faq
bot.onText(/^\/faq(?:@\w+)?$/, async (msg) => {
  if (msg.chat?.type !== 'private') return;
  await sendFaqMessage(msg.chat.id);
});

// معالجة أمر /broadcast للأدمن مع خطوة تأكيد
bot.onText(/^\/broadcast(?:@\w+)?(?:\s+([\s\S]+))?$/, async (msg, match) => {
  if (msg.chat?.type !== 'private' || !config.isAdmin(msg.chat.id)) return;
  const text = (match?.[1] || '').trim();
  if (!text) {
    await safeSendMessage(
      msg.chat.id,
      'الصيغة الصحيحة: <code>/broadcast نص الإشعار المراد إرساله للجميع</code>',
      { parse_mode: 'HTML' }
    );
    return;
  }

  const targetCount = userService
    .getAllUserIds()
    .filter((id) => !userService.isUserBlocked(id) && !config.isAdmin(id)).length;

  if (targetCount === 0) {
    await safeSendMessage(msg.chat.id, 'لا يوجد مستخدمون مسجلون لإرسال البث إليهم حالياً.');
    return;
  }

  state.setPendingBroadcast(msg.chat.id, text);
  await safeSendMessage(
    msg.chat.id,
    `📢 <b>معاينة البث الجماعي</b>\n\n${formatters.escapeHtml(text)}\n\n` +
      `سيتم الإرسال إلى <b>${targetCount}</b> مستخدم (غير محظورين). هل تريد المتابعة؟`,
    {
      parse_mode: 'HTML',
      reply_markup: uiService.createBroadcastConfirmKeyboard(targetCount)
    }
  );
});

// معالجة أمر /help
bot.onText(/^\/help(?:@\w+)?$/, async (msg) => {
  if (msg.chat?.type !== 'private') return;
  const isAdmin = config.isAdmin(msg.chat.id);
  await safeSendMessage(msg.chat.id, formatters.formatHelpMessage(isAdmin), {
    parse_mode: 'HTML'
  });
});

// معالجة أمر /about
bot.onText(/^\/about(?:@\w+)?$/, async (msg) => {
  if (msg.chat?.type !== 'private') return;
  await safeSendMessage(msg.chat.id, formatters.formatAboutMessage(config.version), {
    parse_mode: 'HTML'
  });
});

// معالجة أمر /botinfo و /info
bot.onText(/^\/(?:botinfo|info)(?:@\w+)?$/, async (msg) => {
  if (msg.chat?.type !== 'private') return;
  await sendBotInfoMessage(msg.chat.id);
});

// أوامر خاصة بالأدمن
bot.onText(/^\/cancel(?:@\w+)?$/, async (msg) => {
  if (msg.chat?.type !== 'private' || !config.isAdmin(msg.chat.id)) return;
  if (state.getReplyTarget(msg.chat.id)) {
    state.clearReplyTarget(msg.chat.id);
    await safeSendMessage(msg.chat.id, config.messages.replyCancelled);
  } else {
    await safeSendMessage(msg.chat.id, 'لا يوجد وضع رد نشط حالياً.');
  }
});

bot.onText(/^\/stats(?:@\w+)?$/, async (msg) => {
  if (msg.chat?.type !== 'private' || !config.isAdmin(msg.chat.id)) return;
  await sendStatsMessage(msg.chat.id);
});

bot.onText(/^\/tickets(?:@\w+)?$/, async (msg) => {
  if (msg.chat?.type !== 'private' || !config.isAdmin(msg.chat.id)) return;
  const openTickets = ticketService.getOpenTickets();
  if (!openTickets.length) {
    await safeSendMessage(msg.chat.id, '🎉 لا توجد تذاكر مفتوحة حالياً.');
    return;
  }

  const lines = openTickets.slice(0, 25).map((ticket) => {
    const profile = userService.getUserProfile(ticket.userId);
    const label = profile?.displayName
      ? `${formatters.escapeHtml(profile.displayName)} (<code>${ticket.userId}</code>)`
      : `<code>${ticket.userId}</code>`;
    return `• <b>#${ticket.id}</b> — ${label}`;
  });

  await safeSendMessage(
    msg.chat.id,
    `🎫 <b>التذاكر المفتوحة (${openTickets.length})</b>\n\n${lines.join('\n')}`,
    { parse_mode: 'HTML' }
  );
});

bot.onText(/^\/blocked(?:@\w+)?$/, async (msg) => {
  if (msg.chat?.type !== 'private' || !config.isAdmin(msg.chat.id)) return;
  await sendBlockedListMessage(msg.chat.id);
});

// تفعيل/إيقاف وضع الغياب مع إمكانية تمرير رسالة مخصصة
bot.onText(/^\/away(?:@\w+)?(?:\s+([\s\S]+))?$/, async (msg, match) => {
  if (msg.chat?.type !== 'private' || !config.isAdmin(msg.chat.id)) return;
  const arg = (match?.[1] || '').trim();

  let result;
  if (!arg) {
    result = settingsService.toggleAwayMode();
  } else if (/^(off|إيقاف|ايقاف)$/i.test(arg)) {
    result = settingsService.setAwayMode(false);
  } else if (/^(on|تفعيل)$/i.test(arg)) {
    result = settingsService.setAwayMode(true);
  } else {
    result = settingsService.setAwayMode(true, arg);
  }

  const text = result.awayMode
    ? `🌙 تم <b>تفعيل وضع الغياب</b>.\nالرسالة التلقائية:\n<i>${formatters.escapeHtml(result.awayMessage)}</i>`
    : '☀️ تم <b>إيقاف وضع الغياب</b>.';
  await safeSendMessage(msg.chat.id, text, { parse_mode: 'HTML' });
});

// عرض وإدارة قوالب الردود الجاهزة
bot.onText(/^\/templates(?:@\w+)?$/, async (msg) => {
  if (msg.chat?.type !== 'private' || !config.isAdmin(msg.chat.id)) return;
  const templates = settingsService.getQuickReplies();
  const list = templates.length
    ? templates
        .map(
          (tpl) =>
            `• <b>${formatters.escapeHtml(tpl.title)}</b> (<code>${formatters.escapeHtml(tpl.id)}</code>)\n  ${formatters.escapeHtml(tpl.text)}`
        )
        .join('\n\n')
    : 'لا توجد قوالب حالياً.';

  await safeSendMessage(
    msg.chat.id,
    `⚡ <b>قوالب الردود الجاهزة</b>\n\n${list}\n\n` +
      `➕ لإضافة قالب: <code>/addtemplate العنوان | نص الرد</code>\n` +
      `🗑 لحذف قالب: <code>/deltemplate معرف_القالب</code>`,
    { parse_mode: 'HTML' }
  );
});

bot.onText(/^\/addtemplate(?:@\w+)?\s+([\s\S]+)$/, async (msg, match) => {
  if (msg.chat?.type !== 'private' || !config.isAdmin(msg.chat.id)) return;
  const parts = (match?.[1] || '').split('|');
  if (parts.length < 2) {
    await safeSendMessage(
      msg.chat.id,
      'الصيغة الصحيحة: <code>/addtemplate العنوان | نص الرد</code>',
      { parse_mode: 'HTML' }
    );
    return;
  }

  const title = parts[0].trim();
  const text = parts.slice(1).join('|').trim();
  const created = settingsService.addQuickReply(title, text);
  if (!created) {
    await safeSendMessage(msg.chat.id, 'تعذر إضافة القالب. تأكد من إدخال العنوان والنص.');
    return;
  }

  await safeSendMessage(
    msg.chat.id,
    `✅ تم إضافة القالب «<b>${formatters.escapeHtml(created.title)}</b>» (<code>${formatters.escapeHtml(created.id)}</code>).`,
    { parse_mode: 'HTML' }
  );
});

bot.onText(/^\/deltemplate(?:@\w+)?\s+(\S+)$/, async (msg, match) => {
  if (msg.chat?.type !== 'private' || !config.isAdmin(msg.chat.id)) return;
  const id = (match?.[1] || '').trim();
  const removed = settingsService.removeQuickReply(id);
  await safeSendMessage(
    msg.chat.id,
    removed ? `🗑 تم حذف القالب (<code>${formatters.escapeHtml(id)}</code>).` : 'لم يتم العثور على قالب بهذا المعرّف.',
    { parse_mode: 'HTML' }
  );
});

// إرسال نسخة احتياطية كاملة لبيانات البوت كملف JSON للأدمن
bot.onText(/^\/backup(?:@\w+)?$/, async (msg) => {
  if (msg.chat?.type !== 'private' || !config.isAdmin(msg.chat.id)) return;
  try {
    userService.saveAll();
    const snapshot = {
      exportedAt: new Date().toISOString(),
      version: config.version,
      blockedUsers: userService.getBlockedUsers(),
      users: userService.getAllUsersSnapshot(),
      settings: settingsService.getSnapshot(),
      tickets: ticketService.getSnapshot()
    };

    const jsonBuffer = Buffer.from(JSON.stringify(snapshot, null, 2), 'utf8');
    const dateStamp = new Date().toISOString().slice(0, 10);
    const filename = `bot-backup-${dateStamp}.json`;

    await bot.sendDocument(
      msg.chat.id,
      jsonBuffer,
      {
        caption: `💾 نسخة احتياطية للبيانات (${dateStamp})\nالمستخدمون: ${userService.getUsersCount()} | المحظورون: ${snapshot.blockedUsers.length} | التذاكر: ${snapshot.tickets.tickets.length}`
      },
      {
        filename,
        contentType: 'application/json'
      }
    );
  } catch (error) {
    console.error('خطأ في إنشاء النسخة الاحتياطية:', error.message);
    await safeSendMessage(msg.chat.id, 'تعذر إنشاء النسخة الاحتياطية حالياً.');
  }
});

// تسجيل معالجات الرسائل والأزرار
bot.on('message', createMessageHandler(ctx));
bot.on('callback_query', createCallbackHandler(ctx));

// معالجة أخطاء الاتصال بشكل آمن دون كشف معلومات حساسة
bot.on('polling_error', (error) => {
  console.error('خطأ في الاتصال بواجهة برمجة تطبيقات تليغرام:', error.message);
  if (error.code) {
    console.error('رمز الخطأ:', error.code);
  }
});

bot.on('error', (error) => {
  console.error('خطأ عام في البوت:', error.message);
});

// خادم Express لفحص حالة الخدمة (Health Check) ودعم Webhook الاختياري
const app = express();
app.use(express.json({ limit: '2mb' }));

app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'ok',
    uptime: Math.floor(process.uptime()),
    bot: 'running',
    mode: config.webhookUrl ? 'webhook' : 'polling',
    version: config.version
  });
});

if (config.webhookUrl) {
  app.post(config.webhookPath, (req, res) => {
    const receivedToken = req.get('X-Telegram-Bot-Api-Secret-Token') || '';
    const expectedToken = config.webhookSecretToken || '';

    if (!expectedToken) {
      return res.status(401).json({ error: 'unauthorized' });
    }

    const expectedBuf = Buffer.from(expectedToken, 'utf8');
    const receivedBuf = Buffer.from(receivedToken, 'utf8');
    if (
      receivedBuf.length !== expectedBuf.length ||
      !crypto.timingSafeEqual(receivedBuf, expectedBuf)
    ) {
      return res.status(401).json({ error: 'unauthorized' });
    }

    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      return res.status(400).json({ error: 'invalid_update' });
    }

    bot.processUpdate(req.body);
    return res.sendStatus(200);
  });
}

const server = app.listen(config.port, '0.0.0.0', async () => {
  console.log(`Health API running on port ${config.port}`);

  if (config.webhookUrl) {
    const fullWebhookUrl = `${config.webhookUrl}${config.webhookPath}`;
    try {
      const webhookOptions = config.webhookSecretToken
        ? { secret_token: config.webhookSecretToken }
        : {};
      await bot.setWebHook(fullWebhookUrl, webhookOptions);
      console.log(`تم تفعيل وضع Webhook على المسار: ${config.webhookPath}`);
    } catch (error) {
      console.error('خطأ في تفعيل Webhook:', error.message);
    }
  }
});

console.log(`تم تشغيل البوت بنجاح! (v${config.version} - ${config.webhookUrl ? 'webhook' : 'polling'})`);

// الإغلاق الآمن للبوت والخادم عند تلقي إشارات الإيقاف
let isShuttingDown = false;
async function gracefulShutdown(signal) {
  if (isShuttingDown) {
    return;
  }
  isShuttingDown = true;
  console.log(`استلام إشارة ${signal} — إيقاف تشغيل البوت بشكل آمن...`);

  try {
    userService.saveAll();
    if (!config.webhookUrl) {
      await bot.stopPolling();
    }
  } catch (error) {
    console.error('خطأ أثناء إيقاف البوت:', error.message);
  }

  server.close(() => {
    process.exit(0);
  });

  // مهلة أمان في حال تعليق إغلاق الخادم
  setTimeout(() => process.exit(0), 5000).unref();
}

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
