const { Router } = require('express');
const { protect, adminOnly, requireDepartment } = require('../middleware/auth.middleware');
const Buyer = require('../models/buyer.model');
const SalesInvoice = require('../models/sales_invoice.model');
const Device = require('../models/device.model');
const RepairCost = require('../models/repair_cost.model');

const r = Router();
r.use(protect);

// ── Selling price — the one endpoint the Ready to Sell flow actually uses ─────
r.patch('/devices/:id/price', requireDepartment('ReadyToSell'), async (req, res, next) => {
  try {
    const sellingPrice = Number(req.body.sellingPrice);
    const warrantyDays = Number(req.body.warrantyDays) || 0;
    if (!Number.isFinite(sellingPrice) || sellingPrice < 0) {
      return res.status(400).json({ message: 'Invalid selling price' });
    }
    const d = await Device.findByIdAndUpdate(req.params.id, { sellingPrice, warrantyDays }, { returnDocument: 'after', runValidators: true });
    if (!d) return res.status(404).json({ message: 'Device not found' });
    res.json({ device: d });
  } catch (e) { next(e); }
});

// Everything below is unused by the current frontend and only ever meant for
// back-office/admin tooling — gate to Admin rather than any authenticated user.
r.use(adminOnly);

// ── Buyers ────────────────────────────────────────────────────────────────────
r.get('/buyers', async (req, res, next) => {
  try { res.json({ buyers: await Buyer.find().sort({ name: 1 }) }); } catch (e) { next(e); }
});

r.post('/buyers', async (req, res, next) => {
  try {
    const { name, phone, email, address, notes } = req.body;
    const b = await Buyer.create({ name, phone, email, address, notes });
    res.status(201).json({ buyer: b });
  } catch (e) { next(e); }
});

r.patch('/buyers/:id', async (req, res, next) => {
  try {
    const { name, phone, email, address, notes } = req.body;
    const b = await Buyer.findByIdAndUpdate(req.params.id, { name, phone, email, address, notes }, { returnDocument: 'after', runValidators: true });
    if (!b) return res.status(404).json({ message: 'Buyer not found' });
    res.json({ buyer: b });
  } catch (e) { next(e); }
});

// ── Sales invoice ─────────────────────────────────────────────────────────────
r.get('/invoices', async (req, res, next) => {
  try {
    const filter = {};
    if (req.query.buyerId) filter.buyerId = req.query.buyerId;
    res.json({ invoices: await SalesInvoice.find(filter).sort({ createdAt: -1 }) });
  } catch (e) { next(e); }
});

r.post('/invoices', async (req, res, next) => {
  try {
    const { deviceId, buyerId, sellingPrice, warrantyDays, paymentMode, notes } = req.body;

    const device = await Device.findById(deviceId);
    if (!device) return res.status(404).json({ message: 'Device not found' });

    const buyer = buyerId ? await Buyer.findById(buyerId) : null;

    // Get repair cost
    const repairCostDoc = await RepairCost.findOne({ deviceId });
    const repairCost = repairCostDoc ? repairCostDoc.totalCost : device.repairCost || 0;

    const purchasePrice = device.purchasePrice || 0;
    const profit = sellingPrice - purchasePrice - repairCost;

    // Auto invoice number
    const count = await SalesInvoice.countDocuments();
    const invoiceNumber = `INV-${new Date().getFullYear()}-${String(count + 1).padStart(4, '0')}`;

    const warrantyExpiry = warrantyDays > 0 ? new Date(Date.now() + warrantyDays * 86400000) : null;

    const invoice = await SalesInvoice.create({
      invoiceNumber,
      deviceId, deviceImei: device.imei,
      brandName: device.brandName, modelName: device.modelName,
      cosmeticGrade: device.cosmeticGrade,
      buyerId: buyer?._id, buyerName: buyer?.name, buyerPhone: buyer?.phone,
      purchasePrice, repairCost, sellingPrice, profit,
      warrantyDays, warrantyExpiry, paymentMode, notes,
    });

    // Mark device as sold + update financial fields
    await Device.findByIdAndUpdate(deviceId, {
      status: 'dead',
      sellingPrice, repairCost, profit,
    });

    // Update buyer totals
    if (buyer) {
      await Buyer.findByIdAndUpdate(buyerId, {
        $inc: { totalPurchases: 1, totalAmount: sellingPrice },
      });
    }

    res.status(201).json({ invoice });
  } catch (e) { next(e); }
});

// ── Repair cost ───────────────────────────────────────────────────────────────
r.get('/repair-costs', async (req, res, next) => {
  try {
    const filter = req.query.deviceId ? { deviceId: req.query.deviceId } : {};
    res.json({ costs: await RepairCost.find(filter).sort({ createdAt: -1 }) });
  } catch (e) { next(e); }
});

r.post('/repair-costs', async (req, res, next) => {
  try {
    const { deviceId, partsUsed, labourCost, otherCost, technicianId, technicianName, notes } = req.body;

    const partsCost = (partsUsed || []).reduce((s, p) => s + p.unitPrice * p.quantity, 0);
    const totalCost = partsCost + (labourCost || 0) + (otherCost || 0);

    const rc = await RepairCost.create({ deviceId, partsUsed, labourCost, otherCost, totalCost, technicianId, technicianName, notes });

    // Note: this endpoint intentionally does NOT deduct spare-part stock —
    // `partsUsed` has no gradeId, so it can't be matched unambiguously against
    // SpStock (keyed by part+quality+grade). Real stock deduction for repairs
    // happens through the repair.routes.js per-part flow (mark repaired/unused),
    // which does have the grade to match on. This endpoint is cost bookkeeping only.

    // Update device repair cost
    await Device.findByIdAndUpdate(deviceId, { repairCost: totalCost, repairTechnicianId: technicianId, repairTechnicianName: technicianName });

    res.status(201).json({ cost: rc });
  } catch (e) { next(e); }
});

module.exports = r;
