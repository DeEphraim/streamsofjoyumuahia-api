const mongoose = require('mongoose');

const ControlAdminSchema = new mongoose.Schema({
  username: { type: String, required: true, unique: true },
  role: { type: String, required: true, enum: ['Administrator', 'Developer', 'Viewer'] },
  lastLogin: { type: Date },
}, { timestamps: true });

module.exports = mongoose.model('ControlAdmin', ControlAdminSchema);
