const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createUserService } = require('../services/userService');
const { createSettingsService } = require('../services/settingsService');
const { createTicketService } = require('../services/ticketService');

const silentLogger = { log() {}, error() {} };

test('services produce complete JSON-serializable backup snapshot', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tg-bot-backup-'));

  try {
    const userService = createUserService({
      blockedUsersFile: path.join(dir, 'blocked.json'),
      usersFile: path.join(dir, 'users.json'),
      logger: silentLogger
    });
    const settingsService = createSettingsService({
      settingsFile: path.join(dir, 'settings.json'),
      logger: silentLogger
    });
    const ticketService = createTicketService({
      ticketsFile: path.join(dir, 'tickets.json'),
      logger: silentLogger
    });

    userService.upsertUserProfile({ id: 10, displayName: '@ali', username: '@ali' }, { incrementMessages: true });
    userService.blockUser(20);
    settingsService.setAwayMode(true, 'غير متاح');
    ticketService.getOrCreateOpenTicket(10);

    const snapshot = {
      blockedUsers: userService.getBlockedUsers(),
      users: userService.getAllUsersSnapshot(),
      settings: settingsService.getSnapshot(),
      tickets: ticketService.getSnapshot()
    };

    const parsed = JSON.parse(JSON.stringify(snapshot));
    assert.deepEqual(parsed.blockedUsers, [20]);
    assert.equal(parsed.users['10'].username, '@ali');
    assert.equal(parsed.settings.awayMode, true);
    assert.equal(parsed.tickets.tickets.length, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
