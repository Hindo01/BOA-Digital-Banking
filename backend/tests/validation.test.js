const test = require('node:test');
const assert = require('node:assert/strict');
const { schemas } = require('../src/routes/auth');
const { personalInfoSchema, professionalInfoSchema } = require('../src/validators/application.validators');
const { compareOcrWithApplicant, runServerTesseract } = require('../src/services/ocr.service');
const { generateContractPdfBuffer } = require('../src/services/pdf.service');

test('inscription accepte les données minimales valides sans téléphone obligatoire', () => {
  const result = schemas.registerSchema.safeParse({
    email: 'client@example.test',
    firstName: 'Samira',
    lastName: 'Test',
    password: 'a-long-demo-password',
    passwordConfirmation: 'a-long-demo-password',
    termsAccepted: true,
  });
  assert.equal(result.success, true);
});

test('inscription refuse un mot de passe trop court ou un e-mail invalide', () => {
  const result = schemas.registerSchema.safeParse({
    email: 'not-an-email',
    firstName: 'A',
    lastName: 'B',
    password: 'short',
    passwordConfirmation: 'different',
    termsAccepted: false,
  });
  assert.equal(result.success, false);
});

test('inscription exige la confirmation du mot de passe et l’acceptation des conditions', () => {
  const base = { email: 'client@example.test', firstName: 'Samira', lastName: 'Test', password: 'a-long-demo-password' };
  assert.equal(schemas.registerSchema.safeParse({ ...base, passwordConfirmation: 'another-long-password', termsAccepted: true }).success, false);
  assert.equal(schemas.registerSchema.safeParse({ ...base, passwordConfirmation: base.password, termsAccepted: false }).success, false);
});

test('connexion exige un e-mail valide et un mot de passe', () => {
  assert.equal(schemas.loginSchema.safeParse({ email: 'client@example.test', password: 'secret' }).success, true);
  assert.equal(schemas.loginSchema.safeParse({ email: 'bad', password: '' }).success, false);
});

test('validation KYC personnelle refuse un demandeur mineur', () => {
  const today = new Date();
  const minorDob = `${today.getUTCFullYear() - 15}-01-15`;
  const res = personalInfoSchema.safeParse({
    firstName: 'Ali',
    lastName: 'Test',
    dateOfBirth: minorDob,
    placeOfBirth: 'Rabat',
    nationality: 'Marocaine',
    nationalId: 'AB123456',
    maritalStatus: 'Célibataire',
    email: 'ali@example.test',
    phone: '+212600000000',
    address: '10 Avenue Mohammed V',
    city: 'Rabat',
    country: 'Maroc',
  });
  assert.equal(res.success, false);
});

test('validation professionnelle accepte type de contrat et champs réglementaires', () => {
  const res = professionalInfoSchema.safeParse({
    employmentStatus: 'Salarié',
    contractType: 'CDI',
    occupation: 'Ingénieur',
    employer: 'Tech Corp',
    sector: 'Technologie',
    monthlyIncomeMad: 12000,
    monthlyIncomeRange: '10000-20000',
    incomeSource: 'Salaire',
    purpose: 'Paiements quotidiens',
    fundsOrigin: 'Salaire',
  });
  assert.equal(res.success, true);
});

test('comparaison OCR détecte les incohérences et ne prétend jamais être une preuve autonome', () => {
  const res = compareOcrWithApplicant({
    rawText: 'ROYAUME DU MAROC CARTE NATIONALE ALAOUI SAMIRA 15.05.1995 AB998877',
    confidence: 88,
    user: { firstName: 'Samira', lastName: 'Alaoui' },
    personalInformation: { dateOfBirth: new Date('1995-05-15T00:00:00Z') },
  });
  assert.equal(res.isConclusiveProof, false);
  assert.equal(res.mismatches.length, 0);

  const mismatch = compareOcrWithApplicant({
    rawText: 'ROYAUME DU MAROC CARTE NATIONALE AUTRENOM AUTREPRENOM 01.01.1980',
    confidence: 85,
    user: { firstName: 'Samira', lastName: 'Alaoui' },
    personalInformation: { dateOfBirth: new Date('1995-05-15T00:00:00Z') },
  });
  assert.equal(mismatch.needsHumanReview, true);
  assert.ok(mismatch.mismatches.length >= 2);
});

const zlib = require('node:zlib');

function makeValidTransparentPng(width = 40, height = 16) {
  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    crcTable[n] = c >>> 0;
  }
  function crc32(buf) {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i += 1) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }
  function chunk(type, data) {
    const t = Buffer.from(type, 'ascii');
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
    return Buffer.concat([len, t, data, crc]);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (width * 4 + 1);
    raw[rowStart] = 0;
    for (let x = 0; x < width; x += 1) {
      const px = rowStart + 1 + x * 4;
      if (y === Math.floor(height / 2)) {
        raw[px] = 7; raw[px + 1] = 60; raw[px + 2] = 112; raw[px + 3] = 255;
      }
    }
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

test('génération PDF contrat produit un document PDF valide et intègre la signature PNG', async () => {
  const sampleApp = {
    reference: 'BOA-2026-TEST01',
    user: { firstName: 'Samira', lastName: 'Alaoui', email: 'samira@example.test' },
    accountType: { name: 'Marocains Résidents', code: 'RESIDENT', openingFeeMad: 0, monthlyFeeMad: 25 },
    bankCard: { name: 'Carte Azur', priceMad: 50 },
    personalInformation: { city: 'Rabat', country: 'Maroc', nationality: 'Marocaine' },
    professionalInformation: { employmentStatus: 'Salarié', contractType: 'CDI', occupation: 'Ingénieur', fundsOrigin: 'Salaire', purpose: 'Paiements quotidiens' },
  };
  const unsignedPdf = await generateContractPdfBuffer({
    application: sampleApp,
    contentHash: 'a'.repeat(64),
  });
  assert.equal(unsignedPdf.subarray(0, 5).toString('ascii'), '%PDF-');

  const samplePng = makeValidTransparentPng(60, 20);
  const signedPdf = await generateContractPdfBuffer({
    application: sampleApp,
    contentHash: 'a'.repeat(64),
    signature: {
      signerName: 'Samira Alaoui',
      signerEmail: 'samira@example.test',
      consentedAt: new Date(),
      signedAt: new Date(),
      method: 'CANVAS_SIMPLE',
      provider: 'LOCAL_CANVAS',
      legalStatus: 'SIMPLE_NON_QUALIFIED',
      auditHash: 'b'.repeat(64),
    },
    signaturePngBuffer: samplePng,
  });
  assert.equal(signedPdf.subarray(0, 5).toString('ascii'), '%PDF-');
  const unsignedImages = (unsignedPdf.toString('latin1').match(/\/Subtype\s*\/Image/g) || []).length;
  const signedImages = (signedPdf.toString('latin1').match(/\/Subtype\s*\/Image/g) || []).length;
  assert.ok(signedImages > unsignedImages, `La signature PNG doit être intégrée dans le PDF (${signedImages} > ${unsignedImages}).`);
});

test('runServerTesseract rejette proprement une image invalide sans crasher le serveur', async () => {
  await assert.rejects(() => runServerTesseract(Buffer.from('not-a-valid-image-buffer')));
});
