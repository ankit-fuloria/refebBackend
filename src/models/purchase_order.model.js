const { Schema, model, Types } = require('mongoose');

module.exports = model('PurchaseOrder', new Schema({
  poNumber: { type: String, required: true, unique: true },
  supplierId: { type: Types.ObjectId, ref: 'Supplier', required: true },
  supplierName: { type: String, default: '' },
  totalUnits: { type: Number, default: 0 },
  totalAmount: { type: Number, default: 0 },
  receivedUnits: { type: Number, default: 0 },
  status: { type: String, enum: ['open', 'partial', 'complete', 'cancelled'], default: 'open' },
  notes: { type: String, default: '' },
  type: { type: String, enum: ['device', 'sparepart'], default: 'device' },
}, { timestamps: true }));
