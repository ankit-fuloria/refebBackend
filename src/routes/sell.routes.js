const { Router } = require('express');
const { log } = require('../utils/logger');
const { ACTIONS } = require('../models/audit_log.model');
const { protect, requireDepartment } = require('../middleware/auth.middleware');
const Device = require('../models/device.model');

const r = Router();
r.use(protect);
r.use(requireDepartment('ReadyToSell'));

r.get('/devices', async (req, res, next) => {
  try {
    res.json({ devices: await Device.find({ status: 'ready-to-sell' }).sort({ updatedAt: -1 }) });
  } catch (e) { next(e); }
});

r.get('/sold', async (req, res, next) => {
  try {
    res.json({ devices: await Device.find({ status: 'dead' }).sort({ updatedAt: -1 }) });
  } catch (e) { next(e); }
});

r.post('/devices/:id/sell', async (req, res, next) => {
  try {
    const device = await Device.findByIdAndUpdate(req.params.id, { status: 'dead' }, { returnDocument: 'after' });
    if (!device) return res.status(404).json({ message: 'Device not found' });
    await log({
      entityType: 'Device', entityId: device._id, imei: device.imei,
      action: ACTIONS.SOLD, fromStatus: 'ready-to-sell', toStatus: 'dead',
      userId: req.user?._id, userName: req.user?.username,
      detail: { sellingPrice: device.sellingPrice, profit: device.profit },
      note: 'Device sold',
    });

    res.json({ device });
  } catch (e) { next(e); }
});

module.exports = r;
