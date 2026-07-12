const { Router } = require('express');
const { protect, requireDepartment } = require('../middleware/auth.middleware');
const Party = require('../models/party.model');
const LedgerEntry = require('../models/ledger_entry.model');
const SpSaleOrder = require('../models/sp_sale_order.model');
const SpStock = require('../models/sp_stock.model');
const SpReturnStock = require('../models/sp_return_stock.model');
const { deductStock, addReturnStock } = require('../utils/sp_stock.util');
const { log } = require('../utils/logger');
const { ACTIONS } = require('../models/audit_log.model');

const r = Router();
r.use(protect);
r.use(requireDepartment('ReadyToSell'));

// Atomically adjusts a party's ledgerBalance by `delta` (positive = more debt
// owed) — avoids the lost-update race of reading party.ledgerBalance, adding
// in JS, then saving, which two concurrent ledger postings could clobber.
async function adjustLedgerBalance(partyId, delta) {
  return Party.findByIdAndUpdate(partyId, { $inc: { ledgerBalance: delta } }, { new: true });
}

// ── Parties ────────────────────────────────────────────────────────────────────
r.get('/parties', async (req, res, next) => {
  try { res.json({ parties: await Party.find({ isActive: true }).sort({ createdAt: -1 }) }); } catch (e) { next(e); }
});

r.post('/parties', async (req, res, next) => {
  try {
    const { name, phone, email, address, fixDiscount } = req.body;
    const party = await Party.create({ name, phone: phone || '', email: email || '', address: address || '', fixDiscount: fixDiscount || 0 });
    res.status(201).json({ party });
  } catch (e) { next(e); }
});

r.patch('/parties/:id', async (req, res, next) => {
  try {
    const { name, phone, email, address, fixDiscount } = req.body;
    const party = await Party.findByIdAndUpdate(
      req.params.id,
      { name, phone, email, address, fixDiscount },
      { returnDocument: 'after', runValidators: true },
    );
    if (!party) return res.status(404).json({ message: 'Party not found' });
    res.json({ party });
  } catch (e) { next(e); }
});

r.delete('/parties/:id', async (req, res, next) => {
  try {
    const party = await Party.findByIdAndUpdate(req.params.id, { isActive: false }, { returnDocument: 'after' });
    if (!party) return res.status(404).json({ message: 'Party not found' });
    res.json({ message: 'Disabled' });
  } catch (e) { next(e); }
});

// ── Bulk import (Excel/CSV) ────────────────────────────────────────────────────
r.post('/parties/bulk', async (req, res, next) => {
  try {
    const { rows } = req.body;
    if (!Array.isArray(rows) || rows.length === 0) {
      return res.status(400).json({ message: 'No rows to import' });
    }

    const created = [];
    const errors = [];

    for (let i = 0; i < rows.length; i++) {
      const rowNum = i + 2; // account for header row
      const row = rows[i];
      try {
        const name = String(row.name || '').trim();
        if (!name) { errors.push({ row: rowNum, message: 'Name is required' }); continue; }

        const party = await Party.create({
          name,
          phone: String(row.phone || '').trim(),
          email: String(row.email || '').trim(),
          address: String(row.address || '').trim(),
          fixDiscount: Number(row.fixdiscount) || 0,
        });
        created.push(party);
      } catch (e) {
        errors.push({ row: rowNum, message: e.message || 'Failed to import row' });
      }
    }

    res.status(201).json({ created, errors, createdCount: created.length, errorCount: errors.length });
  } catch (e) { next(e); }
});

r.get('/parties/:id/ledger', async (req, res, next) => {
  try {
    const entries = await LedgerEntry.find({ partyId: req.params.id }).sort({ createdAt: -1 });
    res.json({ entries });
  } catch (e) { next(e); }
});

// ── Return stock (separate pool from Store's SpStock) ─────────────────────────
r.get('/return-stock', async (req, res, next) => {
  try { res.json({ stock: await SpReturnStock.find().sort({ updatedAt: -1 }) }); } catch (e) { next(e); }
});

// Manual ledger entry — e.g. party makes a payment, or a manual credit/debit adjustment.
r.post('/parties/:id/ledger', async (req, res, next) => {
  try {
    const { type, amount, note } = req.body;
    if (!['debit', 'credit'].includes(type) || !(amount > 0)) {
      return res.status(400).json({ message: 'type must be debit/credit and amount must be > 0' });
    }
    const party = await adjustLedgerBalance(req.params.id, type === 'debit' ? amount : -amount);
    if (!party) return res.status(404).json({ message: 'Party not found' });

    const entry = await LedgerEntry.create({
      partyId: party._id, type, amount, note: note || '',
      userId: req.user?._id, userName: req.user?.username,
    });
    res.status(201).json({ entry, party });
  } catch (e) { next(e); }
});

// ── Helpers ────────────────────────────────────────────────────────────────────
async function nextOrderNumber(prefix) {
  const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const count = await SpSaleOrder.countDocuments({ orderNumber: new RegExp(`^${prefix}-${today}-`) });
  return `${prefix}-${today}-${String(count + 1).padStart(4, '0')}`;
}

// Reconciles a sale order's contribution to its party's ledger debt against
// whatever the order's current paymentType/totalAmount actually is — needed
// because editing an Ordered-stage order (qty/price/discount/paymentType)
// after creation would otherwise leave the original debit stale.
async function syncOrderDebt(order, party, req) {
  const shouldOwe = order.paymentType === 'credit' ? order.totalAmount : 0;
  const existing = await LedgerEntry.findOne({ orderId: order._id, type: 'debit' });
  const currentlyOwed = existing ? existing.amount : 0;
  if (shouldOwe === currentlyOwed) return;

  await adjustLedgerBalance(party._id, shouldOwe - currentlyOwed);

  if (shouldOwe <= 0) {
    if (existing) await existing.deleteOne();
  } else if (existing) {
    existing.amount = shouldOwe;
    await existing.save();
  } else {
    await LedgerEntry.create({
      partyId: party._id, type: 'debit', amount: shouldOwe,
      note: `Credit order — ${order.orderNumber}`, orderId: order._id, orderNumber: order.orderNumber,
      userId: req.user?._id, userName: req.user?.username,
    });
  }
}

function rollupStatus(order) {
  const stages = order.items.map(i => i.stage);
  if (stages.every(s => s === 'fulfilled')) return 'Fulfilled';
  if (stages.some(s => s === 'pending-inventory')) return 'Pending For Inventory';
  if (stages.some(s => s === 'qty-verification')) return 'Qty Verification';
  return 'Ordered';
}

// ── Orders (sale) ──────────────────────────────────────────────────────────────
r.get('/orders', async (req, res, next) => {
  try {
    const filter = {};
    if (req.query.partyId) filter.partyId = req.query.partyId;
    if (req.query.type) filter.type = req.query.type;
    else if (!req.query.partyId) filter.type = 'sale'; // default listing (Order Processing tabs) stays sale-only
    if (req.query.status) filter.status = req.query.status;
    res.json({ orders: await SpSaleOrder.find(filter).sort({ createdAt: -1 }) });
  } catch (e) { next(e); }
});

r.get('/orders/:id', async (req, res, next) => {
  try {
    const order = await SpSaleOrder.findById(req.params.id);
    if (!order) return res.status(404).json({ message: 'Order not found' });
    res.json({ order });
  } catch (e) { next(e); }
});

// Create a new sale order — stage 'Ordered' (or 'Draft' when saved as a PI),
// nothing deducted from stock yet either way.
r.post('/orders', async (req, res, next) => {
  try {
    const { partyId, items, paymentType, discountAmount, draft } = req.body;
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ message: 'At least one item is required' });
    }
    const party = await Party.findById(partyId);
    if (!party) return res.status(404).json({ message: 'Party not found' });

    const orderItems = items.map(i => ({
      sparePartNameId: i.sparePartNameId, sparePartName: i.sparePartName,
      qualityId: i.qualityId, qualityName: i.qualityName,
      gradeId: i.gradeId, gradeName: i.gradeName,
      orderedQty: i.qty, remainingQty: i.qty, fulfilledQty: 0,
      price: i.price, stage: 'ordered',
    }));
    const totalAmount = orderItems.reduce((s, i) => s + i.orderedQty * i.price, 0) - (discountAmount || 0);
    const status = draft ? 'Draft' : 'Ordered';

    const order = await SpSaleOrder.create({
      orderNumber: await nextOrderNumber('PI'),
      type: 'sale',
      partyId: party._id, partyName: party.name, partyPhone: party.phone,
      createdById: req.user?._id, createdByName: req.user?.username,
      items: orderItems,
      discountAmount: discountAmount || 0,
      paymentType: paymentType || 'cash',
      totalAmount,
      status,
      statusHistory: [{ status, userId: req.user?._id, userName: req.user?.username }],
    });

    // A credit/ledger order counts as debt the moment it's billed — not once
    // fulfilment finishes. A Draft (PI) isn't a real order yet, so it doesn't count.
    if (!draft) await syncOrderDebt(order, party, req);

    res.status(201).json({ order });
  } catch (e) { next(e); }
});

// Delete a Draft PI — used once its data has been turned into a real order.
r.delete('/orders/:id', async (req, res, next) => {
  try {
    const order = await SpSaleOrder.findById(req.params.id);
    if (!order) return res.status(404).json({ message: 'Order not found' });
    if (order.status !== 'Draft') return res.status(400).json({ message: 'Only a Draft PI can be deleted' });
    await order.deleteOne();
    res.json({ message: 'Deleted' });
  } catch (e) { next(e); }
});

// Ordered-stage edits: qty, price, discount, payment type — only while status is 'Ordered'.
r.patch('/orders/:id', async (req, res, next) => {
  try {
    const order = await SpSaleOrder.findById(req.params.id);
    if (!order) return res.status(404).json({ message: 'Order not found' });
    if (order.status !== 'Ordered') {
      return res.status(400).json({ message: 'Order has already moved past the Ordered stage' });
    }

    const { items, discountAmount, paymentType } = req.body;
    if (Array.isArray(items)) {
      for (const upd of items) {
        const item = order.items.id(upd.itemId);
        if (!item) continue;
        if (upd.price != null) {
          const price = Number(upd.price);
          if (!Number.isFinite(price) || price < 0) return res.status(400).json({ message: `Invalid price for ${item.sparePartName}` });
          item.price = price;
        }
        if (upd.qty != null) {
          const qty = Number(upd.qty);
          if (!Number.isInteger(qty) || qty <= 0) return res.status(400).json({ message: `Invalid qty for ${item.sparePartName}` });
          item.orderedQty = qty; item.remainingQty = qty;
        }
      }
    }
    if (discountAmount != null) {
      const discount = Number(discountAmount);
      if (!Number.isFinite(discount) || discount < 0) return res.status(400).json({ message: 'Invalid discount amount' });
      order.discountAmount = discount;
    }
    if (paymentType) order.paymentType = paymentType;
    order.totalAmount = Math.max(0, order.items.reduce((s, i) => s + i.orderedQty * i.price, 0) - order.discountAmount);

    await order.save();

    const party = await Party.findById(order.partyId);
    if (party) await syncOrderDebt(order, party, req);

    res.json({ order });
  } catch (e) { next(e); }
});

// Ordered → Qty Verification: freezes qty/price, opens items up for bagging.
r.post('/orders/:id/confirm', async (req, res, next) => {
  try {
    const order = await SpSaleOrder.findById(req.params.id);
    if (!order) return res.status(404).json({ message: 'Order not found' });
    if (order.status !== 'Ordered') return res.status(400).json({ message: 'Order already confirmed' });

    for (const item of order.items) item.stage = 'qty-verification';
    order.status = 'Qty Verification';
    order.statusHistory.push({ status: 'Qty Verification', userId: req.user?._id, userName: req.user?.username });
    await order.save();
    res.json({ order });
  } catch (e) { next(e); }
});

// Batch "add to bag" — works from either Qty Verification or Pending For Inventory.
// For each item: bagQty gets fulfilled now (stock deducted); any leftover falls to
// (or stays in) Pending For Inventory. Items not mentioned at all also fall to Pending.
r.post('/orders/:id/process', async (req, res, next) => {
  try {
    const order = await SpSaleOrder.findById(req.params.id);
    if (!order) return res.status(404).json({ message: 'Order not found' });
    if (!['Qty Verification', 'Pending For Inventory'].includes(order.status)) {
      return res.status(400).json({ message: `Order is not awaiting processing (currently ${order.status})` });
    }

    const bagMap = new Map((req.body.items || []).map(i => [i.itemId, Number(i.bagQty) || 0]));

    // Validate stock availability for every bagged item up front — reject the whole
    // batch on error instead of partially deducting stock then failing mid-way.
    const toBag = [];
    for (const item of order.items) {
      if (!['qty-verification', 'pending-inventory'].includes(item.stage)) continue;
      const bagQty = Math.min(bagMap.get(String(item._id)) || 0, item.remainingQty);
      if (bagQty <= 0) continue;
      const stock = await SpStock.findOne({ sparePartNameId: item.sparePartNameId, qualityId: item.qualityId, gradeId: item.gradeId });
      const available = stock ? Math.max(0, stock.quantity - stock.reservedQty) : 0;
      if (available < bagQty) {
        return res.status(400).json({ message: `Only ${available} in stock for ${item.sparePartName} (${item.qualityName} ${item.gradeName}), cannot bag ${bagQty}` });
      }
      toBag.push({ item, bagQty });
    }

    const bagged = [];
    for (const { item, bagQty } of toBag) {
      await deductStock({
        sparePartNameId: item.sparePartNameId, qualityId: item.qualityId, gradeId: item.gradeId,
        quantity: bagQty,
      });
      item.fulfilledQty += bagQty;
      item.remainingQty -= bagQty;
      bagged.push({ sparePartName: item.sparePartName, bagQty });

      await log({
        entityType: 'SparePart', entityId: item.sparePartNameId,
        action: ACTIONS.SP_USED,
        userId: req.user?._id, userName: req.user?.username, userRole: req.user?.typeOfUser,
        detail: { sparePartName: item.sparePartName, qualityName: item.qualityName, gradeName: item.gradeName, quantity: bagQty, orderNumber: order.orderNumber },
        note: `Sold: ${bagQty}x ${item.sparePartName} (${item.qualityName} ${item.gradeName}) — order ${order.orderNumber}`,
      });
    }

    // Any item still open (bagged fully, partially, or not touched at all) settles
    // into 'fulfilled' or 'pending-inventory' depending on what's left.
    for (const item of order.items) {
      if (!['qty-verification', 'pending-inventory'].includes(item.stage)) continue;
      item.stage = item.remainingQty <= 0 ? 'fulfilled' : 'pending-inventory';
    }

    order.status = rollupStatus(order);
    order.statusHistory.push({ status: order.status, userId: req.user?._id, userName: req.user?.username, note: bagged.length ? `Bagged ${bagged.length} item(s)` : 'No items bagged this round' });
    await order.save();

    // Note: a credit order's debt is counted once, at billing time (POST /orders),
    // not here — fulfilment only moves stock/stage, it doesn't affect the ledger.

    res.json({ order, bagged });
  } catch (e) { next(e); }
});

// ── Returns — always made against a specific invoice (sale order) ─────────────
// Each returned line is capped to (fulfilledQty - returnedQty) on that invoice's
// item, and that item is updated in place so the invoice always reflects how
// much of it has actually been returned so far.
r.post('/returns', async (req, res, next) => {
  try {
    const { orderId, items, notes } = req.body;
    if (!orderId) return res.status(400).json({ message: 'orderId (invoice) is required' });
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ message: 'At least one item is required' });
    }

    const order = await SpSaleOrder.findById(orderId);
    if (!order) return res.status(404).json({ message: 'Invoice not found' });
    if (order.type !== 'sale') return res.status(400).json({ message: 'Can only return against a sale invoice' });

    const party = await Party.findById(order.partyId);
    if (!party) return res.status(404).json({ message: 'Party not found' });

    const orderItems = [];
    for (const i of items) {
      const item = order.items.id(i.itemId);
      if (!item) return res.status(400).json({ message: `Item not found on invoice ${order.orderNumber}` });

      const returnable = item.fulfilledQty - item.returnedQty;
      const qty = Math.min(Math.max(0, Number(i.qty) || 0), returnable);
      if (qty <= 0) continue;

      item.returnedQty += qty;

      await addReturnStock({
        sparePartNameId: item.sparePartNameId, sparePartName: item.sparePartName,
        qualityId: item.qualityId, qualityName: item.qualityName,
        gradeId: item.gradeId, gradeName: item.gradeName,
        quantity: qty,
      });

      orderItems.push({
        sparePartNameId: item.sparePartNameId, sparePartName: item.sparePartName,
        qualityId: item.qualityId, qualityName: item.qualityName,
        gradeId: item.gradeId, gradeName: item.gradeName,
        orderedQty: qty, remainingQty: 0, fulfilledQty: qty, returnedQty: 0,
        price: item.price, stage: 'fulfilled',
      });

      await log({
        entityType: 'SparePart', entityId: item.sparePartNameId,
        action: ACTIONS.SP_RETURNED,
        userId: req.user?._id, userName: req.user?.username, userRole: req.user?.typeOfUser,
        detail: { sparePartName: item.sparePartName, qualityName: item.qualityName, gradeName: item.gradeName, quantity: qty, fromOrder: order.orderNumber },
        note: `Returned: ${qty}x ${item.sparePartName} (${item.qualityName} ${item.gradeName}) from ${party.name} against ${order.orderNumber}`,
      });
    }

    if (orderItems.length === 0) {
      return res.status(400).json({ message: 'Nothing to return — check quantities against what was fulfilled' });
    }

    await order.save(); // persists the updated returnedQty on the invoice's items

    const totalAmount = orderItems.reduce((s, i) => s + i.orderedQty * i.price, 0);

    const returnOrder = await SpSaleOrder.create({
      orderNumber: await nextOrderNumber('RO'),
      type: 'return',
      originalOrderId: order._id, originalOrderNumber: order.orderNumber,
      partyId: party._id, partyName: party.name, partyPhone: party.phone,
      createdById: req.user?._id, createdByName: req.user?.username,
      items: orderItems,
      totalAmount,
      paymentType: 'cash',
      status: 'Fulfilled',
      statusHistory: [{ status: 'Fulfilled', userId: req.user?._id, userName: req.user?.username, note: notes || `Return against ${order.orderNumber}` }],
    });

    await adjustLedgerBalance(party._id, -totalAmount);
    await LedgerEntry.create({
      partyId: party._id, type: 'credit', amount: totalAmount,
      note: `Return — ${returnOrder.orderNumber} (against ${order.orderNumber})`,
      orderId: returnOrder._id, orderNumber: returnOrder.orderNumber,
      userId: req.user?._id, userName: req.user?.username,
    });

    res.status(201).json({ order: returnOrder, originalOrder: order });
  } catch (e) { next(e); }
});

module.exports = r;
