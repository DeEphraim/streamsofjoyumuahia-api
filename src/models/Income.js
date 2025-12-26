const mongoose = require('mongoose');

const DepositSchema = new mongoose.Schema({
  accountDetails: { type: String, required: true },
  referenceNumber: { type: String, required: true },
  depositorName: { type: String, required: true },
  depositDate: { type: String, required: true },
  notes: { type: String, default: '' }
});

const IncomeSchema = new mongoose.Schema({
  category: {
    id: { type: String, required: true },
    name: { type: String, required: true },
    icon: { type: String, required: true }
  },
  date: { type: String, required: true },
  addedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  ministry: { type: String, required: true }, // "Main Church" or "Youth and Singles"

  // Regular fields
  amount: String,
  source: String,
  paymentMethod: String,
  description: String,
  notes: String,
  referenceNumber: String,
  totalAmount: String,
  donorName: String,
  department: String,
  eventName: String,
  currency: String,

  // Tithe fields
  titheCash: String,
  titheBank: String,
  titheCheque: String,
  titheForeign1: String,
  titheForeign2: String,
  titheForeign3: String,

  // Offering fields
  offeringCash: String,
  offeringBank: String,
  offeringCheque: String,
  offeringForeign1: String,
  offeringForeign2: String,
  offeringForeign3: String,

  // Deposits
  deposits: [DepositSchema]
}, { timestamps: true });

module.exports = mongoose.model('Income', IncomeSchema);