const { Schema, model, Types } = require('mongoose');

const itemSchema = new Schema({
  sparePartId: { type: Types.ObjectId, ref: 'SparePart' },
  sparePartName: String,
  qualityId: { type: Types.ObjectId, ref: 'SpQuality' },
  qualityName: String,
  price: { type: Number, default: 0 },
  quantity: { type: Number, default: 1 },
}, { _id: false });

module.exports = model('PurchaseBill', new Schema(
  { items: [itemSchema], status: { type: String, enum: ['pending', 'grm-done'], default: 'pending' } },
  { timestamps: true }
));
