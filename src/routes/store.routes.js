const { Router } = require('express');
const { protect, requireDepartment } = require('../middleware/auth.middleware');
const SparePart     = require('../models/spare_part.model');
const SparePartName = require('../models/spare_part_name.model');
const SpQuality     = require('../models/sp_quality.model');
const SpGrade       = require('../models/sp_grade.model');
const PurchaseBill  = require('../models/purchase_bill.model');
const SpStock       = require('../models/sp_stock.model');
const SpReq         = require('../models/sp_requirement.model');
const Requirement   = require('../models/requirement.model');
const Device        = require('../models/device.model');
const PurchaseOrder = require('../models/purchase_order.model');
const Lot           = require('../models/lot.model');
const Supplier      = require('../models/supplier.model');

const { log } = require('../utils/logger');
const { ACTIONS } = require('../models/audit_log.model');
const { addStock } = require('../utils/sp_stock.util');
const { escapeRegex } = require('../utils/string.util');

const r = Router();
r.use(protect);
r.use(requireDepartment('Store'));

// Per-item status shown in the Handover list — mirrors the same checks the
// handover endpoint itself does, without mutating anything.
// 'handed-over' | 'in-stock' | 'not-configured' | 'waiting-po' | 'out-of-stock'
async function computeItemStatus(item, device) {
  if (item.handedOver) return 'handed-over';

  const stockQuery = item.qualityId && item.gradeId
    ? { sparePartNameId: item.sparePartId, qualityId: item.qualityId, gradeId: item.gradeId }
    : { sparePartNameId: item.sparePartId };
  const stocks = await SpStock.find(stockQuery).where({ $expr: { $gt: ['$quantity', '$reservedQty'] } });
  const available = stocks.reduce((s, st) => s + Math.max(0, st.quantity - st.reservedQty), 0);
  if (available >= 1) return 'in-stock';

  if (item.qualityId && item.gradeId && device) {
    const escapedName = escapeRegex(item.sparePartName.trim());
    const sp = await SparePart.findOne({
      name: new RegExp(`^${escapedName}$`, 'i'),
      gradeId: item.gradeId, qualityId: item.qualityId,
      $or: [{ compatibleModels: { $size: 0 } }, { 'compatibleModels.modelId': device.modelId }],
    });
    if (!sp) return 'not-configured';
  }

  const spReq = await SpReq.findOne({
    sparePartNameId: item.sparePartId, deviceId: device?._id,
    ...(item.qualityId && item.gradeId ? { qualityId: item.qualityId, gradeId: item.gradeId } : {}),
    status: { $in: ['pending', 'in-po'] },
  }).sort({ createdAt: -1 });
  if (spReq?.status === 'in-po') return 'waiting-po';
  return 'out-of-stock';
}

// ── Spare Part Names ──────────────────────────────────────────────────────────
r.get('/spare-part-names', async (req, res, next) => {
  try { res.json({ sparePartNames: await SparePartName.find().sort({ name: 1 }) }); } catch (e) { next(e); }
});
r.post('/spare-part-names', async (req, res, next) => {
  try {
    const sp = await SparePartName.create({ name: req.body.name, description: req.body.description || '', imageRequired: req.body.imageRequired || false });
    res.status(201).json({ sparePartName: sp });
  } catch (e) { next(e); }
});
r.patch('/spare-part-names/:id', async (req, res, next) => {
  try {
    const sp = await SparePartName.findByIdAndUpdate(req.params.id, { name: req.body.name, description: req.body.description || '', imageRequired: req.body.imageRequired ?? undefined }, { returnDocument: 'after' });
    res.json({ sparePartName: sp });
  } catch (e) { next(e); }
});
r.delete('/spare-part-names/:id', async (req, res, next) => {
  try { await SparePartName.findByIdAndDelete(req.params.id); res.json({ message: 'Deleted' }); } catch (e) { next(e); }
});

// ── Spare Parts (with compatibility mapping) ──────────────────────────────────
r.get('/spare-parts', async (req, res, next) => {
  try {
    const filter = {};
    // A spare part with no compatibleModels at all is "Universal" — it should
    // still show up for any brand/model filter, not just an exact match.
    if (req.query.modelId) {
      filter.$or = [{ compatibleModels: { $size: 0 } }, { 'compatibleModels.modelId': req.query.modelId }];
    } else if (req.query.brandId) {
      filter.$or = [{ compatibleModels: { $size: 0 } }, { 'compatibleModels.brandId': req.query.brandId }];
    }
    if (req.query.sparePartNameId) filter.sparePartNameId = req.query.sparePartNameId;
    res.json({ spareParts: await SparePart.find(filter).sort({ name: 1 }) });
  } catch (e) { next(e); }
});
r.post('/spare-parts', async (req, res, next) => {
  try {
    const { name, description, compatibleModels, qualityId, qualityName, gradeId, gradeName } = req.body;
    const sp = await SparePart.create({ name, description: description || '', compatibleModels: compatibleModels || [], qualityId, qualityName: qualityName || '', gradeId, gradeName: gradeName || '' });
    res.status(201).json({ sparePart: sp });
  } catch (e) { next(e); }
});
r.patch('/spare-parts/:id', async (req, res, next) => {
  try {
    const { name, description, compatibleModels, qualityId, qualityName, gradeId, gradeName } = req.body;
    const update = {};
    if (name !== undefined) update.name = name;
    if (description !== undefined) update.description = description;
    if (compatibleModels !== undefined) update.compatibleModels = compatibleModels;
    if (qualityId !== undefined) update.qualityId = qualityId;
    if (qualityName !== undefined) update.qualityName = qualityName;
    if (gradeId !== undefined) update.gradeId = gradeId;
    if (gradeName !== undefined) update.gradeName = gradeName;
    const sp = await SparePart.findByIdAndUpdate(req.params.id, update, { returnDocument: 'after', runValidators: true });
    if (!sp) return res.status(404).json({ message: 'Spare part not found' });
    res.json({ sparePart: sp });
  } catch (e) { next(e); }
});
r.delete('/spare-parts/:id', async (req, res, next) => {
  try { await SparePart.findByIdAndDelete(req.params.id); res.json({ message: 'Deleted' }); } catch (e) { next(e); }
});

// ── Qualities ─────────────────────────────────────────────────────────────────
r.get('/qualities', async (req, res, next) => {
  try { res.json({ qualities: await SpQuality.find().sort({ name: 1 }) }); } catch (e) { next(e); }
});
r.post('/qualities', async (req, res, next) => {
  try {
    const q = await SpQuality.create({ name: req.body.name, description: req.body.description || '' });
    res.status(201).json({ quality: q });
  } catch (e) { next(e); }
});
r.patch('/qualities/:id', async (req, res, next) => {
  try {
    const q = await SpQuality.findByIdAndUpdate(req.params.id, { name: req.body.name, description: req.body.description || '' }, { returnDocument: 'after' });
    res.json({ quality: q });
  } catch (e) { next(e); }
});
r.delete('/qualities/:id', async (req, res, next) => {
  try { await SpQuality.findByIdAndDelete(req.params.id); res.json({ message: 'Deleted' }); } catch (e) { next(e); }
});

// ── Grades ────────────────────────────────────────────────────────────────────
r.get('/grades', async (req, res, next) => {
  try { res.json({ grades: await SpGrade.find().sort({ name: 1 }) }); } catch (e) { next(e); }
});
r.post('/grades', async (req, res, next) => {
  try {
    const g = await SpGrade.create({ name: req.body.name, description: req.body.description || '' });
    res.status(201).json({ grade: g });
  } catch (e) { next(e); }
});
r.patch('/grades/:id', async (req, res, next) => {
  try {
    const g = await SpGrade.findByIdAndUpdate(req.params.id, { name: req.body.name, description: req.body.description }, { returnDocument: 'after' });
    if (!g) return res.status(404).json({ message: 'Grade not found' });
    res.json({ grade: g });
  } catch (e) { next(e); }
});
r.delete('/grades/:id', async (req, res, next) => {
  try { await SpGrade.findByIdAndDelete(req.params.id); res.json({ message: 'Deleted' }); } catch (e) { next(e); }
});

// ── Stock ─────────────────────────────────────────────────────────────────────
r.get('/stock', async (req, res, next) => {
  try { res.json({ stock: await SpStock.find().sort({ sparePartName: 1 }) }); } catch (e) { next(e); }
});

// ── Purchase Bills (for spare parts — no quality at PO stage) ─────────────────
r.get('/purchase-bills', async (req, res, next) => {
  try {
    const filter = req.query.status ? { status: req.query.status } : {};
    res.json({ bills: await PurchaseBill.find(filter).sort({ createdAt: -1 }) });
  } catch (e) { next(e); }
});
r.post('/purchase-bills', async (req, res, next) => {
  try {
    const bill = await PurchaseBill.create({ items: req.body.items });
    res.status(201).json({ bill });
  } catch (e) { next(e); }
});

// ── GRM: stock-in from PO lot (assign quality+grade here, update SpStock) ─────
r.post('/purchase-bills/:id/grm', async (req, res, next) => {
  try {
    const bill = await PurchaseBill.findById(req.params.id);
    if (!bill) return res.status(404).json({ message: 'Bill not found' });
    if (bill.status === 'grm-done') return res.status(400).json({ message: 'Already stocked in' });

    for (const item of bill.items) {
      if (item.sparePartId && item.qualityId && item.gradeId) {
        await addStock({
          sparePartNameId: item.sparePartId, sparePartName: item.sparePartName || '',
          qualityId: item.qualityId, qualityName: item.qualityName || '',
          gradeId: item.gradeId, gradeName: item.gradeName || '',
          quantity: item.quantity,
        });
      }
    }

    bill.status = 'grm-done';
    await bill.save();

    // Log spare part receipt for each item
    for (const item of bill.items) {
      if (item.sparePartId) {
        await log({
          entityType: 'SparePart', entityId: item.sparePartId,
          action: ACTIONS.SP_RECEIVED,
          userId: req.user?._id, userName: req.user?.username, userRole: req.user?.typeOfUser,
          detail: { sparePartName: item.sparePartName, qualityName: item.qualityName, gradeName: item.gradeName, quantity: item.quantity, billId: bill._id },
          note: `Stock received: ${item.quantity}x ${item.sparePartName} (${item.qualityName} ${item.gradeName})`,
        });
      }
    }

    res.json({ bill, stock: await SpStock.find() });
  } catch (e) { next(e); }
});

// ── Requirements from QC / Repair ────────────────────────────────────────────
r.get('/requirements', async (req, res, next) => {
  try {
    const filter = req.query.status ? { status: req.query.status } : { status: 'pending' };
    const requirements = await Requirement.find(filter).sort({ createdAt: -1 });

    // Attach a live per-item status (not persisted) so the Handover list can
    // show whether each part is ready, needs configuring, or is waiting on a PO.
    const withStatus = await Promise.all(requirements.map(async (reqDoc) => {
      const device = await Device.findById(reqDoc.deviceId);
      const obj = reqDoc.toObject();
      obj.items = await Promise.all(obj.items.map(async (item) => ({
        ...item, itemStatus: await computeItemStatus(item, device),
      })));
      return obj;
    }));

    res.json({ requirements: withStatus });
  } catch (e) { next(e); }
});

// ── Handover ──────────────────────────────────────────────────────────────────
r.post('/requirements/:id/handover', async (req, res, next) => {
  try {
    const req_doc = await Requirement.findById(req.params.id);
    if (!req_doc) return res.status(404).json({ message: 'Requirement not found' });
    const device = await Device.findById(req_doc.deviceId);
    if (!device) return res.status(404).json({ message: 'Device not found' });

    // Use Requirement.items[] directly — item.sparePartId = SparePartName._id
    const pendingItems = req_doc.items.filter(i => !i.handedOver);

    // Match the EXACT grade/quality QC selected — never substitute a different one.
    // Items created before quality/grade were tracked on the Requirement fall back
    // to "any stock for this part name" so old in-flight requirements still work.
    const checks = await Promise.all(pendingItems.map(async (item) => {
      const query = item.qualityId && item.gradeId
        ? { sparePartNameId: item.sparePartId, qualityId: item.qualityId, gradeId: item.gradeId }
        : { sparePartNameId: item.sparePartId };
      const stocks = await SpStock.find(query)
        .where({ $expr: { $gt: ['$quantity', '$reservedQty'] } })
        .sort({ quantity: -1 });
      const stock = stocks[0] || null;
      const available = stock ? Math.max(0, stock.quantity - stock.reservedQty) : 0;
      return { item, stock, available, ok: available >= 1 };
    }));

    const missing = checks.filter(c => !c.ok);
    if (missing.length > 0) {
      // Raise (or reuse) an SpReq for Purchase/Store — don't duplicate one QC already raised
      const raised = [];
      for (const { item } of missing) {
        const dup = await SpReq.findOne({
          sparePartNameId: item.sparePartId, deviceId: req_doc.deviceId,
          ...(item.qualityId && item.gradeId ? { qualityId: item.qualityId, gradeId: item.gradeId } : {}),
          status: { $in: ['pending', 'in-po'] },
        });
        if (!dup) {
          const nr = await SpReq.create({
            sparePartNameId: item.sparePartId, sparePartName: item.sparePartName,
            qualityId: item.qualityId || undefined, qualityName: item.qualityName || '',
            gradeId: item.gradeId || undefined, gradeName: item.gradeName || '',
            deviceId: req_doc.deviceId, deviceImei: device.imei,
            brandId: device.brandId, brandName: device.brandName,
            modelId: device.modelId, modelName: device.modelName,
            quantity: 1, source: 'store-handover', status: 'pending',
          });
          raised.push(nr);
        } else {
          raised.push(dup);
        }
      }
      return res.status(409).json({
        message: `${missing.length} spare part(s) not in stock`,
        missing: missing.map(c => c.item.sparePartName), raised,
      });
    }

    // All available — deduct stock and mark items handed over. The decrement is
    // itself conditional/atomic so a concurrent handover racing for the same
    // last unit can't both succeed; the loser gets a clear 409 instead of
    // silently taking stock negative.
    for (const { item, stock } of checks) {
      if (stock) {
        const updated = await SpStock.findOneAndUpdate(
          { _id: stock._id, $expr: { $gt: ['$quantity', '$reservedQty'] } },
          { $inc: { quantity: -1 } },
          { new: true }
        );
        if (!updated) {
          return res.status(409).json({ message: `${item.sparePartName} was just taken by another handover — try again` });
        }
      }
      item.handedOver = true;
    }

    req_doc.status = 'handover-done';
    await req_doc.save();
    device.status = 'repair';
    await device.save();

    await log({
      entityType: 'Device', entityId: device._id, imei: device.imei,
      action: ACTIONS.PARTS_HANDEDOVER, fromStatus: 'requirement', toStatus: 'repair',
      userId: req.user?._id, userName: req.user?.username, userRole: 'Store',
      detail: { parts: checks.map(c => ({ name: c.item.sparePartName, quality: c.stock?.qualityName, grade: c.stock?.gradeName })) },
      note: `Parts handed over — device moved to repair`,
    });

    res.json({ requirement: req_doc, device });
  } catch (e) { next(e); }
});

module.exports = r;
