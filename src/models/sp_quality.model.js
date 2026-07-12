const { Schema, model } = require('mongoose');

module.exports = model('SpQuality', new Schema(
  { name: { type: String, required: true }, description: { type: String, default: '' } },
  { timestamps: true }
));
