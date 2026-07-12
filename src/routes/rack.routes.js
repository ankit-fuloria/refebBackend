const { Router } = require('express');
const { protect, requireDepartment } = require('../middleware/auth.middleware');
const Rack = require('../models/rack.model');

const r = Router();
r.use(protect);
r.use(requireDepartment('Warehouse'));

r.get('/', async (req, res, next) => {
  try { res.json({ racks: await Rack.find().sort({ name: 1 }) }); } catch (e) { next(e); }
});

r.post('/', async (req, res, next) => {
  try {
    const rack = await Rack.create({ name: req.body.name, location: req.body.location || '', description: req.body.description || '' });
    res.status(201).json({ rack });
  } catch (e) { next(e); }
});

r.patch('/:id', async (req, res, next) => {
  try {
    const { name, location, description } = req.body;
    const rack = await Rack.findByIdAndUpdate(req.params.id, { name, location, description }, { returnDocument: 'after', runValidators: true });
    if (!rack) return res.status(404).json({ message: 'Rack not found' });
    res.json({ rack });
  } catch (e) { next(e); }
});

r.delete('/:id', async (req, res, next) => {
  try { await Rack.findByIdAndDelete(req.params.id); res.json({ message: 'Deleted' }); } catch (e) { next(e); }
});

module.exports = r;
