const AuditLog = require('../models/audit_log.model');

/**
 * Log any entity action.
 * @param {object} opts
 */
async function log({ entityType, entityId, imei = '', action, fromStatus = '', toStatus = '', userId, userName = '', userRole = '', detail = {}, note = '' }) {
  try {
    await AuditLog.create({ entityType, entityId, imei, action, fromStatus, toStatus, userId, userName, userRole, detail, note });
  } catch (e) {
    console.error('[logger]', e.message);
  }
}

module.exports = { log };
