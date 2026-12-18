const { randomBytes } = require('node:crypto');
const prisma = require('../config/prisma');
const { logAudit } = require('./audit.service');
const { createNotification } = require('./notification.service');

class PaymentProvider {
  constructor(name) {
    this.name = name;
  }
  async getOrCreateDepositSession() { throw new Error('Not implemented'); }
  async declareTransfer() { throw new Error('Not implemented'); }
  async reconcileTransfer() { throw new Error('Not implemented'); }
}

class AcademicSimulationPaymentProvider extends PaymentProvider {
  constructor() {
    super('ACADEMIC_SIMULATION');
  }

  generateUniqueReference(applicationReference) {
    const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const suffix = randomBytes(3).toString('hex').toUpperCase();
    const shortApp = String(applicationReference || 'BOA').replace(/[^A-Z0-9]/gi, '').slice(-4).toUpperCase();
    return `BOA-PAY-${datePart}-${shortApp}-${suffix}`;
  }

  async getTransferConfig() {
    const config = await prisma.bankTransferConfig.findUnique({ where: { id: 'default' } });
    if (!config) {
      return {
        isOfficialConfigured: false,
        simulationEnabled: true,
        beneficiaryName: null,
        bankName: null,
        rib: null,
        iban: null,
        bic: null,
        instructions: 'Mode simulation académique : aucune coordonnée bancaire officielle n’est configurée par l’administrateur.',
      };
    }
    return {
      isOfficialConfigured: Boolean(config.isOfficialConfigured && config.rib && config.beneficiaryName),
      simulationEnabled: config.simulationEnabled,
      beneficiaryName: config.isOfficialConfigured ? config.beneficiaryName : null,
      bankName: config.isOfficialConfigured ? config.bankName : null,
      rib: config.isOfficialConfigured ? config.rib : null,
      iban: config.isOfficialConfigured ? config.iban : null,
      bic: config.isOfficialConfigured ? config.bic : null,
      instructions: config.instructions,
    };
  }

  async getOrCreateDepositSession({ application, actorId, req }) {
    const requiredAmountMad = Number(application.accountType?.minInitialDepositMad ?? 500);
    let deposit = await prisma.initialDeposit.findUnique({
      where: { applicationId: application.id },
      include: { paymentReference: true },
    });

    if (!deposit) {
      const referenceCode = this.generateUniqueReference(application.reference);
      deposit = await prisma.$transaction(async (tx) => {
        const ref = await tx.paymentReference.create({
          data: {
            applicationId: application.id,
            referenceCode,
            expectedAmountMad: requiredAmountMad,
            expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
          },
        });
        const created = await tx.initialDeposit.create({
          data: {
            applicationId: application.id,
            paymentReferenceId: ref.id,
            requiredAmountMad,
            status: 'PENDING_TRANSFER',
            mode: 'ACADEMIC_SIMULATION',
            providerName: this.name,
          },
          include: { paymentReference: true },
        });
        await logAudit({
          tx,
          actorId,
          applicationId: application.id,
          action: 'PAYMENT_REFERENCE_GENERATED',
          details: { referenceCode, requiredAmountMad },
          req,
        });
        return created;
      });
    }

    const bankConfig = await this.getTransferConfig();
    return { deposit, bankConfig };
  }

  async declareTransfer({ application, actorId, payload, req }) {
    const requiredAmountMad = Number(application.accountType?.minInitialDepositMad ?? 500);
    if (Number(payload.declaredAmountMad) < requiredAmountMad) {
      const err = new Error(`Le montant déclaré doit être d’au moins ${requiredAmountMad} DH pour cette offre.`);
      err.code = 'AMOUNT_BELOW_MINIMUM';
      err.status = 400;
      throw err;
    }

    const { deposit } = await this.getOrCreateDepositSession({ application, actorId, req });
    if (deposit.status === 'CONFIRMED') {
      const err = new Error('Le premier versement est déjà confirmé.');
      err.code = 'ALREADY_CONFIRMED';
      err.status = 409;
      throw err;
    }

    const updated = await prisma.$transaction(async (tx) => {
      const nextStatus = payload.proofDocumentId ? 'VERIFICATION_IN_PROGRESS' : 'TRANSFER_DECLARED';
      const saved = await tx.initialDeposit.update({
        where: { id: deposit.id },
        data: {
          declaredAmountMad: payload.declaredAmountMad,
          senderBankName: payload.senderBankName,
          senderName: payload.senderName,
          transferDate: payload.transferDate ? new Date(payload.transferDate) : new Date(),
          proofDocumentId: payload.proofDocumentId || deposit.proofDocumentId,
          status: nextStatus,
          notes: payload.notes || null,
          rejectionReason: null,
          providerReference: deposit.paymentReference?.referenceCode || null,
        },
        include: { paymentReference: true },
      });

      await tx.application.update({
        where: { id: application.id },
        data: { status: 'UNDER_REVIEW' },
      });

      await createNotification({
        tx,
        userId: application.userId,
        title: 'Déclaration de virement enregistrée',
        message: `Votre déclaration de virement (${payload.declaredAmountMad} DH, réf. ${deposit.paymentReference?.referenceCode}) est en attente de rapprochement bancaire par un administrateur.`,
      });

      await logAudit({
        tx,
        actorId,
        applicationId: application.id,
        action: 'INITIAL_DEPOSIT_DECLARED',
        details: {
          referenceCode: deposit.paymentReference?.referenceCode,
          declaredAmountMad: payload.declaredAmountMad,
          hasProof: Boolean(payload.proofDocumentId || deposit.proofDocumentId),
          autoCredited: false,
        },
        req,
      });

      return saved;
    });

    return updated;
  }

  async reconcileTransfer({ application, adminId, decision, confirmedAmountMad, rejectionReason, notes, req }) {
    const deposit = await prisma.initialDeposit.findUnique({
      where: { applicationId: application.id },
      include: { paymentReference: true },
    });
    if (!deposit) {
      const err = new Error('Aucun dossier de versement initial trouvé pour cette demande.');
      err.code = 'NOT_FOUND';
      err.status = 404;
      throw err;
    }

    const updated = await prisma.$transaction(async (tx) => {
      const now = new Date();
      const isConfirmed = decision === 'CONFIRMED';
      const nextStatus = isConfirmed ? 'CONFIRMED' : decision === 'VERIFICATION_IN_PROGRESS' ? 'VERIFICATION_IN_PROGRESS' : 'REJECTED';

      const saved = await tx.initialDeposit.update({
        where: { id: deposit.id },
        data: {
          status: nextStatus,
          confirmedAmountMad: isConfirmed ? (confirmedAmountMad ?? deposit.declaredAmountMad ?? deposit.requiredAmountMad) : null,
          reconciledById: adminId,
          reconciledAt: now,
          rejectionReason: nextStatus === 'REJECTED' ? (rejectionReason || 'Virement non rapproché ou justificatif insuffisant.') : null,
          notes: notes || deposit.notes,
        },
        include: { paymentReference: true },
      });

      await createNotification({
        tx,
        userId: application.userId,
        title: isConfirmed ? 'Premier versement confirmé' : nextStatus === 'REJECTED' ? 'Virement refusé' : 'Virement en cours de vérification',
        message: isConfirmed
          ? `Votre premier versement (réf. ${deposit.paymentReference?.referenceCode}) a été vérifié et rapproché par l’administration.`
          : nextStatus === 'REJECTED'
            ? `Votre justificatif de virement n’a pas pu être validé : ${saved.rejectionReason}`
            : `Votre virement est en cours de vérification par notre service de rapprochement.`,
      });

      await logAudit({
        tx,
        actorId: adminId,
        applicationId: application.id,
        action: 'INITIAL_DEPOSIT_RECONCILED',
        details: {
          decision: nextStatus,
          confirmedAmountMad: saved.confirmedAmountMad ? Number(saved.confirmedAmountMad) : null,
          referenceCode: deposit.paymentReference?.referenceCode,
          rejectionReason: saved.rejectionReason,
        },
        req,
      });

      return saved;
    });

    return updated;
  }
}

/**
 * Extension point for real bank open-banking / PSP integrations.
 */
class ExternalBankApiPaymentProvider extends PaymentProvider {
  constructor() {
    super('EXTERNAL_BANK_API_STUB');
  }
  async getOrCreateDepositSession() {
    throw new Error('Connecteur API bancaire / PSP agréé non activé dans cet environnement académique.');
  }
}

function getPaymentProvider(mode = process.env.PAYMENT_PROVIDER || 'ACADEMIC_SIMULATION') {
  if (mode === 'EXTERNAL_BANK_API_STUB') return new ExternalBankApiPaymentProvider();
  return new AcademicSimulationPaymentProvider();
}

module.exports = {
  PaymentProvider,
  AcademicSimulationPaymentProvider,
  ExternalBankApiPaymentProvider,
  getPaymentProvider,
};
