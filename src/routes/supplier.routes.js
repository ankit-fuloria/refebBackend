const { Router } = require('express');
const { protect, requireDepartment } = require('../middleware/auth.middleware');
const Supplier = require('../models/supplier.model');
const VendorReturn = require('../models/vendor_return.model');

const r = Router();
r.use(protect);
// Warehouse's lot/GRN flow also creates suppliers inline, not just Purchase.
r.use(requireDepartment('Warehouse', 'Purchase'));

const supplierFields = ({ name, contactPerson, phone, email, address, type, notes, isActive }) =>
  ({ name, contactPerson, phone, email, address, type, notes, isActive });

r.get('/', async (req, res, next) => {
  try {
    const filter = req.query.type ? { type: { $in: [req.query.type, 'both'] } } : {};
    res.json({ suppliers: await Supplier.find(filter).sort({ name: 1 }) });
  } catch (e) { next(e); }
});

r.post('/', async (req, res, next) => {
  try {
    const s = await Supplier.create(supplierFields(req.body));
    res.status(201).json({ supplier: s });
  } catch (e) { next(e); }
});

r.patch('/:id', async (req, res, next) => {
  try {
    const s = await Supplier.findByIdAndUpdate(req.params.id, supplierFields(req.body), { returnDocument: 'after', runValidators: true });
    if (!s) return res.status(404).json({ message: 'Supplier not found' });
    res.json({ supplier: s });
  } catch (e) { next(e); }
});

r.delete('/:id', async (req, res, next) => {
  try {
    await Supplier.findByIdAndDelete(req.params.id);
    res.json({ message: 'Deleted' });
  } catch (e) { next(e); }
});

// Vendor returns
r.get('/returns', async (req, res, next) => {
  try {
    res.json({ returns: await VendorReturn.find().sort({ createdAt: -1 }) });
  } catch (e) { next(e); }
});

r.post('/returns', async (req, res, next) => {
  try {
    const { supplierId, supplierName, items, totalItems, notes } = req.body;
    const vr = await VendorReturn.create({ supplierId, supplierName, items, totalItems, notes });
    res.status(201).json({ return: vr });
  } catch (e) { next(e); }
});

r.patch('/returns/:id', async (req, res, next) => {
  try {
    const { status, creditAmount, notes } = req.body;
    const update = {};
    if (status !== undefined) update.status = status;
    if (creditAmount !== undefined) update.creditAmount = creditAmount;
    if (notes !== undefined) update.notes = notes;
    const vr = await VendorReturn.findByIdAndUpdate(req.params.id, update, { returnDocument: 'after', runValidators: true });
    if (!vr) return res.status(404).json({ message: 'Vendor return not found' });
    res.json({ return: vr });
  } catch (e) { next(e); }
});

module.exports = r;
