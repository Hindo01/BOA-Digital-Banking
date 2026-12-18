const { Router } = require('express');
const { z } = require('zod');
const prisma = require('../config/prisma');
const { requireAuth, requireRole } = require('../middleware/auth');
const { verifyCsrf } = require('../middleware/csrf');
const { ensureDefaultCatalog } = require('../services/catalog.service');
const { logAudit } = require('../services/audit.service');
const { createNotification } = require('../services/notification.service');
const { readEncryptedFile } = require('../services/storage.service');
const { getSignatureProvider } = require('../services/signature-provider');
const { serializeOffer } = require('./offers');
const {
  adminStatusUpdateSchema,
  kycReviewSchema,
  commentSchema,
  offerUpdateSchema,
} = require('../validators/admin.validators');

const router = Router();
router.use(requireAuth, requireRole('ADMIN', 'ADVISOR'));

const ADVISOR_ALLOWED_STATUSES = [
  'SUBMITTED',
  'PENDING_VERIFICATION',
  'DOCUMENTS_TO_CORRECT',
  'PENDING_ADVISOR',
  'PENDING_SIGNATURE',
  'PENDING_DEPOSIT',
  'UNDER_REVIEW',
];

function serializeAdminApplication(app) {
  const { personalInformation, ...rest } = app;
  const safePersonal = personalInformation
    ? (() => {
        const { nationalIdEncrypted, ...fields } = personalInformation;
        return { ...fields, hasNationalId: Boolean(nationalIdEncrypted) };
      })()
    : null;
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

router.get('/applications', async (req, res, next) => {
  const filter = req.query.status
    ? z.enum([
        'DRAFT', 'IN_PROGRESS', 'SUBMITTED', 'PENDING_VERIFICATION',
        'DOCUMENTS_TO_CORRECT', 'PENDING_ADVISOR', 'PENDING_SIGNATURE',
        'PENDING_DEPOSIT', 'UNDER_REVIEW', 'APPROVED', 'REJECTED',
      ]).safeParse(req.query.status)
    : null;
  if (filter && !filter.success) return res.status(400).json({ error: { code: 'INVALID_STATUS' } });

  const q = String(req.query.q || '').trim();
  const take = Math.min(100, Math.max(1, Number(req.query.take) || 50));

  const where = {};
  if (filter) {
    where.status = filter.data;
  } else if (req.session.user.role === 'ADVISOR') {
    where.status = { in: ['SUBMITTED', 'PENDING_VERIFICATION', 'DOCUMENTS_TO_CORRECT', 'PENDING_ADVISOR', 'PENDING_SIGNATURE', 'PENDING_DEPOSIT', 'UNDER_REVIEW'] };
  }

  if (q) {
    where.OR = [
      { reference: { contains: q, mode: 'insensitive' } },
      { user: { email: { contains: q, mode: 'insensitive' } } },
      { user: { firstName: { contains: q, mode: 'insensitive' } } },
      { user: { lastName: { contains: q, mode: 'insensitive' } } },
      { personalInformation: { city: { contains: q, mode: 'insensitive' } } },
    ];
  }

  try {
    const applications = await prisma.application.findMany({
      where,
      take,
      orderBy: { updatedAt: 'desc' },
      include: {
        user: { select: { id: true, email: true, phone: true, firstName: true, lastName: true, emailVerifiedAt: true } },
        accountType: true,
        bankCard: true,
        personalInformation: true,
        professionalInformation: true,
        documents: { select: { id: true, type: true, originalName: true, mimeType: true, byteSize: true, sha256: true, createdAt: true } },
        ocrResults: { orderBy: { createdAt: 'desc' }, take: 3 },
        kycVerifications: { orderBy: { createdAt: 'desc' }, take: 3 },
        appointments: { select: { id: true, startsAt: true, status: true, createdAt: true } },
        contracts: {
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            version: true,
            contentHash: true,
            createdAt: true,
            signature: { select: { id: true, consentedAt: true, signedAt: true, method: true, provider: true, legalStatus: true, auditHash: true } },
          },
        },
        initialDeposit: { include: { paymentReference: true } },
        comments: {
          orderBy: { createdAt: 'desc' },
          take: 10,
          include: { author: { select: { firstName: true, lastName: true, role: true } } },
        },
        payments: { select: { id: true, amountMad: true, status: true, createdAt: true } },
      },
    });
    res.json({ applications: applications.map(serializeAdminApplication) });
  } catch (err) {
    next(err);
  }
});

router.get('/applications/:id', async (req, res, next) => {
  try {
    const application = await prisma.application.findUnique({
      where: { id: req.params.id },
      include: {
        user: { select: { id: true, email: true, phone: true, firstName: true, lastName: true, emailVerifiedAt: true } },
        accountType: true,
        bankCard: true,
        personalInformation: true,
        professionalInformation: true,
        documents: { orderBy: { createdAt: 'desc' } },
        ocrResults: { orderBy: { createdAt: 'desc' } },
        kycVerifications: { orderBy: { createdAt: 'desc' } },
        appointments: true,
        contracts: { include: { signature: true }, orderBy: { createdAt: 'desc' } },
        initialDeposit: { include: { paymentReference: true } },
        comments: {
          orderBy: { createdAt: 'desc' },
          include: { author: { select: { firstName: true, lastName: true, email: true, role: true } } },
        },
        auditLogs: {
          orderBy: { createdAt: 'desc' },
          take: 50,
          include: { actor: { select: { email: true, firstName: true, lastName: true, role: true } } },
        },
      },
    });
    if (!application) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Dossier introuvable.' } });
    res.json({ application: serializeAdminApplication(application) });
  } catch (err) {
    next(err);
  }
});

router.patch('/applications/:id/status', verifyCsrf, async (req, res, next) => {
  const parsed = adminStatusUpdateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'INVALID_INPUT', details: parsed.error.issues } });

  if (['APPROVED', 'REJECTED'].includes(parsed.data.status) && req.session.user.role !== 'ADMIN') {
    return res.status(403).json({
      error: { code: 'ADMIN_DECISION_REQUIRED', message: 'Seul un administrateur peut approuver ou refuser définitivement un dossier.' },
    });
  }
  if (req.session.user.role === 'ADVISOR' && !ADVISOR_ALLOWED_STATUSES.includes(parsed.data.status)) {
    return res.status(403).json({ error: { code: 'FORBIDDEN' } });
  }

  try {
    const application = await prisma.application.findUnique({ where: { id: req.params.id } });
    if (!application) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Dossier introuvable.' } });
    if (['APPROVED', 'REJECTED'].includes(application.status) && req.session.user.role !== 'ADMIN') {
      return res.status(403).json({ error: { code: 'ADMIN_DECISION_REQUIRED', message: 'Seul un administrateur peut modifier une décision définitive.' } });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const record = await tx.application.update({ where: { id: application.id }, data: { status: parsed.data.status } });
      if (parsed.data.note) {
        await tx.applicationComment.create({
          data: { applicationId: application.id, authorId: req.session.user.id, content: `[Statut -> ${parsed.data.status}] ${parsed.data.note}`, isInternal: true },
        });
      }

      const notifMessages = {
        PENDING_VERIFICATION: `Votre dossier ${application.reference} est en cours de vérification des informations.`,
        DOCUMENTS_TO_CORRECT: `Des documents complémentaires ou corrections sont demandés pour votre dossier ${application.reference}. ${parsed.data.note || ''}`.trim(),
        PENDING_ADVISOR: `Votre dossier ${application.reference} est en cours de vérification par un conseiller.`,
        UNDER_REVIEW: `Votre dossier ${application.reference} est en phase de validation bancaire.`,
        APPROVED: `Félicitations ! Votre dossier ${application.reference} a été validé (prototype académique). Une fois votre compte ouvert, vous pourrez l’alimenter directement dans une agence BANK OF AFRICA.`,
        REJECTED: `Votre dossier ${application.reference} n’a pas pu être validé. ${parsed.data.note || ''}`.trim(),
      };
      if (notifMessages[parsed.data.status]) {
        await createNotification({
          tx,
          userId: application.userId,
          title: `Mise à jour de votre dossier ${application.reference}`,
          message: notifMessages[parsed.data.status],
        });
      }

      await logAudit({
        tx,
        actorId: req.session.user.id,
        applicationId: application.id,
        action: 'APPLICATION_STATUS_CHANGED',
        details: { from: application.status, to: parsed.data.status, note: parsed.data.note },
        req,
      });
      return record;
    });
    res.json({ application: { id: updated.id, reference: updated.reference, status: updated.status } });
  } catch (err) {
    next(err);
  }
});

router.patch('/applications/:id/kyc', verifyCsrf, async (req, res, next) => {
  const parsed = kycReviewSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'INVALID_INPUT', details: parsed.error.issues } });
  try {
    const application = await prisma.application.findUnique({ where: { id: req.params.id } });
    if (!application) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Dossier introuvable.' } });

    const kyc = await prisma.$transaction(async (tx) => {
      const created = await tx.kycVerification.create({
        data: {
          applicationId: application.id,
          status: parsed.data.status,
          requiresHumanReview: parsed.data.status === 'HUMAN_REVIEW_REQUIRED',
          reviewerId: req.session.user.id,
          reviewNotes: parsed.data.reviewNotes,
          reviewedAt: new Date(),
        },
      });
      if (parsed.data.status === 'VERIFIED' && ['PENDING_VERIFICATION', 'PENDING_ADVISOR', 'SUBMITTED', 'IN_PROGRESS'].includes(application.status)) {
        await tx.application.update({ where: { id: application.id }, data: { status: 'PENDING_SIGNATURE' } });
      }
      if (parsed.data.status === 'REJECTED') {
        await tx.application.update({ where: { id: application.id }, data: { status: 'DOCUMENTS_TO_CORRECT' } });
        await createNotification({
          tx,
          userId: application.userId,
          title: 'Vérification d’identité : action requise',
          message: `Un conseiller demande une correction ou un document complémentaire pour ${application.reference}. ${parsed.data.reviewNotes || ''}`.trim(),
        });
      }
      await logAudit({
        tx,
        actorId: req.session.user.id,
        applicationId: application.id,
        action: 'KYC_HUMAN_REVIEW_RECORDED',
        details: { status: parsed.data.status, reviewNotes: parsed.data.reviewNotes },
        req,
      });
      return created;
    });
    res.json({ kycVerification: kyc });
  } catch (err) {
    next(err);
  }
});

router.post('/applications/:id/comments', verifyCsrf, async (req, res, next) => {
  const parsed = commentSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'INVALID_INPUT', message: parsed.error.issues[0]?.message } });
  try {
    const application = await prisma.application.findUnique({ where: { id: req.params.id } });
    if (!application) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Dossier introuvable.' } });
    const comment = await prisma.$transaction(async (tx) => {
      const created = await tx.applicationComment.create({
        data: { applicationId: application.id, authorId: req.session.user.id, content: parsed.data.content, isInternal: true },
        include: { author: { select: { firstName: true, lastName: true, role: true } } },
      });
      await logAudit({
        tx,
        actorId: req.session.user.id,
        applicationId: application.id,
        action: 'INTERNAL_COMMENT_ADDED',
        details: { commentId: created.id },
        req,
      });
      return created;
    });
    res.status(201).json({ comment });
  } catch (err) {
    next(err);
  }
});

router.get('/applications/:id/documents/:documentId', async (req, res, next) => {
  try {
    const document = await prisma.identityDocument.findFirst({ where: { id: req.params.documentId, applicationId: req.params.id } });
    if (!document) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Document introuvable.' } });
    const content = await readEncryptedFile(document.storageKey, document.sha256);
    await logAudit({
      actorId: req.session.user.id,
      applicationId: document.applicationId,
      action: 'STAFF_DOCUMENT_VIEWED',
      details: { documentId: document.id, documentType: document.type, sha256: document.sha256 },
      req,
    });
    res.set('Cache-Control', 'no-store');
    res.type(document.mimeType);
    if (req.query.inline === '1') {
      res.set('Content-Disposition', `inline; filename="${document.originalName.replace(/"/g, '')}"`);
    } else {
      res.attachment(document.originalName);
    }
    res.send(content);
  } catch (err) {
    if (err.code === 'INTEGRITY_CHECK_FAILED') return res.status(500).json({ error: { code: err.code } });
    next(err);
  }
});

router.get('/applications/:id/contracts/:contractId/pdf', async (req, res, next) => {
  try {
    const contract = await prisma.contract.findFirst({
      where: { id: req.params.contractId, applicationId: req.params.id },
      include: {
        signature: true,
        application: { include: { user: true, accountType: true, bankCard: true, personalInformation: true, professionalInformation: true } },
      },
    });
    if (!contract) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Contrat introuvable.' } });
    const provider = getSignatureProvider();
    const pdfBuffer = await provider.getContractPdfBuffer(contract, contract.application);
    await logAudit({
      actorId: req.session.user.id,
      applicationId: contract.applicationId,
      action: 'STAFF_CONTRACT_VIEWED',
      details: { contractId: contract.id },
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

router.get('/audit-logs', async (req, res, next) => {
  const applicationId = req.query.applicationId ? String(req.query.applicationId).slice(0, 40) : undefined;
  try {
    const logs = await prisma.auditLog.findMany({
      where: applicationId ? { applicationId } : {},
      take: 200,
      orderBy: { createdAt: 'desc' },
      include: { actor: { select: { email: true, firstName: true, lastName: true, role: true } }, application: { select: { reference: true } } },
    });
    res.json({ logs });
  } catch (err) {
    next(err);
  }
});

router.get('/offers', async (_req, res, next) => {
  try {
    await ensureDefaultCatalog();
    const offers = await prisma.accountType.findMany({ orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] });
    res.json({ offers: offers.map(serializeOffer) });
  } catch (err) {
    next(err);
  }
});

router.patch('/offers/:code', requireRole('ADMIN'), verifyCsrf, async (req, res, next) => {
  const parsed = offerUpdateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'INVALID_INPUT', details: parsed.error.issues } });
  try {
    await ensureDefaultCatalog();
    const existing = await prisma.accountType.findUnique({ where: { code: req.params.code } });
    if (!existing) return res.status(404).json({ error: { code: 'OFFER_NOT_FOUND', message: 'Offre introuvable.' } });

    const data = { ...parsed.data };
    if (data.openingFeeMad !== undefined || data.monthlyFeeMad !== undefined || data.minInitialDepositMad !== undefined) {
      const currentFees = (existing.fees && typeof existing.fees === 'object') ? existing.fees : {};
      data.fees = {
        ...currentFees,
        openingFeeMad: data.openingFeeMad ?? Number(existing.openingFeeMad ?? 0),
        accountMonthlyMad: data.monthlyFeeMad ?? Number(existing.monthlyFeeMad ?? 0),
        firstDepositMinMad: data.minInitialDepositMad ?? Number(existing.minInitialDepositMad ?? 500),
      };
    }

    const updated = await prisma.$transaction(async (tx) => {
      const saved = await tx.accountType.update({ where: { code: req.params.code }, data });
      await logAudit({
        tx,
        actorId: req.session.user.id,
        action: 'OFFER_CONFIG_UPDATED',
        details: { offerCode: req.params.code, changes: Object.keys(parsed.data) },
        req,
      });
      return saved;
    });
    res.json({ offer: serializeOffer(updated) });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
