require('dotenv').config({ path: require('node:path').resolve(__dirname, '../.env') });

const assert = require('node:assert/strict');
const bcrypt = require('bcrypt');
const { randomUUID, createHash } = require('node:crypto');
const readline = require('node:readline/promises');
const { stdin, stdout } = require('node:process');
const prisma = require('../src/config/prisma');
const { deliveryReady } = require('../src/services/otp-delivery');

const api = process.env.API_BASE || 'http://127.0.0.1:4000/api';
const cookies = new Map();
const testUsers = [];

async function request(path, options = {}) {
  const headers = new Headers(options.headers || {});
  if (options.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  if (cookies.size) headers.set('Cookie', [...cookies].map(([key, value]) => `${key}=${value}`).join('; '));
  const response = await fetch(`${api}${path}`, { ...options, headers });
  for (const cookie of response.headers.getSetCookie()) {
    const [pair] = cookie.split(';');
    const index = pair.indexOf('=');
    if (index > 0) cookies.set(pair.slice(0, index), pair.slice(index + 1));
  }
  const data = response.status === 204 ? null : await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(`${response.status}: ${data?.error?.message || 'API error'}`);
    error.status = response.status;
    error.code = data?.error?.code;
    throw error;
  }
  return data;
}

async function receiveToken(rl, email, csrfToken) {
  const account = await prisma.user.create({
    data: {
      email,
      firstName: 'Reset',
      lastName: 'EmailTest',
      passwordHash: await bcrypt.hash(`Initial-${randomUUID()}-A1!`, 12),
    },
  });
  testUsers.push(account.id);
  const sent = await request('/auth/forgot-password', {
    method: 'POST',
    headers: { 'X-CSRF-Token': csrfToken },
    body: JSON.stringify({ email }),
  });
  assert.equal(sent.developmentToken, undefined, 'Le test d’e-mail réel ne doit pas utiliser le jeton local. Lancez l’API avec DEV_USE_SMTP_FOR_PASSWORD_RESET=true.');

  const challenge = await prisma.otpChallenge.findFirst({
    where: { userId: account.id, channel: 'password_reset_link', consumedAt: null },
    orderBy: { createdAt: 'desc' },
  });
  assert.ok(challenge, `Le lien doit être associé au compte ${email}.`);
  const lifetimeMs = challenge.expiresAt.getTime() - challenge.createdAt.getTime();
  assert.ok(lifetimeMs >= 899000 && lifetimeMs <= 901000, `Validité attendue de 15 minutes pour ${email}; trouvée : ${lifetimeMs} ms.`);

  const pasted = (await rl.question(`Colle le lien reçu sur ${email} (ou son jeton après resetToken=) : `)).trim();
  let receivedToken = pasted;
  if (pasted.startsWith('http')) receivedToken = new URL(pasted).searchParams.get('resetToken') || '';
  assert.match(receivedToken, /^[a-f0-9]{64}$/i, 'Le lien ne contient pas un jeton valide.');
  const digest = createHash('sha256').update(receivedToken).digest('hex');
  assert.equal(digest, challenge.codeHash, `Le jeton reçu sur ${email} ne correspond pas au défi de ce compte.`);
  assert.equal(challenge.userId, account.id, `Le jeton doit être lié au compte ${email}.`);
  console.log(`Lien reçu sur la boîte indiquée; jeton lié au bon compte et valable 15 minutes.`);
  return { account, email, csrfToken, receivedToken, newPassword: `Reset-Test-${randomUUID()}-A1!` };
}

async function complete(mailbox, token, password) {
  return request('/auth/reset-password', {
    method: 'POST',
    headers: { 'X-CSRF-Token': mailbox.csrfToken },
    body: JSON.stringify({ token, password }),
  });
}

async function verifyReset(mailbox) {
  const completed = await complete(mailbox, mailbox.receivedToken, mailbox.newPassword);
  assert.equal(completed.reset, true, `Échec du changement pour ${mailbox.email}.`);
  const changedUser = await prisma.user.findUnique({ where: { id: mailbox.account.id } });
  assert.ok(await bcrypt.compare(mailbox.newPassword, changedUser.passwordHash), `Le nouveau mot de passe de ${mailbox.email} n’a pas été enregistré.`);
  await assert.rejects(complete(mailbox, mailbox.receivedToken, `Second-${randomUUID()}-A1!`), (error) => error.status === 400);

  const expiredToken = randomUUID().replaceAll('-', '') + randomUUID().replaceAll('-', '');
  const expiredDigest = createHash('sha256').update(expiredToken).digest('hex');
  await prisma.otpChallenge.create({
    data: {
      userId: mailbox.account.id,
      channel: 'password_reset_link',
      codeHash: expiredDigest,
      expiresAt: new Date(Date.now() - 1000),
      createdAt: new Date(Date.now() - 16 * 60 * 1000),
    },
  });
  await assert.rejects(complete(mailbox, expiredToken, `Expired-${randomUUID()}-A1!`), (error) => error.status === 400);
  console.log(`Réinitialisation, jeton à usage unique et expiration vérifiés pour ${mailbox.email}.`);
}

async function run() {
  if (!deliveryReady('email')) throw new Error('Gmail expéditeur non configuré. Aucun e-mail n’a été envoyé.');
  let health;
  try { health = await fetch(`${api}/health`); }
  catch { throw new Error(`API inaccessible à ${api}. Démarrez-la avec npm run dev.`); }
  if (!health.ok) throw new Error('API indisponible. Démarrez-la avec npm run dev.');

  const rl = readline.createInterface({ input: stdin, output: stdout });
  try {
    const firstEmail = (await rl.question('Première boîte de test que tu peux consulter : ')).trim().toLowerCase();
    const secondEmail = (await rl.question('Deuxième boîte de test que tu peux consulter : ')).trim().toLowerCase();
    assert.match(firstEmail, /^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Première adresse e-mail invalide.');
    assert.match(secondEmail, /^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Deuxième adresse e-mail invalide.');
    assert.notEqual(firstEmail, secondEmail, 'Utilise deux adresses différentes.');
    const existing = await prisma.user.findMany({ where: { email: { in: [firstEmail, secondEmail] } }, select: { email: true } });
    if (existing.length) throw new Error(`Une boîte de test correspond déjà à un compte. Aucun compte existant ne sera modifié; choisis deux adresses de test libres.`);
    const accepted = (await rl.question(`Deux vrais e-mails seront envoyés à ${firstEmail} et ${secondEmail}. Ces boîtes sont-elles à toi et accessibles ? (oui/non) `)).trim().toLowerCase();
    if (!['oui', 'o', 'yes', 'y'].includes(accepted)) throw new Error('Test annulé avant tout envoi.');

    const csrf = await request('/auth/csrf');
    const first = await receiveToken(rl, firstEmail, csrf.csrfToken);
    const second = await receiveToken(rl, secondEmail, csrf.csrfToken);
    await verifyReset(first);
    await verifyReset(second);
    console.log('Test réel terminé : deux destinataires distincts, lien lié au bon compte, changement du mot de passe, expiration et usage unique vérifiés.');
  } finally {
    rl.close();
    for (const userId of testUsers) {
      await prisma.auditLog.deleteMany({ where: { actorId: userId } });
      await prisma.otpChallenge.deleteMany({ where: { userId } });
      await prisma.user.delete({ where: { id: userId } }).catch(() => {});
    }
    await prisma.$disconnect();
  }
}

run().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
