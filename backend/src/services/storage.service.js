const path = require('node:path');
const { randomUUID, createHash } = require('node:crypto');
const { mkdir, writeFile, readFile, unlink } = require('node:fs/promises');
const { encryptBuffer, decryptBuffer } = require('../utils/encryption');

const BACKEND_ROOT = path.resolve(__dirname, '../..');

function getStorageRoot() {
  const configured = process.env.PRIVATE_STORAGE_PATH || './private-storage';
  return path.isAbsolute(configured) ? configured : path.resolve(BACKEND_ROOT, configured);
}

function detectMimeType(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 5) return null;
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (buffer.subarray(0, 5).toString('ascii') === '%PDF-') return 'application/pdf';
  return null;
}

function resolveSafePath(storageKey) {
  const root = getStorageRoot();
  const target = path.resolve(root, storageKey);
  if (!target.startsWith(`${root}${path.sep}`)) {
    const err = new Error('Clé de stockage invalide.');
    err.code = 'INVALID_STORAGE_KEY';
    throw err;
  }
  return target;
}

async function storeEncryptedFile(folder, buffer, extension) {
  const root = getStorageRoot();
  const targetDir = path.join(root, folder);
  await mkdir(targetDir, { recursive: true });
  const storageKey = path.join(folder, `${randomUUID()}.${extension}.enc`);
  const fullPath = resolveSafePath(storageKey);
  await writeFile(fullPath, encryptBuffer(buffer), { flag: 'wx', mode: 0o600 });
  const sha256 = createHash('sha256').update(buffer).digest('hex');
  return { storageKey, fullPath, sha256, byteSize: buffer.length };
}

async function readEncryptedFile(storageKey, expectedSha256 = null) {
  const fullPath = resolveSafePath(storageKey);
  const encrypted = await readFile(fullPath);
  const plain = decryptBuffer(encrypted);
  if (expectedSha256 && createHash('sha256').update(plain).digest('hex') !== expectedSha256) {
    const err = new Error('Intégrité du fichier compromise.');
    err.code = 'INTEGRITY_CHECK_FAILED';
    throw err;
  }
  return plain;
}

async function deleteStoredFile(storageKey) {
  if (!storageKey) return;
  try {
    const fullPath = resolveSafePath(storageKey);
    await unlink(fullPath);
  } catch {
    // Ignore missing file on cleanup
  }
}

module.exports = {
  getStorageRoot,
  detectMimeType,
  resolveSafePath,
  storeEncryptedFile,
  readEncryptedFile,
  deleteStoredFile,
};
