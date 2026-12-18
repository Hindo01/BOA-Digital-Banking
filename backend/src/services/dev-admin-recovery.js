const bcrypt = require('bcrypt');
const { z } = require('zod');
const prisma = require('../config/prisma');

function assertDevelopmentOnly() {
  if (process.env.NODE_ENV !== 'development') {
    const error = new Error('La récupération administrateur locale est désactivée hors de NODE_ENV=development.');
    error.code = 'DEV_RECOVERY_DISABLED';
    throw error;
  }
}

async function recoverExistingAccount({ email, password }) {
  assertDevelopmentOnly();
  const parsed = z.object({ email: z.email().max(254).transform((value) => value.toLowerCase()), password: z.string().min(12).max(128) }).safeParse({ email, password });
  if (!parsed.success) throw new Error('Adresse e-mail ou nouveau mot de passe invalide (12 à 128 caractères requis).');

  const user = await prisma.user.findUnique({ where: { email: parsed.data.email }, select: { id: true } });
  if (!user) throw new Error('Aucun compte ne correspond à cette adresse. Aucun compte n’a été créé.');

  const passwordHash = await bcrypt.hash(parsed.data.password, 12);
  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: user.id }, data: { passwordHash } });
    await tx.otpChallenge.updateMany({
      where: { userId: user.id, channel: 'password_reset', consumedAt: null },
      data: { consumedAt: new Date() },
    });
    await tx.$executeRaw`DELETE FROM http_sessions WHERE sess->'user'->>'id' = ${user.id}`;
    await tx.auditLog.create({ data: { action: 'DEV_ADMIN_PASSWORD_RECOVERY', details: { targetUserId: user.id, method: 'local_development_cli' } } });
  });
}

module.exports = { assertDevelopmentOnly, recoverExistingAccount };
