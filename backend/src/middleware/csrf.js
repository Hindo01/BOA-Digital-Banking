function verifyCsrf(req, res, next) {
  const cookie = req.cookies?.['boa.csrf'];
  const header = req.get('x-csrf-token');
  const sessionToken = req.session?.csrfToken;
  if (!cookie || !header || !sessionToken || cookie !== header || header !== sessionToken) {
    return res.status(403).json({
      error: {
        code: 'CSRF_INVALID',
        message: 'Jeton de sécurité absent ou invalide. Rechargez la page puis réessayez.',
      },
    });
  }
  next();
}

module.exports = { verifyCsrf };
