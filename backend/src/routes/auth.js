const { Router } = require('express');
const bcrypt = require('bcrypt');
const { randomBytes, randomInt, createHash, timingSafeEqual } = require('node:crypto');
const { z } = require('zod');
const { rateLimit } = require('express-rate-limit');
const prisma = require('../config/prisma');
const { verifyCsrf } = require('../middleware/csrf');
const { requireAuth } = require('../middleware/auth');
const { logAudit } = require('../services/audit.service');
const { createNotification } = require('../services/notification.service');
const { deliveryReady, publicDeliveryError, sendOtp, sendPasswordResetLink } = require('../services/otp-delivery');
const { getSmtpConfig } = require('../services/smtp-config');
const {
  registerSchema,
  loginSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
} = require('../validators/auth.validators');

const router = Router();

const otpRequestLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false });
const authAttemptLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: 'draft-8', legacyHeaders: false });
const passwordResetRequestLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false });
const passwordResetCompleteLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 12, standardHeaders: 'draft-8', legacyHeaders: false });

function publicUser(user) {
  return {
    id: user.id,
    email: user.email,
    phone: user.phone || null,
    firstName: user.firstName,
    lastName: user.lastName,
    role: user.role,
    emailVerifiedAt: user.emailVerifiedAt || null,
  };
}

function establishSession(req, res, user, status, next) {
  req.session.regenerate((error) => {
    if (error) return next(error);
    req.session.user = { id: user.id, role: user.role };
    req.session.csrfToken = randomBytes(32).toString('hex');
    req.session.save((saveError) => {
      if (saveError) return next(saveError);
      res.cookie('boa.csrf', req.session.csrfToken, {
        httpOnly: false,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'strict',
        path: '/',
      });
      res.status(status).json({ user: publicUser(user), csrfToken: req.session.csrfToken });
    });
  });
}

router.get('/csrf', (req, res) => {
  const token = randomBytes(32).toString('hex');
  req.session.csrfToken = token;
  res.cookie('boa.csrf', token, {
    httpOnly: false,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
  });
  res.json({ csrfToken: token });
});

router.post('/register', authAttemptLimiter, verifyCsrf, async (req, res, next) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return res.status(400).json({
      error: {
        code: 'INVALID_INPUT',
        message: issue?.message || 'Vérifiez les champs obligatoires et le format de votre adresse e-mail.',
        details: parsed.error.issues,
      },
    });
  }

  try {
    const { email, phone, firstName, lastName, password } = parsed.data;
    const orClauses = [{ email }];
    if (phone) orClauses.push({ phone });
    const existing = await prisma.user.findFirst({ where: { OR: orClauses } });

    if (existing?.email === email) {
      return res.status(409).json({
        error: {
          code: 'ACCOUNT_EXISTS',
          message: 'Cette adresse e-mail possède déjà un compte. Connectez-vous ou réinitialisez votre mot de passe.',
        },
      });
    }
    if (phone && existing?.phone === phone) {
      return res.status(409).json({
        error: {
          code: 'PHONE_EXISTS',
          message: 'Un compte existe déjà avec ce numéro de téléphone. Connectez-vous avec l’adresse e-mail associée.',
        },
      });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const user = await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: { email, phone: phone || null, firstName, lastName, passwordHash },
      });
      await createNotification({
        tx,
        userId: created.id,
        title: 'Bienvenue sur BOA Digital Banking (Prototype)',
        message: 'Votre espace personnel a été créé. Vous pouvez maintenant choisir votre offre et compléter votre dossier de pré-ouverture.',
      });
      await logAudit({
        tx,
        actorId: created.id,
        action: 'USER_REGISTERED',
        details: { role: created.role },
        req,
      });
      return created;
    });

    establishSession(req, res, user, 201, next);
  } catch (err) {
    if (err.code === 'P2002') {
      const target = err.meta?.target;
      const emailConflict = Array.isArray(target) ? target.includes('email') : String(target || '').includes('email');
      if (emailConflict) {
        return res.status(409).json({
          error: {
            code: 'ACCOUNT_EXISTS',
            message: 'Cette adresse e-mail possède déjà un compte. Connectez-vous ou réinitialisez votre mot de passe.',
          },
        });
      }
      return res.status(409).json({
        error: {
          code: 'PHONE_EXISTS',
          message: 'Un compte existe déjà avec ce numéro de téléphone.',
        },
      });
    }
    next(err);
  }
});

router.post('/login', authAttemptLimiter, verifyCsrf, async (req, res, next) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'Saisissez un e-mail et un mot de passe valides.', details: parsed.error.issues } });
  }
  try {
    const user = await prisma.user.findUnique({ where: { email: parsed.data.email } });
    const valid = user && await bcrypt.compare(parsed.data.password, user.passwordHash);
    if (!valid) {
      await logAudit({
        actorId: user?.id || null,
        action: 'LOGIN_FAILED',
        details: { email: parsed.data.email },
        req,
      }).catch(() => {});
      return res.status(401).json({ error: { code: 'INVALID_CREDENTIALS', message: 'Identifiants incorrects.' } });
    }
    await logAudit({ actorId: user.id, action: 'USER_LOGGED_IN', details: { role: user.role }, req }).catch(() => {});
    establishSession(req, res, user, 200, next);
  } catch (err) {
    next(err);
  }
});

router.post('/verify-email/request', requireAuth, otpRequestLimiter, verifyCsrf, async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.session.user.id } });
    if (!user) return res.status(401).json({ error: { code: 'UNAUTHENTICATED', message: 'Connexion requise.' } });
    if (user.emailVerifiedAt) {
      return res.json({ alreadyVerified: true, message: 'Votre adresse e-mail est déjà vérifiée.' });
    }

    const token = randomBytes(32).toString('hex');
    const tokenHash = createHash('sha256').update(token).digest('hex');

    await prisma.otpChallenge.updateMany({
      where: { userId: user.id, channel: 'email_verification_link', consumedAt: null },
      data: { consumedAt: new Date() },
    });

    await prisma.otpChallenge.create({
      data: {
        userId: user.id,
        channel: 'email_verification_link',
        codeHash: tokenHash,
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      },
    });

    const localDevelopment = process.env.NODE_ENV !== 'production' && process.env.DEV_USE_SMTP_FOR_PASSWORD_RESET !== 'true';
    const frontendOrigin = process.env.FRONTEND_ORIGIN || 'http://localhost:5500';
    const verifyUrl = new URL('/frontend/pages/login.html', frontendOrigin);
    verifyUrl.searchParams.set('verifyEmailToken', token);

    if (localDevelopment || !deliveryReady('email')) {
      await logAudit({ actorId: user.id, action: 'EMAIL_VERIFICATION_LOCAL_TOKEN_ISSUED', req });
      return res.json({
        sent: false,
        mode: 'local-development',
        message: 'Lien sécurisé généré localement (SMTP non requis en développement).',
        developmentToken: process.env.NODE_ENV !== 'production' ? token : undefined,
        developmentVerificationUrl: process.env.NODE_ENV !== 'production' ? verifyUrl.href : undefined,
      });
    }

    try {
      const nodemailer = require('nodemailer');
      const config = getSmtpConfig();
      const transport = nodemailer.createTransport({
        host: config.host,
        port: config.port,
        secure: config.secure,
        requireTLS: config.requireTLS,
        auth: config.auth,
      });
      await transport.sendMail({
        from: config.from,
        to: user.email,
        subject: 'Confirmation de votre adresse e-mail — BOA Digital Banking',
        text: `Confirmez votre adresse e-mail en ouvrant ce lien sécurisé (valable 24 heures) : ${verifyUrl.href}`,
      });
      await logAudit({ actorId: user.id, action: 'EMAIL_VERIFICATION_LINK_SENT', req });
      return res.json({ sent: true, message: 'Un lien de confirmation a été envoyé à votre adresse e-mail.' });
    } catch (deliveryError) {
      await logAudit({ actorId: user.id, action: 'EMAIL_VERIFICATION_SEND_FAILED', details: { code: deliveryError.code || 'UNKNOWN' }, req });
      return res.status(502).json({ error: publicDeliveryError(deliveryError, 'email') });
    }
  } catch (err) {
    next(err);
  }
});

router.post('/verify-email/confirm', otpRequestLimiter, verifyCsrf, async (req, res, next) => {
  const parsed = z.object({ token: z.string().regex(/^[a-f0-9]{64}$/i) }).safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'Lien de confirmation invalide.' } });
  }
  try {
    const submittedHash = createHash('sha256').update(parsed.data.token).digest('hex');
    const result = await prisma.$transaction(async (tx) => {
      const challenge = await tx.otpChallenge.findFirst({
        where: { channel: 'email_verification_link', codeHash: submittedHash, consumedAt: null, expiresAt: { gt: new Date() } },
        orderBy: { createdAt: 'desc' },
      });
      if (!challenge) return null;
      const now = new Date();
      await tx.otpChallenge.update({ where: { id: challenge.id }, data: { consumedAt: now } });
      await tx.user.update({ where: { id: challenge.userId }, data: { emailVerifiedAt: now } });
      await logAudit({ tx, actorId: challenge.userId, action: 'EMAIL_VERIFIED', req });
      return challenge.userId;
    });

    if (!result) {
      return res.status(400).json({ error: { code: 'TOKEN_INVALID', message: 'Lien expiré ou déjà utilisé.' } });
    }
    res.json({ verified: true, message: 'Adresse e-mail confirmée avec succès.' });
  } catch (err) {
    next(err);
  }
});

router.post('/otp/request', otpRequestLimiter, verifyCsrf, async (req, res, next) => {
  if (!req.session.user) return res.status(401).json({ error: { code: 'UNAUTHENTICATED', message: 'Créez votre compte avant de demander un code.' } });
  const parsed = z.object({ channel: z.enum(['email', 'phone']) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'Canal OTP invalide.' } });
  try {
    const user = await prisma.user.findUnique({ where: { id: req.session.user.id } });
    if (!user || (parsed.data.channel === 'phone' && !user.phone)) {
      return res.status(400).json({ error: { code: 'CONTACT_MISSING', message: 'Ajoutez un numéro de téléphone pour ce canal.' } });
    }
    const code = String(randomInt(0, 1000000)).padStart(6, '0');
    await prisma.otpChallenge.updateMany({ where: { userId: user.id, channel: parsed.data.channel, consumedAt: null }, data: { consumedAt: new Date() } });
    const challenge = await prisma.otpChallenge.create({
      data: { userId: user.id, channel: parsed.data.channel, codeHash: await bcrypt.hash(code, 10), expiresAt: new Date(Date.now() + 5 * 60 * 1000) },
    });
    try {
      const destination = parsed.data.channel === 'email' ? user.email : user.phone;
      await sendOtp({ channel: parsed.data.channel, destination, code });
      res.json({ sent: true, channel: parsed.data.channel, message: parsed.data.channel === 'email' ? 'Code envoyé par e-mail.' : 'Code envoyé par SMS.' });
    } catch (deliveryError) {
      await prisma.otpChallenge.update({ where: { id: challenge.id }, data: { consumedAt: new Date() } });
      if (deliveryError.code === 'OTP_PHONE_FORMAT') return res.status(400).json({ error: { code: deliveryError.code, message: deliveryError.message } });
      if (deliveryError.code === 'OTP_PROVIDER_MISSING') return res.status(503).json({ error: { code: deliveryError.code, message: deliveryError.message } });
      return res.status(502).json({ error: publicDeliveryError(deliveryError, parsed.data.channel) });
    }
  } catch (err) { next(err); }
});

router.post('/otp/verify', otpRequestLimiter, verifyCsrf, async (req, res, next) => {
  if (!req.session.user) return res.status(401).json({ error: { code: 'UNAUTHENTICATED', message: 'Connexion requise.' } });
  const parsed = z.object({ channel: z.enum(['email', 'phone']), code: z.string().regex(/^\d{6}$/) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'Saisissez un code à six chiffres.' } });
  try {
    const challenge = await prisma.otpChallenge.findFirst({
      where: { userId: req.session.user.id, channel: parsed.data.channel, consumedAt: null, expiresAt: { gt: new Date() }, attempts: { lt: 5 } },
      orderBy: { createdAt: 'desc' },
    });
    if (!challenge) return res.status(400).json({ error: { code: 'OTP_EXPIRED', message: 'Code expiré ou non demandé.' } });
    const matches = await bcrypt.compare(parsed.data.code, challenge.codeHash);
    if (!matches) {
      await prisma.otpChallenge.update({ where: { id: challenge.id }, data: { attempts: { increment: 1 } } });
      return res.status(400).json({ error: { code: 'OTP_INVALID', message: 'Code incorrect.' } });
    }
    const now = new Date();
    await prisma.$transaction([
      prisma.otpChallenge.update({ where: { id: challenge.id }, data: { consumedAt: now } }),
      prisma.user.update({ where: { id: req.session.user.id }, data: parsed.data.channel === 'email' ? { emailVerifiedAt: now } : { phoneVerifiedAt: now } }),
      prisma.auditLog.create({ data: { actorId: req.session.user.id, action: 'OTP_CONTACT_VERIFIED', details: { channel: parsed.data.channel } } }),
    ]);
    res.json({ verified: true, channel: parsed.data.channel });
  } catch (err) { next(err); }
});

async function requestPasswordReset(req, res, next) {
  const parsed = forgotPasswordSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'Adresse e-mail invalide.' } });
  const localDevelopment = process.env.NODE_ENV === 'development' && process.env.DEV_USE_SMTP_FOR_PASSWORD_RESET !== 'true';
  if (!deliveryReady('email') && !localDevelopment) {
    return res.status(503).json({
      error: {
        code: 'RECOVERY_UNAVAILABLE',
        message: 'La récupération par e-mail est temporairement indisponible. Réessayez plus tard ou contactez l’assistance.',
      },
    });
  }
  try {
    const user = await prisma.user.findUnique({ where: { email: parsed.data.email } });
    if (!user) {
      return res.json({ message: 'Si un compte correspond à cette adresse, une instruction de récupération sera envoyée.' });
    }
    const token = randomBytes(32).toString('hex');
    const tokenHash = createHash('sha256').update(token).digest('hex');
    await prisma.otpChallenge.updateMany({
      where: { userId: user.id, channel: 'password_reset_link', consumedAt: null },
      data: { consumedAt: new Date() },
    });
    const challenge = await prisma.otpChallenge.create({
      data: {
        userId: user.id,
        channel: 'password_reset_link',
        codeHash: tokenHash,
        expiresAt: new Date(Date.now() + 15 * 60 * 1000),
      },
    });
    if (localDevelopment) {
      await logAudit({ actorId: user.id, action: 'PASSWORD_RESET_LOCAL_TOKEN_ISSUED', req });
      return res.json({
        message: 'Mode développement local : utilisez le jeton ci-dessous pour définir un nouveau mot de passe (valable 15 minutes, usage unique).',
        developmentToken: token,
      });
    }
    try {
      await sendPasswordResetLink({ destination: user.email, token });
    } catch (deliveryError) {
      await prisma.otpChallenge.update({ where: { id: challenge.id }, data: { consumedAt: new Date() } });
      return res.status(deliveryError.code === 'OTP_PROVIDER_MISSING' ? 503 : 502).json({ error: publicDeliveryError(deliveryError, 'email') });
    }
    await logAudit({ actorId: user.id, action: 'PASSWORD_RESET_LINK_REQUESTED', req });
    res.json({ message: 'Si un compte correspond à cette adresse, un lien de réinitialisation a été envoyé par e-mail. Il expire dans 15 minutes.' });
  } catch (err) {
    next(err);
  }
}

router.post('/forgot-password', passwordResetRequestLimiter, verifyCsrf, requestPasswordReset);
router.post('/password-reset/request', passwordResetRequestLimiter, verifyCsrf, requestPasswordReset);

async function completePasswordReset(req, res, next) {
  const parsed = resetPasswordSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'Jeton de récupération ou nouveau mot de passe invalide.' } });
  try {
    const newPasswordHash = await bcrypt.hash(parsed.data.password, 12);
    const submittedHash = Buffer.from(createHash('sha256').update(parsed.data.token).digest('hex'), 'hex');
    const result = await prisma.$transaction(async (tx) => {
      const challenges = await tx.$queryRaw`
        SELECT id, "userId", "codeHash", attempts, "expiresAt", "consumedAt"
        FROM "OtpChallenge"
        WHERE channel = 'password_reset_link' AND "codeHash" = ${submittedHash.toString('hex')}
        ORDER BY "createdAt" DESC
        LIMIT 1
        FOR UPDATE
      `;
      const challenge = challenges[0];
      if (!challenge || challenge.consumedAt || challenge.expiresAt <= new Date() || challenge.attempts >= 5) return 'expired';
      const storedHash = Buffer.from(challenge.codeHash, 'hex');
      const matches = storedHash.length === submittedHash.length && timingSafeEqual(storedHash, submittedHash);
      if (!matches) {
        await tx.otpChallenge.update({ where: { id: challenge.id }, data: { attempts: { increment: 1 } } });
        return 'invalid';
      }
      const now = new Date();
      await tx.otpChallenge.update({ where: { id: challenge.id }, data: { consumedAt: now } });
      await tx.user.update({ where: { id: challenge.userId }, data: { passwordHash: newPasswordHash } });
      await tx.$executeRaw`DELETE FROM http_sessions WHERE sess->'user'->>'id' = ${challenge.userId}`;
      await logAudit({ tx, actorId: challenge.userId, action: 'PASSWORD_RESET_COMPLETED', req });
      return 'complete';
    });
    if (result !== 'complete') return res.status(400).json({ error: { code: 'RESET_INVALID', message: 'Lien invalide, expiré ou déjà utilisé.' } });
    res.json({ reset: true, message: 'Mot de passe modifié. Vous pouvez vous connecter.' });
  } catch (err) {
    next(err);
  }
}

router.post('/reset-password', passwordResetCompleteLimiter, verifyCsrf, completePasswordReset);
router.post('/password-reset/complete', passwordResetCompleteLimiter, verifyCsrf, completePasswordReset);

router.get('/me', async (req, res, next) => {
  if (!req.session.user?.id) return res.status(401).json({ error: { code: 'UNAUTHENTICATED', message: 'Connexion requise.' } });
  try {
    const [user, unreadNotifications] = await Promise.all([
      prisma.user.findUnique({
        where: { id: req.session.user.id },
        select: { id: true, email: true, phone: true, firstName: true, lastName: true, role: true, emailVerifiedAt: true },
      }),
      prisma.notification.count({ where: { userId: req.session.user.id, readAt: null } }),
    ]);
    if (!user) return req.session.destroy(() => res.status(401).json({ error: { code: 'UNAUTHENTICATED', message: 'Connexion requise.' } }));
    req.session.user.role = user.role;
    if (!req.session.csrfToken) {
      req.session.csrfToken = randomBytes(32).toString('hex');
      res.cookie('boa.csrf', req.session.csrfToken, {
        httpOnly: false,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'strict',
        path: '/',
      });
    }
    res.json({ user: publicUser(user), unreadNotifications, csrfToken: req.session.csrfToken });
  } catch (err) {
    next(err);
  }
});

router.get('/profile', requireAuth, async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.session.user.id },
      select: {
        id: true,
        email: true,
        phone: true,
        firstName: true,
        lastName: true,
        role: true,
        emailVerifiedAt: true,
        createdAt: true,
        applications: {
          orderBy: { updatedAt: 'desc' },
          take: 1,
          select: {
            personalInformation: {
              select: {
                gender: true,
                dateOfBirth: true,
                placeOfBirth: true,
                nationality: true,
                maritalStatus: true,
                address: true,
                city: true,
                postalCode: true,
                country: true,
                phone: true,
                email: true,
                taxResidency: true,
                taxResidenceCountry: true,
              },
            },
          },
        },
      },
    });
    if (!user) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Utilisateur introuvable.' } });
    const latestPersonal = user.applications?.[0]?.personalInformation || null;
    res.json({
      profile: {
        id: user.id,
        email: user.email,
        phone: user.phone || latestPersonal?.phone || '',
        firstName: user.firstName,
        lastName: user.lastName,
        role: user.role,
        emailVerifiedAt: user.emailVerifiedAt,
        createdAt: user.createdAt,
        latestPersonal,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.patch('/profile', requireAuth, verifyCsrf, async (req, res, next) => {
  const parsed = z.object({
    firstName: z.string().trim().min(1).max(80),
    lastName: z.string().trim().min(1).max(80),
    phone: z.string().trim().min(8).max(24).optional().or(z.literal('')).transform((v) => (v ? v : null)),
  }).safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'Vérifiez vos nom, prénom et téléphone.' } });
  }
  try {
    const updated = await prisma.$transaction(async (tx) => {
      const saved = await tx.user.update({
        where: { id: req.session.user.id },
        data: {
          firstName: parsed.data.firstName,
          lastName: parsed.data.lastName,
          phone: parsed.data.phone,
        },
        select: { id: true, email: true, phone: true, firstName: true, lastName: true, role: true, emailVerifiedAt: true },
      });
      await logAudit({
        tx,
        actorId: req.session.user.id,
        action: 'PROFILE_UPDATED',
        req,
      });
      return saved;
    });
    res.json({ user: publicUser(updated) });
  } catch (err) {
    if (err.code === 'P2002') {
      return res.status(409).json({ error: { code: 'PHONE_EXISTS', message: 'Ce numéro de téléphone est déjà associé à un autre compte.' } });
    }
    next(err);
  }
});

router.post('/logout', verifyCsrf, (req, res, next) => {
  const actorId = req.session?.user?.id || null;
  req.session.destroy(async (error) => {
    if (error) return next(error);
    if (actorId) await logAudit({ actorId, action: 'USER_LOGGED_OUT', req }).catch(() => {});
    res.clearCookie('boa.sid', { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/' });
    res.clearCookie('boa.csrf', { secure: process.env.NODE_ENV === 'production', sameSite: 'strict', path: '/' });
    res.status(204).end();
  });
});

module.exports = router;
module.exports.schemas = { registerSchema, loginSchema };
