const { Schema, model, Types } = require('mongoose');

// One line item on a spare part sale/return order.
// remainingQty is what's still awaiting fulfilment; fulfilledQty is cumulative bagged qty.
const spSaleItemSchema = new Schema({
  sparePartNameId: { type: Types.ObjectId, ref: 'SparePartName', required: true },
  sparePartName: { type: String, required: true },
  qualityId: { type: Types.ObjectId, ref: 'SpQuality' },
  qualityName: { type: String, default: '' },
  gradeId: { type: Types.ObjectId, ref: 'SpGrade' },
  gradeName: { type: String, default: '' },
  orderedQty: { type: Number, required: true },
  remainingQty: { type: Number, required: true },
  fulfilledQty: { type: Number, default: 0 },
  returnedQty: { type: Number, default: 0 }, // cumulative qty of this line the customer has returned
  price: { type: Number, required: true },
  // 'ordered' → price/qty still editable; 'qty-verification' → awaiting bag action;
  // 'pending-inventory' → partially bagged or skipped, waiting for stock; 'fulfilled' → done
  stage: { type: String, enum: ['ordered', 'qty-verification', 'pending-inventory', 'fulfilled'], default: 'ordered' },
});

module.exports = model('SpSaleOrder', new Schema({
  orderNumber: { type: String, required: true, unique: true },
  type: { type: String, enum: ['sale', 'return'], default: 'sale' },

  // Set only on type: 'return' — which sale order/invoice this return was made against.
  originalOrderId: { type: Types.ObjectId, ref: 'SpSaleOrder' },
  originalOrderNumber: { type: String, default: '' },

  partyId: { type: Types.ObjectId, ref: 'Party', required: true },
  partyName: { type: String, default: '' },
  partyPhone: { type: String, default: '' },

  // Who billed/created this order or return — shown in the ledger's "By" column.
  createdById: { type: Types.ObjectId, ref: 'User' },
  createdByName: { type: String, default: '' },

  items: [spSaleItemSchema],
  discountAmount: { type: Number, default: 0 },
  paymentType: { type: String, enum: ['cash', 'online', 'credit'], default: 'cash' },
  totalAmount: { type: Number, default: 0 },

  // 'Draft' = saved as a PI, not yet a real order — sits outside the processing pipeline.
  // The rest is a rollup of item stages — which processing tab this order currently sits in.
  status: { type: String, enum: ['Draft', 'Ordered', 'Qty Verification', 'Pending For Inventory', 'Fulfilled'], default: 'Ordered' },

  statusHistory: [{
    status: String,
    date: { type: Date, default: Date.now },
    userId: { type: Types.ObjectId, ref: 'User' },
    userName: String,
    note: String,
  }],
}, { timestamps: true }));
