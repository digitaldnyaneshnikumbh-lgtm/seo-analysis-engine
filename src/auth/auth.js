const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { findByEmail, createUser } = require('./userStore');

// In production this must come from an environment variable, never hardcoded.
const JWT_SECRET = process.env.JWT_SECRET || 'dev-only-secret-change-me';
const TOKEN_TTL = '7d';

async function register(email, password) {
  if (!email || !password || password.length < 8) {
    return { error: 'Email and a password of at least 8 characters are required.' };
  }
  if (findByEmail(email)) {
    return { error: 'An account with this email already exists.' };
  }
  const passwordHash = await bcrypt.hash(password, 10);
  const user = createUser({ email, passwordHash });
  return { token: signToken(user), email: user.email };
}

async function login(email, password) {
  const user = findByEmail(email || '');
  if (!user) return { error: 'Invalid email or password.' };
  const valid = await bcrypt.compare(password || '', user.passwordHash);
  if (!valid) return { error: 'Invalid email or password.' };
  return { token: signToken(user), email: user.email };
}

function signToken(user) {
  return jwt.sign({ sub: user.id, email: user.email }, JWT_SECRET, { expiresIn: TOKEN_TTL });
}

/** Express middleware - requires a valid Bearer token, attaches req.user. */
function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Missing bearer token.' });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch (_) {
    return res.status(401).json({ error: 'Invalid or expired token.' });
  }
}

/** Like requireAuth, but never blocks the request - just attaches req.user if a valid token happens to be present. */
function optionalAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (token) {
    try { req.user = jwt.verify(token, JWT_SECRET); } catch (_) { /* ignore invalid token, proceed unauthenticated */ }
  }
  next();
}

module.exports = { register, login, requireAuth, optionalAuth };
