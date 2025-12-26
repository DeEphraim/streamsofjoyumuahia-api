const mongoose = require('mongoose');

const ExpenseSchema = new mongoose.Schema({
  category: {
    id: { type: String, required: true },
    name: { type: String, required: true },
    icon: { type: String, required: true }
  },
  date: { type: String, required: true },
  addedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  ministry: { type: String, required: true }, // "Main Church" or "Youth and Singles"

  amount: { type: String, required: true },
  description: String
}, { timestamps: true });

module.exports = mongoose.model('Expense', ExpenseSchema);