// خدمة إعدادات البوت: وضع الغياب (خارج أوقات العمل) والردود الجاهزة
const fs = require('fs');
const path = require('path');

const DEFAULT_AWAY_MESSAGE =
  'شكراً لتواصلك معنا. الإدارة غير متاحة حالياً، وسيتم الرد عليك فور العودة.';

const DEFAULT_QUICK_REPLIES = [
  {
    id: 'received',
    title: 'تم الاستلام',
    text: 'تم استلام رسالتك بنجاح وجارٍ مراجعتها.'
  },
  {
    id: 'in_progress',
    title: 'قيد المعالجة',
    text: 'طلبك قيد المعالجة حالياً، وسنوافيك بالتحديث قريباً.'
  },
  {
    id: 'more_details',
    title: 'نحتاج تفاصيل',
    text: 'هل يمكنك تزويدنا بمزيد من التفاصيل أو لقطة شاشة لتوضيح المشكلة؟'
  },
  {
    id: 'resolved',
    title: 'تم الحل',
    text: 'تم حل مشكلتك بنجاح. لا تتردد في التواصل معنا مجدداً إذا احتجت أي مساعدة.'
  }
];

const DEFAULT_FAQS = [
  {
    id: 'how_to_contact',
    question: 'كيف أتواصل مع الدعم الفني؟',
    answer: 'فقط أرسل رسالتك هنا مباشرة (نص، صورة، ملف أو رسالة صوتية) وستصل فوراً لفريق الإدارة.'
  },
  {
    id: 'response_time',
    question: 'كم يستغرق الرد على رسالتي؟',
    answer: 'نرد عادةً في أقرب وقت ممكن خلال أوقات العمل، وسيصلك الرد مباشرة في هذه المحادثة.'
  },
  {
    id: 'media_support',
    question: 'هل يمكنني إرسال صور أو ملفات؟',
    answer: 'نعم، يدعم البوت إرسال الصور والفيديوهات والملفات والرسائل الصوتية مع إمكانية إضافة شرح مرفق.'
  }
];

function writeJsonAtomic(filePath, data) {
  const dirPath = path.dirname(filePath);
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
  const tempPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tempPath, filePath);
}

/**
 * إنشاء خدمة الإعدادات والردود الجاهزة
 * @param {{ settingsFile: string, logger?: Console }} options
 */
function createSettingsService({ settingsFile, logger = console }) {
  const settings = {
    awayMode: false,
    awayMessage: DEFAULT_AWAY_MESSAGE,
    quickReplies: DEFAULT_QUICK_REPLIES.map((item) => ({ ...item })),
    faqs: DEFAULT_FAQS.map((item) => ({ ...item }))
  };

  function load() {
    try {
      if (!fs.existsSync(settingsFile)) {
        return;
      }

      const raw = fs.readFileSync(settingsFile, 'utf8');
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') {
        return;
      }

      if (typeof parsed.awayMode === 'boolean') {
        settings.awayMode = parsed.awayMode;
      }
      if (typeof parsed.awayMessage === 'string' && parsed.awayMessage.trim()) {
        settings.awayMessage = parsed.awayMessage.trim();
      }
      if (Array.isArray(parsed.quickReplies)) {
        settings.quickReplies = parsed.quickReplies
          .filter((item) => item && typeof item.id === 'string' && typeof item.title === 'string' && typeof item.text === 'string')
          .map((item) => ({
            id: item.id.trim(),
            title: item.title.trim(),
            text: item.text.trim()
          }))
          .filter((item) => item.id && item.title && item.text);
      }
      if (Array.isArray(parsed.faqs)) {
        settings.faqs = parsed.faqs
          .filter((item) => item && typeof item.id === 'string' && typeof item.question === 'string' && typeof item.answer === 'string')
          .map((item) => ({
            id: item.id.trim(),
            question: item.question.trim(),
            answer: item.answer.trim()
          }))
          .filter((item) => item.id && item.question && item.answer);
      }
    } catch (error) {
      logger.error('خطأ في تحميل إعدادات البوت:', error.message);
    }
  }

  function save() {
    try {
      writeJsonAtomic(settingsFile, settings);
    } catch (error) {
      logger.error('خطأ في حفظ إعدادات البوت:', error.message);
    }
  }

  function isAwayMode() {
    return settings.awayMode;
  }

  function getAwayMessage() {
    return settings.awayMessage;
  }

  function setAwayMode(enabled, customMessage = null) {
    settings.awayMode = Boolean(enabled);
    if (typeof customMessage === 'string' && customMessage.trim()) {
      settings.awayMessage = customMessage.trim();
    }
    save();
    return { awayMode: settings.awayMode, awayMessage: settings.awayMessage };
  }

  function toggleAwayMode() {
    return setAwayMode(!settings.awayMode);
  }

  function getQuickReplies() {
    return settings.quickReplies.map((item) => ({ ...item }));
  }

  function getQuickReplyById(id) {
    return settings.quickReplies.find((item) => item.id === id) || null;
  }

  function addQuickReply(title, text) {
    const cleanTitle = (title || '').trim();
    const cleanText = (text || '').trim();
    if (!cleanTitle || !cleanText) {
      return null;
    }

    const id = `tpl${Date.now().toString(36)}`;
    const entry = { id, title: cleanTitle, text: cleanText };
    settings.quickReplies.push(entry);
    save();
    return { ...entry };
  }

  function removeQuickReply(id) {
    const index = settings.quickReplies.findIndex((item) => item.id === id);
    if (index === -1) {
      return false;
    }
    settings.quickReplies.splice(index, 1);
    save();
    return true;
  }

  function getFaqs() {
    return settings.faqs.map((item) => ({ ...item }));
  }

  function getFaqById(id) {
    return settings.faqs.find((item) => item.id === id) || null;
  }

  function getSnapshot() {
    return {
      awayMode: settings.awayMode,
      awayMessage: settings.awayMessage,
      quickReplies: getQuickReplies(),
      faqs: getFaqs()
    };
  }

  load();

  return {
    isAwayMode,
    getAwayMessage,
    setAwayMode,
    toggleAwayMode,
    getQuickReplies,
    getQuickReplyById,
    addQuickReply,
    removeQuickReply,
    getFaqs,
    getFaqById,
    getSnapshot,
    save
  };
}

module.exports = {
  createSettingsService,
  DEFAULT_AWAY_MESSAGE,
  DEFAULT_QUICK_REPLIES,
  DEFAULT_FAQS
};
