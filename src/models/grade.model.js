const { Schema, model, Types } = require('mongoose');

module.exports = model('Grade', new Schema(
  {
    name:              { type: String, required: true },
    description:       { type: String, default: '' },
    sparePartNameIds:  [{ type: Types.ObjectId, ref: 'SparePartName' }],
  },
  { timestamps: true }
));
