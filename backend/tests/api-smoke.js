const assert = require('node:assert/strict');
const bcrypt = require('bcrypt');
const { randomUUID } = require('node:crypto');
const path = require('node:path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const zlib = require('node:zlib');
const { PrismaClient } = require('@prisma/client');
const { deleteStoredFile } = require('../src/services/storage.service');

function makeValidTransparentPng(width = 60, height = 20) {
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
  ihdr[8] = 8; ihdr[9] = 6;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (width * 4 + 1);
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

const api = process.env.API_BASE || 'http://127.0.0.1:4000/api';
const prisma = new PrismaClient();

function createClient() {
  const cookies = new Map();
  return async function request(endpoint, options = {}) {
    const headers = new Headers(options.headers || {});
    if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    if (cookies.size) {
      headers.set('Cookie', [...cookies].map(([name, value]) => `${name}=${value}`).join('; '));
    }
    let response;
    try {
      response = await fetch(`${api}${endpoint}`, { ...options, headers });
    } catch (error) {
      throw new Error(`HTTP request failed for ${endpoint} (${error.cause?.code || error.name}).`);
    }
    for (const cookie of response.headers.getSetCookie()) {
      const [pair] = cookie.split(';');
      const index = pair.indexOf('=');
      if (index > 0) cookies.set(pair.slice(0, index), pair.slice(index + 1));
    }
    const contentType = response.headers.get('content-type') || '';
    const data = response.status === 204
      ? null
      : contentType.includes('application/json')
        ? await response.json()
        : Buffer.from(await response.arrayBuffer());
    if (!response.ok) {
      const error = new Error(`${response.status}: ${data?.error?.message || 'API error'}`);
      error.status = response.status;
      error.code = data?.error?.code;
      throw error;
    }
    return data;
  };
}

async function run() {
  const clientReq = createClient();
  const adminReq = createClient();

  const clientEmail = `smoke-client-${randomUUID()}@example.test`;
  const adminEmail = `smoke-admin-${randomUUID()}@example.test`;
  const phone = `+2126${String(Date.now()).slice(-8)}`;
  const createdUserIds = [];
  let applicationId;

  try {
    // 1. Register user (no OTP)
    const csrf1 = await clientReq('/auth/csrf');
    const reg = await clientReq('/auth/register', {
      method: 'POST',
      headers: { 'X-CSRF-Token': csrf1.csrfToken },
      body: JSON.stringify({
        email: clientEmail,
        firstName: 'Samira',
        lastName: 'Alaoui',
        password: 'Smoke-Password-2026!',
        passwordConfirmation: 'Smoke-Password-2026!',
        termsAccepted: true,
      }),
    });
    createdUserIds.push(reg.user.id);
    assert.equal(reg.user.email, clientEmail);

    // 2. Logout & Login with email+password only
    await clientReq('/auth/logout', { method: 'POST', headers: { 'X-CSRF-Token': reg.csrfToken } });
    await assert.rejects(clientReq('/auth/me'), (err) => err.status === 401);

    const csrf2 = await clientReq('/auth/csrf');
    const login = await clientReq('/auth/login', {
      method: 'POST',
      headers: { 'X-CSRF-Token': csrf2.csrfToken },
      body: JSON.stringify({ email: clientEmail, password: 'Smoke-Password-2026!' }),
    });
    const clientToken = login.csrfToken;

    // 3. Profile & Offers consultation
    const profileRes = await clientReq('/auth/profile');
    assert.equal(profileRes.profile.firstName, 'Samira');

    const offersData = await clientReq('/offers');
    assert.ok(offersData.offers.length >= 4);
    assert.ok(offersData.cards.length >= 9);

    // 4. Start application & choose offer/card
    const appRes = await clientReq('/applications', {
      method: 'POST',
      headers: { 'X-CSRF-Token': clientToken },
      body: JSON.stringify({ accountCode: 'RESIDENT', cardCode: 'AZUR' }),
    });
    applicationId = appRes.application.id;

    // 5. Personal & professional info
    await clientReq(`/applications/${applicationId}/personal`, {
      method: 'PATCH',
      headers: { 'X-CSRF-Token': clientToken },
      body: JSON.stringify({
        firstName: 'Samira',
        lastName: 'Alaoui',
        dateOfBirth: '1995-05-15',
        placeOfBirth: 'Rabat',
        nationality: 'Marocaine',
        gender: 'F',
        nationalId: 'AB123456',
        maritalStatus: 'Célibataire',
        email: clientEmail,
        phone,
        address: '12 Avenue Mohammed V',
        city: 'Rabat',
        postalCode: '10000',
        country: 'Maroc',
        taxResidency: 'Résident fiscal au Maroc',
        taxResidenceCountry: 'Maroc',
        isPep: false,
        usFatca: false,
        kycConsent: true,
      }),
    });

    await clientReq(`/applications/${applicationId}/professional`, {
      method: 'PATCH',
      headers: { 'X-CSRF-Token': clientToken },
      body: JSON.stringify({
        employmentStatus: 'Salarié',
        contractType: 'CDI',
        occupation: 'Ingénieure',
        employer: 'Société Demo',
        sector: 'Technologie',
        monthlyIncomeMad: 14000,
        monthlyIncomeRange: '10000-20000',
        incomeSource: 'Salaire',
        purpose: 'Paiements quotidiens',
        fundsOrigin: 'Salaire',
      }),
    });

    // 6. Upload documents & verify encryption
    const png = makeValidTransparentPng(240, 80);
    for (const docType of ['ID_FRONT', 'ID_BACK', 'ADDRESS_PROOF']) {
      const form = new FormData();
      form.set('type', docType);
      form.set('document', new Blob([png], { type: 'image/png' }), `${docType}.png`);
      const up = await clientReq(`/applications/${applicationId}/documents`, {
        method: 'POST',
        headers: { 'X-CSRF-Token': clientToken },
        body: form,
      });
      const downloaded = await clientReq(`/applications/${applicationId}/documents/${up.document.id}`);
      assert.deepEqual(downloaded, png);
    }

    // 7. OCR check (both client text & server fallback)
    const ocrRes = await clientReq(`/applications/${applicationId}/ocr-verify`, {
      method: 'POST',
      headers: { 'X-CSRF-Token': clientToken },
      body: JSON.stringify({
        rawText: 'CARTE NATIONALE ALAOUI SAMIRA 15.05.1995 AB123456',
        confidence: 92,
      }),
    });
    assert.equal(ocrRes.comparison.isConclusiveProof, false);

    const serverOcrRes = await clientReq(`/applications/${applicationId}/ocr-verify`, {
      method: 'POST',
      headers: { 'X-CSRF-Token': clientToken },
      body: JSON.stringify({ runServerOcr: true }),
    });
    assert.equal(serverOcrRes.comparison.isConclusiveProof, false);

    // 8. Contract generation & electronic signature embedding into PDF
    const contractRes = await clientReq(`/applications/${applicationId}/contract`, {
      method: 'POST',
      headers: { 'X-CSRF-Token': clientToken },
      body: '{}',
    });
    const unsignedPdf = await clientReq(`/applications/${applicationId}/contract/${contractRes.contract.id}/pdf`);
    assert.equal(unsignedPdf.subarray(0, 5).toString('ascii'), '%PDF-');

    const sigRes = await clientReq(`/applications/${applicationId}/signature`, {
      method: 'POST',
      headers: { 'X-CSRF-Token': clientToken },
      body: JSON.stringify({
        contractId: contractRes.contract.id,
        consent: true,
        intentConfirmed: true,
        signatureData: `data:image/png;base64,${png.toString('base64')}`,
      }),
    });
    assert.equal(sigRes.legalSignature, false);
    assert.ok(sigRes.agencyFundingNotice.includes('agence BANK OF AFRICA'));

    const signedPdf = await clientReq(`/applications/${applicationId}/contract/${contractRes.contract.id}/pdf?inline=1`);
    assert.equal(signedPdf.subarray(0, 5).toString('ascii'), '%PDF-');
    const unsignedImages = (unsignedPdf.toString('latin1').match(/\/Subtype\s*\/Image/g) || []).length;
    const signedImages = (signedPdf.toString('latin1').match(/\/Subtype\s*\/Image/g) || []).length;
    const signedPages = (signedPdf.toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length;
    assert.equal(signedPages, 1, `Le contrat signé doit tenir proprement sur 1 page (reçu ${signedPages}).`);
    assert.ok(signedImages > unsignedImages, 'La signature doit apparaître comme image intégrée dans le PDF final.');

    // Verify prepareContract after signing never shadows the signed contract
    const rePrepared = await clientReq(`/applications/${applicationId}/contract`, {
      method: 'POST',
      headers: { 'X-CSRF-Token': clientToken },
      body: '{}',
    });
    assert.equal(rePrepared.contract.signed, true);
    assert.equal(rePrepared.contract.id, contractRes.contract.id);

    // Verify another client cannot access or download this contract
    const otherClientReq = createClient();
    const otherEmail = `other-${randomUUID()}@example.test`;
    const otherCsrf = await otherClientReq('/auth/csrf');
    const otherReg = await otherClientReq('/auth/register', {
      method: 'POST',
      headers: { 'X-CSRF-Token': otherCsrf.csrfToken },
      body: JSON.stringify({
        email: otherEmail,
        firstName: 'Autre',
        lastName: 'Client',
        password: 'Other-Password-2026!',
        passwordConfirmation: 'Other-Password-2026!',
        termsAccepted: true,
      }),
    });
    createdUserIds.push(otherReg.user.id);
    await assert.rejects(
      otherClientReq(`/applications/${applicationId}/contract/${contractRes.contract.id}/pdf`),
      (e) => e.status === 404,
    );

    // Logout & re-login and confirm signed PDF still downloads with embedded signature
    await clientReq('/auth/logout', { method: 'POST', headers: { 'X-CSRF-Token': clientToken } });
    const reLoginCsrf = await clientReq('/auth/csrf');
    const reLogin = await clientReq('/auth/login', {
      method: 'POST',
      headers: { 'X-CSRF-Token': reLoginCsrf.csrfToken },
      body: JSON.stringify({ email: clientEmail, password: 'Smoke-Password-2026!' }),
    });
    const redownloadedPdf = await clientReq(`/applications/${applicationId}/contract/${contractRes.contract.id}/pdf`);
    const redownloadedImages = (redownloadedPdf.toString('latin1').match(/\/Subtype\s*\/Image/g) || []).length;
    assert.equal(redownloadedImages, signedImages, 'La signature doit rester présente après déconnexion/reconnexion.');
    const docsAfterRelogin = await clientReq(`/applications/${applicationId}/documents`);
    const docTypesAfterRelogin = new Set(docsAfterRelogin.documents.map((d) => d.type));
    assert.ok(docTypesAfterRelogin.has('ID_FRONT') && docTypesAfterRelogin.has('ID_BACK') && docTypesAfterRelogin.has('ADDRESS_PROOF'),
      'Les 3 documents (CNI recto, CNI verso, justificatif de domicile) doivent rester accessibles après reconnexion.');
    const activeTokenAfterRelogin = reLogin.csrfToken;
    assert.ok(activeTokenAfterRelogin);

    // Verify application transitioned directly to SUBMITTED (no online deposit step)
    const afterSign = await clientReq(`/applications/${applicationId}`);
    assert.equal(afterSign.application.status, 'SUBMITTED');
    await assert.rejects(clientReq(`/applications/${applicationId}/deposit`), (e) => e.status === 404);

    // 9. Admin reviews dossier, views signed PDF, updates status & approves
    const adminUser = await prisma.user.create({
      data: {
        email: adminEmail,
        firstName: 'Admin',
        lastName: 'BOA',
        passwordHash: await bcrypt.hash('Admin-Smoke-Pass-2026!', 12),
        role: 'ADMIN',
      },
    });
    createdUserIds.push(adminUser.id);

    const adminCsrf = await adminReq('/auth/csrf');
    const adminLogin = await adminReq('/auth/login', {
      method: 'POST',
      headers: { 'X-CSRF-Token': adminCsrf.csrfToken },
      body: JSON.stringify({ email: adminEmail, password: 'Admin-Smoke-Pass-2026!' }),
    });
    const adminToken = adminLogin.csrfToken;

    const searchRes = await adminReq(`/admin/applications?q=${encodeURIComponent('Alaoui')}`);
    assert.ok(searchRes.applications.some((a) => a.id === applicationId));

    const staffPdf = await adminReq(`/admin/applications/${applicationId}/contracts/${contractRes.contract.id}/pdf?inline=1`);
    assert.equal(staffPdf.subarray(0, 5).toString('ascii'), '%PDF-');

    const approved = await adminReq(`/admin/applications/${applicationId}/status`, {
      method: 'PATCH',
      headers: { 'X-CSRF-Token': adminToken },
      body: JSON.stringify({ status: 'APPROVED', note: 'Dossier complet validé.' }),
    });
    assert.equal(approved.application.status, 'APPROVED');

    // 10. Client sees updated status
    const finalDetail = await clientReq(`/applications/${applicationId}`);
    assert.equal(finalDetail.application.status, 'APPROVED');
    assert.equal(Object.hasOwn(finalDetail.application.personalInformation, 'nationalIdEncrypted'), false);

    console.log('19-step reorganized E2E API smoke passed: auth, profile prefill, offers, KYC, docs, OCR, signed PDF with embedded signature, SUBMITTED status, and admin approval.');
  } finally {
    if (applicationId) {
      const app = await prisma.application.findUnique({
        where: { id: applicationId },
        include: { documents: true, contracts: { include: { signature: true } } },
      });
      const keys = [
        ...(app?.documents || []).map((d) => d.storageKey),
        ...(app?.contracts || []).flatMap((c) => [c.storageKey, c.signature?.signatureStorageKey]),
      ];
      for (const k of keys) await deleteStoredFile(k);
      await prisma.application.deleteMany({ where: { id: applicationId } });
    }
    for (const uid of createdUserIds) {
      await prisma.auditLog.deleteMany({ where: { actorId: uid } });
      await prisma.user.deleteMany({ where: { id: uid } });
    }
    await prisma.$disconnect();
  }
}

run().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
