const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createTicketService } = require('../services/ticketService');

const silentLogger = { log() {}, error() {} };

test('ticketService creates, reuses, closes, and rates tickets with metrics', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tg-bot-tickets-'));
  const ticketsFile = path.join(dir, 'tickets.json');

  try {
    const svc = createTicketService({ ticketsFile, logger: silentLogger });

    const first = svc.getOrCreateOpenTicket(500);
    assert.equal(first.isNew, true);
    assert.equal(first.ticket.id, 1);

    const same = svc.getOrCreateOpenTicket(500);
    assert.equal(same.isNew, false);
    assert.equal(same.ticket.id, 1);

    assert.equal(svc.getOpenTickets().length, 1);

    const closed = svc.closeTicket(1, 999);
    assert.ok(closed);
    assert.equal(closed.status, 'closed');
    assert.equal(svc.closeTicket(1, 999), null);

    // تقييم صالح
    const rated = svc.rateTicket(1, 500, 5);
    assert.equal(rated.ok, true);
    assert.equal(rated.ticket.rating, 5);

    // منع إعادة التقييم
    const duplicate = svc.rateTicket(1, 500, 3);
    assert.equal(duplicate.ok, false);
    assert.equal(duplicate.reason, 'already_rated');

    // فتح تذكرة ثانية للمستخدم نفسه بعد إغلاق الأولى
    const second = svc.getOrCreateOpenTicket(500);
    assert.equal(second.isNew, true);
    assert.equal(second.ticket.id, 2);

    const metrics = svc.getMetrics();
    assert.equal(metrics.total, 2);
    assert.equal(metrics.open, 1);
    assert.equal(metrics.closed, 1);
    assert.equal(metrics.ratingsCount, 1);
    assert.equal(metrics.averageRating, 5);

    // التحقق من الاستمرارية بعد إعادة التحميل
    const reloaded = createTicketService({ ticketsFile, logger: silentLogger });
    assert.equal(reloaded.getMetrics().total, 2);
    assert.equal(reloaded.getTicketById(1)?.rating, 5);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
