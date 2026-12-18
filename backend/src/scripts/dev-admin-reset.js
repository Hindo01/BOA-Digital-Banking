const fs = require('node:fs');
const path = require('node:path');
const dotenv = require('dotenv');
const envPath = path.resolve(__dirname, '../../.env');
const fileConfig = dotenv.parse(fs.readFileSync(envPath));

if (fileConfig.NODE_ENV !== 'development' || process.env.NODE_ENV === 'production') {
  console.error('Refusé : la récupération administrateur exige NODE_ENV=development dans backend/.env et dans le processus.');
  process.exit(1);
}
dotenv.config({ path: envPath });

const { recoverExistingAccount } = require('../services/dev-admin-recovery');

const email = process.env.BOA_DEV_RECOVERY_EMAIL;
const password = process.env.BOA_DEV_RECOVERY_PASSWORD;
delete process.env.BOA_DEV_RECOVERY_EMAIL;
delete process.env.BOA_DEV_RECOVERY_PASSWORD;

recoverExistingAccount({ email, password })
  .then(async () => {
    console.log('Mot de passe réinitialisé pour le compte existant dans l’environnement de développement.');
    await require('../config/prisma').$disconnect();
  })
  .catch(async (error) => {
    console.error(error.message);
    await require('../config/prisma').$disconnect();
    process.exitCode = 1;
  });
