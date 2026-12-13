const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createUserService } = require('../services/userService');
const uiService = require('../services/uiService');
const { createRateLimiter } = require('../utils/rateLimiter');
const { createMessageHandler } = require('../handlers/messageHandler');
const { createCallbackHandler } = require('../handlers/callbackHandler');

function createTestContext({ adminIds = [999] } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tg-bot-handler-'));
  const sentMessages = [];
  const copiedMessages = [];
  const forwardedMessages = [];
  const callbackAnswers = [];
  let nextMsgId = 100;

  const bot = {
    async sendMessage(chatId, text, options = {}) {
      const id = ++nextMsgId;
      sentMessages.push({ id, chatId, text, options });
      return { message_id: id };
    },
    async copyMessage(targetChatId, fromChatId, messageId) {
      copiedMessages.push({ targetChatId, fromChatId, messageId });
      return { message_id: ++nextMsgId };
    },
    async forwardMessage(targetChatId, fromChatId, messageId) {
      const id = ++nextMsgId;
      forwardedMessages.push({ id, targetChatId, fromChatId, messageId });
      return { message_id: id };
    },
    async answerCallbackQuery(queryId, options = {}) {
      callbackAnswers.push({ queryId, options });
    },
    async editMessageReplyMarkup() {}
  };

  const adminSet = new Set(adminIds);
  const config = {
    adminId: adminIds[0],
    adminIds,
    isAdmin: (id) => adminSet.has(Number(id)),
    version: '1.2.0',
    messages: {
      messageSent: 'sent-ack',
      adminWelcome: 'admin-welcome',
      replySent: 'reply-sent',
      replyCancelled: 'reply-cancelled',
      replyPrompt: 'reply-prompt',
      adminPrefix: 'Admin: ',
      rateLimited: 'rate-limited'
    }
  };

  const userService = createUserService({
    blockedUsersFile: path.join(dir, 'blocked.json'),
    usersFile: path.join(dir, 'users.json'),
    logger: { log() {}, error() {} }
  });

  const state = {
    replyTargetsByAdmin: new Map(),
    adminMessageUserMap: new Map(),
    trackAdminMessage(adminChatId, messageId, userId) {
      this.adminMessageUserMap.set(`${adminChatId}:${messageId}`, userId);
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

  const stats = { messagesReceived: 0, messagesSent: 0, startTime: new Date() };

  const ctx = {
    bot,
    config,
    userService,
    uiService,
    rateLimiter: createRateLimiter({ maxMessages: 5, windowMs: 10000 }),
    stats,
    state,
    safeSendMessage: (chatId, text, options) => bot.sendMessage(chatId, text, options),
    safeAnswerCallbackQuery: (queryId, options) => bot.answerCallbackQuery(queryId, options),
    sendBotInfoMessage: async () => {},
    sendStatsMessage: async () => {},
    sendBlockedListMessage: async () => {}
  };

  return {
    ctx,
    sentMessages,
    copiedMessages,
    forwardedMessages,
    callbackAnswers,
    cleanup: () => fs.rmSync(dir, { recursive: true, force: true })
  };
}

test('user message forwards to admin and supports native admin reply', async () => {
  const env = createTestContext();
  try {
    const onMessage = createMessageHandler(env.ctx);

    await onMessage({
      message_id: 1,
      chat: { id: 500, type: 'private' },
      from: { id: 500, username: 'alice', first_name: 'Alice' },
      text: 'مرحباً بالدعم'
    });

    assert.equal(env.sentMessages.length, 2);
    assert.equal(env.sentMessages[0].chatId, 500);
    assert.equal(env.sentMessages[1].chatId, 999);
    const adminMsgId = env.sentMessages[1].id;
    assert.equal(env.ctx.state.getTrackedUserForAdminMessage(999, adminMsgId), 500);

    await onMessage({
      message_id: 2,
      chat: { id: 999, type: 'private' },
      from: { id: 999, first_name: 'Admin' },
      reply_to_message: { message_id: adminMsgId },
      text: 'أهلاً بك!'
    });

    assert.equal(env.sentMessages[2].chatId, 500);
    assert.equal(env.sentMessages[2].text, 'Admin: أهلاً بك!');
    assert.equal(env.sentMessages[3].chatId, 999);
    assert.equal(env.sentMessages[3].text, 'reply-sent');
  } finally {
    env.cleanup();
  }
});

test('multi-admin fan-out and independent reply targets work cleanly', async () => {
  const env = createTestContext({ adminIds: [999, 888] });
  try {
    const onMessage = createMessageHandler(env.ctx);
    const onCallback = createCallbackHandler(env.ctx);

    await onMessage({
      message_id: 1,
      chat: { id: 500, type: 'private' },
      from: { id: 500, username: 'alice', first_name: 'Alice' },
      text: 'مساعدة'
    });

    // كلا الأدمنين يستلمان الرسالة
    const adminChats = env.sentMessages.filter((m) => m.chatId !== 500).map((m) => m.chatId);
    assert.deepEqual(adminChats, [999, 888]);

    // الأدمن الأول لا يمكنه حظر الأدمن الثاني
    await onCallback({
      id: 'q-block-admin',
      from: { id: 999 },
      data: 'block_888',
      message: { chat: { id: 999 }, message_id: 10 }
    });
    assert.equal(env.ctx.userService.isUserBlocked(888), false);

    // حالات رد مستقلة لكل أدمن
    env.ctx.state.setReplyTarget(999, 500);
    env.ctx.state.setReplyTarget(888, 600);
    assert.equal(env.ctx.state.getReplyTarget(999), 500);
    assert.equal(env.ctx.state.getReplyTarget(888), 600);
  } finally {
    env.cleanup();
  }
});

test('admin callback supports reply + cancel, blocks self-blocking, and rejects non-private chats', async () => {
  const env = createTestContext();
  try {
    const onCallback = createCallbackHandler(env.ctx);

    await onCallback({
      id: 'q0',
      from: { id: 999 },
      data: 'reply_500',
      message: { chat: { id: -100123456, type: 'group' }, message_id: 9 }
    });
    assert.equal(env.ctx.state.getReplyTarget(999), null);

    await onCallback({
      id: 'q1',
      from: { id: 999 },
      data: 'block_999',
      message: { chat: { id: 999, type: 'private' }, message_id: 10 }
    });
    assert.equal(env.ctx.userService.isUserBlocked(999), false);

    await onCallback({
      id: 'q2',
      from: { id: 999 },
      data: 'reply_500',
      message: { chat: { id: 999, type: 'private' }, message_id: 11 }
    });
    assert.equal(env.ctx.state.getReplyTarget(999), 500);

    await onCallback({
      id: 'q3',
      from: { id: 999 },
      data: 'cancel_reply',
      message: { chat: { id: 999, type: 'private' }, message_id: 12 }
    });
    assert.equal(env.ctx.state.getReplyTarget(999), null);
  } finally {
    env.cleanup();
  }
});

test('admin can reply with media via copyMessage', async () => {
  const env = createTestContext();
  try {
    const onMessage = createMessageHandler(env.ctx);
    env.ctx.state.setReplyTarget(999, 500);

    await onMessage({
      message_id: 77,
      chat: { id: 999, type: 'private' },
      from: { id: 999, first_name: 'Admin' },
      photo: [{ file_id: 'abc' }]
    });

    assert.equal(env.copiedMessages.length, 1);
    assert.deepEqual(env.copiedMessages[0], {
      targetChatId: 500,
      fromChatId: 999,
      messageId: 77
    });
    assert.equal(env.ctx.state.getReplyTarget(999), null);
  } finally {
    env.cleanup();
  }
});
