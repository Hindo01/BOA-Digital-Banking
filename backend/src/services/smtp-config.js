function getSmtpConfig() {
  const host = (process.env.SMTP_HOST || 'smtp.gmail.com').trim();
  const portValue = (process.env.SMTP_PORT || '465').trim();
  const port = Number(portValue);
  const secureValue = (process.env.SMTP_SECURE || (port === 465 ? 'true' : 'false')).trim().toLowerCase();
  const user = (process.env.SMTP_USER || '').trim();
  const pass = (process.env.SMTP_APP_PASSWORD || '').replace(/\s+/g, '');
  const from = (process.env.SMTP_FROM || user).trim();

  if (!host || !user || !pass || !from) {
    const error = new Error('Configuration SMTP incomplète : renseignez SMTP_HOST, SMTP_USER, SMTP_APP_PASSWORD et SMTP_FROM dans backend/.env.');
    error.code = 'SMTP_CONFIG_MISSING';
    throw error;
  }
  if (![465, 587].includes(port)) {
    const error = new Error('SMTP_PORT doit être 465 (SSL) ou 587 (STARTTLS) pour Gmail.');
    error.code = 'SMTP_CONFIG_INVALID';
    throw error;
  }
  if (!['true', 'false'].includes(secureValue) || (port === 465) !== (secureValue === 'true')) {
    const error = new Error('Configuration TLS incompatible : utilisez SMTP_PORT=465 avec SMTP_SECURE=true, ou SMTP_PORT=587 avec SMTP_SECURE=false.');
    error.code = 'SMTP_CONFIG_INVALID';
    throw error;
  }

  return {
    host,
    port,
    secure: port === 465,
    requireTLS: port === 587,
    auth: { user, pass },
    from,
  };
}

module.exports = { getSmtpConfig };
