const { Schema, model } = require('mongoose');

module.exports = model('CheckPoint', new Schema(
  { name: { type: String, required: true }, description: { type: String, default: '' }, imageRequired: { type: Boolean, default: false } },
  { timestamps: true }
));
