const ADMIN_SECRET = process.env.ADMIN_SECRET;

/**
 * Protects admin-only routes with a secret the site owner sets via environment variable.
 * Deliberately separate from regular user auth - a compromised user account should never
 * be able to see the full user list.
 */
function requireAdmin(req, res, next) {
  if (!ADMIN_SECRET) {
    return res.status(503).json({ error: 'Admin access is not configured. Set ADMIN_SECRET as an environment variable to enable this.' });
  }
  const provided = req.headers['x-admin-secret'];
  if (provided !== ADMIN_SECRET) {
    return res.status(401).json({ error: 'Invalid or missing admin secret.' });
  }
  next();
}

module.exports = { requireAdmin };
