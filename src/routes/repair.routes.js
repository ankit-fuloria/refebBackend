const fs = require('fs');
const path = require('path');
const { Router } = require('express');
const multer = require('multer');
const { log } = require('../utils/logger');
const { ACTIONS } = require('../models/audit_log.model');
const { protect, requireDepartment } = require('../middleware/auth.middleware');
const { addReturnStock } = require('../utils/sp_stock.util');
const { createSpRequirement } = require('../utils/sp_requirement.util');
const Device = require('../models/device.model');
const RepairRecord = require('../models/repair_record.model');
const QCReport = require('../models/qc_report.model');
const Requirement = require('../models/requirement.model');

const r = Router();
r.use(protect);
r.use(requireDepartment('Repair'));

const uploadDir = path.join(__dirname, '..', '..', 'uploads', 'repair-photos');
fs.mkdirSync(uploadDir, { recursive: true });
const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, uploadDir),
    filename: (req, file, cb) => cb(null, `${req.params.id}-${req.params.itemIndex}-${Date.now()}${path.extname(file.originalname)}`),
  }),
});

r.get('/devices', async (req, res, next) => {
  try {
    const filter = { status: 'repair' };
    if (req.query.imei) filter.imei = req.query.imei;
    res.json({ devices: await Device.find(filter).sort({ updatedAt: -1 }) });
  } catch (e) { next(e); }
});

r.get('/records', async (req, res, next) => {
  try {
    res.json({ records: await RepairRecord.find().sort({ createdAt: -1 }) });
  } catch (e) { next(e); }
});

r.get('/qc-report/:deviceId', async (req, res, next) => {
  try {
    const report = await QCReport.findOne({ deviceId: req.params.deviceId }).sort({ createdAt: -1 });
    res.json({ report: report || null });
  } catch (e) { next(e); }
});

// Starts (or resumes) a repair pass on a device — seeds one RepairRecord item
// per QC-failing part, pulling quality/grade off the device's Requirement since
// a bare QC checkResult doesn't carry those (needed later for "mark unused").
r.post('/devices/:id/start', async (req, res, next) => {
  try {
    const device = await Device.findById(req.params.id);
    if (!device) return res.status(404).json({ message: 'Device not found' });

    const existing = await RepairRecord.findOne({ deviceId: device._id, status: 'in-progress' });
    if (existing) return res.json({ record: existing });

    const qcReport = await QCReport.findOne({ deviceId: device._id }).sort({ createdAt: -1 });
    const requirement = await Requirement.findOne({ deviceId: device._id }).sort({ createdAt: -1 });

    const failing = (qcReport?.checkResults || []).filter(c => !c.passed);
    const items = failing.map(c => {
      const match = requirement?.items?.find(i => String(i.sparePartId) === String(c.sparePartNameId));
      return {
        sparePartNameId: c.sparePartNameId, sparePartName: c.sparePartName,
        qualityId: match?.qualityId, qualityName: match?.qualityName || '',
        gradeId: match?.gradeId, gradeName: match?.gradeName || '',
        action: 'pending',
      };
    });

    const record = await RepairRecord.create({
      deviceId: device._id, deviceImei: device.imei,
      brandName: device.brandName, modelName: device.modelName,
      technicianId: req.user?._id, technicianName: req.user?.username || '',
      qcReportId: qcReport?._id, items, status: 'in-progress',
    });

    device.repairTechnicianId = req.user?._id;
    device.repairTechnicianName = req.user?.username;
    await device.save();

    await log({
      entityType: 'Device', entityId: device._id, imei: device.imei,
      action: ACTIONS.REPAIR_STARTED,
      userId: req.user?._id, userName: req.user?.username, userRole: 'Repair',
      detail: { recordId: record._id, itemCount: items.length },
      note: `Repair started — ${items.length} part(s) flagged by QC`,
    });

    res.status(201).json({ record });
  } catch (e) { next(e); }
});

// Uploads a photo for one item and marks it repaired in the same call.
r.post('/records/:id/items/:itemIndex/photo', upload.single('photo'), async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ message: 'photo file is required' });
    const record = await RepairRecord.findById(req.params.id);
    if (!record) return res.status(404).json({ message: 'Repair record not found' });
    const idx = Number(req.params.itemIndex);
    const item = record.items[idx];
    if (!item) return res.status(404).json({ message: 'Item not found on this record' });

    item.photoPath = `/uploads/repair-photos/${req.file.filename}`;
    item.action = 'repaired';
    item.resolvedAt = new Date();
    await record.save();

    res.json({ record });
  } catch (e) { next(e); }
});

// Marks an item unused — returns it to Store's return-part inventory instead
// of the customer-return pool it usually gets fed from, tagged distinctly in
// the audit log so Store can tell the two apart.
r.patch('/records/:id/items/:itemIndex', async (req, res, next) => {
  try {
    const record = await RepairRecord.findById(req.params.id);
    if (!record) return res.status(404).json({ message: 'Repair record not found' });
    const idx = Number(req.params.itemIndex);
    const item = record.items[idx];
    if (!item) return res.status(404).json({ message: 'Item not found on this record' });
    if (req.body.action !== 'unused') return res.status(400).json({ message: "Only action:'unused' is supported here" });
    if (item.action !== 'pending') return res.json({ record }); // already resolved — no-op, avoids double stock return on retry
    if (!item.qualityId || !item.gradeId) {
      return res.status(400).json({ message: `No quality/grade on file for ${item.sparePartName} — cannot return it to stock automatically` });
    }

    await addReturnStock({
      sparePartNameId: item.sparePartNameId, sparePartName: item.sparePartName,
      qualityId: item.qualityId, qualityName: item.qualityName,
      gradeId: item.gradeId, gradeName: item.gradeName,
      quantity: 1,
    });

    item.action = 'unused';
    item.resolvedAt = new Date();
    await record.save();

    await log({
      entityType: 'SparePart', entityId: item.sparePartNameId, imei: record.deviceImei,
      action: ACTIONS.REPAIR_PART_UNUSED,
      userId: req.user?._id, userName: req.user?.username, userRole: 'Repair',
      detail: { sparePartName: item.sparePartName, qualityName: item.qualityName, gradeName: item.gradeName, recordId: record._id },
      note: `Unused: ${item.sparePartName} (${item.qualityName} ${item.gradeName}) — returned to store from repair on ${record.deviceImei}`,
    });

    res.json({ record });
  } catch (e) { next(e); }
});

// Raises a fresh SpRequirement for the same part on this item, tagged source:'repair'.
r.post('/records/:id/items/:itemIndex/requirement', async (req, res, next) => {
  try {
    const record = await RepairRecord.findById(req.params.id);
    if (!record) return res.status(404).json({ message: 'Repair record not found' });
    const idx = Number(req.params.itemIndex);
    const item = record.items[idx];
    if (!item) return res.status(404).json({ message: 'Item not found on this record' });

    const device = await Device.findById(record.deviceId);
    const { requirement } = await createSpRequirement({
      sparePartNameId: item.sparePartNameId, sparePartName: item.sparePartName,
      qualityId: item.qualityId, qualityName: item.qualityName,
      gradeId: item.gradeId, gradeName: item.gradeName,
      brandId: device?.brandId, brandName: device?.brandName,
      modelId: device?.modelId, modelName: device?.modelName,
      quantity: 1, deviceId: record.deviceId, deviceImei: record.deviceImei,
      source: 'repair',
    });

    item.requirementRaised = true;
    item.requirementId = requirement._id;
    await record.save();

    res.status(201).json({ record, requirement });
  } catch (e) { next(e); }
});

r.post('/devices/:id/done', async (req, res, next) => {
  try {
    const device = await Device.findById(req.params.id);
    if (!device) return res.status(404).json({ message: 'Device not found' });
    if (device.status !== 'repair') {
      return res.status(400).json({ message: `Device is not currently in repair (status: ${device.status})` });
    }

    // The mobile per-part flow creates an in-progress record via /start; the
    // desktop "quick mark done" form doesn't, so fall back to creating one
    // directly (old behavior) when there's nothing in progress to finalize.
    let record = await RepairRecord.findOne({ deviceId: device._id, status: 'in-progress' });
    if (record) {
      const unresolved = record.items.filter(i => i.action === 'pending');
      if (unresolved.length) {
        return res.status(400).json({ message: `${unresolved.length} part(s) still unresolved: ${unresolved.map(i => i.sparePartName).join(', ')}` });
      }
      record.technicianNotes = req.body.notes || record.technicianNotes;
      record.status = 'done';
      await record.save();
    } else {
      record = await RepairRecord.create({
        deviceId: device._id, deviceImei: device.imei,
        brandName: device.brandName, modelName: device.modelName,
        technicianId: req.user?._id, technicianName: req.user?.username || '',
        technicianNotes: req.body.notes || '', status: 'done',
      });
    }

    // Move device back to QC
    device.status = 'qc';
    await device.save();

    await log({
      entityType: 'Device', entityId: device._id, imei: device.imei,
      action: ACTIONS.REPAIR_DONE, fromStatus: 'repair', toStatus: 'qc',
      userId: req.user?._id, userName: req.user?.username, userRole: 'Repair',
      detail: { technicianNotes: record.technicianNotes, recordId: record._id },
      note: 'Repair completed — sent back to QC for verification',
    });

    res.status(201).json({ record, device });
  } catch (e) { next(e); }
});

module.exports = r;
