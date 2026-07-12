const { Router } = require('express');
const { protect, requireDepartment } = require('../middleware/auth.middleware');
const SpReq = require('../models/sp_requirement.model');
const SpStock = require('../models/sp_stock.model');
const SparePart = require('../models/spare_part.model');
const PurchaseOrder = require('../models/purchase_order.model');
const Lot = require('../models/lot.model');
const Supplier = require('../models/supplier.model');
const { createSpRequirement } = require('../utils/sp_requirement.util');
const { escapeRegex } = require('../utils/string.util');

const r = Router();
r.use(protect);
// Shared resource — raised by QC, configured by Store, turned into POs by Purchase.
r.use(requireDepartment('QC', 'Store', 'Purchase'));

// ── List requirements ─────────────────────────────────────────────────────────
r.get('/', async (req, res, next) => {
  try {
    const filter = {};
    if (req.query.status)   filter.status   = req.query.status;
    if (req.query.deviceId) filter.deviceId = req.query.deviceId;
    // Supports a comma-separated list (e.g. Purchase needs qc + store-handover +
    // repair — everything except store-verification, which is Store's own
    // pre-check queue) as well as a single value.
    if (req.query.source) {
      const sources = req.query.source.split(',').map(s => s.trim()).filter(Boolean);
      filter.source = sources.length > 1 ? { $in: sources } : sources[0];
    }
    res.json({ requirements: await SpReq.find(filter).sort({ createdAt: -1 }) });
  } catch (e) { next(e); }
});

// ── Cancel a requirement ───────────────────────────────────────────────────────
// Deliberately narrow: 'fulfilled' can only be reached via /:id/configure or the
// stock-fulfilment flow, which actually verify stock — never accepted directly here.
r.patch('/:id', async (req, res, next) => {
  try {
    if (req.body.status !== 'cancelled') {
      return res.status(400).json({ message: "Only status:'cancelled' can be set here" });
    }
    const req_doc = await SpReq.findByIdAndUpdate(req.params.id, { status: 'cancelled' }, { returnDocument: 'after' });
    if (!req_doc) return res.status(404).json({ message: 'Requirement not found' });
    res.json({ requirement: req_doc });
  } catch (e) { next(e); }
});

// ── Mark a 'store-verification' requirement as configured ─────────────────────
// Validates the SparePart mapping actually exists before accepting it, then
// routes by stock: in-stock → fulfilled (ready for handover); out-of-stock → 'qc' (Purchase).
r.post('/:id/configure', async (req, res, next) => {
  try {
    const req_doc = await SpReq.findById(req.params.id);
    if (!req_doc) return res.status(404).json({ message: 'Requirement not found' });

    const escapedName = escapeRegex(req_doc.sparePartName.trim());
    // A spare part with no compatibleModels at all is "Universal" — works with
    // any brand/model (matches how the Store setup table already labels it).
    const sp = await SparePart.findOne({
      name: new RegExp(`^${escapedName}$`, 'i'),
      gradeId: req_doc.gradeId,
      qualityId: req_doc.qualityId,
      $or: [
        { compatibleModels: { $size: 0 } },
        { 'compatibleModels.modelId': req_doc.modelId },
      ],
    });

    if (!sp) {
      return res.status(400).json({
        message: `${req_doc.sparePartName} is not yet configured for ${req_doc.brandName} ${req_doc.modelName} (${req_doc.qualityName} ${req_doc.gradeName}). Add it under Setup → Spare Part first.`,
      });
    }

    const stock = await SpStock.findOne({ sparePartNameId: req_doc.sparePartNameId, qualityId: req_doc.qualityId, gradeId: req_doc.gradeId });
    const available = stock ? Math.max(0, stock.quantity - stock.reservedQty) : 0;

    if (available >= req_doc.quantity) {
      req_doc.status = 'fulfilled';
      await req_doc.save();
      return res.json({ requirement: req_doc, result: 'fulfilled', message: 'Configured and in stock — ready for handover' });
    }

    req_doc.source = 'qc';
    await req_doc.save();
    res.json({ requirement: req_doc, result: 'moved-to-purchase', message: 'Configured but out of stock — moved to Purchase team' });
  } catch (e) { next(e); }
});

// ── Create requirement (checking for duplicates) ───────────────────────────────
r.post('/', async (req, res, next) => {
  try {
    const { requirement, duplicate } = await createSpRequirement(req.body);
    res.status(duplicate ? 200 : 201).json({ requirement, duplicate });
  } catch (e) { next(e); }
});

// ── Create spare part PO from one or more lots ─────────────────────────────────
// Each lot bundles multiple spare parts (built client-side); each item may carry
// requirementIds it fulfils. Creates the PO first, then one multi-item Lot per
// lot builder, then marks the underlying requirements 'in-po'.
r.post('/create-po', async (req, res, next) => {
  try {
    const { supplierId, notes, lots } = req.body;

    if (!lots || !lots.length || !lots.some(l => (l.items || []).length)) {
      return res.status(400).json({ message: 'At least one lot with a spare part is required' });
    }

    const supplier = await Supplier.findById(supplierId);
    if (!supplier) return res.status(404).json({ message: 'Supplier not found' });

    const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const poCount = await PurchaseOrder.countDocuments();
    const poNumber = `SPO-${today}-${String(poCount + 1).padStart(3, '0')}`;

    let totalUnits = 0, totalAmount = 0;
    const allRequirementIds = [];
    for (const lot of lots) {
      for (const item of lot.items || []) {
        totalUnits += item.unitCount || 0;
        totalAmount += (item.unitCount || 0) * (item.pricePerUnit || 0);
        if (item.requirementIds) allRequirementIds.push(...item.requirementIds);
      }
    }

    const po = await PurchaseOrder.create({ poNumber, supplierId, supplierName: supplier.name, totalUnits, totalAmount, notes: notes || '', status: 'open', type: 'sparepart' });

    const lotCount = await Lot.countDocuments();
    const createdLots = await Promise.all(lots.filter(l => (l.items || []).length).map(async (lot, i) => {
      const lotNumber = `SLOT-${today}-${String(lotCount + i + 1).padStart(3, '0')}`;
      const items = lot.items.map(it => ({
        sparePartNameId: it.sparePartNameId, sparePartName: it.sparePartName,
        qualityId: it.qualityId, qualityName: it.qualityName,
        gradeId: it.gradeId, gradeName: it.gradeName,
        unitCount: it.unitCount, pricePerUnit: it.pricePerUnit || 0, receivedCount: 0,
      }));
      const unitCount = items.reduce((s, it) => s + it.unitCount, 0);
      const amount = items.reduce((s, it) => s + it.unitCount * it.pricePerUnit, 0);
      return Lot.create({
        lotNumber, poId: po._id, poNumber, supplierId, supplierName: supplier.name,
        name: lot.name || lotNumber, kind: 'sparepart',
        unitCount, totalAmount: amount, items,
      });
    }));

    if (allRequirementIds.length) {
      await SpReq.updateMany({ _id: { $in: allRequirementIds } }, { status: 'in-po', poId: po._id });
    }

    res.status(201).json({ po, lots: createdLots });
  } catch (e) { next(e); }
});

// ── Check stock availability for a list of requirements ───────────────────────
r.post('/check-stock', async (req, res, next) => {
  try {
    const { items } = req.body; // [{ sparePartNameId, qualityId, gradeId, quantity }]
    const results = await Promise.all(items.map(async (item) => {
      const stock = await SpStock.findOne({ sparePartNameId: item.sparePartNameId, qualityId: item.qualityId, gradeId: item.gradeId });
      const available = stock ? Math.max(0, stock.quantity - stock.reservedQty) : 0;
      return { ...item, available, inStock: available >= (item.quantity || 1) };
    }));
    res.json({ results });
  } catch (e) { next(e); }
});

module.exports = r;
