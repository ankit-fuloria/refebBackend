const { Router } = require('express');
const { protect, adminOnly } = require('../middleware/auth.middleware');
const Device = require('../models/device.model');
const QCReport = require('../models/qc_report.model');
const SalesInvoice = require('../models/sales_invoice.model');
const Stock = require('../models/stock.model');
const RepairCost = require('../models/repair_cost.model');
const AuditLog = require('../models/audit_log.model');

const SpReq = require('../models/sp_requirement.model');
const r = Router();
r.use(protect);   // timeline accessible to all roles; analytics gated below

// ── Device timeline — full movement history ───────────────────────────────────
r.get('/device-timeline/:deviceId', async (req, res, next) => {
  try {
    const events = await AuditLog.find({ entityId: req.params.deviceId }).sort({ createdAt: 1 });
    const device = await Device.findById(req.params.deviceId).lean();
    res.json({ events, device });
  } catch (e) { next(e); }
});

// Search device by IMEI and return its timeline
r.get('/device-timeline/imei/:imei', async (req, res, next) => {
  try {
    const device = await Device.findOne({ imei: req.params.imei }).lean();
    if (!device) return res.status(404).json({ message: 'Device not found' });
    const events = await AuditLog.find({ entityId: device._id }).sort({ createdAt: 1 });
    res.json({ events, device });
  } catch (e) { next(e); }
});

// ── Spare part timeline ───────────────────────────────────────────────────────
r.get('/part-timeline/:sparePartNameId', async (req, res, next) => {
  try {
    const events = await AuditLog.find({ entityId: req.params.sparePartNameId, entityType: 'SparePart' }).sort({ createdAt: 1 });
    const reqs = await SpReq.find({ sparePartNameId: req.params.sparePartNameId }).sort({ createdAt: -1 }).limit(50);
    res.json({ events, requirements: reqs });
  } catch (e) { next(e); }
});

// ── Analytics (admin only below this line) ────────────────────────────────────
r.use(adminOnly);

// ── TAT (Turnaround time) ─────────────────────────────────────────────────────
r.get('/tat', async (req, res, next) => {
  try {
    const sold = await SalesInvoice.find()
      .populate('deviceId', 'createdAt brandName modelName')
      .lean();

    const rows = sold.map(inv => {
      const grn = inv.deviceId?.createdAt ? new Date(inv.deviceId.createdAt) : null;
      const sale = new Date(inv.createdAt);
      const days = grn ? Math.round((sale - grn) / 86400000) : null;
      return {
        imei: inv.deviceImei, brand: inv.brandName, model: inv.modelName,
        grnDate: grn, saleDate: sale, daysInSystem: days,
        profit: inv.profit,
      };
    });

    const withDays = rows.filter(r => r.daysInSystem !== null);
    const avgTat = withDays.length ? Math.round(withDays.reduce((s, r) => s + r.daysInSystem, 0) / withDays.length) : 0;

    res.json({ rows, avgTat, totalSold: sold.length });
  } catch (e) { next(e); }
});

// ── QC pass/fail rates ────────────────────────────────────────────────────────
r.get('/qc-analytics', async (req, res, next) => {
  try {
    const reports = await QCReport.find({ type: 'first-qc' })
      .populate('deviceId', 'brandName modelName')
      .lean();

    const byBrand = {};
    for (const rpt of reports) {
      const brand = rpt.deviceId?.brandName || 'Unknown';
      if (!byBrand[brand]) byBrand[brand] = { pass: 0, fail: 0, total: 0 };
      byBrand[brand].total++;
      byBrand[brand][rpt.result === 'pass' ? 'pass' : 'fail']++;
    }

    const brandRows = Object.entries(byBrand).map(([brand, v]) => ({
      brand, ...v,
      passRate: Math.round((v.pass / v.total) * 100),
    }));

    const byTech = {};
    for (const rpt of reports) {
      const tech = rpt.technicianName || 'Unassigned';
      if (!byTech[tech]) byTech[tech] = { pass: 0, fail: 0, total: 0, totalMinutes: 0 };
      byTech[tech].total++;
      byTech[tech][rpt.result === 'pass' ? 'pass' : 'fail']++;
      byTech[tech].totalMinutes += rpt.durationMinutes || 0;
    }

    const techRows = Object.entries(byTech).map(([tech, v]) => ({
      tech, ...v,
      passRate: Math.round((v.pass / v.total) * 100),
      avgMinutes: v.total ? Math.round(v.totalMinutes / v.total) : 0,
    }));

    res.json({ byBrand: brandRows, byTechnician: techRows, total: reports.length });
  } catch (e) { next(e); }
});

// ── Stock aging ───────────────────────────────────────────────────────────────
r.get('/stock-aging', async (req, res, next) => {
  try {
    const devices = await Device.find({ status: { $nin: ['dead'] } }).lean();
    const now = Date.now();
    const rows = devices.map(d => ({
      imei: d.imei, brand: d.brandName, model: d.modelName,
      status: d.status, cosmeticGrade: d.cosmeticGrade,
      daysInSystem: Math.round((now - new Date(d.createdAt).getTime()) / 86400000),
      purchasePrice: d.purchasePrice || 0,
    }));
    rows.sort((a, b) => b.daysInSystem - a.daysInSystem);

    const aged30 = rows.filter(r => r.daysInSystem > 30).length;
    const aged60 = rows.filter(r => r.daysInSystem > 60).length;
    const aged90 = rows.filter(r => r.daysInSystem > 90).length;

    res.json({ rows, aged30, aged60, aged90, total: rows.length });
  } catch (e) { next(e); }
});

// ── Parts consumption ─────────────────────────────────────────────────────────
r.get('/parts-consumption', async (req, res, next) => {
  try {
    const costs = await RepairCost.find().lean();
    const map = {};
    for (const c of costs) {
      for (const p of c.partsUsed || []) {
        const key = p.sparePartName;
        if (!map[key]) map[key] = { name: key, qty: 0, cost: 0 };
        map[key].qty += p.quantity;
        map[key].cost += p.quantity * p.unitPrice;
      }
    }
    const rows = Object.values(map).sort((a, b) => b.qty - a.qty);
    res.json({ rows });
  } catch (e) { next(e); }
});

// ── P&L summary ───────────────────────────────────────────────────────────────
r.get('/pnl', async (req, res, next) => {
  try {
    const { from, to } = req.query;
    const filter = {};
    if (from || to) {
      filter.createdAt = {};
      if (from) filter.createdAt.$gte = new Date(from);
      if (to) filter.createdAt.$lte = new Date(to);
    }

    const invoices = await SalesInvoice.find(filter).lean();
    const totalRevenue = invoices.reduce((s, i) => s + (i.sellingPrice || 0), 0);
    const totalCost = invoices.reduce((s, i) => s + (i.purchasePrice || 0) + (i.repairCost || 0), 0);
    const totalProfit = invoices.reduce((s, i) => s + (i.profit || 0), 0);
    const margin = totalRevenue > 0 ? Math.round((totalProfit / totalRevenue) * 100) : 0;

    // Monthly breakdown
    const monthly = {};
    for (const inv of invoices) {
      const key = new Date(inv.createdAt).toISOString().slice(0, 7);
      if (!monthly[key]) monthly[key] = { month: key, revenue: 0, cost: 0, profit: 0, count: 0 };
      monthly[key].revenue += inv.sellingPrice || 0;
      monthly[key].cost += (inv.purchasePrice || 0) + (inv.repairCost || 0);
      monthly[key].profit += inv.profit || 0;
      monthly[key].count++;
    }

    res.json({
      summary: { totalRevenue, totalCost, totalProfit, margin, totalSold: invoices.length },
      monthly: Object.values(monthly).sort((a, b) => a.month.localeCompare(b.month)),
    });
  } catch (e) { next(e); }
});

// ── Audit log ─────────────────────────────────────────────────────────────────
r.get('/audit', async (req, res, next) => {
  try {
    const filter = {};
    if (req.query.entityType) filter.entityType = req.query.entityType;
    const logs = await AuditLog.find(filter).sort({ createdAt: -1 }).limit(200).lean();
    res.json({ logs });
  } catch (e) { next(e); }
});

// Note: there is deliberately no POST /audit — every AuditLog entry is written
// server-side via utils/logger.js at the point of the actual action, never
// accepted directly from a client (that would let anyone forge history).

module.exports = r;
