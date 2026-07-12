const SpStock = require('../models/sp_stock.model');
const SpReturnStock = require('../models/sp_return_stock.model');
const SpReq = require('../models/sp_requirement.model');

// Increments SpStock for an exact sparePartNameId+qualityId+gradeId, creating the row if needed.
// Atomic upsert+$inc — safe under concurrent calls (e.g. two GRM receives landing at once).
async function addStock({ sparePartNameId, sparePartName, qualityId, qualityName, gradeId, gradeName, quantity }) {
  const stock = await SpStock.findOneAndUpdate(
    { sparePartNameId, qualityId, gradeId },
    { $inc: { quantity }, $setOnInsert: { sparePartName, qualityName, gradeName } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
  await fulfilRequirements(sparePartNameId, qualityId, gradeId, quantity);
  return stock;
}

// Marks open SpRequirements (exact part+quality+grade match) as fulfilled, oldest
// first, up to addedQty. Stops (rather than skipping ahead) once the next-oldest
// open requirement can't be fully covered, so a big newer requirement never
// jumps the queue ahead of a smaller older one that's still waiting on stock.
async function fulfilRequirements(sparePartNameId, qualityId, gradeId, addedQty) {
  const openReqs = await SpReq.find({ sparePartNameId, qualityId, gradeId, status: { $in: ['pending', 'in-po'] } }).sort({ createdAt: 1 });
  let remaining = addedQty;
  for (const req of openReqs) {
    if (remaining < req.quantity) break;
    await SpReq.findByIdAndUpdate(req._id, { status: 'fulfilled' });
    remaining -= req.quantity;
  }
}

// Decrements SpStock for a sale/consumption — never below zero. Atomic
// conditional update (filter checks availability and decrement happen as one
// DB operation), so two concurrent deductions on the same row can't both pass.
async function deductStock({ sparePartNameId, qualityId, gradeId, quantity }) {
  const stock = await SpStock.findOneAndUpdate(
    {
      sparePartNameId, qualityId, gradeId,
      $expr: { $gte: [{ $subtract: ['$quantity', '$reservedQty'] }, quantity] },
    },
    { $inc: { quantity: -quantity } },
    { new: true }
  );
  if (!stock) {
    const existing = await SpStock.findOne({ sparePartNameId, qualityId, gradeId });
    const available = existing ? Math.max(0, existing.quantity - existing.reservedQty) : 0;
    throw new Error(`Only ${available} in stock, cannot deduct ${quantity}`);
  }
  return stock;
}

// Increments SpReturnStock — a separate pool from SpStock, for parts taken back
// via a Return. Kept independent so returned stock never silently gets mixed
// into (or auto-fulfils requirements against) newly-purchased stock.
async function addReturnStock({ sparePartNameId, sparePartName, qualityId, qualityName, gradeId, gradeName, quantity }) {
  return SpReturnStock.findOneAndUpdate(
    { sparePartNameId, qualityId, gradeId },
    { $inc: { quantity }, $setOnInsert: { sparePartName, qualityName, gradeName } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
}

module.exports = { addStock, fulfilRequirements, deductStock, addReturnStock };
