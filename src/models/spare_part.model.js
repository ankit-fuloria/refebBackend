const { Schema, model, Types } = require('mongoose');

const compatibleModelSchema = new Schema({
  brandId:   { type: Types.ObjectId, ref: 'Brand' },
  brandName: { type: String, default: '' },
  modelId:   { type: Types.ObjectId, ref: 'DeviceModel' },
  modelName: { type: String, default: '' },
}, { _id: false });

module.exports = model('SparePart', new Schema(
  {
    name:            { type: String, required: true, trim: true },
    description:     { type: String, default: '' },
    compatibleModels: [compatibleModelSchema],   // multiple brand/model pairs
    qualityId:   { type: Types.ObjectId, ref: 'SpQuality' },
    qualityName: { type: String, default: '' },
    gradeId:     { type: Types.ObjectId, ref: 'SpGrade' },
    gradeName:   { type: String, default: '' },
  },
  { timestamps: true }
));
