const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createUserService, getUserInfo, normalizeUserId } = require('../services/userService');

function createTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'tg-bot-test-'));
}

const silentLogger = { log() {}, error() {} };

test('normalizeUserId validates positive safe integers', () => {
  assert.equal(normalizeUserId(12345), 12345);
  assert.equal(normalizeUserId('67890'), 67890);
  assert.equal(normalizeUserId(0), null);
  assert.equal(normalizeUserId(-5), null);
  assert.equal(normalizeUserId('abc'), null);
  assert.equal(normalizeUserId(12.34), null);
});

test('getUserInfo safely extracts fields and handles missing msg.from', () => {
  assert.equal(getUserInfo(null), null);
  assert.equal(getUserInfo({}), null);

  const info = getUserInfo({
    from: {
      id: 42,
      username: 'test_user',
      first_name: 'Ali',
      last_name: 'Hasan',
      language_code: 'ar'
    }
  });

  assert.equal(info.id, 42);
  assert.equal(info.username, '@test_user');
  assert.equal(info.fullName, 'Ali Hasan');
  assert.equal(info.displayName, '@test_user');
  assert.equal(info.languageCode, 'ar');
});

test('blockUser, unblockUser, and persistence work atomically', () => {
  const dir = createTempDir();
  const blockedUsersFile = path.join(dir, 'blockedUsers.json');
  const usersFile = path.join(dir, 'users.json');

  try {
    const service = createUserService({ blockedUsersFile, usersFile, logger: silentLogger });

    assert.equal(service.isUserBlocked(100), false);
    assert.equal(service.blockUser(100), true);
    assert.equal(service.isUserBlocked(100), true);
    assert.equal(service.blockUser('invalid'), false);
    assert.deepEqual(service.getBlockedUsers(), [100]);

    // إعادة التحميل من القرص للتأكد من الحفظ
    const reloaded = createUserService({ blockedUsersFile, usersFile, logger: silentLogger });
    assert.equal(reloaded.isUserBlocked(100), true);
    assert.equal(reloaded.unblockUser(100), true);
    assert.equal(reloaded.unblockUser(100), false);
    assert.equal(reloaded.isUserBlocked(100), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('upsertUserProfile tracks message count and persists on saveAll', () => {
  const dir = createTempDir();
  const blockedUsersFile = path.join(dir, 'blockedUsers.json');
  const usersFile = path.join(dir, 'users.json');

  try {
    const service = createUserService({ blockedUsersFile, usersFile, logger: silentLogger });
    const info = {
      id: 555,
      username: '@nabil_dev',
      fullName: 'Nabil',
      displayName: '@nabil_dev',
      languageCode: 'ar'
    };

    service.upsertUserProfile(info, { incrementMessages: true });
    service.upsertUserProfile(info, { incrementMessages: true });
    service.saveAll();

    const reloaded = createUserService({ blockedUsersFile, usersFile, logger: silentLogger });
    const profile = reloaded.getUserProfile(555);
    assert.ok(profile);
    assert.equal(profile.messageCount, 2);
    assert.equal(profile.username, '@nabil_dev');
    assert.equal(reloaded.getUsersCount(), 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
