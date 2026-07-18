const fs = require('fs');
const path = require('path');

const DB_PATH = path.join(__dirname, '..', '..', 'data', 'users.json');

function ensureDb() {
  const dir = path.dirname(DB_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(DB_PATH)) fs.writeFileSync(DB_PATH, '[]');
}

function readUsers() {
  ensureDb();
  return JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
}

function writeUsers(users) {
  ensureDb();
  fs.writeFileSync(DB_PATH, JSON.stringify(users, null, 2));
}

function findByEmail(email) {
  return readUsers().find(u => u.email === email.toLowerCase());
}

function createUser({ email, passwordHash }) {
  const users = readUsers();
  const user = { id: Date.now().toString(36), email: email.toLowerCase(), passwordHash, createdAt: new Date().toISOString() };
  users.push(user);
  writeUsers(users);
  return user;
}

module.exports = { findByEmail, createUser };
