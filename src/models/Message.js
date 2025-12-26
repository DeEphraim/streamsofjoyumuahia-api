const mongoose = require('mongoose');

const AttachmentSchema = new mongoose.Schema({
  url: { type: String, required: true },
  name: { type: String, default: '' },
  type: { type: String, enum: ['image','file','other'], default: 'other' },
  size: { type: Number, default: 0 },
  publicId: { type: String, default: '' },
  resourceType: { type: String, enum: ['image','raw','video','auto',''], default: '' }
}, { _id:false });

const MessageSchema = new mongoose.Schema({
  // direct user-to-user
  from: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  to: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  // group (unit) message
  toUnit: { type: mongoose.Schema.Types.ObjectId, ref: 'Unit' },
  replyTo: { type: mongoose.Schema.Types.ObjectId, ref: 'Message' },
  subject: { type: String, default: '' },
  text: { type: String, default: '' },
  attachments: { type: [AttachmentSchema], default: [] },
  status: { type: String, enum: ['sent', 'delivered', 'read'], default: 'sent' },
  // per-user read/archive/delete tracking
  readBy: { type: [mongoose.Schema.Types.ObjectId], ref: 'User', default: [] },
  archivedFor: { type: [mongoose.Schema.Types.ObjectId], ref: 'User', default: [] },
  deletedFor: { type: [mongoose.Schema.Types.ObjectId], ref: 'User', default: [] },
  // emoji reactions: array of { emoji, users[] }
  reactions: {
    type: [new mongoose.Schema({
      emoji: { type: String, required: true },
      users: { type: [mongoose.Schema.Types.ObjectId], ref: 'User', default: [] }
    }, { _id: false })],
    default: []
  },
  contentHash: { type: String, index: true }, // for deduplication
  createdAt: { type: Date, default: Date.now }
});

// An index to quickly query a user's conversations and unread counts
MessageSchema.index({ from: 1, to: 1, toUnit: 1, createdAt: -1 });

// Index for reply threading
MessageSchema.index({ replyTo: 1 });

// Index for status tracking
MessageSchema.index({ status: 1 });

module.exports = mongoose.model('Message', MessageSchema);
