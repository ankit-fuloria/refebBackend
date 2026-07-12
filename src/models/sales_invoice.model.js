const { Schema, model, Types } = require('mongoose');

module.exports = model('SalesInvoice', new Schema({
  invoiceNumber: { type: String, required: true, unique: true },
  deviceId: { type: Types.ObjectId, ref: 'Device', required: true },
  deviceImei: String,
  brandName: String,
  modelName: String,
  cosmeticGrade: { type: String, default: '' },
  buyerId: { type: Types.ObjectId, ref: 'Buyer' },
  buyerName: String,
  buyerPhone: String,
  purchasePrice: { type: Number, default: 0 },
  repairCost: { type: Number, default: 0 },
  sellingPrice: { type: Number, default: 0 },
  profit: { type: Number, default: 0 },
  warrantyDays: { type: Number, default: 0 },
  warrantyExpiry: { type: Date },
  paymentMode: { type: String, enum: ['cash', 'upi', 'bank', 'credit'], default: 'cash' },
  notes: { type: String, default: '' },
}, { timestamps: true }));
