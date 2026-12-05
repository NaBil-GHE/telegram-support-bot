const path = require('path');
const dotenv = require('dotenv');
const packageJson = require('./package.json');

// يدعم .env القياسي و.env.local المستخدم محلياً، مع أولوية للقيم المحلية.
dotenv.config({ path: path.join(__dirname, '.env') });
dotenv.config({ path: path.join(__dirname, '.env.local'), override: true });

function parsePositiveInt(value, fallback) {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}

const token = process.env.TELEGRAM_TOKEN?.trim();
const rawAdminIds = [
  process.env.ADMIN_ID?.trim(),
  ...(process.env.ADMIN_IDS ? process.env.ADMIN_IDS.split(',').map((v) => v.trim()) : [])
].filter(Boolean);

const adminIds = [...new Set(rawAdminIds.map(Number))].filter(
  (id) => Number.isSafeInteger(id) && id > 0
);

if (!token) {
  throw new Error('TELEGRAM_TOKEN غير مضبوط في ملف .env');
}

if (adminIds.length === 0) {
  throw new Error('ADMIN_ID أو ADMIN_IDS يجب أن يحتوي على رقم صحيح موجب واحد على الأقل');
}

const adminIdSet = new Set(adminIds);
const webhookUrl = process.env.WEBHOOK_URL?.trim().replace(/\/+$/, '') || null;
const webhookPath = process.env.WEBHOOK_PATH?.trim() || '/telegram-webhook';
const webhookSecretToken = process.env.WEBHOOK_SECRET_TOKEN?.trim() || null;

if (webhookUrl && !webhookSecretToken) {
  throw new Error('WEBHOOK_SECRET_TOKEN مطلوب عند تفعيل WEBHOOK_URL');
}

module.exports = {
  // بيانات التكوين الأساسية
  token,
  adminId: adminIds[0],
  adminIds,
  isAdmin: (userId) => adminIdSet.has(Number(userId)),
  port: parsePositiveInt(process.env.PORT, 3000),
  version: packageJson.version || '1.3.0',

  // إعدادات Webhook الاختيارية (إذا لم تُضبط يعمل البوت بوضع Polling)
  webhookUrl,
  webhookPath: webhookPath.startsWith('/') ? webhookPath : `/${webhookPath}`,
  webhookSecretToken,

  // إعدادات البوت
  botOptions: {
    polling: !webhookUrl,
    request: {
      timeout: 30000
    }
  },

  // حدود معدل الرسائل للحماية من السبام
  rateLimit: {
    maxMessages: parsePositiveInt(process.env.RATE_LIMIT_MAX_MESSAGES, 5),
    windowMs: parsePositiveInt(process.env.RATE_LIMIT_WINDOW_MS, 10000)
  },

  // مسارات الملفات
  blockedUsersFile: path.join(__dirname, 'data', 'blockedUsers.json'),
  usersFile: path.join(__dirname, 'data', 'users.json'),
  settingsFile: path.join(__dirname, 'data', 'settings.json'),
  ticketsFile: path.join(__dirname, 'data', 'tickets.json'),

  // رسائل البوت
  messages: {
    welcome: 'مرحباً بك في بوت التواصل مع الأدمن. أرسل رسالتك وسنرد عليك في أقرب وقت.',
    messageSent: 'تم إرسال رسالتك إلى الأدمن، وسيتم الرد عليك قريباً.',
    adminWelcome: 'مرحباً بك أيها الأدمن! استخدم الأزرار المرفقة مع رسائل المستخدمين للرد عليهم أو قم بالرد المباشر (Reply) على أي رسالة.',
    replySent: 'تم إرسال ردك إلى المستخدم.',
    replyCancelled: 'تم إلغاء وضع الرد.',
    userBlocked: 'تم حظر المستخدم بنجاح.',
    userUnblocked: 'تم إلغاء حظر المستخدم بنجاح.',
    replyPrompt: 'الرجاء كتابة ردك للمستخدم (يمكنك إرسال نص أو صورة أو ملف):',
    adminPrefix: 'رسالة من الأدمن:\n',
    rateLimited: 'تم إرسال عدة رسائل بسرعة. الرجاء الانتظار قليلاً ثم المحاولة مرة أخرى.'
  }
};
