// Appli sport — serveur sans dépendance externe (Node 22.13 ou plus récent).
// Comptes séparés, données dans un fichier SQLite, photos privées sur disque.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(ROOT, 'data'));
const PUBLIC_DIR = path.join(ROOT, 'public');
const INVITE_CODE = process.env.INVITE_CODE || '';
const SECURE_COOKIE = process.env.SECURE_COOKIE !== 'false';
const SESSION_DAYS = 90;
const MAX_JSON = 1_000_000;
const MAX_PHOTO = 4_000_000;
const KINDS = new Set(['workout', 'measure', 'review']);

if (!INVITE_CODE || INVITE_CODE.length < 6) {
  console.error('INVITE_CODE manquant ou trop court (6 caractères minimum). Voir .env.example.');
  process.exit(1);
}

fs.mkdirSync(path.join(DATA_DIR, 'photos'), { recursive: true });
const db = new DatabaseSync(path.join(DATA_DIR, 'appli.db'));
db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  pass TEXT NOT NULL,
  created TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS tokens (
  hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  data TEXT NOT NULL,
  updated TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS entries (
  id TEXT NOT NULL,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  date TEXT NOT NULL,
  data TEXT NOT NULL,
  updated TEXT NOT NULL,
  PRIMARY KEY (user_id, id)
);
CREATE INDEX IF NOT EXISTS entries_user_kind ON entries(user_id, kind, date);
CREATE TABLE IF NOT EXISTS photos (
  id TEXT NOT NULL,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  pose TEXT NOT NULL,
  created TEXT NOT NULL,
  PRIMARY KEY (user_id, id)
);
`);

// ---------- outils ----------
const now = () => new Date().toISOString();
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const isId = (s) => typeof s === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(s);
const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);

function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  const h = crypto.scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 }).toString('hex');
  return `${salt}:${h}`;
}
function checkPassword(pw, stored) {
  const [salt, h] = stored.split(':');
  const test = crypto.scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 });
  return crypto.timingSafeEqual(test, Buffer.from(h, 'hex'));
}

const attempts = new Map();
function limited(ip, max = 10, windowMs = 15 * 60_000) {
  const t = Date.now();
  const list = (attempts.get(ip) || []).filter((x) => t - x < windowMs);
  list.push(t);
  attempts.set(ip, list);
  return list.length > max;
}

function send(res, status, body, headers = {}) {
  const isBuf = Buffer.isBuffer(body);
  const payload = isBuf ? body : JSON.stringify(body === undefined ? {} : body);
  res.writeHead(status, {
    'Content-Type': isBuf ? headers['Content-Type'] : 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(payload);
}
const fail = (res, status, message) => send(res, status, { error: message });

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(Object.assign(new Error('Trop volumineux'), { status: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
async function readJson(req) {
  const buf = await readBody(req, MAX_JSON);
  try { return JSON.parse(buf.toString('utf8') || '{}'); }
  catch { throw Object.assign(new Error('JSON invalide'), { status: 400 }); }
}

function cookieToken(req) {
  const m = /(?:^|;\s*)sid=([A-Za-z0-9_-]+)/.exec(req.headers.cookie || '');
  return m ? m[1] : null;
}
function setSession(res, userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  const expires = Date.now() + SESSION_DAYS * 86400_000;
  db.prepare('INSERT INTO tokens (hash, user_id, expires) VALUES (?, ?, ?)').run(sha(token), userId, expires);
  const flags = `Path=/; HttpOnly; SameSite=Strict; Max-Age=${SESSION_DAYS * 86400}${SECURE_COOKIE ? '; Secure' : ''}`;
  res.setHeader('Set-Cookie', `sid=${token}; ${flags}`);
}
function clearSession(req, res) {
  const t = cookieToken(req);
  if (t) db.prepare('DELETE FROM tokens WHERE hash = ?').run(sha(t));
  res.setHeader('Set-Cookie', `sid=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${SECURE_COOKIE ? '; Secure' : ''}`);
}
function currentUser(req) {
  const t = cookieToken(req);
  if (!t) return null;
  const row = db.prepare('SELECT u.id, u.email, u.name, t.expires FROM tokens t JOIN users u ON u.id = t.user_id WHERE t.hash = ?').get(sha(t));
  if (!row || row.expires < Date.now()) return null;
  return { id: row.id, email: row.email, name: row.name };
}
setInterval(() => db.prepare('DELETE FROM tokens WHERE expires < ?').run(Date.now()), 3600_000).unref();

function photoPath(userId, id) {
  return path.join(DATA_DIR, 'photos', String(userId), `${id}.jpg`);
}

// ---------- API ----------
async function api(req, res, url) {
  const method = req.method;
  const parts = url.pathname.split('/').filter(Boolean).slice(1); // sans "api"
  // Derrière un serveur web (Caddy), l'adresse du visiteur est dans X-Forwarded-For.
  const fwd = process.env.TRUST_PROXY === '1' ? String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() : '';
  const ip = fwd || req.socket.remoteAddress || '';

  // Protection CSRF : toute écriture doit venir de l'appli elle-même.
  if (method !== 'GET' && req.headers['x-appli'] !== '1') return fail(res, 403, 'Requête refusée');

  if (parts[0] === 'signup' && method === 'POST') {
    if (limited(ip)) return fail(res, 429, 'Trop d’essais, réessaie dans 15 minutes');
    const b = await readJson(req);
    const email = String(b.email || '').trim().toLowerCase();
    const name = String(b.name || '').trim().slice(0, 40);
    const password = String(b.password || '');
    if (String(b.invite || '') !== INVITE_CODE) return fail(res, 403, 'Code d’invitation incorrect');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 120) return fail(res, 400, 'Email invalide');
    if (!name) return fail(res, 400, 'Prénom requis');
    if (password.length < 8) return fail(res, 400, 'Mot de passe : 8 caractères minimum');
    if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) return fail(res, 409, 'Un compte existe déjà avec cet email');
    const r = db.prepare('INSERT INTO users (email, name, pass, created) VALUES (?, ?, ?, ?)').run(email, name, hashPassword(password), now());
    setSession(res, Number(r.lastInsertRowid));
    return send(res, 201, { id: Number(r.lastInsertRowid), email, name });
  }

  if (parts[0] === 'login' && method === 'POST') {
    if (limited(ip)) return fail(res, 429, 'Trop d’essais, réessaie dans 15 minutes');
    const b = await readJson(req);
    const email = String(b.email || '').trim().toLowerCase();
    const row = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    if (!row || !checkPassword(String(b.password || ''), row.pass)) return fail(res, 401, 'Email ou mot de passe incorrect');
    setSession(res, row.id);
    return send(res, 200, { id: row.id, email: row.email, name: row.name });
  }

  if (parts[0] === 'logout' && method === 'POST') {
    clearSession(req, res);
    return send(res, 200, { ok: true });
  }

  const user = currentUser(req);
  if (!user) return fail(res, 401, 'Non connecté');

  if (parts[0] === 'me') {
    if (method === 'GET') return send(res, 200, user);
    if (method === 'PATCH') {
      const b = await readJson(req);
      if (b.name) db.prepare('UPDATE users SET name = ? WHERE id = ?').run(String(b.name).trim().slice(0, 40), user.id);
      if (b.newPassword) {
        const row = db.prepare('SELECT pass FROM users WHERE id = ?').get(user.id);
        if (!checkPassword(String(b.password || ''), row.pass)) return fail(res, 403, 'Mot de passe actuel incorrect');
        if (String(b.newPassword).length < 8) return fail(res, 400, 'Mot de passe : 8 caractères minimum');
        db.prepare('UPDATE users SET pass = ? WHERE id = ?').run(hashPassword(String(b.newPassword)), user.id);
      }
      return send(res, 200, { ok: true });
    }
    if (method === 'DELETE') {
      const b = await readJson(req);
      const row = db.prepare('SELECT pass FROM users WHERE id = ?').get(user.id);
      if (!checkPassword(String(b.password || ''), row.pass)) return fail(res, 403, 'Mot de passe incorrect');
      db.prepare('DELETE FROM users WHERE id = ?').run(user.id);
      fs.rmSync(path.join(DATA_DIR, 'photos', String(user.id)), { recursive: true, force: true });
      clearSession(req, res);
      return send(res, 200, { ok: true });
    }
  }

  if (parts[0] === 'settings') {
    if (method === 'GET') {
      const row = db.prepare('SELECT data FROM settings WHERE user_id = ?').get(user.id);
      return send(res, 200, row ? JSON.parse(row.data) : null);
    }
    if (method === 'PUT') {
      const b = await readJson(req);
      db.prepare('INSERT INTO settings (user_id, data, updated) VALUES (?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET data = excluded.data, updated = excluded.updated')
        .run(user.id, JSON.stringify(b), now());
      return send(res, 200, { ok: true });
    }
  }

  if (parts[0] === 'entries') {
    if (method === 'GET' && parts.length === 1) {
      const rows = db.prepare('SELECT kind, data FROM entries WHERE user_id = ? ORDER BY date, updated').all(user.id);
      return send(res, 200, rows.map((r) => ({ ...JSON.parse(r.data), kind: r.kind })));
    }
    const id = parts[1];
    if (!isId(id)) return fail(res, 400, 'Identifiant invalide');
    if (method === 'PUT') {
      const b = await readJson(req);
      if (!KINDS.has(b.kind)) return fail(res, 400, 'Type inconnu');
      if (!isDate(b.date)) return fail(res, 400, 'Date invalide');
      const data = JSON.stringify({ ...b, id });
      db.prepare('INSERT INTO entries (id, user_id, kind, date, data, updated) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(user_id, id) DO UPDATE SET kind = excluded.kind, date = excluded.date, data = excluded.data, updated = excluded.updated')
        .run(id, user.id, b.kind, b.date, data, now());
      return send(res, 200, { ok: true });
    }
    if (method === 'DELETE') {
      db.prepare('DELETE FROM entries WHERE user_id = ? AND id = ?').run(user.id, id);
      return send(res, 200, { ok: true });
    }
  }

  if (parts[0] === 'photos') {
    if (method === 'GET' && parts.length === 1) {
      return send(res, 200, db.prepare('SELECT id, date, pose FROM photos WHERE user_id = ? ORDER BY date').all(user.id));
    }
    if (method === 'POST' && parts.length === 1) {
      const date = url.searchParams.get('date');
      const pose = url.searchParams.get('pose');
      if (!isDate(date) || !['face', 'profil', 'dos'].includes(pose)) return fail(res, 400, 'Date ou pose invalide');
      if (!String(req.headers['content-type'] || '').startsWith('image/jpeg')) return fail(res, 415, 'JPEG attendu');
      const buf = await readBody(req, MAX_PHOTO);
      if (buf[0] !== 0xff || buf[1] !== 0xd8) return fail(res, 400, 'Image invalide');
      const id = crypto.randomBytes(12).toString('base64url');
      fs.mkdirSync(path.dirname(photoPath(user.id, id)), { recursive: true });
      fs.writeFileSync(photoPath(user.id, id), buf);
      db.prepare('INSERT INTO photos (id, user_id, date, pose, created) VALUES (?, ?, ?, ?, ?)').run(id, user.id, date, pose, now());
      return send(res, 201, { id, date, pose });
    }
    const id = parts[1];
    if (!isId(id)) return fail(res, 400, 'Identifiant invalide');
    const row = db.prepare('SELECT id FROM photos WHERE user_id = ? AND id = ?').get(user.id, id);
    if (!row) return fail(res, 404, 'Photo introuvable');
    if (method === 'GET') {
      return send(res, 200, fs.readFileSync(photoPath(user.id, id)), { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=31536000, immutable' });
    }
    if (method === 'DELETE') {
      db.prepare('DELETE FROM photos WHERE user_id = ? AND id = ?').run(user.id, id);
      fs.rmSync(photoPath(user.id, id), { force: true });
      return send(res, 200, { ok: true });
    }
  }

  if (parts[0] === 'export' && method === 'GET') {
    const settings = db.prepare('SELECT data FROM settings WHERE user_id = ?').get(user.id);
    const entries = db.prepare('SELECT kind, data FROM entries WHERE user_id = ? ORDER BY date').all(user.id);
    const photos = db.prepare('SELECT id, date, pose FROM photos WHERE user_id = ? ORDER BY date').all(user.id);
    const body = Buffer.from(JSON.stringify({
      exportedAt: now(), format: 1, user,
      settings: settings ? JSON.parse(settings.data) : null,
      entries: entries.map((r) => ({ ...JSON.parse(r.data), kind: r.kind })),
      photos,
    }, null, 2));
    return send(res, 200, body, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="appli-sport-${new Date().toISOString().slice(0, 10)}.json"`,
    });
  }

  return fail(res, 404, 'Introuvable');
}

// ---------- fichiers de l'appli ----------
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon',
};
function serveStatic(req, res, url) {
  let rel = decodeURIComponent(url.pathname);
  if (rel === '/' || !path.extname(rel)) rel = '/index.html';
  const file = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!file.startsWith(PUBLIC_DIR + path.sep)) return fail(res, 403, 'Interdit');
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return fail(res, 404, 'Introuvable');
    const ext = path.extname(file);
    const longCache = rel.startsWith('/img/') || rel.startsWith('/data/');
    res.writeHead(200, {
      'Content-Type': TYPES[ext] || 'application/octet-stream',
      'Cache-Control': longCache ? 'public, max-age=604800' : 'no-cache',
    });
    fs.createReadStream(file).pipe(res);
  });
}

const server = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data: blob: https://raw.githubusercontent.com; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) return await api(req, res, url);
    if (req.method !== 'GET' && req.method !== 'HEAD') return fail(res, 405, 'Méthode non permise');
    return serveStatic(req, res, url);
  } catch (e) {
    if (!res.headersSent) fail(res, e.status || 500, e.status ? e.message : 'Erreur serveur');
    if (!e.status) console.error(e);
  }
});
server.listen(PORT, () => console.log(`Appli sport en ligne sur le port ${PORT}`));
