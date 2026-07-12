const { Router } = require('express');
const { protect, requireDepartment } = require('../middleware/auth.middleware');
const { log } = require('../utils/logger');
const { ACTIONS } = require('../models/audit_log.model');
const Grade       = require('../models/grade.model');
const DefectGrade = require('../models/defect_grade.model');
const DefectType  = require('../models/defect_type.model');
const QCReport    = require('../models/qc_report.model');
const Requirement = require('../models/requirement.model');
const Device      = require('../models/device.model');
const SparePartName = require('../models/spare_part_name.model');
const SpStock     = require('../models/sp_stock.model');
const AuditLog    = require('../models/audit_log.model');

const r = Router();
r.use(protect);
r.use(requireDepartment('QC'));

// ── Spare part names (read-only here — managed in Store) ─────────────────────
r.get('/spare-part-names', async (req, res, next) => {
  try { res.json({ sparePartNames: await SparePartName.find().sort({ name: 1 }) }); } catch (e) { next(e); }
});

// ── Defect Grades (cosmetic severity) ────────────────────────────────────────
r.get('/defect-grades', async (req, res, next) => {
  try { res.json({ defectGrades: await DefectGrade.find().sort({ name: 1 }) }); } catch (e) { next(e); }
});
r.post('/defect-grades', async (req, res, next) => {
  try {
    const dg = await DefectGrade.create({ name: req.body.name, description: req.body.description || '' });
    res.status(201).json({ defectGrade: dg });
  } catch (e) { next(e); }
});
r.patch('/defect-grades/:id', async (req, res, next) => {
  try {
    const dg = await DefectGrade.findByIdAndUpdate(req.params.id, { name: req.body.name, description: req.body.description || '' }, { returnDocument: 'after' });
    res.json({ defectGrade: dg });
  } catch (e) { next(e); }
});
r.delete('/defect-grades/:id', async (req, res, next) => {
  try { await DefectGrade.findByIdAndDelete(req.params.id); res.json({ message: 'Deleted' }); } catch (e) { next(e); }
});

// ── Defect Types (visible defect categories) ──────────────────────────────────
r.get('/defect-types', async (req, res, next) => {
  try { res.json({ defectTypes: await DefectType.find().sort({ name: 1 }) }); } catch (e) { next(e); }
});
r.post('/defect-types', async (req, res, next) => {
  try {
    const dt = await DefectType.create({ name: req.body.name, description: req.body.description || '' });
    res.status(201).json({ defectType: dt });
  } catch (e) { next(e); }
});
r.patch('/defect-types/:id', async (req, res, next) => {
  try {
    const dt = await DefectType.findByIdAndUpdate(req.params.id, { name: req.body.name, description: req.body.description || '' }, { returnDocument: 'after' });
    res.json({ defectType: dt });
  } catch (e) { next(e); }
});
r.delete('/defect-types/:id', async (req, res, next) => {
  try { await DefectType.findByIdAndDelete(req.params.id); res.json({ message: 'Deleted' }); } catch (e) { next(e); }
});

// ── Grades (now reference spare part names, not checkpoints) ─────────────────
r.get('/grades', async (req, res, next) => {
  try { res.json({ grades: await Grade.find().sort({ name: 1 }) }); } catch (e) { next(e); }
});

r.post('/grades', async (req, res, next) => {
  try {
    const grade = await Grade.create({
      name: req.body.name,
      description: req.body.description || '',
      sparePartNameIds: req.body.sparePartNameIds || [],
    });
    res.status(201).json({ grade });
  } catch (e) { next(e); }
});

r.patch('/grades/:id', async (req, res, next) => {
  try {
    const grade = await Grade.findByIdAndUpdate(req.params.id, { name: req.body.name, description: req.body.description || '', sparePartNameIds: req.body.sparePartNameIds || [] }, { returnDocument: 'after' });
    res.json({ grade });
  } catch (e) { next(e); }
});
r.delete('/grades/:id', async (req, res, next) => {
  try { await Grade.findByIdAndDelete(req.params.id); res.json({ message: 'Deleted' }); } catch (e) { next(e); }
});

// ── QC Reports ────────────────────────────────────────────────────────────────
r.get('/reports', async (req, res, next) => {
  try {
    const filter = {};
    if (req.query.deviceId) filter.deviceId = req.query.deviceId;
    if (req.query.type) filter.type = req.query.type;
    res.json({ reports: await QCReport.find(filter).sort({ createdAt: -1 }) });
  } catch (e) { next(e); }
});

r.post('/reports', async (req, res, next) => {
  try {
    const { deviceId, deviceImei, defectVisible, defectGradeId, defectGradeName, visibleDefectTypes, checkResults, type, startTime, endTime, technicianId, technicianName, notes } = req.body;

    const durationMinutes = startTime && endTime
      ? Math.round((new Date(endTime) - new Date(startTime)) / 60000) : 0;

    // ── Grade auto-detection ──────────────────────────────────────────────────
    const workingIds = new Set(checkResults.filter(r => r.passed).map(r => r.sparePartNameId?.toString()).filter(Boolean));
    const failingIds = new Set(checkResults.filter(r => !r.passed).map(r => r.sparePartNameId?.toString()).filter(Boolean));

    const allGrades = await Grade.find();

    // Grade matches if every required spare part is in the working set
    const matchingGrades = allGrades.filter(g =>
      g.sparePartNameIds.length > 0 &&
      g.sparePartNameIds.every(id => workingIds.has(id.toString()))
    );

    // Pick best grade = one with most requirements satisfied (highest bar)
    let assignedGrade = 'DEAD';
    let result = 'fail';
    let newStatus = 'requirement';

    if (matchingGrades.length > 0) {
      const best = matchingGrades.sort((a, b) => b.sparePartNameIds.length - a.sparePartNameIds.length)[0];
      assignedGrade = best.name;
      result = 'pass';
      newStatus = 'ready-to-sell';
    }

    // Achievable grades (shown in Requirement tab for target selection):
    // Grades where every failing requirement is in the failing set (i.e., fixable)
    const achievableGrades = allGrades.filter(g =>
      g.sparePartNameIds.length > 0 &&
      g.sparePartNameIds.some(id => failingIds.has(id.toString())) && // needs at least one repair
      g.sparePartNameIds.every(id => workingIds.has(id.toString()) || failingIds.has(id.toString())) // all parts are either ok or fixable
    );

    const report = await QCReport.create({
      deviceId, deviceImei,
      defectVisible: !!defectVisible,
      defectGradeId: defectGradeId || null,
      defectGradeName: defectGradeName || '',
      visibleDefectTypes: visibleDefectTypes || [],
      functionalGrade: assignedGrade,
      checkResults, result,
      type: type || 'first-qc',
      startTime, endTime, durationMinutes,
      technicianId, technicianName: technicianName || '',
      notes: notes || '',
    });

    const deviceUpdate = {
      status: newStatus,
      functionalGrade: assignedGrade,
      qcTechnicianId: technicianId,
      qcTechnicianName: technicianName || '',
      qcEndTime: endTime || new Date(),
    };
    // Cosmetic defects are only reassessed when this report actually carries
    // that data — a repair-qc (functional-only) submission shouldn't wipe out
    // defects recorded by an earlier cosmetic assessment.
    if (visibleDefectTypes !== undefined) deviceUpdate.defects = visibleDefectTypes;
    await Device.findByIdAndUpdate(deviceId, deviceUpdate);

    await log({
      entityType: 'Device', entityId: deviceId, imei: deviceImei,
      action: ACTIONS.QC_COMPLETED, fromStatus: 'qc', toStatus: newStatus,
      userId: technicianId, userName: technicianName || '', userRole: 'QC',
      detail: {
        result, assignedGrade, durationMinutes,
        working: checkResults.filter(r => r.passed).map(r => r.sparePartName),
        failing: checkResults.filter(r => !r.passed).map(r => r.sparePartName),
        matchingGrades: matchingGrades.map(g => g.name),
        type,
      },
      note: `QC ${result} — ${type} — Grade: ${assignedGrade}`,
    });

    res.status(201).json({
      report, newStatus,
      assignedGrade,
      matchingGrades: matchingGrades.map(g => ({ id: g._id, name: g.name, sparePartNameIds: g.sparePartNameIds })),
      achievableGrades: achievableGrades.map(g => ({ id: g._id, name: g.name, sparePartNameIds: g.sparePartNameIds })),
    });
  } catch (e) { next(e); }
});

// ── Spare part QC ─────────────────────────────────────────────────────────────
r.post('/sparepart-qc', async (req, res, next) => {
  try {
    const { stockItemId, sparePartId, sparePartName, qualityId, checkResults, technicianId, technicianName, notes } = req.body;
    const passed = checkResults.every((r) => r.passed);

    const report = await QCReport.create({
      deviceId: sparePartId, deviceImei: sparePartName,
      checkResults, result: passed ? 'pass' : 'fail',
      type: 'sparepart-qc',
      technicianId, technicianName: technicianName || '', notes: notes || '',
    });

    // If spare part QC fails → mark as rejected in SpStock (don't just remove qty)
    if (!passed && stockItemId) {
      // Only decrement if there's a separate "rejected" tracking needed
      // For now: move the part out of available stock by incrementing reservedQty
      await SpStock.findByIdAndUpdate(stockItemId, { $inc: { reservedQty: 1 } });
    }

    res.status(201).json({ report, result: passed ? 'pass' : 'fail' });
  } catch (e) { next(e); }
});

// ── Requirements ──────────────────────────────────────────────────────────────
r.get('/requirements', async (req, res, next) => {
  try {
    const filter = req.query.status ? { status: req.query.status } : {};
    res.json({ requirements: await Requirement.find(filter).sort({ createdAt: -1 }) });
  } catch (e) { next(e); }
});

r.post('/requirements', async (req, res, next) => {
  try {
    const { deviceId, deviceImei, brandName, modelName, items } = req.body;
    const req_doc = await Requirement.create({ deviceId, deviceImei, brandName, modelName, items, status: 'pending' });
    await Device.findByIdAndUpdate(deviceId, { status: 'requirement' });

    await log({
      entityType: 'Device', entityId: deviceId, imei: deviceImei,
      action: ACTIONS.REQ_RAISED, fromStatus: 'qc', toStatus: 'requirement',
      userId: req.user?._id, userName: req.user?.username,
      detail: { parts: items.map(i => i.sparePartName), requirementId: req_doc._id },
      note: `Spare part requirement raised — ${items.length} part(s) needed`,
    });

    res.status(201).json({ requirement: req_doc });
  } catch (e) { next(e); }
});

// ── Spare parts list (for requirement dropdown) ───────────────────────────────
r.get('/spare-parts', async (req, res, next) => {
  try {
    res.json({ spareParts: await SparePartName.find().sort({ name: 1 }) });
  } catch (e) { next(e); }
});

module.exports = r;
