function requireAuth(req, res, next) {
  if (!req.session.user) return res.status(401).json({ error: { code: 'UNAUTHENTICATED', message: 'Connexion requise.' } });
  next();
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.session.user || !roles.includes(req.session.user.role)) {
      return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Accès non autorisé.' } });
    }
    next();
  };
}

module.exports = { requireAuth, requireRole };
