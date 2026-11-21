/**
 * بوت تليغرام للتواصل بين المستخدمين والإدارة
 * يسمح بإرسال الرسائل والوسائط، الرد المباشر، وإدارة المستخدمين
 */
const TelegramBot = require('node-telegram-bot-api');
const express = require('express');
const config = require('./config');
const { createUserService } = require('./services/userService');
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
  await safeSendMessage(
    chatId,
    formatters.formatStatsMessage(stats, blockedCount, totalUsers),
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

const ctx = {
  bot,
  config,
  userService,
  uiService,
  rateLimiter,
  stats,
  state,
  safeSendMessage,
  safeAnswerCallbackQuery,
  sendBotInfoMessage,
  sendStatsMessage,
  sendBlockedListMessage
};

// تسجيل الأوامر في واجهة تليغرام
bot
  .setMyCommands([
    { command: 'start', description: 'بدء استخدام البوت' },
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

bot.onText(/^\/blocked(?:@\w+)?$/, async (msg) => {
  if (msg.chat?.type !== 'private' || !config.isAdmin(msg.chat.id)) return;
  await sendBlockedListMessage(msg.chat.id);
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

// خادم Express لفحص حالة الخدمة (Health Check)
const app = express();

app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'ok',
    uptime: Math.floor(process.uptime()),
    bot: 'running',
    version: config.version
  });
});

const server = app.listen(config.port, '0.0.0.0', () => {
  console.log(`Health API running on port ${config.port}`);
});

console.log(`تم تشغيل البوت بنجاح! (v${config.version})`);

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
    await bot.stopPolling();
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
