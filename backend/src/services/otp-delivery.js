const nodemailer = require('nodemailer');
const twilio = require('twilio');
const { getSmtpConfig } = require('./smtp-config');

let mailTransport;
let smsClient;

function getMailTransport() {
  if (mailTransport) return mailTransport;
  const config = getSmtpConfig();
  mailTransport = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    requireTLS: config.requireTLS,
    auth: config.auth,
  });
  return mailTransport;
}

function deliveryReady(channel) {
  if (channel === 'email') {
    try { getSmtpConfig(); return true; } catch { return false; }
  }
  if (channel === 'phone') return Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_FROM_NUMBER);
  return false;
}

function publicDeliveryError(error, channel = 'email') {
  if (error.code === 'OTP_PROVIDER_MISSING') return { code: error.code, message: error.message };
  if (channel === 'email' && error.code === 'EAUTH') return {
    code: 'EMAIL_AUTH_FAILED',
    message: 'Gmail a refusé l’authentification. Vérifiez l’adresse expéditrice et son mot de passe d’application Google.',
  };
  if (channel === 'email' && ['ECONNECTION', 'ETIMEDOUT', 'ESOCKET'].includes(error.code)) return {
    code: 'EMAIL_CONNECTION_FAILED',
    message: 'Connexion à Gmail SMTP impossible. Vérifiez la connexion Internet et la configuration du port SMTP.',
  };
  if (channel === 'email' && ['EDNS', 'ENOTFOUND', 'EAI_AGAIN'].includes(error.code)) return {
    code: 'EMAIL_CONNECTION_FAILED',
    message: 'Le serveur Gmail est introuvable via DNS. Vérifiez la connexion Internet, le DNS et l’accès à smtp.gmail.com.',
  };
  if (channel === 'email' && ['ETLS', 'ESMTPS'].includes(error.code)) return {
    code: 'EMAIL_TLS_FAILED',
    message: 'La connexion sécurisée à Gmail a échoué. Vérifiez le port 465/SSL ou 587/STARTTLS dans backend/.env.',
  };
  if (channel === 'email' && ['SMTP_CONFIG_MISSING', 'SMTP_CONFIG_INVALID'].includes(error.code)) return { code: error.code, message: error.message };
  if (channel === 'email' && error.code === 'EENVELOPE') return {
    code: 'EMAIL_ADDRESS_REJECTED',
    message: 'Le serveur Gmail a refusé l’adresse destinataire. Vérifiez l’adresse e-mail et réessayez.',
  };
  return {
    code: 'OTP_DELIVERY_FAILED',
    message: 'Le code n’a pas pu être envoyé. Vérifiez la configuration e-mail et réessayez.',
  };
}

async function sendOtp({ channel, destination, code, purpose = 'verification' }) {
  if (!deliveryReady(channel)) {
    const error = new Error(channel === 'email'
      ? 'Le Gmail expéditeur du projet n’est pas configuré. À la racine du projet, lancez npm run configure:gmail, puis redémarrez l’API. Les utilisateurs peuvent recevoir le code sur toute adresse e-mail valide.'
      : 'Le service SMS n’est pas configuré. Renseignez les identifiants Twilio dans backend/.env puis redémarrez l’API.');
    error.code = 'OTP_PROVIDER_MISSING';
    throw error;
  }

  const label = purpose === 'password_reset' ? 'réinitialisation du mot de passe' : 'vérification du compte';
  if (channel === 'email') {
    const config = getSmtpConfig();
    await getMailTransport().sendMail({
      from: config.from,
      to: destination,
      subject: 'Votre code de sécurité',
      text: `Votre code pour la ${label} est ${code}. Il expire dans 5 minutes. Ne le partagez avec personne.`,
    });
    return;
  }

  if (!/^\+[1-9]\d{7,14}$/.test(destination)) {
    const error = new Error('Le numéro doit inclure le code pays, par exemple +212…');
    error.code = 'OTP_PHONE_FORMAT';
    throw error;
  }
  if (!smsClient) smsClient = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);
  await smsClient.messages.create({
    body: `BANK OF AFRICA · Projet de stage : code de ${label} ${code}. Expire dans 5 min. Ne le partagez pas.`,
    from: process.env.TWILIO_FROM_NUMBER,
    to: destination,
  });
}

async function sendPasswordResetLink({ destination, token }) {
  const config = getSmtpConfig();
  const frontendOrigin = process.env.FRONTEND_ORIGIN || 'http://localhost:5500';
  const resetUrl = new URL('/frontend/pages/login.html', frontendOrigin);
  resetUrl.searchParams.set('resetToken', token);
  await getMailTransport().sendMail({
    from: config.from,
    to: destination,
    subject: 'Réinitialisation de votre mot de passe',
    text: `Une demande de réinitialisation a été faite pour votre compte. Ouvrez ce lien pour choisir un nouveau mot de passe (valable 15 minutes, une seule utilisation) : ${resetUrl.href}\n\nSi vous n’êtes pas à l’origine de cette demande, ignorez cet e-mail.`,
  });
}

module.exports = { deliveryReady, publicDeliveryError, sendOtp, sendPasswordResetLink };
