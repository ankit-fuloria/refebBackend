const { Schema, model, Types } = require('mongoose');

module.exports = model('Device', new Schema(
  {
    imei: { type: String, required: true, unique: true, trim: true },

    // Brand / model
    brandId: { type: Types.ObjectId, ref: 'Brand', required: true },
    brandName: String,
    modelId: { type: Types.ObjectId, ref: 'DeviceModel', required: true },
    modelName: String,

    // Physical state
    condition: { type: String, enum: ['Working', 'Not working', 'Partially working'], default: 'Working' },
    cosmeticGrade: { type: String, enum: ['A', 'B', 'C', 'D', ''], default: '' },
    defects: [{ type: String }],
    // Latest functional grade a QC report assigned this device (e.g. matches
    // a qc/grades name, or 'DEAD' if no grade's requirements were met).
    functionalGrade: { type: String, default: '' },

    // Workflow status
    status: {
      type: String,
      enum: ['warehouse', 'qc', 'requirement', 'repair', 'ready-to-sell', 'dead'],
      default: 'warehouse',
    },

    // Physical location
    rackId:   { type: Types.ObjectId, ref: 'Rack' },
    rackName: { type: String, default: '' },

    // Procurement
    supplierId: { type: Types.ObjectId, ref: 'Supplier' },
    supplierName: { type: String, default: '' },
    lotId: { type: Types.ObjectId, ref: 'Lot' },
    lotNumber: { type: String, default: '' },
    purchasePrice: { type: Number, default: 0 },

    // QC
    qcStartTime: { type: Date },
    qcEndTime: { type: Date },
    qcTechnicianId: { type: Types.ObjectId, ref: 'User' },
    qcTechnicianName: { type: String, default: '' },

    // Repair
    repairTechnicianId: { type: Types.ObjectId, ref: 'User' },
    repairTechnicianName: { type: String, default: '' },

    // Sale
    sellingPrice: { type: Number, default: 0 },
    repairCost: { type: Number, default: 0 },
    profit: { type: Number, default: 0 },

    notes: { type: String, default: '' },
  },
  { timestamps: true }
));
