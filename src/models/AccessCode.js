const mongoose = require('mongoose');

const AccessCodeSchema = new mongoose.Schema({
  code: { type: String, required: true, unique: true },
  role: { type: String, enum: ['SuperAdmin','UnitLeader','Member'], required: true },
  unit: { type: mongoose.Schema.Types.ObjectId, ref: 'Unit', default: null },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  expiresAt: { type: Date, required: true },
  used: { type: Boolean, default: false },
  usedBy: { type: String, default: null }, // Store who used the code
  usedAt: { type: Date, default: null }, // Store when it was used
  createdAt: { type: Date, default: Date.now }
});

// Add index for better performance
AccessCodeSchema.index({ code: 1 });
AccessCodeSchema.index({ expiresAt: 1 });
AccessCodeSchema.index({ used: 1 });

module.exports = mongoose.model('AccessCode', AccessCodeSchema);
