const { Router } = require('express');
const { protect, requireDepartment } = require('../middleware/auth.middleware');
const Lot = require('../models/lot.model');
const Supplier = require('../models/supplier.model');
const Device = require('../models/device.model');

const r = Router();
r.use(protect);
r.use(requireDepartment('Warehouse', 'Purchase'));

r.get('/', async (req, res, next) => {
  try {
    res.json({ lots: await Lot.find().sort({ createdAt: -1 }) });
  } catch (e) { next(e); }
});

r.post('/', async (req, res, next) => {
  try {
    const { supplierId, purchaseDate, notes } = req.body;
    const supplier = await Supplier.findById(supplierId);
    if (!supplier) return res.status(404).json({ message: 'Supplier not found' });

    // Auto-generate lot number: LOT-YYYYMMDD-XXX
    const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const count = await Lot.countDocuments();
    const lotNumber = `LOT-${today}-${String(count + 1).padStart(3, '0')}`;

    const lot = await Lot.create({ lotNumber, supplierId, supplierName: supplier.name, purchaseDate, notes });
    res.status(201).json({ lot });
  } catch (e) { next(e); }
});

// Devices in a lot
r.get('/:id/devices', async (req, res, next) => {
  try {
    const devices = await Device.find({ lotId: req.params.id });
    res.json({ devices });
  } catch (e) { next(e); }
});

module.exports = r;
