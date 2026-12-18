-- CreateEnum
CREATE TYPE "InitialDepositStatus" AS ENUM ('PENDING_TRANSFER', 'TRANSFER_DECLARED', 'VERIFICATION_IN_PROGRESS', 'CONFIRMED', 'REJECTED');

-- CreateEnum
CREATE TYPE "KycVerificationStatus" AS ENUM ('PENDING', 'AUTO_PASSED', 'MISMATCH_DETECTED', 'HUMAN_REVIEW_REQUIRED', 'VERIFIED', 'REJECTED');

-- AlterEnum
ALTER TYPE "ApplicationStatus" ADD VALUE 'SUBMITTED';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "DocumentType" ADD VALUE 'PASSPORT';
ALTER TYPE "DocumentType" ADD VALUE 'TRANSFER_PROOF';

-- AlterTable
ALTER TABLE "AccountType" ADD COLUMN     "allowedCardCodes" JSONB,
ADD COLUMN     "benefits" JSONB,
ADD COLUMN     "conditions" JSONB,
ADD COLUMN     "minInitialDepositMad" DECIMAL(10,2) NOT NULL DEFAULT 500,
ADD COLUMN     "monthlyFeeMad" DECIMAL(10,2) NOT NULL DEFAULT 0,
ADD COLUMN     "openingFeeMad" DECIMAL(10,2) NOT NULL DEFAULT 0,
ADD COLUMN     "popular" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "services" JSONB,
ADD COLUMN     "sortOrder" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "targetAudience" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "BankCard" ADD COLUMN     "features" JSONB,
ADD COLUMN     "isInternational" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "offerCodes" JSONB,
ADD COLUMN     "sortOrder" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Contract" ADD COLUMN     "mimeType" TEXT NOT NULL DEFAULT 'application/pdf',
ADD COLUMN     "termsVersion" TEXT NOT NULL DEFAULT '2026.1';

-- AlterTable
ALTER TABLE "ElectronicSignature" ADD COLUMN     "ipAddress" TEXT,
ADD COLUMN     "legalStatus" TEXT NOT NULL DEFAULT 'DEMO_NON_QUALIFIED',
ADD COLUMN     "provider" TEXT NOT NULL DEFAULT 'LOCAL_CANVAS',
ADD COLUMN     "providerReference" TEXT,
ADD COLUMN     "signerEmail" TEXT,
ADD COLUMN     "signerName" TEXT,
ADD COLUMN     "userAgent" TEXT;

-- AlterTable
ALTER TABLE "OcrResult" ADD COLUMN     "documentType" "DocumentType",
ADD COLUMN     "mismatches" JSONB,
ADD COLUMN     "needsHumanReview" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "rawText" TEXT,
ADD COLUMN     "reviewNotes" TEXT,
ADD COLUMN     "reviewerId" TEXT;

-- AlterTable
ALTER TABLE "PersonalInformation" ADD COLUMN     "country" TEXT DEFAULT 'Maroc',
ADD COLUMN     "email" TEXT,
ADD COLUMN     "gender" TEXT,
ADD COLUMN     "isPep" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "kycConsent" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "phone" TEXT,
ADD COLUMN     "taxResidenceCountry" TEXT,
ADD COLUMN     "taxResidency" TEXT,
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "usFatca" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "ProfessionalInformation" ADD COLUMN     "contractType" TEXT,
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateTable
CREATE TABLE "KycVerification" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "status" "KycVerificationStatus" NOT NULL DEFAULT 'PENDING',
    "ocrSummary" JSONB,
    "mismatches" JSONB,
    "requiresHumanReview" BOOLEAN NOT NULL DEFAULT false,
    "reviewerId" TEXT,
    "reviewNotes" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "KycVerification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentReference" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "referenceCode" TEXT NOT NULL,
    "expectedAmountMad" DECIMAL(12,2) NOT NULL,
    "expiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentReference_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InitialDeposit" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "paymentReferenceId" TEXT,
    "requiredAmountMad" DECIMAL(12,2) NOT NULL,
    "declaredAmountMad" DECIMAL(12,2),
    "confirmedAmountMad" DECIMAL(12,2),
    "status" "InitialDepositStatus" NOT NULL DEFAULT 'PENDING_TRANSFER',
    "mode" TEXT NOT NULL DEFAULT 'ACADEMIC_SIMULATION',
    "senderBankName" TEXT,
    "senderName" TEXT,
    "transferDate" TIMESTAMP(3),
    "proofDocumentId" TEXT,
    "providerName" TEXT NOT NULL DEFAULT 'ACADEMIC_SIMULATION',
    "providerReference" TEXT,
    "reconciledById" TEXT,
    "reconciledAt" TIMESTAMP(3),
    "rejectionReason" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InitialDeposit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BankTransferConfig" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "beneficiaryName" TEXT,
    "bankName" TEXT,
    "rib" TEXT,
    "iban" TEXT,
    "bic" TEXT,
    "isOfficialConfigured" BOOLEAN NOT NULL DEFAULT false,
    "simulationEnabled" BOOLEAN NOT NULL DEFAULT true,
    "instructions" TEXT,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BankTransferConfig_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApplicationComment" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "isInternal" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ApplicationComment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "KycVerification_applicationId_status_idx" ON "KycVerification"("applicationId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentReference_referenceCode_key" ON "PaymentReference"("referenceCode");

-- CreateIndex
CREATE INDEX "PaymentReference_applicationId_idx" ON "PaymentReference"("applicationId");

-- CreateIndex
CREATE UNIQUE INDEX "InitialDeposit_applicationId_key" ON "InitialDeposit"("applicationId");

-- CreateIndex
CREATE UNIQUE INDEX "InitialDeposit_paymentReferenceId_key" ON "InitialDeposit"("paymentReferenceId");

-- CreateIndex
CREATE INDEX "InitialDeposit_status_idx" ON "InitialDeposit"("status");

-- CreateIndex
CREATE INDEX "ApplicationComment_applicationId_createdAt_idx" ON "ApplicationComment"("applicationId", "createdAt");

-- AddForeignKey
ALTER TABLE "KycVerification" ADD CONSTRAINT "KycVerification_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentReference" ADD CONSTRAINT "PaymentReference_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InitialDeposit" ADD CONSTRAINT "InitialDeposit_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InitialDeposit" ADD CONSTRAINT "InitialDeposit_paymentReferenceId_fkey" FOREIGN KEY ("paymentReferenceId") REFERENCES "PaymentReference"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApplicationComment" ADD CONSTRAINT "ApplicationComment_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApplicationComment" ADD CONSTRAINT "ApplicationComment_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
