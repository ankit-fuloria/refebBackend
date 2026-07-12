const { Schema, model } = require('mongoose');

module.exports = model('SpGrade', new Schema(
  { name: { type: String, required: true }, description: { type: String, default: '' } },
  { timestamps: true }
));
