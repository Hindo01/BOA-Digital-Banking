const { Router } = require('express');
const { randomUUID } = require('node:crypto');
const path = require('node:path');
const multer = require('multer');
const { z } = require('zod');
const prisma = require('../config/prisma');
const { requireAuth } = require('../middleware/auth');
const { verifyCsrf } = require('../middleware/csrf');
const { encryptField } = require('../utils/encryption');
const { ensureDefaultCatalog } = require('../services/catalog.service');
const { logAudit } = require('../services/audit.service');
const { createNotification } = require('../services/notification.service');
const { detectMimeType, storeEncryptedFile, readEncryptedFile, deleteStoredFile } = require('../services/storage.service');
const { runServerTesseract, compareOcrWithApplicant } = require('../services/ocr.service');
const { getSignatureProvider } = require('../services/signature-provider');
const {
  createApplicationSchema,
  personalInfoSchema,
  professionalInfoSchema,
  documentTypeSchema,
  ocrVerifySchema,
  signatureSchema,
} = require('../validators/application.validators');

const router = Router();
const documentUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1 } });

const EDITABLE_STATUSES = ['DRAFT', 'IN_PROGRESS', 'DOCUMENTS_TO_CORRECT', 'PENDING_SIGNATURE'];

function serializeApplicationDetail(app) {
  if (!app) return null;
  const { personalInformation, ...rest } = app;
  let safePersonal = null;
  if (personalInformation) {
    const { nationalIdEncrypted, ...safeFields } = personalInformation;
    safePersonal = { ...safeFields, hasNationalId: Boolean(nationalIdEncrypted) };
  }
  return {
    ...rest,
    accountType: app.accountType
      ? {
          ...app.accountType,
          openingFeeMad: Number(app.accountType.openingFeeMad ?? 0),
          monthlyFeeMad: Number(app.accountType.monthlyFeeMad ?? 0),
          minInitialDepositMad: Number(app.accountType.minInitialDepositMad ?? 500),
        }
      : null,
    bankCard: app.bankCard ? { ...app.bankCard, priceMad: Number(app.bankCard.priceMad) } : null,
    personalInformation: safePersonal,
    professionalInformation: app.professionalInformation
      ? {
          ...app.professionalInformation,
          monthlyIncomeMad: app.professionalInformation.monthlyIncomeMad != null
            ? Number(app.professionalInformation.monthlyIncomeMad)
            : null,
        }
      : null,
    initialDeposit: app.initialDeposit
      ? {
          ...app.initialDeposit,
          requiredAmountMad: Number(app.initialDeposit.requiredAmountMad),
          declaredAmountMad: app.initialDeposit.declaredAmountMad != null ? Number(app.initialDeposit.declaredAmountMad) : null,
          confirmedAmountMad: app.initialDeposit.confirmedAmountMad != null ? Number(app.initialDeposit.confirmedAmountMad) : null,
        }
      : null,
  };
}

router.use('/applications', requireAuth);

router.get('/notifications', requireAuth, async (req, res, next) => {
  try {
    const notifications = await prisma.notification.findMany({
      where: { userId: req.session.user.id },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    res.json({ notifications });
  } catch (err) {
    next(err);
  }
});

router.patch('/notifications/:id/read', requireAuth, verifyCsrf, async (req, res, next) => {
  try {
    const updated = await prisma.notification.updateMany({
      where: { id: req.params.id, userId: req.session.user.id, readAt: null },
      data: { readAt: new Date() },
    });
    res.json({ updated: updated.count });
  } catch (err) {
    next(err);
  }
});

router.post('/notifications/read-all', requireAuth, verifyCsrf, async (req, res, next) => {
  try {
    const updated = await prisma.notification.updateMany({
      where: { userId: req.session.user.id, readAt: null },
      data: { readAt: new Date() },
    });
    res.json({ updated: updated.count });
  } catch (err) {
    next(err);
  }
});

router.get('/appointments/availability', requireAuth, async (_req, res, next) => {
  try {
    const start = new Date();
    const end = new Date(start.getTime() + 16 * 24 * 60 * 60 * 1000);
    const booked = await prisma.appointment.findMany({
      where: { startsAt: { gte: start, lte: end }, status: { not: 'CANCELLED' } },
      select: { startsAt: true },
    });
    const bookedTimes = new Set(booked.map((slot) => slot.startsAt.toISOString()));
    const slots = [];
    for (let offset = 1; offset <= 16 && slots.length < 15; offset += 1) {
      const day = new Date();
      day.setUTCHours(0, 0, 0, 0);
      day.setUTCDate(day.getUTCDate() + offset);
      if ([0, 6].includes(day.getUTCDay())) continue;
      for (const hour of [10, 12, 14]) {
        day.setUTCHours(hour, 0, 0, 0);
        const startsAt = day.toISOString();
        if (!bookedTimes.has(startsAt)) {
          slots.push({
            startsAt,
            label: new Intl.DateTimeFormat('fr-FR', { dateStyle: 'full', timeStyle: 'short', timeZone: 'UTC' }).format(day),
          });
        }
      }
    }
    res.json({ timezone: 'UTC', demo: true, slots });
  } catch (err) {
    next(err);
  }
});

router.post('/applications/:id/appointments', verifyCsrf, async (req, res, next) => {
  const parsed = z.object({ startsAt: z.iso.datetime() }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'Choisissez un créneau proposé.' } });
  try {
    const application = await prisma.application.findFirst({
      where: { id: req.params.id, userId: req.session.user.id },
      include: { personalInformation: true, professionalInformation: true },
    });
    if (!application) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Dossier introuvable.' } });
    if (!application.personalInformation || !application.professionalInformation) {
      return res.status(409).json({ error: { code: 'APPLICATION_INCOMPLETE', message: 'Complétez les formulaires avant de réserver un entretien.' } });
    }
    const startsAt = new Date(parsed.data.startsAt);
    if (startsAt <= new Date() || startsAt.getUTCMinutes() !== 0 || ![10, 12, 14].includes(startsAt.getUTCHours()) || [0, 6].includes(startsAt.getUTCDay())) {
      return res.status(400).json({ error: { code: 'INVALID_SLOT', message: 'Ce créneau n’est pas proposé.' } });
    }
    const appointment = await prisma.$transaction(async (tx) => {
      const created = await tx.appointment.create({
        data: { applicationId: application.id, startsAt, status: 'REQUESTED', meetingProvider: 'NOT_CONNECTED' },
      });
      await logAudit({
        tx,
        actorId: req.session.user.id,
        applicationId: application.id,
        action: 'DEMO_APPOINTMENT_REQUESTED',
        details: { startsAt: startsAt.toISOString() },
        req,
      });
      return created;
    });
    res.status(201).json({ demo: true, appointment, videoCallConnected: false });
  } catch (err) {
    if (err.code === 'P2002') return res.status(409).json({ error: { code: 'SLOT_TAKEN', message: 'Ce créneau vient d’être réservé. Choisissez-en un autre.' } });
    next(err);
  }
});

router.get('/applications', async (req, res, next) => {
  try {
    const applications = await prisma.application.findMany({
      where: { userId: req.session.user.id },
      include: {
        accountType: true,
        bankCard: true,
        personalInformation: { select: { city: true, nationality: true, dateOfBirth: true, phone: true, email: true } },
        professionalInformation: { select: { employmentStatus: true, occupation: true, monthlyIncomeRange: true } },
        documents: { select: { id: true, type: true, originalName: true, mimeType: true, byteSize: true, createdAt: true } },
        kycVerifications: { orderBy: { createdAt: 'desc' }, take: 1 },
        appointments: { select: { id: true, startsAt: true, status: true } },
        contracts: {
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            version: true,
            contentHash: true,
            createdAt: true,
            signature: { select: { id: true, signedAt: true, method: true, provider: true, legalStatus: true, auditHash: true } },
          },
        },
        initialDeposit: { include: { paymentReference: true } },
        payments: { select: { id: true, amountMad: true, status: true, createdAt: true } },
      },
      orderBy: { updatedAt: 'desc' },
    });
    res.json({ applications: applications.map(serializeApplicationDetail) });
  } catch (err) {
    next(err);
  }
});

router.post('/applications', verifyCsrf, async (req, res, next) => {
  const input = createApplicationSchema.safeParse(req.body);
  if (!input.success) return res.status(400).json({ error: { code: 'INVALID_INPUT', details: input.error.issues } });
  try {
    await ensureDefaultCatalog();
    const dbAccount = await prisma.accountType.findFirst({ where: { code: input.data.accountCode, active: true } });
    if (!dbAccount) {
      return res.status(404).json({ error: { code: 'OFFER_NOT_FOUND', message: 'Offre bancaire introuvable ou inactive.' } });
    }

    let dbCard = null;
    if (input.data.cardCode) {
      dbCard = await prisma.bankCard.findFirst({ where: { code: input.data.cardCode, active: true } });
      if (!dbCard) {
        return res.status(404).json({ error: { code: 'CARD_NOT_FOUND', message: 'Carte bancaire introuvable ou inactive.' } });
      }
    }

    const application = await prisma.$transaction(async (tx) => {
      const created = await tx.application.create({
        data: {
          reference: `BOA-${new Date().getFullYear()}-${randomUUID().slice(0, 6).toUpperCase()}`,
          userId: req.session.user.id,
          accountTypeId: dbAccount.id,
          bankCardId: dbCard?.id || null,
          status: 'IN_PROGRESS',
        },
        include: { accountType: true, bankCard: true },
      });
      await logAudit({
        tx,
        actorId: req.session.user.id,
        applicationId: created.id,
        action: 'APPLICATION_CREATED',
        details: { accountCode: dbAccount.code, cardCode: dbCard?.code || null },
        req,
      });
      return created;
    });

    res.status(201).json({ demo: true, application: serializeApplicationDetail(application) });
  } catch (err) {
    next(err);
  }
});

router.get('/applications/:id', async (req, res, next) => {
  try {
    const application = await prisma.application.findFirst({
      where: { id: req.params.id, userId: req.session.user.id },
      include: {
        user: { select: { id: true, email: true, phone: true, firstName: true, lastName: true, emailVerifiedAt: true } },
        accountType: true,
        bankCard: true,
        personalInformation: true,
        professionalInformation: true,
        documents: { select: { id: true, type: true, originalName: true, mimeType: true, byteSize: true, sha256: true, createdAt: true }, orderBy: { createdAt: 'desc' } },
        ocrResults: { orderBy: { createdAt: 'desc' }, take: 5 },
        kycVerifications: { orderBy: { createdAt: 'desc' }, take: 5 },
        appointments: { select: { id: true, startsAt: true, status: true, createdAt: true } },
        contracts: {
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            version: true,
            termsVersion: true,
            contentHash: true,
            createdAt: true,
            signature: {
              select: { id: true, consentedAt: true, signedAt: true, method: true, provider: true, legalStatus: true, auditHash: true },
            },
          },
        },
        initialDeposit: { include: { paymentReference: true } },
        paymentReferences: { orderBy: { createdAt: 'desc' }, take: 5 },
        payments: { select: { id: true, amountMad: true, status: true, providerReference: true, createdAt: true } },
        auditLogs: {
          orderBy: { createdAt: 'desc' },
          take: 30,
          select: { id: true, action: true, createdAt: true, details: true },
        },
      },
    });
    if (!application) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Dossier introuvable.' } });
    res.json({ application: serializeApplicationDetail(application) });
  } catch (err) {
    next(err);
  }
});

router.patch('/applications/:id/offer', verifyCsrf, async (req, res, next) => {
  const input = createApplicationSchema.safeParse(req.body);
  if (!input.success) return res.status(400).json({ error: { code: 'INVALID_INPUT', details: input.error.issues } });
  try {
    await ensureDefaultCatalog();
    const application = await prisma.application.findFirst({ where: { id: req.params.id, userId: req.session.user.id } });
    if (!application) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Dossier introuvable.' } });
    if (!EDITABLE_STATUSES.includes(application.status)) {
      return res.status(409).json({ error: { code: 'APPLICATION_LOCKED', message: 'L’offre ne peut plus être modifiée à ce stade.' } });
    }
    const dbAccount = await prisma.accountType.findFirst({ where: { code: input.data.accountCode, active: true } });
    if (!dbAccount) return res.status(404).json({ error: { code: 'OFFER_NOT_FOUND', message: 'Offre introuvable.' } });
    const dbCard = input.data.cardCode
      ? await prisma.bankCard.findFirst({ where: { code: input.data.cardCode, active: true } })
      : null;

    const updated = await prisma.$transaction(async (tx) => {
      const saved = await tx.application.update({
        where: { id: application.id },
        data: { accountTypeId: dbAccount.id, bankCardId: dbCard?.id || null },
        include: { accountType: true, bankCard: true },
      });
      await logAudit({
        tx,
        actorId: req.session.user.id,
        applicationId: application.id,
        action: 'APPLICATION_OFFER_UPDATED',
        details: { accountCode: dbAccount.code, cardCode: dbCard?.code || null },
        req,
      });
      return saved;
    });
    res.json({ application: serializeApplicationDetail(updated) });
  } catch (err) {
    next(err);
  }
});

router.patch('/applications/:id/personal', verifyCsrf, async (req, res, next) => {
  const parsed = personalInfoSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: {
        code: 'INVALID_INPUT',
        message: parsed.error.issues[0]?.message || 'Vérifiez vos informations personnelles.',
        details: parsed.error.issues,
      },
    });
  }
  try {
    const application = await prisma.application.findFirst({ where: { id: req.params.id, userId: req.session.user.id } });
    if (!application) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Dossier introuvable.' } });
    if (!EDITABLE_STATUSES.includes(application.status)) {
      return res.status(409).json({ error: { code: 'APPLICATION_LOCKED', message: 'Les informations ne peuvent plus être modifiées à cette étape du dossier.' } });
    }

    const d = parsed.data;
    const payload = {
      gender: d.gender,
      dateOfBirth: new Date(`${d.dateOfBirth}T00:00:00.000Z`),
      placeOfBirth: d.placeOfBirth,
      nationality: d.nationality,
      nationalIdEncrypted: encryptField(d.nationalId),
      maritalStatus: d.maritalStatus,
      address: d.address,
      city: d.city,
      postalCode: d.postalCode,
      country: d.country,
      phone: d.phone,
      email: d.email.toLowerCase(),
      taxResidency: d.taxResidency,
      taxResidenceCountry: d.taxResidenceCountry,
      isPep: d.isPep,
      usFatca: d.usFatca,
      kycConsent: d.kycConsent,
    };

    await prisma.$transaction(async (tx) => {
      await tx.personalInformation.upsert({
        where: { applicationId: application.id },
        create: { applicationId: application.id, ...payload },
        update: payload,
      });
      await tx.user.update({
        where: { id: req.session.user.id },
        data: { firstName: d.firstName, lastName: d.lastName },
      });
      await logAudit({
        tx,
        actorId: req.session.user.id,
        applicationId: application.id,
        action: 'PERSONAL_INFORMATION_UPDATED',
        details: { nationalIdUpdated: true, taxResidenceCountry: d.taxResidenceCountry, isPep: d.isPep },
        req,
      });
    });
    res.json({ saved: true, applicationId: application.id });
  } catch (err) {
    next(err);
  }
});

router.patch('/applications/:id/professional', verifyCsrf, async (req, res, next) => {
  const parsed = professionalInfoSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: {
        code: 'INVALID_INPUT',
        message: parsed.error.issues[0]?.message || 'Vérifiez vos informations professionnelles.',
        details: parsed.error.issues,
      },
    });
  }
  try {
    const application = await prisma.application.findFirst({ where: { id: req.params.id, userId: req.session.user.id } });
    if (!application) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Dossier introuvable.' } });
    if (!EDITABLE_STATUSES.includes(application.status)) {
      return res.status(409).json({ error: { code: 'APPLICATION_LOCKED', message: 'Les informations ne peuvent plus être modifiées à cette étape du dossier.' } });
    }
    await prisma.$transaction(async (tx) => {
      await tx.professionalInformation.upsert({
        where: { applicationId: application.id },
        create: { applicationId: application.id, ...parsed.data },
        update: parsed.data,
      });
      await logAudit({
        tx,
        actorId: req.session.user.id,
        applicationId: application.id,
        action: 'PROFESSIONAL_INFORMATION_UPDATED',
        req,
      });
    });
    res.json({ saved: true, applicationId: application.id });
  } catch (err) {
    next(err);
  }
});

router.get('/applications/:id/documents', async (req, res, next) => {
  try {
    const application = await prisma.application.findFirst({ where: { id: req.params.id, userId: req.session.user.id }, select: { id: true } });
    if (!application) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Dossier introuvable.' } });
    const documents = await prisma.identityDocument.findMany({
      where: { applicationId: application.id },
      select: { id: true, type: true, originalName: true, mimeType: true, byteSize: true, sha256: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ documents });
  } catch (err) {
    next(err);
  }
});

router.post('/applications/:id/documents', verifyCsrf, (req, res, next) => {
  documentUpload.single('document')(req, res, (err) => {
    if (err) {
      const status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
      return res.status(status).json({ error: { code: 'UPLOAD_REJECTED', message: status === 413 ? 'Le fichier dépasse la limite autorisée de 5 Mo.' : 'Fichier ou formulaire invalide.' } });
    }
    next();
  });
}, async (req, res, next) => {
  const parsed = z.object({ type: documentTypeSchema }).safeParse(req.body);
  if (!parsed.success || !req.file) {
    return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'Type de document et fichier obligatoires.' } });
  }
  const buffer = req.file.buffer;
  const mimeType = detectMimeType(buffer);
  if (!mimeType) {
    return res.status(415).json({ error: { code: 'UNSUPPORTED_FILE_TYPE', message: 'Formats acceptés : JPEG, PNG et PDF uniquement.' } });
  }

  let stored;
  try {
    const application = await prisma.application.findFirst({ where: { id: req.params.id, userId: req.session.user.id } });
    if (!application) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Dossier introuvable.' } });

    if (!EDITABLE_STATUSES.includes(application.status)) {
      return res.status(409).json({ error: { code: 'APPLICATION_LOCKED', message: 'Les justificatifs ne peuvent plus être ajoutés à cette étape.' } });
    }

    const ext = mimeType === 'application/pdf' ? 'pdf' : mimeType === 'image/png' ? 'png' : 'jpg';
    stored = await storeEncryptedFile('documents', buffer, ext);
    const originalName = path.basename(req.file.originalname).replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 120) || `document.${ext}`;

    const document = await prisma.$transaction(async (tx) => {
      const created = await tx.identityDocument.create({
        data: {
          applicationId: application.id,
          type: parsed.data.type,
          storageKey: stored.storageKey,
          originalName,
          mimeType,
          byteSize: stored.byteSize,
          sha256: stored.sha256,
        },
        select: { id: true, type: true, originalName: true, mimeType: true, byteSize: true, sha256: true, createdAt: true },
      });
      await logAudit({
        tx,
        actorId: req.session.user.id,
        applicationId: application.id,
        action: 'DOCUMENT_UPLOADED',
        details: { documentId: created.id, documentType: parsed.data.type, sha256: stored.sha256, byteSize: stored.byteSize },
        req,
      });
      return created;
    });

    res.status(201).json({ document, encryptedAtRest: true });
  } catch (err) {
    if (stored?.storageKey) await deleteStoredFile(stored.storageKey);
    next(err);
  }
});

router.get('/applications/:id/documents/:documentId', async (req, res, next) => {
  try {
    const document = await prisma.identityDocument.findFirst({
      where: { id: req.params.documentId, applicationId: req.params.id, application: { userId: req.session.user.id } },
    });
    if (!document) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Document introuvable.' } });
    const buffer = await readEncryptedFile(document.storageKey, document.sha256);
    await logAudit({
      actorId: req.session.user.id,
      applicationId: document.applicationId,
      action: 'DOCUMENT_DOWNLOADED',
      details: { documentId: document.id, documentType: document.type },
      req,
    });
    res.set('Cache-Control', 'no-store');
    res.type(document.mimeType);
    if (req.query.inline === '1') {
      res.set('Content-Disposition', `inline; filename="${document.originalName.replace(/"/g, '')}"`);
    } else {
      res.attachment(document.originalName);
    }
    res.send(buffer);
  } catch (err) {
    if (err.code === 'INTEGRITY_CHECK_FAILED') return res.status(500).json({ error: { code: err.code } });
    next(err);
  }
});

router.delete('/applications/:id/documents/:documentId', verifyCsrf, async (req, res, next) => {
  try {
    const document = await prisma.identityDocument.findFirst({
      where: { id: req.params.documentId, applicationId: req.params.id, application: { userId: req.session.user.id } },
      include: { application: { select: { status: true } } },
    });
    if (!document) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Document introuvable.' } });
    if (!EDITABLE_STATUSES.includes(document.application.status)) {
      return res.status(409).json({ error: { code: 'APPLICATION_LOCKED', message: 'Ce document ne peut plus être supprimé.' } });
    }
    await prisma.$transaction(async (tx) => {
      await tx.identityDocument.delete({ where: { id: document.id } });
      await logAudit({
        tx,
        actorId: req.session.user.id,
        applicationId: document.applicationId,
        action: 'DOCUMENT_DELETED',
        details: { documentId: document.id, documentType: document.type },
        req,
      });
    });
    await deleteStoredFile(document.storageKey);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

router.post('/applications/:id/ocr-verify', verifyCsrf, async (req, res, next) => {
  const parsed = ocrVerifySchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'INVALID_INPUT', details: parsed.error.issues } });
  try {
    const application = await prisma.application.findFirst({
      where: { id: req.params.id, userId: req.session.user.id },
      include: {
        user: true,
        personalInformation: true,
        documents: { orderBy: { createdAt: 'desc' } },
      },
    });
    if (!application) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Dossier introuvable.' } });
    if (!application.personalInformation) {
      return res.status(409).json({ error: { code: 'PERSONAL_INFO_REQUIRED', message: 'Renseignez d’abord vos informations personnelles.' } });
    }

    const targetDoc = parsed.data.documentId
      ? application.documents.find((d) => d.id === parsed.data.documentId)
      : application.documents.find((d) => d.type === 'ID_FRONT') || application.documents.find((d) => d.type === 'PASSPORT');

    let rawText = parsed.data.rawText || '';
    let confidence = parsed.data.confidence ?? null;
    let engine = 'tesseract-browser';

    if ((!rawText || parsed.data.runServerOcr) && targetDoc && ['image/png', 'image/jpeg'].includes(targetDoc.mimeType)) {
      try {
        const plainBuffer = await readEncryptedFile(targetDoc.storageKey, targetDoc.sha256);
        const serverOcr = await runServerTesseract(plainBuffer);
        if (serverOcr.text) {
          rawText = serverOcr.text;
          confidence = serverOcr.confidence;
          engine = serverOcr.engine;
        }
      } catch (ocrErr) {
        console.warn('Server OCR fallback failed:', ocrErr.message);
      }
    }

    const comparison = compareOcrWithApplicant({
      rawText,
      confidence,
      user: application.user,
      personalInformation: application.personalInformation,
    });

    const kycStatus = comparison.mismatches.length > 0
      ? 'MISMATCH_DETECTED'
      : comparison.needsHumanReview
        ? 'HUMAN_REVIEW_REQUIRED'
        : 'AUTO_PASSED';

    const saved = await prisma.$transaction(async (tx) => {
      const ocrRecord = await tx.ocrResult.create({
        data: {
          applicationId: application.id,
          documentId: targetDoc?.id || null,
          documentType: targetDoc?.type || 'ID_FRONT',
          engine,
          rawText: String(rawText || '').slice(0, 12000),
          extractedData: comparison.extractedData,
          mismatches: comparison.mismatches,
          confidence: comparison.confidence,
          needsHumanReview: comparison.needsHumanReview,
        },
      });

      const kycRecord = await tx.kycVerification.create({
        data: {
          applicationId: application.id,
          status: kycStatus,
          ocrSummary: comparison.extractedData,
          mismatches: comparison.mismatches,
          requiresHumanReview: comparison.needsHumanReview,
        },
      });

      await logAudit({
        tx,
        actorId: req.session.user.id,
        applicationId: application.id,
        action: 'OCR_VERIFICATION_RECORDED',
        details: {
          engine,
          kycStatus,
          mismatchCount: comparison.mismatches.length,
          needsHumanReview: comparison.needsHumanReview,
        },
        req,
      });

      return { ocrRecord, kycRecord };
    });

    res.status(201).json({
      ocrResult: saved.ocrRecord,
      kycVerification: saved.kycRecord,
      comparison,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/applications/:id/request-human-review', verifyCsrf, async (req, res, next) => {
  const note = String(req.body?.note || '').trim().slice(0, 500);
  try {
    const application = await prisma.application.findFirst({
      where: { id: req.params.id, userId: req.session.user.id },
      include: { documents: true, personalInformation: true, professionalInformation: true },
    });
    if (!application) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Dossier introuvable.' } });
    if (!application.personalInformation || !application.professionalInformation) {
      return res.status(409).json({ error: { code: 'APPLICATION_INCOMPLETE', message: 'Complétez vos informations personnelles et professionnelles.' } });
    }
    const updated = await prisma.$transaction(async (tx) => {
      const kyc = await tx.kycVerification.create({
        data: {
          applicationId: application.id,
          status: 'HUMAN_REVIEW_REQUIRED',
          requiresHumanReview: true,
          reviewNotes: note || 'Demande de vérification manuelle soumise par le client.',
        },
      });
      const appUpdated = await tx.application.update({
        where: { id: application.id },
        data: { status: 'PENDING_ADVISOR', submittedAt: application.submittedAt || new Date() },
      });
      await createNotification({
        tx,
        userId: req.session.user.id,
        title: 'Dossier transmis à un conseiller',
        message: `Votre dossier ${application.reference} est en attente de vérification humaine par un conseiller bancaire.`,
      });
      await logAudit({
        tx,
        actorId: req.session.user.id,
        applicationId: application.id,
        action: 'HUMAN_KYC_REVIEW_REQUESTED',
        details: { note },
        req,
      });
      return { kyc, application: appUpdated };
    });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

router.post('/applications/:id/submit', verifyCsrf, async (req, res, next) => {
  try {
    const application = await prisma.application.findFirst({
      where: { id: req.params.id, userId: req.session.user.id },
      include: { personalInformation: true, professionalInformation: true, documents: true },
    });
    if (!application) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Dossier introuvable.' } });
    if (!application.personalInformation || !application.professionalInformation) {
      return res.status(409).json({ error: { code: 'APPLICATION_INCOMPLETE', message: 'Complétez les informations personnelles et professionnelles.' } });
    }
    const types = new Set(application.documents.map((d) => d.type));
    const hasIdentityDoc = (types.has('ID_FRONT') && types.has('ID_BACK')) || types.has('PASSPORT');
    if (!hasIdentityDoc) {
      return res.status(409).json({ error: { code: 'DOCUMENTS_MISSING', message: 'Fournissez la CNI (recto et verso) ou un passeport.' } });
    }
    const updated = await prisma.$transaction(async (tx) => {
      const nextStatus = application.status === 'DOCUMENTS_TO_CORRECT' ? 'PENDING_VERIFICATION' : 'SUBMITTED';
      const saved = await tx.application.update({
        where: { id: application.id },
        data: { status: nextStatus, submittedAt: application.submittedAt || new Date() },
      });
      await createNotification({
        tx,
        userId: req.session.user.id,
        title: 'Dossier soumis',
        message: `Votre dossier ${application.reference} a bien été soumis et enregistré.`,
      });
      await logAudit({
        tx,
        actorId: req.session.user.id,
        applicationId: application.id,
        action: 'APPLICATION_SUBMITTED',
        details: { status: nextStatus },
        req,
      });
      return saved;
    });
    res.json({ application: updated });
  } catch (err) {
    next(err);
  }
});

router.post('/applications/:id/contract', verifyCsrf, async (req, res, next) => {
  try {
    const application = await prisma.application.findFirst({
      where: { id: req.params.id, userId: req.session.user.id },
      include: {
        user: true,
        accountType: true,
        bankCard: true,
        personalInformation: true,
        professionalInformation: true,
        documents: true,
        appointments: { orderBy: { startsAt: 'asc' }, take: 1 },
      },
    });
    if (!application) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Dossier introuvable.' } });
    if (!application.personalInformation || !application.professionalInformation) {
      return res.status(409).json({ error: { code: 'APPLICATION_INCOMPLETE', message: 'Complétez les informations personnelles et professionnelles avant le contrat.' } });
    }

    const provider = getSignatureProvider();
    const prepared = await provider.prepareContract({ application, actorId: req.session.user.id, req });
    res.status(201).json({
      demo: true,
      legalSignature: false,
      legalNotice: prepared.legalNotice,
      contract: {
        id: prepared.contract.id,
        version: prepared.contract.version,
        termsVersion: prepared.contract.termsVersion,
        contentHash: prepared.contract.contentHash,
        content: prepared.plainText,
        signed: Boolean(prepared.contract.signature),
        signature: prepared.contract.signature || null,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/applications/:id/contract/:contractId/pdf', async (req, res, next) => {
  try {
    const contract = await prisma.contract.findFirst({
      where: { id: req.params.contractId, applicationId: req.params.id, application: { userId: req.session.user.id } },
      include: {
        signature: true,
        application: {
          include: {
            user: true,
            accountType: true,
            bankCard: true,
            personalInformation: true,
            professionalInformation: true,
          },
        },
      },
    });
    if (!contract) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Contrat introuvable.' } });

    const provider = getSignatureProvider();
    const pdfBuffer = await provider.getContractPdfBuffer(contract, contract.application);
    await logAudit({
      actorId: req.session.user.id,
      applicationId: contract.applicationId,
      action: 'CONTRACT_PDF_DOWNLOADED',
      details: { contractId: contract.id, signed: Boolean(contract.signature) },
      req,
    });
    res.set('Cache-Control', 'no-store');
    res.type('application/pdf');
    const filename = `contrat-${contract.application.reference}${contract.signature ? '-signe' : ''}.pdf`;
    if (req.query.inline === '1') {
      res.set('Content-Disposition', `inline; filename="${filename}"`);
    } else {
      res.attachment(filename);
    }
    res.send(pdfBuffer);
  } catch (err) {
    next(err);
  }
});

router.post('/applications/:id/signature', verifyCsrf, async (req, res, next) => {
  const parsed = signatureSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'Acceptation des conditions et signature dessinée obligatoires.' } });
  }
  try {
    const contract = await prisma.contract.findFirst({
      where: { id: parsed.data.contractId, applicationId: req.params.id, application: { userId: req.session.user.id } },
      include: {
        signature: true,
        application: {
          include: {
            user: true,
            accountType: true,
            bankCard: true,
            personalInformation: true,
            professionalInformation: true,
          },
        },
      },
    });
    if (!contract) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Contrat introuvable.' } });
    if (contract.signature) return res.status(409).json({ error: { code: 'ALREADY_SIGNED', message: 'Ce contrat a déjà été signé.' } });

    const provider = getSignatureProvider();
    const signature = await provider.signContract({
      application: contract.application,
      contract,
      signatureData: parsed.data.signatureData,
      user: contract.application.user,
      req,
    });

    res.status(201).json({
      demo: true,
      legalSignature: false,
      legalNotice: 'Signature électronique simple enregistrée avec horodatage et preuve d’intégrité SHA-256.',
      agencyFundingNotice: 'Une fois votre demande validée et votre compte ouvert, vous pourrez l’alimenter directement dans une agence BANK OF AFRICA.',
      signature: {
        id: signature.id,
        consentedAt: signature.consentedAt,
        signedAt: signature.signedAt,
        method: signature.method,
        provider: signature.provider,
        legalStatus: signature.legalStatus,
        auditHash: signature.auditHash,
      },
    });
  } catch (err) {
    if (err.status === 400) return res.status(400).json({ error: { code: err.code, message: err.message } });
    next(err);
  }
});

module.exports = router;
