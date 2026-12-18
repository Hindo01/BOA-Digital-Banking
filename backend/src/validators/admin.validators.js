const { z } = require('zod');

const adminStatusUpdateSchema = z.object({
  status: z.enum([
    'SUBMITTED',
    'PENDING_VERIFICATION',
    'DOCUMENTS_TO_CORRECT',
    'PENDING_ADVISOR',
    'PENDING_SIGNATURE',
    'PENDING_DEPOSIT',
    'UNDER_REVIEW',
    'APPROVED',
    'REJECTED',
  ]),
  note: z.string().trim().max(1000).optional().default(''),
});

const kycReviewSchema = z.object({
  status: z.enum(['VERIFIED', 'MISMATCH_DETECTED', 'HUMAN_REVIEW_REQUIRED', 'REJECTED']),
  reviewNotes: z.string().trim().max(1000).optional().default(''),
});

const depositReconcileSchema = z.object({
  decision: z.enum(['VERIFICATION_IN_PROGRESS', 'CONFIRMED', 'REJECTED']),
  confirmedAmountMad: z.coerce.number().min(0).max(10000000).optional(),
  rejectionReason: z.string().trim().max(500).optional().default(''),
  notes: z.string().trim().max(500).optional().default(''),
});

const commentSchema = z.object({
  content: z.string().trim().min(2, 'Le commentaire est trop court.').max(2000),
});

const offerUpdateSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().min(5).max(500).optional(),
  targetAudience: z.string().trim().max(200).optional(),
  openingFeeMad: z.coerce.number().min(0).max(100000).optional(),
  monthlyFeeMad: z.coerce.number().min(0).max(100000).optional(),
  minInitialDepositMad: z.coerce.number().min(0).max(1000000).optional(),
  conditions: z.record(z.string(), z.unknown()).optional(),
  services: z.array(z.string().trim().min(1).max(200)).max(20).optional(),
  benefits: z.array(z.string().trim().min(1).max(200)).max(20).optional(),
  popular: z.boolean().optional(),
  active: z.boolean().optional(),
});

const bankConfigSchema = z.object({
  beneficiaryName: z.string().trim().max(160).nullable().optional(),
  bankName: z.string().trim().max(160).nullable().optional(),
  rib: z.string().trim().max(40).nullable().optional(),
  iban: z.string().trim().max(45).nullable().optional(),
  bic: z.string().trim().max(20).nullable().optional(),
  isOfficialConfigured: z.boolean().optional(),
  simulationEnabled: z.boolean().optional(),
  instructions: z.string().trim().max(1000).nullable().optional(),
});

module.exports = {
  adminStatusUpdateSchema,
  kycReviewSchema,
  depositReconcileSchema,
  commentSchema,
  offerUpdateSchema,
  bankConfigSchema,
};
