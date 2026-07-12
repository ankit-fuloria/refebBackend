const { Schema, model } = require('mongoose');

module.exports = model('Rack', new Schema(
  { name: { type: String, required: true, trim: true }, location: { type: String, default: '' }, description: { type: String, default: '' } },
  { timestamps: true }
));
