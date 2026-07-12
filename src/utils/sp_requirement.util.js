const SpReq = require('../models/sp_requirement.model');

// Creates an SpRequirement, reusing an existing open (pending/in-po) one for the
// exact same part+quality+grade+brand+model+device instead of duplicating it.
async function createSpRequirement({ sparePartNameId, sparePartName, qualityId, qualityName, gradeId, gradeName, brandId, brandName, modelId, modelName, quantity, deviceId, deviceImei, source }) {
  const existing = await SpReq.findOne({
    sparePartNameId, qualityId, gradeId, brandId, modelId, deviceId,
    status: { $in: ['pending', 'in-po'] },
  });
  if (existing) return { requirement: existing, duplicate: true };

  const requirement = await SpReq.create({
    sparePartNameId, sparePartName, qualityId, qualityName, gradeId, gradeName,
    brandId, brandName, modelId, modelName, quantity: quantity || 1,
    deviceId, deviceImei: deviceImei || '', source: source || 'qc',
  });
  return { requirement, duplicate: false };
}

module.exports = { createSpRequirement };
