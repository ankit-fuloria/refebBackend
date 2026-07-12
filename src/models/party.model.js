const { Schema, model } = require('mongoose');

// A customer for spare part retail sales — tracks a running credit/debit balance.
module.exports = model('Party', new Schema({
  name: { type: String, required: true, trim: true },
  phone: { type: String, default: '' },
  email: { type: String, default: '' },
  address: { type: String, default: '' },
  fixDiscount: { type: Number, default: 0 }, // default % discount applied to this party's orders
  ledgerBalance: { type: Number, default: 0 }, // positive = party owes us (credit sales)
  isActive: { type: Boolean, default: true },
}, { timestamps: true }));
