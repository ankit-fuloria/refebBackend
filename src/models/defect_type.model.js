const { Schema, model } = require('mongoose');

// Types of visible defects that can be reported during Device QC
// e.g. Screen crack, Body dent, Back glass broken, Frame bent
module.exports = model('DefectType', new Schema(
  { name: { type: String, required: true }, description: { type: String, default: '' } },
  { timestamps: true }
));
