const { Router } = require('express');
const { protect, requireDepartment } = require('../middleware/auth.middleware');
const { log } = require('../utils/logger');
const { ACTIONS } = require('../models/audit_log.model');
const Brand       = require('../models/brand.model');
const DeviceModel = require('../models/device_model.model');
const Device      = require('../models/device.model');
const Lot         = require('../models/lot.model');
const PurchaseOrder = require('../models/purchase_order.model');
const Rack        = require('../models/rack.model');
const { addStock } = require('../utils/sp_stock.util');

const r = Router();
r.use(protect);
r.use(requireDepartment('Warehouse'));

// ── Brands ────────────────────────────────────────────────────────────────────
r.get('/brands', async (req, res, next) => {
  try { res.json({ brands: await Brand.find().sort({ name: 1 }) }); } catch (e) { next(e); }
});
r.post('/brands', async (req, res, next) => {
  try {
    const brand = await Brand.create({ name: req.body.name, description: req.body.description || '' });
    res.status(201).json({ brand });
  } catch (e) { next(e); }
});
r.patch('/brands/:id', async (req, res, next) => {
  try {
    const brand = await Brand.findByIdAndUpdate(req.params.id, { name: req.body.name, description: req.body.description || '' }, { returnDocument: 'after', runValidators: true });
    if (!brand) return res.status(404).json({ message: 'Brand not found' });
    res.json({ brand });
  } catch (e) { next(e); }
});
r.delete('/brands/:id', async (req, res, next) => {
  try { await Brand.findByIdAndDelete(req.params.id); res.json({ message: 'Deleted' }); } catch (e) { next(e); }
});

// ── Models ────────────────────────────────────────────────────────────────────
r.get('/models', async (req, res, next) => {
  try {
    const filter = req.query.brandId ? { brandId: req.query.brandId } : {};
    res.json({ models: await DeviceModel.find(filter).sort({ name: 1 }) });
  } catch (e) { next(e); }
});
r.post('/models', async (req, res, next) => {
  try {
    const { brandId, name, description } = req.body;
    const brand = await Brand.findById(brandId);
    if (!brand) return res.status(404).json({ message: 'Brand not found' });
    const model = await DeviceModel.create({ brandId, brandName: brand.name, name, description: description || '' });
    res.status(201).json({ model });
  } catch (e) { next(e); }
});
r.patch('/models/:id', async (req, res, next) => {
  try {
    const model = await DeviceModel.findByIdAndUpdate(req.params.id, { name: req.body.name, description: req.body.description || '' }, { returnDocument: 'after' });
    if (!model) return res.status(404).json({ message: 'Model not found' });
    res.json({ model });
  } catch (e) { next(e); }
});
r.delete('/models/:id', async (req, res, next) => {
  try { await DeviceModel.findByIdAndDelete(req.params.id); res.json({ message: 'Deleted' }); } catch (e) { next(e); }
});

// ── Racks ─────────────────────────────────────────────────────────────────────
r.get('/racks', async (req, res, next) => {
  try { res.json({ racks: await Rack.find().sort({ name: 1 }) }); } catch (e) { next(e); }
});
r.post('/racks', async (req, res, next) => {
  try {
    const rack = await Rack.create({ name: req.body.name, location: req.body.location || '', description: req.body.description || '' });
    res.status(201).json({ rack });
  } catch (e) { next(e); }
});
r.delete('/racks/:id', async (req, res, next) => {
  try { await Rack.findByIdAndDelete(req.params.id); res.json({ message: 'Deleted' }); } catch (e) { next(e); }
});

// ── Devices (GRN) ─────────────────────────────────────────────────────────────
r.get('/devices', async (req, res, next) => {
  try {
    const filter = {};
    if (req.query.status) filter.status = req.query.status;
    if (req.query.statuses) filter.status = { $in: req.query.statuses.split(',') };
    if (req.query.lotId) filter.lotId = req.query.lotId;
    res.json({ devices: await Device.find(filter).sort({ createdAt: -1 }) });
  } catch (e) { next(e); }
});

r.post('/devices', async (req, res, next) => {
  try {
    const { imei, brandId, modelId, condition, lotId, rackId, notes } = req.body;
    const [brand, devModel] = await Promise.all([Brand.findById(brandId), DeviceModel.findById(modelId)]);
    if (!brand || !devModel) return res.status(404).json({ message: 'Brand or model not found' });

    let rackName = '';
    if (rackId) {
      const rack = await Rack.findById(rackId);
      rackName = rack ? rack.name : '';
    }

    let purchasePrice = 0, poId = null, poNumber = '', supplierId = null, supplierName = '', lotNumber = '';
    if (lotId) {
      const lot = await Lot.findById(lotId);
      if (!lot) return res.status(404).json({ message: 'Lot not found' });
      if (lot.receivedCount >= lot.unitCount) {
        return res.status(400).json({ message: `Lot ${lot.lotNumber} is fully received` });
      }
      purchasePrice = lot.pricePerUnit;
      poId = lot.poId; poNumber = lot.poNumber;
      supplierId = lot.supplierId; supplierName = lot.supplierName;
      lotNumber = lot.lotNumber;

      const newCount = lot.receivedCount + 1;
      await Lot.findByIdAndUpdate(lotId, { receivedCount: newCount, status: newCount >= lot.unitCount ? 'complete' : 'partial' });
      if (poId) {
        const po = await PurchaseOrder.findById(poId);
        if (po) {
          const nr = (po.receivedUnits || 0) + 1;
          await PurchaseOrder.findByIdAndUpdate(poId, { receivedUnits: nr, status: nr >= po.totalUnits ? 'complete' : 'partial' });
        }
      }
    }

    const device = await Device.create({
      imei, brandId, brandName: brand.name, modelId, modelName: devModel.name,
      condition, notes: notes || '',
      rackId: rackId || null, rackName,
      lotId: lotId || null, lotNumber,
      poId: poId || null, poNumber,
      supplierId: supplierId || null, supplierName,
      purchasePrice,
    });

    await log({
      entityType: 'Device', entityId: device._id, imei,
      action: ACTIONS.GRN_ADDED, fromStatus: '', toStatus: 'warehouse',
      userId: req.user?._id, userName: req.user?.username, userRole: req.user?.typeOfUser,
      detail: { brandName: brand.name, modelName: devModel.name, condition, lotNumber, rackName, supplierName, purchasePrice },
      note: `GRN: ${brand.name} ${devModel.name} received in warehouse`,
    });

    res.status(201).json({ device });
  } catch (e) { next(e); }
});

// Whitelisted — a device's price/status-machine/technician fields are set by
// their owning workflow (QC, Repair, Sell, Finance), never by a raw Warehouse edit.
r.patch('/devices/:id', async (req, res, next) => {
  try {
    const { status, rackId, rackName, notes, condition } = req.body;
    const update = {};
    if (status !== undefined) update.status = status;
    if (rackId !== undefined) update.rackId = rackId;
    if (rackName !== undefined) update.rackName = rackName;
    if (notes !== undefined) update.notes = notes;
    if (condition !== undefined) update.condition = condition;

    const device = await Device.findByIdAndUpdate(req.params.id, update, { returnDocument: 'after', runValidators: true });
    if (!device) return res.status(404).json({ message: 'Device not found' });
    res.json({ device });
  } catch (e) { next(e); }
});

// ── Bulk device GRN (Excel import) — each row adds one device to the given lot ─
r.post('/devices/bulk', async (req, res, next) => {
  try {
    const { lotId, rows } = req.body;
    if (!Array.isArray(rows) || rows.length === 0) {
      return res.status(400).json({ message: 'No rows to import' });
    }

    const [brands, models, racks] = await Promise.all([Brand.find(), DeviceModel.find(), Rack.find()]);
    const findByName = (list, name) => list.find(x => x.name.trim().toLowerCase() === String(name || '').trim().toLowerCase());

    const created = [];
    const errors = [];

    for (let i = 0; i < rows.length; i++) {
      const rowNum = i + 2; // account for header row in the sheet
      const row = rows[i];
      try {
        const imei = String(row.imei || '').trim();
        if (!imei) { errors.push({ row: rowNum, message: 'IMEI is required' }); continue; }

        const brand = findByName(brands, row.brand);
        if (!brand) { errors.push({ row: rowNum, message: `Brand "${row.brand}" not found` }); continue; }

        const devModel = findByName(models.filter(m => String(m.brandId) === String(brand._id)), row.model);
        if (!devModel) { errors.push({ row: rowNum, message: `Model "${row.model}" not found for brand ${brand.name}` }); continue; }

        const rack = row.rack ? findByName(racks, row.rack) : null;
        const condition = String(row.condition || 'Working').trim() || 'Working';

        let purchasePrice = 0, poId = null, poNumber = '', supplierId = null, supplierName = '', lotNumber = '';
        if (lotId) {
          const lot = await Lot.findById(lotId);
          if (!lot) { errors.push({ row: rowNum, message: 'Lot not found' }); continue; }
          if (lot.receivedCount >= lot.unitCount) { errors.push({ row: rowNum, message: `Lot ${lot.lotNumber} is fully received` }); continue; }

          purchasePrice = lot.pricePerUnit;
          poId = lot.poId; poNumber = lot.poNumber;
          supplierId = lot.supplierId; supplierName = lot.supplierName;
          lotNumber = lot.lotNumber;

          const newCount = lot.receivedCount + 1;
          await Lot.findByIdAndUpdate(lotId, { receivedCount: newCount, status: newCount >= lot.unitCount ? 'complete' : 'partial' });
          if (poId) {
            const po = await PurchaseOrder.findById(poId);
            if (po) {
              const nr = (po.receivedUnits || 0) + 1;
              await PurchaseOrder.findByIdAndUpdate(poId, { receivedUnits: nr, status: nr >= po.totalUnits ? 'complete' : 'partial' });
            }
          }
        }

        const device = await Device.create({
          imei, brandId: brand._id, brandName: brand.name, modelId: devModel._id, modelName: devModel.name,
          condition, notes: String(row.notes || ''),
          rackId: rack ? rack._id : null, rackName: rack ? rack.name : '',
          lotId: lotId || null, lotNumber,
          poId: poId || null, poNumber,
          supplierId: supplierId || null, supplierName,
          purchasePrice,
        });

        await log({
          entityType: 'Device', entityId: device._id, imei,
          action: ACTIONS.GRN_ADDED, fromStatus: '', toStatus: 'warehouse',
          userId: req.user?._id, userName: req.user?.username, userRole: req.user?.typeOfUser,
          detail: { brandName: brand.name, modelName: devModel.name, condition, lotNumber, supplierName, purchasePrice },
          note: `GRN (bulk import): ${brand.name} ${devModel.name} received in warehouse`,
        });

        created.push(device);
      } catch (e) {
        errors.push({ row: rowNum, message: e.message || 'Failed to import row' });
      }
    }

    res.status(201).json({ created, errors, createdCount: created.length, errorCount: errors.length });
  } catch (e) { next(e); }
});

// ── Rack inventory view (what devices are on each rack) ───────────────────────
r.get('/racks/:id/devices', async (req, res, next) => {
  try {
    const devices = await Device.find({ rackId: req.params.id }).sort({ createdAt: -1 });
    res.json({ devices });
  } catch (e) { next(e); }
});

// ── Spare part lots (GRN for parts ordered via Purchase → SpRequirement flow) ──
// A lot can bundle multiple spare parts — each is received individually by itemId.
r.get('/sparepart-lots', async (req, res, next) => {
  try {
    const filter = { kind: 'sparepart' };
    if (req.query.status) filter.status = req.query.status;
    else filter.status = { $in: ['pending', 'partial'] };
    res.json({ lots: await Lot.find(filter).sort({ createdAt: -1 }) });
  } catch (e) { next(e); }
});

r.post('/sparepart-lots/:id/receive', async (req, res, next) => {
  try {
    const lot = await Lot.findById(req.params.id);
    if (!lot) return res.status(404).json({ message: 'Lot not found' });

    const item = lot.items.id(req.body.itemId);
    if (!item) return res.status(404).json({ message: 'Spare part item not found in this lot' });
    if (item.receivedCount >= item.unitCount) return res.status(400).json({ message: `${item.sparePartName} in ${lot.lotNumber} is fully received` });

    const remaining = item.unitCount - item.receivedCount;
    const quantity = Math.min(Math.max(1, req.body.quantity || remaining), remaining);
    item.receivedCount += quantity;

    lot.receivedCount = lot.items.reduce((s, it) => s + it.receivedCount, 0);
    const lotTotal = lot.items.reduce((s, it) => s + it.unitCount, 0);
    lot.status = lot.receivedCount >= lotTotal ? 'complete' : (lot.receivedCount > 0 ? 'partial' : 'pending');
    await lot.save();

    let po = null;
    if (lot.poId) {
      const currentPo = await PurchaseOrder.findById(lot.poId);
      if (currentPo) {
        const nr = (currentPo.receivedUnits || 0) + quantity;
        po = await PurchaseOrder.findByIdAndUpdate(
          lot.poId,
          { receivedUnits: nr, status: nr >= currentPo.totalUnits ? 'complete' : 'partial' },
          { returnDocument: 'after' },
        );
      }
    }

    const stock = await addStock({
      sparePartNameId: item.sparePartNameId, sparePartName: item.sparePartName,
      qualityId: item.qualityId, qualityName: item.qualityName,
      gradeId: item.gradeId, gradeName: item.gradeName,
      quantity,
    });

    await log({
      entityType: 'SparePart', entityId: item.sparePartNameId,
      action: ACTIONS.SP_RECEIVED,
      userId: req.user?._id, userName: req.user?.username, userRole: req.user?.typeOfUser,
      detail: { sparePartName: item.sparePartName, qualityName: item.qualityName, gradeName: item.gradeName, quantity, lotNumber: lot.lotNumber },
      note: `GRN: ${quantity}x ${item.sparePartName} (${item.qualityName} ${item.gradeName}) received from lot ${lot.lotNumber}`,
    });

    res.json({ lot, stock, po });
  } catch (e) { next(e); }
});

// ── Bulk receive spare parts into a lot (Excel import) ────────────────────────
// Matches each row to an existing item in the lot by spare part + quality + grade name.
r.post('/sparepart-lots/:id/receive-bulk', async (req, res, next) => {
  try {
    const { rows } = req.body;
    if (!Array.isArray(rows) || rows.length === 0) {
      return res.status(400).json({ message: 'No rows to import' });
    }

    const lot = await Lot.findById(req.params.id);
    if (!lot) return res.status(404).json({ message: 'Lot not found' });

    const matchesName = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
    const errors = [];
    const received = [];
    let totalReceived = 0;

    for (let i = 0; i < rows.length; i++) {
      const rowNum = i + 2;
      const row = rows[i];
      const item = lot.items.find(it =>
        matchesName(it.sparePartName, row.sparepart) &&
        matchesName(it.qualityName, row.quality) &&
        matchesName(it.gradeName, row.grade),
      );
      if (!item) {
        errors.push({ row: rowNum, message: `No matching item for "${row.sparepart}" (${row.quality} ${row.grade}) in this lot` });
        continue;
      }
      const remaining = item.unitCount - item.receivedCount;
      if (remaining <= 0) {
        errors.push({ row: rowNum, message: `${item.sparePartName} is already fully received` });
        continue;
      }
      const requestedQty = Number(row.quantity);
      const quantity = Math.min(Number.isFinite(requestedQty) && requestedQty > 0 ? requestedQty : remaining, remaining);
      item.receivedCount += quantity;
      totalReceived += quantity;

      await addStock({
        sparePartNameId: item.sparePartNameId, sparePartName: item.sparePartName,
        qualityId: item.qualityId, qualityName: item.qualityName,
        gradeId: item.gradeId, gradeName: item.gradeName,
        quantity,
      });

      await log({
        entityType: 'SparePart', entityId: item.sparePartNameId,
        action: ACTIONS.SP_RECEIVED,
        userId: req.user?._id, userName: req.user?.username, userRole: req.user?.typeOfUser,
        detail: { sparePartName: item.sparePartName, qualityName: item.qualityName, gradeName: item.gradeName, quantity, lotNumber: lot.lotNumber },
        note: `GRN (bulk import): ${quantity}x ${item.sparePartName} (${item.qualityName} ${item.gradeName}) received from lot ${lot.lotNumber}`,
      });

      received.push({ row: rowNum, sparePartName: item.sparePartName, quantity });
    }

    lot.receivedCount = lot.items.reduce((s, it) => s + it.receivedCount, 0);
    const lotTotal = lot.items.reduce((s, it) => s + it.unitCount, 0);
    lot.status = lot.receivedCount >= lotTotal ? 'complete' : (lot.receivedCount > 0 ? 'partial' : 'pending');
    await lot.save();

    let po = null;
    if (lot.poId && totalReceived > 0) {
      const currentPo = await PurchaseOrder.findById(lot.poId);
      if (currentPo) {
        const nr = (currentPo.receivedUnits || 0) + totalReceived;
        po = await PurchaseOrder.findByIdAndUpdate(
          lot.poId,
          { receivedUnits: nr, status: nr >= currentPo.totalUnits ? 'complete' : 'partial' },
          { returnDocument: 'after' },
        );
      }
    }

    res.json({ lot, po, received, errors, receivedCount: received.length, errorCount: errors.length });
  } catch (e) { next(e); }
});

module.exports = r;
