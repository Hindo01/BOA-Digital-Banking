const prisma = require('../config/prisma');

function getClientIp(req) {
  if (!req) return null;
  const forwarded = req.get?.('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim().slice(0, 64);
  return (req.ip || req.socket?.remoteAddress || '').slice(0, 64) || null;
}

async function logAudit({ tx = prisma, actorId = null, applicationId = null, action, details = null, req = null }) {
  return tx.auditLog.create({
    data: {
      actorId,
      applicationId,
      action,
      details: details || undefined,
      ipAddress: getClientIp(req),
    },
  });
}

module.exports = { logAudit, getClientIp };
