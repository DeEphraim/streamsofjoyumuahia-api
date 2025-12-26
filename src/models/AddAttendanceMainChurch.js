const mongoose = require('mongoose');

const addAttendanceMainChurchSchema = new mongoose.Schema({
  date: {
    type: String,
    required: true,
  },
  serviceType: {
    type: String,
    required: true,
  },
  maleCount: {
    type: Number,
    required: true,
  },
  femaleCount: {
    type: Number,
    required: true,
  },
  total: {
    type: Number,
    required: true,
  },
}, {
  timestamps: true,
});

module.exports = mongoose.model('AddAttendanceMainChurch', addAttendanceMainChurchSchema);