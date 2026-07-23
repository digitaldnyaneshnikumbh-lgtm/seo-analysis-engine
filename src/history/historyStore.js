const fs = require('fs');
const path = require('path');

const DB_PATH = path.join(__dirname, '..', '..', 'data', 'history.json');

function ensureDb() {
  const dir = path.dirname(DB_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(DB_PATH)) fs.writeFileSync(DB_PATH, '[]');
}

function readAll() {
  ensureDb();
  return JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
}

function writeAll(entries) {
  ensureDb();
  fs.writeFileSync(DB_PATH, JSON.stringify(entries, null, 2));
}

/** Records one real scan result. Called automatically after every logged-in analysis run. */
function addEntry(userId, url, coreScore) {
  const entries = readAll();
  entries.push({ userId, url, coreScore, timestamp: new Date().toISOString() });
  writeAll(entries);
}

/** Returns this user's past scans for a specific URL, oldest first. */
function getHistory(userId, url) {
  return readAll()
    .filter(e => e.userId === userId && e.url === url)
    .sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
}

module.exports = { addEntry, getHistory };
