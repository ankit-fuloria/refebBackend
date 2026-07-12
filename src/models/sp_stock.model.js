const { Schema, model, Types } = require('mongoose');

// Inventory: one row per (SparePartName + Quality + Grade) combination
module.exports = model('SpStock', new Schema(
  {
    sparePartNameId: { type: Types.ObjectId, ref: 'SparePartName', required: true },
    sparePartName:   { type: String, required: true },
    qualityId:       { type: Types.ObjectId, ref: 'SpQuality', required: true },
    qualityName:     { type: String, default: '' },
    gradeId:         { type: Types.ObjectId, ref: 'SpGrade', required: true },
    gradeName:       { type: String, default: '' },
    quantity:         { type: Number, default: 0 },
    // Units set aside and excluded from `available` (quantity - reservedQty).
    // Currently only incremented when a spare part fails its own QC check
    // (qc.routes.js POST /sparepart-qc) — a permanent quarantine, not a
    // pending-handover hold. Nothing else increments/decrements this today.
    reservedQty:      { type: Number, default: 0 },
  },
  { timestamps: true }
));
