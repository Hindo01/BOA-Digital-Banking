const { createCipheriv, createDecipheriv, randomBytes } = require('node:crypto');

function getKey() {
  const value = process.env.PII_ENCRYPTION_KEY || '';
  if (!/^[a-f0-9]{64}$/i.test(value)) throw new Error('PII_ENCRYPTION_KEY doit être une clé hexadécimale de 32 octets.');
  return Buffer.from(value, 'hex');
}

function encryptField(value) {
  if (!value) return null;
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', getKey(), iv);
  const encrypted = Buffer.concat([cipher.update(String(value), 'utf8'), cipher.final()]);
  return `v1.${iv.toString('hex')}.${cipher.getAuthTag().toString('hex')}.${encrypted.toString('hex')}`;
}

function decryptField(payload) {
  if (!payload) return null;
  const [version, ivHex, tagHex, dataHex] = payload.split('.');
  if (version !== 'v1' || !ivHex || !tagHex || !dataHex) throw new Error('Format de donnée chiffrée inconnu.');
  const decipher = createDecipheriv('aes-256-gcm', getKey(), Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  return Buffer.concat([decipher.update(Buffer.from(dataHex, 'hex')), decipher.final()]).toString('utf8');
}

function encryptBuffer(value) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', getKey(), iv);
  const encrypted = Buffer.concat([cipher.update(value), cipher.final()]);
  return Buffer.concat([Buffer.from('BOA1'), iv, cipher.getAuthTag(), encrypted]);
}

function decryptBuffer(payload) {
  if (payload.length < 32 || payload.subarray(0, 4).toString() !== 'BOA1') throw new Error('Format de fichier chiffré inconnu.');
  const iv = payload.subarray(4, 16);
  const tag = payload.subarray(16, 32);
  const ciphertext = payload.subarray(32);
  const decipher = createDecipheriv('aes-256-gcm', getKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

module.exports = { encryptField, decryptField, encryptBuffer, decryptBuffer };
