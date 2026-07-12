const { Schema, model, Types } = require('mongoose');

const partUsedSchema = new Schema({
  sparePartId: { type: Types.ObjectId, ref: 'SparePart' },
  sparePartName: String,
  qualityId: { type: Types.ObjectId, ref: 'SpQuality' },
  qualityName: String,
  quantity: { type: Number, default: 1 },
  unitPrice: { type: Number, default: 0 },
}, { _id: false });

module.exports = model('RepairCost', new Schema({
  deviceId: { type: Types.ObjectId, ref: 'Device', required: true },
  deviceImei: String,
  partsUsed: [partUsedSchema],
  labourCost: { type: Number, default: 0 },
  otherCost: { type: Number, default: 0 },
  totalCost: { type: Number, default: 0 },
  technicianId: { type: Types.ObjectId, ref: 'User' },
  technicianName: String,
  notes: { type: String, default: '' },
}, { timestamps: true }));
