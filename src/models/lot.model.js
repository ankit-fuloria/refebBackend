const { Schema, model, Types } = require('mongoose');

// One spare part line inside a spare-part lot — a lot can bundle several parts.
const lotItemSchema = new Schema({
  sparePartNameId: { type: Types.ObjectId, ref: 'SparePartName' },
  sparePartName: { type: String, default: '' },
  qualityId: { type: Types.ObjectId, ref: 'SpQuality' },
  qualityName: { type: String, default: '' },
  gradeId: { type: Types.ObjectId, ref: 'SpGrade' },
  gradeName: { type: String, default: '' },
  unitCount: { type: Number, default: 0 },
  pricePerUnit: { type: Number, default: 0 },
  receivedCount: { type: Number, default: 0 },
});

module.exports = model('Lot', new Schema({
  lotNumber: { type: String, required: true, unique: true },
  name: { type: String, default: '' },

  // 'device' lots use the top-level unitCount/pricePerUnit fields (one batch of one
  // device model). 'sparepart' lots bundle multiple parts via `items[]` instead.
  kind: { type: String, enum: ['device', 'sparepart'], default: 'device' },

  // PO reference
  poId: { type: Types.ObjectId, ref: 'PurchaseOrder' },
  poNumber: { type: String, default: '' },

  // Supplier
  supplierId: { type: Types.ObjectId, ref: 'Supplier', required: true },
  supplierName: { type: String, default: '' },

  // Quantities & pricing (device lots; sparepart lots keep these as aggregate totals)
  unitCount: { type: Number, required: true },     // expected devices in this lot
  pricePerUnit: { type: Number, default: 0 },
  totalAmount: { type: Number, default: 0 },
  receivedCount: { type: Number, default: 0 },    // actual IMEI entries in GRN

  // Status
  status: { type: String, enum: ['pending', 'partial', 'complete'], default: 'pending' },

  purchaseDate: { type: Date, default: Date.now },
  notes: { type: String, default: '' },

  // Spare-part lots only
  items: [lotItemSchema],
}, { timestamps: true }));
