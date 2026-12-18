const { z } = require('zod');

const createApplicationSchema = z.object({
  accountCode: z.string().trim().min(1).max(40),
  cardCode: z.string().trim().min(1).max(40).optional(),
});

const personalInfoSchema = z.object({
  firstName: z.string().trim().min(1, 'Le prénom est obligatoire.').max(80),
  lastName: z.string().trim().min(1, 'Le nom est obligatoire.').max(80),
  dateOfBirth: z.iso.date('Date de naissance invalide (AAAA-MM-JJ).'),
  placeOfBirth: z.string().trim().min(1, 'Le lieu de naissance est obligatoire.').max(100),
  nationality: z.string().trim().min(1, 'La nationalité est obligatoire.').max(80),
  gender: z.enum(['M', 'F', 'AUTRE', 'NON_SPECIFIE']).optional().default('NON_SPECIFIE'),
  nationalId: z.string().trim().min(4, 'Numéro de pièce d’identité invalide.').max(40),
  maritalStatus: z.string().trim().min(1, 'La situation familiale est obligatoire.').max(40),
  email: z.email('Adresse e-mail invalide.').max(254),
  phone: z.string().trim().min(8, 'Numéro de téléphone invalide.').max(24),
  address: z.string().trim().min(5, 'L’adresse complète est obligatoire.').max(220),
  city: z.string().trim().min(1, 'La ville est obligatoire.').max(100),
  postalCode: z.string().trim().max(20).optional().default(''),
  country: z.string().trim().min(1, 'Le pays est obligatoire.').max(80).default('Maroc'),
  taxResidency: z.string().trim().min(1).max(80).optional().default('Résident fiscal au Maroc'),
  taxResidenceCountry: z.string().trim().min(1).max(80).optional().default('Maroc'),
  isPep: z.boolean().optional().default(false),
  usFatca: z.boolean().optional().default(false),
  kycConsent: z.boolean().optional().default(true),
}).superRefine((val, ctx) => {
  const dob = new Date(`${val.dateOfBirth}T00:00:00.000Z`);
  const ageMs = Date.now() - dob.getTime();
  const ageYears = ageMs / (365.25 * 24 * 60 * 60 * 1000);
  if (Number.isNaN(ageYears) || ageYears < 18 || ageYears > 115) {
    ctx.addIssue({ code: 'custom', path: ['dateOfBirth'], message: 'Le demandeur doit être majeur (18 ans minimum).' });
  }
});

const professionalInfoSchema = z.object({
  employmentStatus: z.string().trim().min(1, 'La situation professionnelle est obligatoire.').max(60),
  contractType: z.string().trim().max(60).optional().default('Non applicable'),
  occupation: z.string().trim().min(1, 'La profession est obligatoire.').max(120),
  employer: z.string().trim().max(160).optional().default(''),
  sector: z.string().trim().min(1, 'Le secteur d’activité est obligatoire.').max(100),
  monthlyIncomeMad: z.coerce.number().min(0).max(10000000).optional(),
  monthlyIncomeRange: z.string().trim().min(1, 'La tranche de revenu est obligatoire.').max(50),
  incomeSource: z.string().trim().min(1, 'La source principale de revenus est obligatoire.').max(160),
  purpose: z.string().trim().min(1, 'L’objet du compte est obligatoire.').max(160),
  fundsOrigin: z.string().trim().min(1, 'L’origine des fonds est obligatoire.').max(160),
});

const documentTypeSchema = z.enum([
  'ID_FRONT',
  'ID_BACK',
  'PASSPORT',
  'ADDRESS_PROOF',
  'INCOME_PROOF',
  'PROFESSIONAL',
  'TRANSFER_PROOF',
]);

const ocrVerifySchema = z.object({
  documentId: z.string().trim().min(1).max(60).optional(),
  rawText: z.string().max(25000).optional(),
  confidence: z.coerce.number().min(0).max(100).optional(),
  runServerOcr: z.boolean().optional().default(false),
});

const signatureSchema = z.object({
  contractId: z.string().min(1).max(60),
  consent: z.literal(true),
  intentConfirmed: z.literal(true).optional(),
  signatureData: z.string().max(1500000),
});

const declareDepositSchema = z.object({
  declaredAmountMad: z.coerce.number().min(1).max(10000000),
  senderBankName: z.string().trim().min(2, 'Le nom de la banque émettrice est requis.').max(120),
  senderName: z.string().trim().min(2, 'Le nom de l’émetteur du virement est requis.').max(120),
  transferDate: z.string().trim().max(40).optional(),
  proofDocumentId: z.string().trim().max(60).optional(),
  notes: z.string().trim().max(500).optional(),
});

module.exports = {
  createApplicationSchema,
  personalInfoSchema,
  professionalInfoSchema,
  documentTypeSchema,
  ocrVerifySchema,
  signatureSchema,
  declareDepositSchema,
};
