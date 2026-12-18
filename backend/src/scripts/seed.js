const path = require('node:path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const prisma = require('../config/prisma');
const { ensureDefaultCatalog } = require('../services/catalog.service');

async function main() {
  await ensureDefaultCatalog(true);
  const [offers, cards] = await Promise.all([
    prisma.accountType.count(),
    prisma.bankCard.count(),
  ]);
  console.log(`Catalogue initialisé : ${offers} offres et ${cards} cartes bancaires.`);
}

main()
  .catch((err) => {
    console.error('Erreur lors du seed :', err.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
