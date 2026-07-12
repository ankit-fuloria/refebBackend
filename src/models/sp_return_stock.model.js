const { Schema, model, Types } = require('mongoose');

// Inventory of spare parts taken back from customers via a Return — tracked
// separately from SpStock (new/purchased stock), one row per (SparePartName +
// Quality + Grade) combination, same shape as SpStock.
module.exports = model('SpReturnStock', new Schema(
  {
    sparePartNameId: { type: Types.ObjectId, ref: 'SparePartName', required: true },
    sparePartName:   { type: String, required: true },
    qualityId:       { type: Types.ObjectId, ref: 'SpQuality', required: true },
    qualityName:     { type: String, default: '' },
    gradeId:         { type: Types.ObjectId, ref: 'SpGrade', required: true },
    gradeName:       { type: String, default: '' },
    quantity:         { type: Number, default: 0 },
    reservedQty:      { type: Number, default: 0 },
  },
  { timestamps: true }
));
