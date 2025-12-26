const mongoose = require('mongoose');

const JoinRequestSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  targetChurch: { type: mongoose.Schema.Types.ObjectId, ref: 'Church', default: null },
  targetUnit: { type: mongoose.Schema.Types.ObjectId, ref: 'Unit', default: null },
  targetMinistry: { type: mongoose.Schema.Types.ObjectId, ref: 'Church.ministries', default: null },
  requestedRole: { type: String, enum: ['Member','UnitLeader'], required: true },
  status: { type: String, enum: ['pending','approved','rejected'], default: 'pending' },
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('JoinRequest', JoinRequestSchema);
