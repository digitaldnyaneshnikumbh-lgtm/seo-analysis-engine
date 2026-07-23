const { google } = require('googleapis');
const fs = require('fs');
const path = require('path');

const TOKENS_PATH = path.join(__dirname, '..', '..', 'data', 'google-tokens.json');

// These come from a Google Cloud project the site owner sets up - see setup docs.
// Never hardcode real credentials; this app fails gracefully (with a clear message)
// if they're missing rather than pretending to work.
const CLIENT_ID = process.env.GOOGLE_CLIENT_ID;
const CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET;
const REDIRECT_URI = process.env.GOOGLE_REDIRECT_URI; // e.g. https://your-app.onrender.com/auth/google/callback

const SCOPES = [
  'https://www.googleapis.com/auth/analytics.readonly',
  'https://www.googleapis.com/auth/webmasters.readonly'
];

function isConfigured() {
  return !!(CLIENT_ID && CLIENT_SECRET && REDIRECT_URI);
}

function getOAuthClient() {
  return new google.auth.OAuth2(CLIENT_ID, CLIENT_SECRET, REDIRECT_URI);
}

function getAuthUrl(userId) {
  const client = getOAuthClient();
  return client.generateAuthUrl({
    access_type: 'offline', // needed to get a refresh token, so we don't have to re-ask every hour
    prompt: 'consent',
    scope: SCOPES,
    state: userId // ties the callback back to which of our users is connecting
  });
}

async function exchangeCodeForTokens(code) {
  const client = getOAuthClient();
  const { tokens } = await client.getToken(code);
  return tokens; // { access_token, refresh_token, expiry_date, ... }
}

function ensureDb() {
  const dir = path.dirname(TOKENS_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(TOKENS_PATH)) fs.writeFileSync(TOKENS_PATH, '{}');
}

function saveTokens(userId, tokens) {
  ensureDb();
  const all = JSON.parse(fs.readFileSync(TOKENS_PATH, 'utf8'));
  all[userId] = tokens;
  fs.writeFileSync(TOKENS_PATH, JSON.stringify(all, null, 2));
}

function getTokens(userId) {
  ensureDb();
  const all = JSON.parse(fs.readFileSync(TOKENS_PATH, 'utf8'));
  return all[userId] || null;
}

function isConnected(userId) {
  return !!getTokens(userId);
}

/** Returns an authenticated client for this user, auto-refreshing the access token if needed. */
function getAuthedClientForUser(userId) {
  const tokens = getTokens(userId);
  if (!tokens) return null;
  const client = getOAuthClient();
  client.setCredentials(tokens);
  client.on('tokens', (newTokens) => {
    // googleapis calls this automatically when it refreshes an expired access token
    saveTokens(userId, { ...tokens, ...newTokens });
  });
  return client;
}

module.exports = { isConfigured, getAuthUrl, exchangeCodeForTokens, saveTokens, isConnected, getAuthedClientForUser };
