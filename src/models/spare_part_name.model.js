const { Schema, model } = require('mongoose');

// Master list of spare part names (Display, Battery, Camera…)
// Used in: Store setup AND QC inspection (replaces CheckPoint)
module.exports = model('SparePartName', new Schema(
  {
    name:          { type: String, required: true, trim: true },
    description:   { type: String, default: '' },
    imageRequired: { type: Boolean, default: false }, // QC must capture photo
  },
  { timestamps: true }
));
