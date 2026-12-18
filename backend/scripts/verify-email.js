const path = require('node:path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const nodemailer = require('nodemailer');
const { getSmtpConfig } = require('../src/services/smtp-config');

let transport;
try {
  const config = getSmtpConfig();
  transport = nodemailer.createTransport({
  host: config.host,
  port: config.port,
  secure: config.secure,
  requireTLS: config.requireTLS,
  auth: config.auth,
  connectionTimeout: 10000,
  greetingTimeout: 10000,
  socketTimeout: 15000,
});
} catch (error) {
  console.error(error.message);
  process.exit(1);
}

transport.verify().then(() => {
  console.log('Connexion et authentification Gmail SMTP réussies.');
}).catch((error) => {
  const code = error.code || 'UNKNOWN';
  const responseCode = Number(error.responseCode || 0);
  if (code === 'EAUTH' || responseCode === 535) console.error('Authentification Gmail refusée. Vérifiez que la validation en deux étapes est activée et que SMTP_APP_PASSWORD contient un mot de passe d’application Google valide (16 caractères), sans utiliser le mot de passe normal du compte.');
  else if (['ECONNECTION', 'ETIMEDOUT', 'ESOCKET', 'EDNS', 'ENOTFOUND', 'EAI_AGAIN'].includes(code)) console.error(`Connexion à Gmail SMTP impossible (${code}). Vérifiez Internet, DNS/firewall et que le port ${process.env.SMTP_PORT || '465'} est autorisé.`);
  else if (['ETLS', 'ESMTPS'].includes(code)) console.error('Négociation TLS avec Gmail impossible. Utilisez le port 465 avec SMTP_SECURE=true ou le port 587 avec SMTP_SECURE=false (STARTTLS).');
  else console.error(`Vérification Gmail SMTP échouée (${code}${responseCode ? `, réponse ${responseCode}` : ''}). Consultez la configuration Gmail sans afficher le mot de passe.`);
  process.exitCode = 1;
}).finally(() => transport.close());
