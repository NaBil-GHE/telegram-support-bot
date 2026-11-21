// خدمات إدارة المستخدمين والحظر وحفظ البيانات بشكل آمن
const fs = require('fs');
const path = require('path');

/**
 * التحقق من صحة معرّف المستخدم وتحويله إلى رقم صحيح موجب
 * @param {unknown} userId
 * @returns {number|null}
 */
function normalizeUserId(userId) {
  const numericId = Number(userId);
  if (!Number.isSafeInteger(numericId) || numericId <= 0) {
    return null;
  }
  return numericId;
}

/**
 * كتابة ملف JSON بشكل ذري (Atomic) لتجنب تلف البيانات عند انقطاع التشغيل
 * @param {string} filePath
 * @param {unknown} data
 */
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
 * استخراج معلومات المستخدم من كائن رسالة تليغرام بشكل آمن
 * @param {Object} msg
 * @returns {Object|null}
 */
function getUserInfo(msg) {
  if (!msg || !msg.from || !normalizeUserId(msg.from.id)) {
    return null;
  }

  const userId = msg.from.id;
  const username = msg.from.username ? `@${msg.from.username}` : 'غير متوفر';
  const firstName = msg.from.first_name || '';
  const lastName = msg.from.last_name || '';
  const fullName = `${firstName} ${lastName}`.trim() || 'غير متوفر';
  const languageCode = msg.from.language_code || 'غير متوفر';

  return {
    id: userId,
    username,
    firstName,
    lastName,
    fullName,
    languageCode,
    displayName:
      username !== 'غير متوفر'
        ? username
        : fullName !== 'غير متوفر'
          ? fullName
          : userId.toString()
  };
}

/**
 * إنشاء خدمة إدارة المستخدمين بمسارات ملفات قابلة للتخصيص
 * @param {{ blockedUsersFile: string, usersFile?: string, logger?: Console }} options
 */
function createUserService({ blockedUsersFile, usersFile = null, logger = console }) {
  const blockedUsers = new Set();
  const userProfiles = new Map();
  let saveProfilesTimer = null;

  function loadBlockedUsers() {
    try {
      if (!fs.existsSync(blockedUsersFile)) {
        return;
      }

      const raw = fs.readFileSync(blockedUsersFile, 'utf8');
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) {
        throw new Error('صيغة قائمة الحظر غير صحيحة');
      }

      parsed.forEach((id) => {
        const numericId = normalizeUserId(id);
        if (numericId !== null) {
          blockedUsers.add(numericId);
        }
      });

      logger.log(`تم تحميل ${blockedUsers.size} مستخدم محظور`);
    } catch (error) {
      logger.error('خطأ في تحميل قائمة المستخدمين المحظورين:', error.message);
    }
  }

  function loadUserProfiles() {
    if (!usersFile) {
      return;
    }

    try {
      if (!fs.existsSync(usersFile)) {
        return;
      }

      const raw = fs.readFileSync(usersFile, 'utf8');
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('صيغة ملف بيانات المستخدمين غير صحيحة');
      }

      Object.entries(parsed).forEach(([key, profile]) => {
        const numericId = normalizeUserId(key);
        if (numericId !== null && profile && typeof profile === 'object') {
          userProfiles.set(numericId, {
            id: numericId,
            username: profile.username || 'غير متوفر',
            fullName: profile.fullName || 'غير متوفر',
            displayName: profile.displayName || String(numericId),
            languageCode: profile.languageCode || 'غير متوفر',
            firstSeen: profile.firstSeen || null,
            lastSeen: profile.lastSeen || null,
            messageCount: Number.isFinite(profile.messageCount) ? profile.messageCount : 0
          });
        }
      });

      logger.log(`تم تحميل بيانات ${userProfiles.size} مستخدم`);
    } catch (error) {
      logger.error('خطأ في تحميل بيانات المستخدمين:', error.message);
    }
  }

  function saveBlockedUsers() {
    try {
      writeJsonAtomic(blockedUsersFile, [...blockedUsers]);
    } catch (error) {
      logger.error('خطأ في حفظ قائمة المستخدمين المحظورين:', error.message);
    }
  }

  function saveUserProfiles() {
    if (!usersFile) {
      return;
    }

    if (saveProfilesTimer) {
      clearTimeout(saveProfilesTimer);
      saveProfilesTimer = null;
    }

    try {
      const serialized = {};
      for (const [id, profile] of userProfiles.entries()) {
        serialized[id] = profile;
      }
      writeJsonAtomic(usersFile, serialized);
    } catch (error) {
      logger.error('خطأ في حفظ بيانات المستخدمين:', error.message);
    }
  }

  function scheduleSaveProfiles() {
    if (!usersFile || saveProfilesTimer) {
      return;
    }

    saveProfilesTimer = setTimeout(() => {
      saveProfilesTimer = null;
      saveUserProfiles();
    }, 2000);

    if (typeof saveProfilesTimer.unref === 'function') {
      saveProfilesTimer.unref();
    }
  }

  function saveAll() {
    saveBlockedUsers();
    saveUserProfiles();
  }

  function isUserBlocked(userId) {
    const numericId = normalizeUserId(userId);
    return numericId !== null && blockedUsers.has(numericId);
  }

  function blockUser(userId) {
    const numericId = normalizeUserId(userId);
    if (numericId === null) {
      return false;
    }

    const alreadyBlocked = blockedUsers.has(numericId);
    blockedUsers.add(numericId);
    if (!alreadyBlocked) {
      saveBlockedUsers();
    }
    return true;
  }

  function unblockUser(userId) {
    const numericId = normalizeUserId(userId);
    if (numericId === null) {
      return false;
    }

    const removed = blockedUsers.delete(numericId);
    if (removed) {
      saveBlockedUsers();
    }
    return removed;
  }

  function getBlockedUsers() {
    return [...blockedUsers];
  }

  function upsertUserProfile(userInfo, { incrementMessages = false } = {}) {
    if (!userInfo) {
      return null;
    }

    const numericId = normalizeUserId(userInfo.id);
    if (numericId === null) {
      return null;
    }

    const nowIso = new Date().toISOString();
    const existing = userProfiles.get(numericId);

    const updated = {
      id: numericId,
      username: userInfo.username || existing?.username || 'غير متوفر',
      fullName: userInfo.fullName || existing?.fullName || 'غير متوفر',
      displayName: userInfo.displayName || existing?.displayName || String(numericId),
      languageCode: userInfo.languageCode || existing?.languageCode || 'غير متوفر',
      firstSeen: existing?.firstSeen || nowIso,
      lastSeen: nowIso,
      messageCount: (existing?.messageCount || 0) + (incrementMessages ? 1 : 0)
    };

    userProfiles.set(numericId, updated);
    scheduleSaveProfiles();
    return updated;
  }

  function getUserProfile(userId) {
    const numericId = normalizeUserId(userId);
    if (numericId === null) {
      return null;
    }
    return userProfiles.get(numericId) || null;
  }

  function getUsersCount() {
    return userProfiles.size;
  }

  function getAllUserIds() {
    return [...userProfiles.keys()];
  }

  function getAllUsersSnapshot() {
    const snapshot = {};
    for (const [id, profile] of userProfiles.entries()) {
      snapshot[id] = { ...profile };
    }
    return snapshot;
  }

  // تحميل البيانات عند التهيئة
  loadBlockedUsers();
  loadUserProfiles();

  return {
    getUserInfo,
    normalizeUserId,
    isUserBlocked,
    blockUser,
    unblockUser,
    getBlockedUsers,
    upsertUserProfile,
    getUserProfile,
    getUsersCount,
    getAllUserIds,
    getAllUsersSnapshot,
    saveBlockedUsers,
    saveUserProfiles,
    saveAll
  };
}

module.exports = {
  createUserService,
  getUserInfo,
  normalizeUserId
};
