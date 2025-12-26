const crypto = require('crypto');
const Message = require('../models/Message');

function generateContentHash(text, attachments = [], subject = '') {
  const content = {
    text: text || '',
    subject: subject || '',
    attachments: attachments.sort((a, b) => (a.url || '').localeCompare(b.url || ''))
  };
  return crypto.createHash('sha256').update(JSON.stringify(content)).digest('hex');
}

async function createMessageWithDedup(payload) {
  const hash = generateContentHash(payload.text, payload.attachments, payload.subject);
  const now = new Date();
  const windowMs = 5 * 60 * 1000; // 5 minutes
  const windowStart = new Date(now.getTime() - windowMs);
  const existing = await Message.findOne({
    contentHash: hash,
    createdAt: { $gte: windowStart }
  });
  if (existing) {
    console.log('[createMessageWithDedup] Duplicate message found, returning existing', existing._id);
    return { isDuplicate: true, message: existing };
  }
  payload.contentHash = hash;
  const msg = await Message.create(payload);
  console.log('[createMessageWithDedup] Created new message', msg._id);
  return { isDuplicate: false, message: msg };
}

module.exports = { generateContentHash, createMessageWithDedup };