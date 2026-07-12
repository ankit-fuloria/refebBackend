const { Router } = require('express');
const { protect, requireDepartment } = require('../middleware/auth.middleware');
const PurchaseOrder = require('../models/purchase_order.model');
const Lot = require('../models/lot.model');
const Supplier = require('../models/supplier.model');
const Device = require('../models/device.model');

const r = Router();
r.use(protect);
r.use(requireDepartment('Warehouse', 'Purchase'));

// ── List POs ──────────────────────────────────────────────────────────────────
r.get('/', async (req, res, next) => {
  try {
    const filter = req.query.status ? { status: req.query.status } : {};
    const pos = await PurchaseOrder.find(filter).sort({ createdAt: -1 });
    res.json({ pos });
  } catch (e) { next(e); }
});

// ── Get one PO with its lots ──────────────────────────────────────────────────
r.get('/:id', async (req, res, next) => {
  try {
    const po = await PurchaseOrder.findById(req.params.id);
    if (!po) return res.status(404).json({ message: 'PO not found' });
    const lots = await Lot.find({ poId: req.params.id }).sort({ createdAt: 1 });
    res.json({ po, lots });
  } catch (e) { next(e); }
});

// ── Create PO + auto-generate lots ───────────────────────────────────────────
r.post('/', async (req, res, next) => {
  try {
    const { supplierId, lotItems, notes } = req.body;
    // lotItems: [{ unitCount, pricePerUnit, notes }]

    const supplier = await Supplier.findById(supplierId);
    if (!supplier) return res.status(404).json({ message: 'Supplier not found' });
    if (!lotItems || lotItems.length === 0) {
      return res.status(400).json({ message: 'At least one lot is required' });
    }

    // Auto-generate PO number: PO-YYYYMMDD-XXX
    const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const poCount = await PurchaseOrder.countDocuments();
    const poNumber = `PO-${today}-${String(poCount + 1).padStart(3, '0')}`;

    const totalUnits = lotItems.reduce((s, l) => s + (l.unitCount || 0), 0);
    const totalAmount = lotItems.reduce((s, l) => s + (l.unitCount || 0) * (l.pricePerUnit || 0), 0);

    const po = await PurchaseOrder.create({
      poNumber, supplierId, supplierName: supplier.name,
      totalUnits, totalAmount, notes: notes || '',
    });

    // Create a Lot for each line item
    const lotCount = await Lot.countDocuments();
    const lots = await Promise.all(
      lotItems.map(async (item, i) => {
        const lotNumber = `LOT-${today}-${String(lotCount + i + 1).padStart(3, '0')}`;
        return Lot.create({
          lotNumber,
          poId: po._id,
          poNumber,
          supplierId,
          supplierName: supplier.name,
          unitCount: item.unitCount,
          pricePerUnit: item.pricePerUnit || 0,
          totalAmount: (item.unitCount || 0) * (item.pricePerUnit || 0),
          notes: item.notes || '',
        });
      })
    );

    res.status(201).json({ po, lots });
  } catch (e) { next(e); }
});

// ── Cancel PO ─────────────────────────────────────────────────────────────────
r.patch('/:id/cancel', async (req, res, next) => {
  try {
    const po = await PurchaseOrder.findByIdAndUpdate(req.params.id, { status: 'cancelled' }, { returnDocument: 'after' });
    res.json({ po });
  } catch (e) { next(e); }
});

// ── Get lots for a PO ─────────────────────────────────────────────────────────
r.get('/:id/lots', async (req, res, next) => {
  try {
    const lots = await Lot.find({ poId: req.params.id }).sort({ createdAt: 1 });
    // Attach device count per lot
    const lotsWithCount = await Promise.all(lots.map(async (lot) => {
      const obj = lot.toObject();
      obj.deviceCount = await Device.countDocuments({ lotId: lot._id });
      return obj;
    }));
    res.json({ lots: lotsWithCount });
  } catch (e) { next(e); }
});

module.exports = r;
