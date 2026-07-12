const { Schema, model, Types } = require('mongoose');

module.exports = model('DeviceModel', new Schema(
  {
    brandId: { type: Types.ObjectId, ref: 'Brand', required: true },
    brandName: { type: String, required: true },
    name: { type: String, required: true, trim: true },
    description: { type: String, default: '' },
  },
  { timestamps: true }
));
