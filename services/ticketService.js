// خدمة نظام التذاكر وتقييم جودة الدعم الفني
const fs = require('fs');
const path = require('path');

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
 * إنشاء خدمة التذاكر والتقييمات
 * @param {{ ticketsFile: string, logger?: Console }} options
 */
function createTicketService({ ticketsFile, logger = console }) {
  let nextId = 1;
  /** @type {Array<Object>} */
  let tickets = [];

  function load() {
    try {
      if (!fs.existsSync(ticketsFile)) {
        return;
      }

      const raw = fs.readFileSync(ticketsFile, 'utf8');
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') {
        return;
      }

      if (Number.isSafeInteger(parsed.nextId) && parsed.nextId > 0) {
        nextId = parsed.nextId;
      }
      if (Array.isArray(parsed.tickets)) {
        tickets = parsed.tickets.filter((t) => t && Number.isSafeInteger(t.id) && Number.isSafeInteger(t.userId));
        const maxId = tickets.reduce((max, t) => Math.max(max, t.id), 0);
        if (nextId <= maxId) {
          nextId = maxId + 1;
        }
      }
    } catch (error) {
      logger.error('خطأ في تحميل التذاكر:', error.message);
    }
  }

  function save() {
    try {
      writeJsonAtomic(ticketsFile, { nextId, tickets });
    } catch (error) {
      logger.error('خطأ في حفظ التذاكر:', error.message);
    }
  }

  function getOpenTicketByUser(userId) {
    const numericUserId = Number(userId);
    return tickets.find((t) => t.userId === numericUserId && t.status === 'open') || null;
  }

  function getOrCreateOpenTicket(userId) {
    const numericUserId = Number(userId);
    const existing = getOpenTicketByUser(numericUserId);
    if (existing) {
      existing.updatedAt = new Date().toISOString();
      save();
      return { ticket: { ...existing }, isNew: false };
    }

    const nowIso = new Date().toISOString();
    const ticket = {
      id: nextId++,
      userId: numericUserId,
      status: 'open',
      createdAt: nowIso,
      updatedAt: nowIso,
      closedAt: null,
      closedBy: null,
      rating: null,
      ratedAt: null
    };

    tickets.push(ticket);
    save();
    return { ticket: { ...ticket }, isNew: true };
  }

  function getTicketById(ticketId) {
    const numericId = Number(ticketId);
    const found = tickets.find((t) => t.id === numericId);
    return found ? { ...found } : null;
  }

  function closeTicket(ticketId, adminId = null) {
    const numericId = Number(ticketId);
    const ticket = tickets.find((t) => t.id === numericId);
    if (!ticket || ticket.status === 'closed') {
      return null;
    }

    const nowIso = new Date().toISOString();
    ticket.status = 'closed';
    ticket.updatedAt = nowIso;
    ticket.closedAt = nowIso;
    ticket.closedBy = adminId;
    save();
    return { ...ticket };
  }

  function rateTicket(ticketId, userId, score) {
    const numericId = Number(ticketId);
    const numericUserId = Number(userId);
    const numericScore = Number(score);

    if (!Number.isInteger(numericScore) || numericScore < 1 || numericScore > 5) {
      return { ok: false, reason: 'invalid_score' };
    }

    const ticket = tickets.find((t) => t.id === numericId);
    if (!ticket || ticket.userId !== numericUserId) {
      return { ok: false, reason: 'not_found' };
    }

    if (ticket.rating !== null) {
      return { ok: false, reason: 'already_rated', ticket: { ...ticket } };
    }

    ticket.rating = numericScore;
    ticket.ratedAt = new Date().toISOString();
    ticket.updatedAt = ticket.ratedAt;
    save();
    return { ok: true, ticket: { ...ticket } };
  }

  function getOpenTickets() {
    return tickets.filter((t) => t.status === 'open').map((t) => ({ ...t }));
  }

  function getMetrics() {
    let open = 0;
    let closed = 0;
    let ratingSum = 0;
    let ratingsCount = 0;

    for (const t of tickets) {
      if (t.status === 'open') open += 1;
      else closed += 1;

      if (Number.isInteger(t.rating)) {
        ratingSum += t.rating;
        ratingsCount += 1;
      }
    }

    return {
      total: tickets.length,
      open,
      closed,
      ratingsCount,
      averageRating: ratingsCount > 0 ? Number((ratingSum / ratingsCount).toFixed(2)) : null
    };
  }

  function getSnapshot() {
    return {
      nextId,
      tickets: tickets.map((t) => ({ ...t }))
    };
  }

  load();

  return {
    getOpenTicketByUser,
    getOrCreateOpenTicket,
    getTicketById,
    closeTicket,
    rateTicket,
    getOpenTickets,
    getMetrics,
    getSnapshot,
    save
  };
}

module.exports = {
  createTicketService
};
