const { Schema, model, Types } = require('mongoose');

// One row in a party's running account — a sale on credit, a payment received, a manual adjustment.
module.exports = model('LedgerEntry', new Schema({
  partyId: { type: Types.ObjectId, ref: 'Party', required: true },
  type: { type: String, enum: ['debit', 'credit'], required: true }, // debit = party owes more, credit = party paid / we owe them
  amount: { type: Number, required: true },
  note: { type: String, default: '' },
  orderId: { type: Types.ObjectId, ref: 'SpSaleOrder' },
  orderNumber: { type: String, default: '' }, // cached so the ledger can show which bill without a join
  userId: { type: Types.ObjectId, ref: 'User' },
  userName: { type: String, default: '' },
}, { timestamps: true }));
