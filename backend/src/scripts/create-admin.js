require('dotenv').config();
const bcrypt = require('bcrypt');
const { z } = require('zod');
const prisma = require('../config/prisma');

const input = z.object({
  email: z.email().max(254).transform((value) => value.toLowerCase()),
  phone: z.string().min(8).max(24),
  firstName: z.string().min(1).max(80),
  lastName: z.string().min(1).max(80),
  password: z.string().min(16).max(128),
}).safeParse({
  email: process.env.ADMIN_EMAIL,
  phone: process.env.ADMIN_PHONE,
  firstName: process.env.ADMIN_FIRST_NAME,
  lastName: process.env.ADMIN_LAST_NAME,
  password: process.env.ADMIN_PASSWORD,
});

async function main() {
  if (!input.success) throw new Error('Définissez ADMIN_EMAIL, ADMIN_PHONE, ADMIN_FIRST_NAME, ADMIN_LAST_NAME et un ADMIN_PASSWORD de 16 caractères minimum.');
  const { email, phone, firstName, lastName, password } = input.data;
  const passwordHash = await bcrypt.hash(password, 12);
  const now = new Date();
  await prisma.user.upsert({
    where: { email },
    update: { phone, firstName, lastName, passwordHash, role: 'ADMIN', emailVerifiedAt: now, phoneVerifiedAt: now },
    create: { email, phone, firstName, lastName, passwordHash, role: 'ADMIN', emailVerifiedAt: now, phoneVerifiedAt: now },
  });
  console.log('Compte administrateur de démonstration créé ou mis à jour.');
}

main().catch((error) => { console.error(error.message); process.exitCode = 1; }).finally(() => prisma.$disconnect());
