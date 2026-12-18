const { z } = require('zod');

const registerSchema = z.object({
  email: z.email().max(254).transform((value) => value.trim().toLowerCase()),
  phone: z.string().trim().min(8).max(24).optional().or(z.literal('')).transform((val) => (val ? val : undefined)),
  firstName: z.string().trim().min(1, 'Le prénom est obligatoire.').max(80),
  lastName: z.string().trim().min(1, 'Le nom est obligatoire.').max(80),
  password: z.string().min(12, 'Le mot de passe doit contenir au moins 12 caractères.').max(128),
  passwordConfirmation: z.string().min(12).max(128),
  termsAccepted: z.boolean(),
}).superRefine((value, context) => {
  if (value.password !== value.passwordConfirmation) {
    context.addIssue({ code: 'custom', path: ['passwordConfirmation'], message: 'Les mots de passe ne correspondent pas.' });
  }
  if (!value.termsAccepted) {
    context.addIssue({ code: 'custom', path: ['termsAccepted'], message: 'Vous devez accepter les conditions d’utilisation.' });
  }
});

const loginSchema = z.object({
  email: z.email().max(254).transform((value) => value.trim().toLowerCase()),
  password: z.string().min(1).max(128),
});

const forgotPasswordSchema = z.object({
  email: z.email().max(254).transform((value) => value.trim().toLowerCase()),
});

const resetPasswordSchema = z.object({
  token: z.string().regex(/^[a-f0-9]{64}$/i, 'Jeton invalide.'),
  password: z.string().min(12, 'Le mot de passe doit contenir au moins 12 caractères.').max(128),
});

module.exports = {
  registerSchema,
  loginSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
};
