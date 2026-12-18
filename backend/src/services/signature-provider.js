const { createHash } = require('node:crypto');
const prisma = require('../config/prisma');
const { storeEncryptedFile, readEncryptedFile, deleteStoredFile } = require('./storage.service');
const { formatContractPlainText, generateContractPdfBuffer } = require('./pdf.service');
const { logAudit, getClientIp } = require('./audit.service');
const { createNotification } = require('./notification.service');

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function readPngDimensions(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 24 || !buffer.subarray(0, 8).equals(PNG_MAGIC)) {
    return null;
  }
  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);
  if (!width || !height || width > 4000 || height > 4000) return null;
  return { width, height };
}

class SignatureProvider {
  constructor(name) {
    this.name = name;
  }
  async prepareContract() { throw new Error('Not implemented'); }
  async signContract() { throw new Error('Not implemented'); }
}

class LocalCanvasSignatureProvider extends SignatureProvider {
  constructor() {
    super('LOCAL_CANVAS');
  }

  async prepareContract({ application, actorId, req }) {
    const alreadySigned = await prisma.contract.findFirst({
      where: { applicationId: application.id, signature: { isNot: null } },
      include: { signature: true },
      orderBy: { createdAt: 'desc' },
    });
    if (alreadySigned) {
      const plainText = formatContractPlainText(application, alreadySigned.termsVersion || '2026.1');
      return {
        contract: alreadySigned,
        plainText,
        legalNotice: 'Contrat déjà signé électroniquement avec preuve d’intégrité SHA-256.',
      };
    }

    const termsVersion = '2026.1';
    const plainText = formatContractPlainText(application, termsVersion);
    const contentHash = createHash('sha256').update(plainText).digest('hex');
    const version = `boa-${contentHash.slice(0, 16)}`;

    const pdfBuffer = await generateContractPdfBuffer({
      application,
      termsVersion,
      contentHash,
    });
    const stored = await storeEncryptedFile('contracts', pdfBuffer, 'pdf');

    try {
      const contract = await prisma.$transaction(async (tx) => {
        const saved = await tx.contract.upsert({
          where: { applicationId_version: { applicationId: application.id, version } },
          update: { storageKey: stored.storageKey, mimeType: 'application/pdf', termsVersion },
          create: {
            applicationId: application.id,
            version,
            termsVersion,
            mimeType: 'application/pdf',
            contentHash,
            storageKey: stored.storageKey,
          },
          include: { signature: true },
        });
        if (['DRAFT', 'IN_PROGRESS', 'PENDING_VERIFICATION', 'PENDING_ADVISOR', 'DOCUMENTS_TO_CORRECT'].includes(application.status)) {
          await tx.application.update({ where: { id: application.id }, data: { status: 'PENDING_SIGNATURE' } });
        }
        await logAudit({
          tx,
          actorId,
          applicationId: application.id,
          action: 'CONTRACT_PREPARED',
          details: { contractId: saved.id, version, contentHash, termsVersion },
          req,
        });
        return saved;
      });

      return {
        contract,
        plainText,
        legalNotice: 'Signature électronique simple (dessin à l’écran). Architecture prête pour raccordement ultérieur à un prestataire agréé (eIDAS / Loi 43-20).',
      };
    } catch (error) {
      await deleteStoredFile(stored.storageKey);
      throw error;
    }
  }

  async signContract({ application, contract, signatureData, user, req }) {
    const match = /^data:image\/png;base64,([A-Za-z0-9+/]+={0,2})$/.exec(signatureData);
    if (!match) {
      const err = new Error('La signature doit être une image PNG valide.');
      err.code = 'INVALID_SIGNATURE';
      err.status = 400;
      throw err;
    }

    const bytes = Buffer.from(match[1], 'base64');
    const dims = readPngDimensions(bytes);
    if (!dims || bytes.length < 150 || bytes.length > 1024 * 1024) {
      const err = new Error('Le tracé de signature est vide, invalide ou dépasse 1 Mo.');
      err.code = 'INVALID_SIGNATURE';
      err.status = 400;
      throw err;
    }

    const storedSig = await storeEncryptedFile('signatures', bytes, 'png');
    const signedAt = new Date();
    const imageHash = storedSig.sha256;
    const auditHash = createHash('sha256')
      .update(`${contract.contentHash}:${imageHash}:${signedAt.toISOString()}:${application.id}:${user.id}`)
      .digest('hex');

    let storedSignedPdf = null;
    try {
      const signerName = `${user.firstName} ${user.lastName}`.trim();
      const signatureMeta = {
        consentedAt: signedAt,
        signedAt,
        method: 'CANVAS_SIMPLE',
        provider: this.name,
        legalStatus: 'SIMPLE_NON_QUALIFIED',
        signerName,
        signerEmail: user.email,
        auditHash,
      };

      const signedPdfBuffer = await generateContractPdfBuffer({
        application,
        termsVersion: contract.termsVersion || '2026.1',
        contentHash: contract.contentHash,
        signature: signatureMeta,
        signaturePngBuffer: bytes,
      });
      const imageCount = (signedPdfBuffer.toString('latin1').match(/\/Subtype\s*\/Image/g) || []).length;
      if (imageCount < 2) {
        throw new Error('La signature n’a pas pu être intégrée dans le PDF généré.');
      }
      storedSignedPdf = await storeEncryptedFile('contracts', signedPdfBuffer, 'pdf');

      const result = await prisma.$transaction(async (tx) => {
        const savedSig = await tx.electronicSignature.create({
          data: {
            contractId: contract.id,
            signatureStorageKey: storedSig.storageKey,
            consentedAt: signedAt,
            signedAt,
            method: 'CANVAS_SIMPLE',
            provider: this.name,
            providerReference: `SIG-${auditHash.slice(0, 12).toUpperCase()}`,
            legalStatus: 'SIMPLE_NON_QUALIFIED',
            signerName,
            signerEmail: user.email,
            ipAddress: getClientIp(req),
            userAgent: (req.get?.('user-agent') || '').slice(0, 250) || null,
            auditHash,
          },
        });

        await tx.contract.update({
          where: { id: contract.id },
          data: { storageKey: storedSignedPdf.storageKey, mimeType: 'application/pdf' },
        });

        await tx.application.update({
          where: { id: application.id },
          data: { status: 'SUBMITTED', submittedAt: application.submittedAt || signedAt },
        });

        await createNotification({
          tx,
          userId: user.id,
          title: 'Demande soumise et contrat signé',
          message: `Votre dossier ${application.reference} et votre contrat signé ont été enregistrés. Une fois votre demande validée et votre compte ouvert, vous pourrez l’alimenter directement dans une agence BANK OF AFRICA.`,
        });

        await logAudit({
          tx,
          actorId: user.id,
          applicationId: application.id,
          action: 'CONTRACT_SIGNED',
          details: {
            contractId: contract.id,
            contractHash: contract.contentHash,
            signatureHash: imageHash,
            signatureDimensions: dims,
            auditHash,
            provider: this.name,
            legalStatus: 'SIMPLE_NON_QUALIFIED',
          },
          req,
        });

        return savedSig;
      });

      return result;
    } catch (error) {
      await deleteStoredFile(storedSig.storageKey);
      if (storedSignedPdf) await deleteStoredFile(storedSignedPdf.storageKey);
      throw error;
    }
  }

  async getContractPdfBuffer(contract, application) {
    if (contract.signature?.signatureStorageKey) {
      const sigPng = await readEncryptedFile(contract.signature.signatureStorageKey).catch(() => null);
      if (sigPng) {
        return generateContractPdfBuffer({
          application,
          termsVersion: contract.termsVersion || '2026.1',
          contentHash: contract.contentHash,
          signature: contract.signature,
          signaturePngBuffer: sigPng,
        });
      }
    }
    if (contract.storageKey) {
      try {
        return await readEncryptedFile(contract.storageKey);
      } catch {
        // Fallback to deterministic regeneration
      }
    }
    return generateContractPdfBuffer({
      application,
      termsVersion: contract.termsVersion || '2026.1',
      contentHash: contract.contentHash,
      signature: contract.signature || null,
      signaturePngBuffer: null,
    });
  }
}

class QualifiedProviderStub extends SignatureProvider {
  constructor() {
    super('EXTERNAL_QES_STUB');
  }
  async prepareContract() {
    throw new Error('Prestataire de signature électronique qualifiée externe non configuré.');
  }
}

function getSignatureProvider(name = process.env.SIGNATURE_PROVIDER || 'LOCAL_CANVAS') {
  if (name === 'EXTERNAL_QES_STUB') return new QualifiedProviderStub();
  return new LocalCanvasSignatureProvider();
}

module.exports = {
  SignatureProvider,
  LocalCanvasSignatureProvider,
  QualifiedProviderStub,
  getSignatureProvider,
  readPngDimensions,
};
