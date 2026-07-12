const { Router } = require('express');
const authRoutes        = require('./auth.routes');
const userRoutes        = require('./user.routes');
const warehouseRoutes   = require('./warehouse.routes');
const qcRoutes          = require('./qc.routes');
const storeRoutes       = require('./store.routes');
const repairRoutes      = require('./repair.routes');
const sellRoutes        = require('./sell.routes');
const supplierRoutes    = require('./supplier.routes');
const lotRoutes         = require('./lot.routes');
const poRoutes          = require('./po.routes');
const financeRoutes     = require('./finance.routes');
const reportsRoutes     = require('./reports.routes');
const rackRoutes        = require('./rack.routes');
const spReqRoutes       = require('./sp_requirement.routes');
const spSaleRoutes      = require('./sp_sale.routes');

const router = Router();

router.use('/auth',           authRoutes);
router.use('/users',          userRoutes);
router.use('/warehouse',      warehouseRoutes);
router.use('/qc',             qcRoutes);
router.use('/store',          storeRoutes);
router.use('/repair',         repairRoutes);
router.use('/sell',           sellRoutes);
router.use('/suppliers',      supplierRoutes);
router.use('/lots',           lotRoutes);
router.use('/po',             poRoutes);
router.use('/finance',        financeRoutes);
router.use('/reports',        reportsRoutes);
router.use('/racks',          rackRoutes);
router.use('/sp-requirements', spReqRoutes);
router.use('/sp-sale',        spSaleRoutes);

module.exports = router;
