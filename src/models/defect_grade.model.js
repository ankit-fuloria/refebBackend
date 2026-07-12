const { Schema, model } = require('mongoose');

// Severity grades for visible cosmetic defects
// e.g. D1 - Minor, D2 - Moderate, D3 - Heavy
module.exports = model('DefectGrade', new Schema(
  { name: { type: String, required: true }, description: { type: String, default: '' } },
  { timestamps: true }
));
