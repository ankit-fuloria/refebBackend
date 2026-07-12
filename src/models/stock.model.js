const { Schema, model, Types } = require('mongoose');

module.exports = model('Stock', new Schema(
  {
    sparePartId: { type: Types.ObjectId, ref: 'SparePart', required: true },
    sparePartName: String,
    qualityId: { type: Types.ObjectId, ref: 'SpQuality', required: true },
    qualityName: String,
    quantity: { type: Number, default: 0 },
    price: { type: Number, default: 0 },
  },
  { timestamps: true }
));
