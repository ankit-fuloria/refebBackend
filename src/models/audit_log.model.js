const { Schema, model, Types } = require('mongoose');

module.exports = model('AuditLog', new Schema({
  entityType: { type: String, required: true },   // 'Device' | 'SparePart'
  entityId:   { type: Types.ObjectId, required: true },
  imei:       { type: String, default: '' },       // device quick lookup

  action:     { type: String, required: true },    // see ACTION_* constants below
  fromStatus: { type: String, default: '' },
  toStatus:   { type: String, default: '' },

  userId:     { type: Types.ObjectId, ref: 'User' },
  userName:   { type: String, default: '' },
  userRole:   { type: String, default: '' },

  detail: { type: Schema.Types.Mixed, default: {} }, // grade, parts, price, rack…
  note:   { type: String, default: '' },
}, { timestamps: true }));

// Action constants (exported so routes stay consistent)
const A = {
  // Device lifecycle
  GRN_ADDED:        'grn_added',
  QC_STARTED:       'qc_started',
  QC_COMPLETED:     'qc_completed',
  REQ_RAISED:       'requirement_raised',
  PARTS_HANDEDOVER: 'parts_handed_over',
  REPAIR_STARTED:   'repair_started',
  REPAIR_DONE:      'repair_done',
  REPAIR_PART_UNUSED: 'repair_part_unused',
  READY_TO_SELL:    'ready_to_sell',
  SOLD:             'sold',
  DEAD:             'declared_dead',
  RACK_CHANGED:     'rack_changed',
  // Spare part lifecycle
  SP_RECEIVED:      'sp_received',
  SP_USED:          'sp_used',
  SP_RETURNED:      'sp_returned',
};
module.exports.ACTIONS = A;
