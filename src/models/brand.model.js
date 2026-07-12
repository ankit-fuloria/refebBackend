const { Schema, model } = require('mongoose');

module.exports = model('Brand', new Schema(
  { name: { type: String, required: true, trim: true }, description: { type: String, default: '' } },
  { timestamps: true }
));
