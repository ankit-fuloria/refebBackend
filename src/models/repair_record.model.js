const { Schema, model, Types } = require('mongoose');

// One QC-flagged part being worked through during a repair pass.
const repairItemSchema = new Schema({
  sparePartNameId: { type: Types.ObjectId, ref: 'SparePartName' },
  sparePartName:   String,
  qualityId:  { type: Types.ObjectId, ref: 'SpQuality' },
  qualityName: { type: String, default: '' },
  gradeId:    { type: Types.ObjectId, ref: 'SpGrade' },
  gradeName:  { type: String, default: '' },

  action: { type: String, enum: ['pending', 'repaired', 'unused'], default: 'pending' },
  photoPath: { type: String, default: '' },

  // Raising a requirement is independent of the action above — an employee can
  // raise one and still separately mark the item repaired/unused.
  requirementRaised: { type: Boolean, default: false },
  requirementId: { type: Types.ObjectId, ref: 'SpRequirement' },

  resolvedAt: { type: Date },
}, { _id: false });

module.exports = model('RepairRecord', new Schema(
  {
    deviceId: { type: Types.ObjectId, ref: 'Device', required: true },
    deviceImei: String,
    brandName: String,
    modelName: String,
    technicianId: { type: Types.ObjectId, ref: 'User' },
    technicianName: { type: String, default: '' },
    technicianNotes: { type: String, default: '' },
    status: { type: String, enum: ['pending', 'in-progress', 'done'], default: 'in-progress' },

    qcReportId: { type: Types.ObjectId, ref: 'QCReport' },
    items: [repairItemSchema],
  },
  { timestamps: true }
));
