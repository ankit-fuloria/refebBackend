const { Schema, model } = require('mongoose');

module.exports = model('Supplier', new Schema({
  name: { type: String, required: true, trim: true },
  contactPerson: { type: String, default: '' },
  phone: { type: String, default: '' },
  email: { type: String, default: '' },
  address: { type: String, default: '' },
  type: { type: String, enum: ['device', 'sparepart', 'both'], default: 'device' },
  notes: { type: String, default: '' },
  isActive: { type: Boolean, default: true },
}, { timestamps: true }));
