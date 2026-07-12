const { Schema, model, Types } = require('mongoose');

// A spare part needed for a specific device, raised from QC / Store / Repair
module.exports = model('SpRequirement', new Schema(
  {
    sparePartNameId: { type: Types.ObjectId, ref: 'SparePartName', required: true },
    sparePartName:   { type: String, required: true },
    qualityId:       { type: Types.ObjectId, ref: 'SpQuality' },
    qualityName:     { type: String, default: '' },
    gradeId:         { type: Types.ObjectId, ref: 'SpGrade' },
    gradeName:       { type: String, default: '' },
    // Device compatibility (duplicate-check key: name+quality+grade+brand+model+device)
    brandId:    { type: Types.ObjectId, ref: 'Brand' },
    brandName:  { type: String, default: '' },
    modelId:    { type: Types.ObjectId, ref: 'DeviceModel' },
    modelName:  { type: String, default: '' },
    quantity:   { type: Number, default: 1 },
    // Source
    deviceId:   { type: Types.ObjectId, ref: 'Device', required: true },
    deviceImei: { type: String, default: '' },
    source:     { type: String, enum: ['qc', 'store-handover', 'repair', 'store-verification'], default: 'qc' },
    // Lifecycle
    status: { type: String, enum: ['pending', 'in-po', 'fulfilled', 'cancelled'], default: 'pending' },
    poId:   { type: Types.ObjectId, ref: 'PurchaseOrder' },
  },
  { timestamps: true }
));
