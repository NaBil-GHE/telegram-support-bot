const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createSettingsService } = require('../services/settingsService');

const silentLogger = { log() {}, error() {} };

test('settingsService persists away mode and custom away message', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tg-bot-settings-'));
  const settingsFile = path.join(dir, 'settings.json');

  try {
    const svc = createSettingsService({ settingsFile, logger: silentLogger });
    assert.equal(svc.isAwayMode(), false);

    svc.setAwayMode(true, 'نعود غداً صباحاً');
    assert.equal(svc.isAwayMode(), true);
    assert.equal(svc.getAwayMessage(), 'نعود غداً صباحاً');

    const reloaded = createSettingsService({ settingsFile, logger: silentLogger });
    assert.equal(reloaded.isAwayMode(), true);
    assert.equal(reloaded.getAwayMessage(), 'نعود غداً صباحاً');

    reloaded.toggleAwayMode();
    assert.equal(reloaded.isAwayMode(), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('settingsService manages quick reply templates', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tg-bot-settings-'));
  const settingsFile = path.join(dir, 'settings.json');

  try {
    const svc = createSettingsService({ settingsFile, logger: silentLogger });
    const initialCount = svc.getQuickReplies().length;
    assert.ok(initialCount >= 4);

    const added = svc.addQuickReply('ترحيب', 'أهلاً وسهلاً بك!');
    assert.ok(added);
    assert.equal(svc.getQuickReplies().length, initialCount + 1);
    assert.equal(svc.getQuickReplyById(added.id)?.text, 'أهلاً وسهلاً بك!');

    assert.equal(svc.removeQuickReply(added.id), true);
    assert.equal(svc.removeQuickReply(added.id), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
