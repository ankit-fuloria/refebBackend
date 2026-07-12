const { Schema, model, Types } = require('mongoose');

const returnItemSchema = new Schema({
  sparePartId: { type: Types.ObjectId, ref: 'SparePart' },
  sparePartName: String,
  quantity: { type: Number, default: 1 },
  reason: { type: String, default: '' },
}, { _id: false });

module.exports = model('VendorReturn', new Schema({
  supplierId: { type: Types.ObjectId, ref: 'Supplier', required: true },
  supplierName: String,
  items: [returnItemSchema],
  totalItems: { type: Number, default: 0 },
  status: { type: String, enum: ['pending', 'returned', 'credited'], default: 'pending' },
  creditAmount: { type: Number, default: 0 },
  notes: { type: String, default: '' },
}, { timestamps: true }));
