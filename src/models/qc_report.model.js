const { Schema, model, Types } = require('mongoose');

const checkResultSchema = new Schema({
  sparePartNameId: { type: Types.ObjectId, ref: 'SparePartName' },
  sparePartName:   String,
  imageRequired:   { type: Boolean, default: false },
  passed:          { type: Boolean, default: false },
  imagePath:       { type: String, default: '' },
  defect:          { type: String, default: '' },
}, { _id: false });

module.exports = model('QCReport', new Schema(
  {
    deviceId:    { type: Types.ObjectId, ref: 'Device', required: true },
    deviceImei:  String,

    // Cosmetic / defect assessment
    defectVisible:    { type: Boolean, default: false },        // was there a visible defect?
    defectGradeId:    { type: Types.ObjectId, ref: 'DefectGrade' },
    defectGradeName:  { type: String, default: '' },           // e.g. D1 - Minor
    visibleDefectTypes: [{ type: String }],                    // e.g. ['Screen crack', 'Body dent']

    // Functional grade (auto-detected from spare part checks)
    functionalGrade:  { type: String, default: '' },           // name of the matched grade

    // Spare part check results
    checkResults: [checkResultSchema],
    result:  { type: String, enum: ['pass', 'fail', 'pending'], default: 'pending' },
    type:    { type: String, enum: ['first-qc', 'repair-qc', 'sparepart-qc'], default: 'first-qc' },

    // Timing
    startTime:       { type: Date },
    endTime:         { type: Date },
    durationMinutes: { type: Number, default: 0 },

    // Assignment
    technicianId:   { type: Types.ObjectId, ref: 'User' },
    technicianName: { type: String, default: '' },

    notes: { type: String, default: '' },
  },
  { timestamps: true }
));
