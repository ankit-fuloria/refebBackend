const { Schema, model, Types } = require('mongoose');

const itemSchema = new Schema({
  sparePartId: { type: Types.ObjectId, ref: 'SparePart' }, // == SparePartName._id
  sparePartName: String,
  qualityId: { type: Types.ObjectId, ref: 'SpQuality' },
  qualityName: { type: String, default: '' },
  gradeId: { type: Types.ObjectId, ref: 'SpGrade' },
  gradeName: { type: String, default: '' },
  description: { type: String, default: '' },
  handedOver: { type: Boolean, default: false },
}, { _id: false });

module.exports = model('Requirement', new Schema(
  {
    deviceId: { type: Types.ObjectId, ref: 'Device', required: true },
    deviceImei: String,
    brandName: String,
    modelName: String,
    items: [itemSchema],
    status: { type: String, enum: ['pending', 'handover-done', 'purchase-needed'], default: 'pending' },
  },
  { timestamps: true }
));
