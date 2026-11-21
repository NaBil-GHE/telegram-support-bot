const test = require('node:test');
const assert = require('node:assert/strict');
const formatters = require('../utils/formatters');

test('escapeHtml escapes special HTML characters safely', () => {
  assert.equal(
    formatters.escapeHtml('<script>alert("x" & \'y\')</script>'),
    '&lt;script&gt;alert(&quot;x&quot; &amp; &#39;y&#39;)&lt;/script&gt;'
  );
  assert.equal(formatters.escapeHtml(null), '');
});

test('formatUptime formats minutes, hours, and days cleanly', () => {
  const start = new Date('2026-01-01T00:00:00Z');
  assert.equal(formatters.formatUptime(start, new Date('2026-01-01T00:00:30Z')), '0 دقيقة');
  assert.equal(formatters.formatUptime(start, new Date('2026-01-01T00:45:00Z')), '45 دقيقة');
  assert.equal(formatters.formatUptime(start, new Date('2026-01-01T02:15:00Z')), '2 ساعة و 15 دقيقة');
  assert.equal(formatters.formatUptime(start, new Date('2026-01-03T01:00:00Z')), '2 يوم و 1 ساعة');
});

test('formatBotInfoMessage safely renders underscores and HTML characters', () => {
  const html = formatters.formatBotInfoMessage({
    id: 999,
    first_name: 'Support <Bot>',
    username: 'my_support_bot'
  });

  assert.match(html, /Support &lt;Bot&gt;/);
  assert.match(html, /@my_support_bot/);
  assert.match(html, /<code>999<\/code>/);
});

test('formatAboutMessage includes version and safe developer contact', () => {
  const html = formatters.formatAboutMessage('1.2.0');
  assert.match(html, /<code>1\.2\.0<\/code>/);
  assert.match(html, /@B_NBL/);
});

test('formatAdminIncomingMessage handles text, media, and captions', () => {
  const userInfo = { id: 77, displayName: 'User <1>' };

  const textOnly = formatters.formatAdminIncomingMessage(userInfo, 'مرحباً <أدمن>', false);
  assert.match(textOnly, /User &lt;1&gt;/);
  assert.match(textOnly, /مرحباً &lt;أدمن&gt;/);

  const mediaWithCaption = formatters.formatAdminIncomingMessage(userInfo, 'لقطة شاشة', true);
  assert.match(mediaWithCaption, /لقطة شاشة/);
  assert.match(mediaWithCaption, /وسائط مرفقة/);

  const mediaOnly = formatters.formatAdminIncomingMessage(userInfo, '', true);
  assert.match(mediaOnly, /رسالة غير نصية/);
});
