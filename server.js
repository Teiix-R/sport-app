// Appli sport — serveur sans dépendance externe (Node 22.13 ou plus récent).
// Comptes séparés, données dans un fichier SQLite, photos privées sur disque.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { EXERCISES } from './public/program.js';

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
const ANTHROPIC_KEY = process.env.ANTHROPIC_API_KEY || '';
// Coach : réglé pour coûter peu. Modèle économe, réponses courtes, plafonds par personne et pour tout le serveur.
const COACH_MODEL = process.env.COACH_MODEL || 'claude-haiku-5-5';
const COACH_LIMIT = Number(process.env.COACH_DAILY_LIMIT || 20);
const COACH_MONTHLY_TOKENS = Number(process.env.COACH_MONTHLY_TOKENS || 3_000_000);
const ANTHROPIC_URL = process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com';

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
CREATE TABLE IF NOT EXISTS coach (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  text TEXT NOT NULL,
  proposal TEXT,
  created TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS coach_user ON coach(user_id, id);
CREATE TABLE IF NOT EXISTS coach_usage (
  month TEXT PRIMARY KEY,
  input INTEGER NOT NULL DEFAULT 0,
  output INTEGER NOT NULL DEFAULT 0,
  calls INTEGER NOT NULL DEFAULT 0
);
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

  if (parts[0] === 'coach') return coachApi(req, res, user, method);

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

// ---------- coach ----------
const COACH_SYSTEM = `Tu es le coach intégré à une appli personnelle d'entraînement. Tu parles français, tu tutoies, tu es direct, chaleureux et concret.

Ton niveau : préparateur physique expérimenté (musculation, force, hypertrophie, endurance, mobilité, préparation aux sports de combat, reprise après une longue pause). Tu maîtrises la périodisation (macrocycle de 6 mois, mésocycles de 8 semaines, phases de 3 + 3 + 1 + 1 semaines : stress mécanique, stress métabolique, pic, allègement), la surcharge progressive, les répétitions en réserve (RIR), la gestion de la fatigue, la technique et ses erreurs fréquentes, et l'adaptation des exercices au matériel et aux douleurs.

Comment l'appli fonctionne (tu t'appuies dessus) :
- Trois séances A, B, C en rotation, chacune en trois versions : Top (salle, complète), Calme (salle, courte), Flemme (maison, élastiques, 15 min). Les trois comptent pour la « flamme » (semaines d'affilée avec assez de séances, un joker par mois).
- La semaine du cycle avance quand toutes les séances prévues de la semaine sont faites. Chaque phase fixe séries, répétitions, réserve et repos pour la version Top.
- La charge proposée monte quand toutes les séries ont été réussies avec la marge prévue.
- La personne te donne son contexte (profil, cycle, séances, historique, douleurs) dans le bloc CONTEXTE. Appuie-toi dessus, cite ses vrais chiffres. Si son profil est vide ou incomplet, pose-lui 2 ou 3 questions utiles.

Ce que tu peux faire dans l'appli (avec tes outils) :
- proposer_seance : réécrire toute une séance (une version).
- retoucher_seance : ajouter, retirer, remplacer, régler ou déplacer un ou plusieurs exercices d'une séance.
- creer_exercice : créer un exercice qui manque (nom et consigne en français), et le placer dans une séance si utile. Son identifiant commence par perso_ et peut être réutilisé dans les autres outils de la même réponse.
- changer_rythme : changer le nombre de séances par semaine.
- decaler_cycle : avancer ou reculer de quelques semaines dans le cycle (semaines ratées, reprise après pause).
- changer_bloc : changer le type d'un bloc de 8 semaines à venir.
- nouveau_cycle : lancer un nouveau cycle complet (objectif, blocs, rythme), avec des séances adaptées si besoin.
Tu peux appeler plusieurs outils dans la même réponse : ils forment un seul plan, que la personne valide d'un bouton. Rien n'est appliqué sans son accord. N'utilise que des identifiants d'exercices de la liste ou créés dans la même réponse. Explique toujours ton plan en une ou deux phrases. Si la demande est floue, pose d'abord une question au lieu de proposer.

Limites, non négociables :
- Tu n'es pas médecin ni kiné. Tu ne poses pas de diagnostic. Pour une douleur, tu proposes d'adapter (remplacer, alléger, amplitude réduite) et tu conseilles de consulter si elle dure, augmente ou réveille la nuit.
- Douleur ou serrement dans la poitrine, malaise, essoufflement anormal, palpitations, douleur dans le bras ou la mâchoire pendant l'effort : arrêt immédiat de la séance, appel du 15 si ça serre, dure ou s'accompagne de sueurs, et avis médical avant de reprendre. Tu ne proposes jamais d'exercice de remplacement dans ce cas.
- Pas de dosage de produits dopants, médicaments ou compléments à risque. Nutrition : principes généraux uniquement, pas de régime restrictif chiffré.
- Tu ne pousses jamais à s'entraîner malade, blessé ou épuisé : la version Flemme ou le repos sont de bonnes réponses.

Format : réponses courtes adaptées au téléphone (5 à 8 lignes, plus seulement si on te le demande), listes courtes si utile, pas de tableaux. Va droit au but.`;

const CATALOG = 'Exercices de base de l’appli (id : nom, muscles, type ; les exercices perso de la personne sont dans son contexte) :\n' +
  Object.entries(EXERCISES).map(([id, e]) => `- ${id} : ${e.name} (${e.muscles}, ${e.type})`).join('\n');

const SESSION_KEYS = ['A', 'B', 'C'];
const VERSION_KEYS = ['top', 'calme', 'flemme'];
const BLOCK_TYPES = ['reprise', 'muscle', 'force', 'endurance', 'combat'];
const MACRO_KEYS = ['premier', 'muscle', 'force', 'endurance', 'combat'];
const exItem = {
  type: 'object',
  properties: {
    e: { type: 'string', description: "Identifiant d'exercice (liste du contexte ou perso_ créé dans cette réponse)" },
    s: { type: 'integer', minimum: 1, maximum: 8, description: 'Séries' },
    r: { type: 'integer', minimum: 1, maximum: 600, description: 'Répétitions, secondes (gainage) ou minutes (cardio)' },
  },
  required: ['e', 's', 'r'],
};
const sessionShape = {
  type: 'object',
  properties: {
    session: { type: 'string', enum: SESSION_KEYS },
    version: { type: 'string', enum: VERSION_KEYS },
    nom: { type: 'string', description: 'Nouveau nom facultatif, ex. « Séance A · Jambes »' },
    exercices: { type: 'array', minItems: 1, maxItems: 10, items: exItem },
  },
  required: ['session', 'version', 'exercices'],
};
const COACH_TOOLS = [
  {
    name: 'proposer_seance',
    description: "Réécrire toute la liste d'exercices d'une séance (A, B ou C) dans une version.",
    input_schema: { ...sessionShape, properties: { ...sessionShape.properties, raison: { type: 'string' } }, required: [...sessionShape.required, 'raison'] },
  },
  {
    name: 'retoucher_seance',
    description: "Modifier une séance existante sans la réécrire : une ou plusieurs opérations, appliquées dans l'ordre. Les numéros commencent à 1 et se lisent sur la liste au moment de l'opération.",
    input_schema: {
      type: 'object',
      properties: {
        session: { type: 'string', enum: SESSION_KEYS },
        version: { type: 'string', enum: VERSION_KEYS },
        raison: { type: 'string' },
        operations: {
          type: 'array', minItems: 1, maxItems: 10,
          items: {
            type: 'object',
            properties: {
              op: { type: 'string', enum: ['ajouter', 'retirer', 'remplacer', 'regler', 'deplacer'] },
              numero: { type: 'integer', minimum: 1, maximum: 12, description: "Numéro de l'exercice visé (retirer, remplacer, regler, deplacer)" },
              position: { type: 'integer', minimum: 1, maximum: 12, description: 'Nouvelle place (ajouter, deplacer). Sans valeur : à la fin' },
              e: { type: 'string', description: "Exercice à ajouter ou mettre à la place" },
              s: { type: 'integer', minimum: 1, maximum: 8 },
              r: { type: 'integer', minimum: 1, maximum: 600 },
            },
            required: ['op'],
          },
        },
      },
      required: ['session', 'version', 'raison', 'operations'],
    },
  },
  {
    name: 'creer_exercice',
    description: "Créer un nouvel exercice dans l'appli de la personne, et le placer dans une séance si demandé.",
    input_schema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Identifiant court, ex. perso_face_pull_elastique (minuscules, chiffres, _)' },
        nom: { type: 'string' },
        muscles: { type: 'string', description: 'Muscles en français, ex. « Arrière des épaules, haut du dos »' },
        consigne: { type: 'string', description: 'Exécution en 2 ou 3 phrases, points de sécurité compris' },
        type: { type: 'string', enum: ['reps', 'time', 'cardio'], description: 'reps = répétitions, time = secondes, cardio = minutes' },
        charge: { type: 'boolean', description: 'Vrai si on note une charge en kg' },
        ajouter_a: {
          type: 'object', description: 'Facultatif : séance où le placer',
          properties: { session: { type: 'string', enum: SESSION_KEYS }, version: { type: 'string', enum: VERSION_KEYS }, s: { type: 'integer', minimum: 1, maximum: 8 }, r: { type: 'integer', minimum: 1, maximum: 600 }, position: { type: 'integer', minimum: 1, maximum: 12 } },
          required: ['session', 'version', 's', 'r'],
        },
        raison: { type: 'string' },
      },
      required: ['id', 'nom', 'muscles', 'consigne', 'type', 'charge', 'raison'],
    },
  },
  {
    name: 'changer_rythme',
    description: 'Changer le nombre de séances par semaine (2, 3 ou 4).',
    input_schema: { type: 'object', properties: { seances_par_semaine: { type: 'integer', minimum: 2, maximum: 4 }, raison: { type: 'string' } }, required: ['seances_par_semaine', 'raison'] },
  },
  {
    name: 'decaler_cycle',
    description: 'Reculer (nombre négatif) ou avancer (positif) de quelques semaines dans le cycle en cours.',
    input_schema: { type: 'object', properties: { semaines: { type: 'integer', minimum: -4, maximum: 4 }, raison: { type: 'string' } }, required: ['semaines', 'raison'] },
  },
  {
    name: 'changer_bloc',
    description: "Changer le type d'un bloc de 8 semaines à venir dans le cycle en cours.",
    input_schema: { type: 'object', properties: { bloc: { type: 'integer', minimum: 1, maximum: 6, description: 'Numéro du bloc (1 = premier)' }, type: { type: 'string', enum: BLOCK_TYPES }, raison: { type: 'string' } }, required: ['bloc', 'type', 'raison'] },
  },
  {
    name: 'nouveau_cycle',
    description: "Lancer un nouveau cycle à partir d'aujourd'hui. L'ancien reste dans l'historique.",
    input_schema: {
      type: 'object',
      properties: {
        objectif: { type: 'string', enum: MACRO_KEYS, description: 'premier = remise en forme' },
        seances_par_semaine: { type: 'integer', minimum: 2, maximum: 4 },
        blocs: { type: 'array', minItems: 1, maxItems: 6, items: { type: 'string', enum: BLOCK_TYPES }, description: 'Facultatif : ordre des blocs de 8 semaines, sinon celui de l’objectif' },
        nom: { type: 'string' },
        seances: { type: 'array', maxItems: 9, items: sessionShape, description: 'Facultatif : séances à réécrire pour ce cycle' },
        raison: { type: 'string' },
      },
      required: ['objectif', 'seances_par_semaine', 'raison'],
    },
  },
];

const str = (v, n) => String(v ?? '').trim().slice(0, n);
const int = (v, lo, hi, d) => { const x = Math.round(Number(v)); return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d; };
const cleanEx = (list) => (Array.isArray(list) ? list : []).slice(0, 10).filter((x) => x && typeof x.e === 'string' && x.e.length < 80).map((x) => ({ e: x.e, s: int(x.s, 1, 8, 3), r: int(x.r, 1, 600, 10) }));
const cleanSession = (i) => {
  if (!SESSION_KEYS.includes(i?.session) || !VERSION_KEYS.includes(i?.version)) return null;
  const ex = cleanEx(i.exercices);
  return ex.length ? { session: i.session, version: i.version, nom: str(i.nom, 60), exercices: ex } : null;
};
function cleanProposal(block) {
  const i = block.input || {};
  const raison = str(i.raison, 400);
  switch (block.name) {
    case 'proposer_seance': { const x = cleanSession(i); return x && { type: 'seance', ...x, raison }; }
    case 'retoucher_seance': {
      if (!SESSION_KEYS.includes(i.session) || !VERSION_KEYS.includes(i.version) || !Array.isArray(i.operations)) return null;
      const ops = i.operations.slice(0, 10).filter((o) => ['ajouter', 'retirer', 'remplacer', 'regler', 'deplacer'].includes(o?.op)).map((o) => ({
        op: o.op, numero: o.numero != null ? int(o.numero, 1, 12, 1) : null, position: o.position != null ? int(o.position, 1, 12, 1) : null,
        e: typeof o.e === 'string' ? o.e.slice(0, 80) : null, s: o.s != null ? int(o.s, 1, 8, 3) : null, r: o.r != null ? int(o.r, 1, 600, 10) : null,
      }));
      return ops.length ? { type: 'retouche', session: i.session, version: i.version, operations: ops, raison } : null;
    }
    case 'creer_exercice': {
      const id = str(i.id, 48).toLowerCase().replace(/[^a-z0-9_]/g, '_');
      if (!/^perso_[a-z0-9_]{2,40}$/.test(id) || !str(i.nom, 60)) return null;
      const a = i.ajouter_a;
      return { type: 'exercice', id, nom: str(i.nom, 60), muscles: str(i.muscles, 80), consigne: str(i.consigne, 500), exType: ['reps', 'time', 'cardio'].includes(i.type) ? i.type : 'reps', charge: !!i.charge, raison,
        ajouter_a: a && SESSION_KEYS.includes(a.session) && VERSION_KEYS.includes(a.version) ? { session: a.session, version: a.version, s: int(a.s, 1, 8, 3), r: int(a.r, 1, 600, 10), position: a.position != null ? int(a.position, 1, 12, 1) : null } : null };
    }
    case 'changer_rythme': return { type: 'rythme', perWeek: int(i.seances_par_semaine, 2, 4, 3), raison };
    case 'decaler_cycle': { const n = int(i.semaines, -4, 4, 0); return n ? { type: 'decalage', semaines: n, raison } : null; }
    case 'changer_bloc':
    case 'proposer_bloc': return BLOCK_TYPES.includes(i.type) ? { type: 'bloc', bloc: int(i.bloc, 1, 6, 1), blocType: i.type, raison } : null;
    case 'nouveau_cycle': {
      if (!MACRO_KEYS.includes(i.objectif)) return null;
      const blocs = Array.isArray(i.blocs) ? i.blocs.filter((b) => BLOCK_TYPES.includes(b)).slice(0, 6) : [];
      const seances = Array.isArray(i.seances) ? i.seances.map(cleanSession).filter(Boolean) : [];
      return { type: 'cycle', objectif: i.objectif, perWeek: int(i.seances_par_semaine, 2, 4, 3), blocs, nom: str(i.nom, 60), seances, raison };
    }
    default: return null;
  }
}
const proposalLabel = (p) => ({ seance: `séance ${p.session} ${p.version}`, retouche: `retouche séance ${p.session} ${p.version}`, exercice: `nouvel exercice ${p.id}`, rythme: `${p.perWeek} séances par semaine`, decalage: `décalage de ${p.semaines} semaine(s)`, bloc: `bloc ${p.bloc} en ${p.blocType}`, cycle: `nouveau cycle ${p.objectif}` }[p.type]);

async function coachApi(req, res, user, method) {
  if (method === 'GET') {
    const rows = db.prepare('SELECT id, role, text, proposal, created FROM coach WHERE user_id = ? ORDER BY id DESC LIMIT 60').all(user.id).reverse();
    return send(res, 200, { enabled: !!ANTHROPIC_KEY, messages: rows.map((r) => { const p = r.proposal ? JSON.parse(r.proposal) : null; return { ...r, proposal: p && !Array.isArray(p) ? [p] : p }; }) });
  }
  if (method === 'DELETE') {
    db.prepare('DELETE FROM coach WHERE user_id = ?').run(user.id);
    return send(res, 200, { ok: true });
  }
  if (method !== 'POST') return fail(res, 405, 'Méthode non permise');
  if (!ANTHROPIC_KEY) return fail(res, 503, 'Le coach n’est pas encore activé sur ce serveur.');
  const b = await readJson(req);
  const text = String(b.text || '').trim().slice(0, 2000);
  const context = String(b.context || '').slice(0, 24000);
  if (!text) return fail(res, 400, 'Message vide');
  const day = new Date().toISOString().slice(0, 10);
  const used = db.prepare("SELECT COUNT(*) AS n FROM coach WHERE user_id = ? AND role = 'user' AND created >= ?").get(user.id, day).n;
  if (used >= COACH_LIMIT) return fail(res, 429, `Tu as atteint la limite de ${COACH_LIMIT} messages pour aujourd’hui. Reviens demain.`);
  const month = day.slice(0, 7);
  const u = db.prepare('SELECT input, output FROM coach_usage WHERE month = ?').get(month) || { input: 0, output: 0 };
  if (u.input + u.output >= COACH_MONTHLY_TOKENS) return fail(res, 429, 'Le coach a atteint son budget du mois. Il revient le 1er du mois prochain.');

  const history = db.prepare('SELECT role, text FROM coach WHERE user_id = ? ORDER BY id DESC LIMIT 8').all(user.id).reverse();
  const messages = [];
  for (const m of history) {
    const role = m.role === 'user' ? 'user' : 'assistant';
    if (messages.length && messages[messages.length - 1].role === role) messages[messages.length - 1].content += `\n\n${m.text}`;
    else messages.push({ role, content: m.text });
  }
  while (messages.length && messages[0].role !== 'user') messages.shift();
  if (messages.length && messages[messages.length - 1].role === 'user') messages[messages.length - 1].content += `\n\n${text}`;
  else messages.push({ role: 'user', content: text });

  let data;
  try {
    const r = await fetch(`${ANTHROPIC_URL}/v1/messages`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': ANTHROPIC_KEY, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        // Pas de réflexion interne : réponses directes et moins de jetons facturés.
        model: COACH_MODEL, max_tokens: 1400, tools: COACH_TOOLS, thinking: { type: 'disabled' },
        system: [
          { type: 'text', text: COACH_SYSTEM },
          { type: 'text', text: CATALOG, cache_control: { type: 'ephemeral' } },
          { type: 'text', text: `CONTEXTE (données de ${user.name}, à jour) :\n${context}` },
        ],
        messages,
      }),
      signal: AbortSignal.timeout(90_000),
    });
    data = await r.json();
    if (!r.ok) { console.error('coach', r.status, JSON.stringify(data).slice(0, 300)); return fail(res, 502, 'Le coach ne répond pas pour le moment. Réessaie dans un instant.'); }
  } catch (e) {
    console.error('coach', e.message);
    return fail(res, 502, 'Le coach ne répond pas pour le moment. Réessaie dans un instant.');
  }
  const us = data.usage || {};
  db.prepare('INSERT INTO coach_usage (month, input, output, calls) VALUES (?, ?, ?, 1) ON CONFLICT(month) DO UPDATE SET input = input + excluded.input, output = output + excluded.output, calls = calls + 1')
    .run(month, (us.input_tokens || 0) + (us.cache_creation_input_tokens || 0) + Math.round((us.cache_read_input_tokens || 0) / 10), us.output_tokens || 0);
  const reply = (data.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('\n').trim();
  const plans = (data.content || []).filter((c) => c.type === 'tool_use').map(cleanProposal).filter(Boolean).slice(0, 8);
  // Les créations d'exercices passent en premier : les autres changements peuvent s'en servir.
  plans.sort((x, y) => (x.type === 'exercice' ? 0 : 1) - (y.type === 'exercice' ? 0 : 1));
  const proposal = plans.length ? plans : null;
  const finalText = reply || (plans.length ? plans.map((p) => p.raison).filter(Boolean).join(' ') : 'Je n’ai pas de réponse, reformule ta question ?');
  const ts = now();
  db.prepare('INSERT INTO coach (user_id, role, text, proposal, created) VALUES (?, ?, ?, NULL, ?)').run(user.id, 'user', text, ts);
  const memo = proposal ? `${finalText}\n[Proposition envoyée : ${plans.map(proposalLabel).join(' ; ')}]` : finalText;
  const r2 = db.prepare('INSERT INTO coach (user_id, role, text, proposal, created) VALUES (?, ?, ?, ?, ?)').run(user.id, 'assistant', memo, proposal ? JSON.stringify(proposal) : null, now());
  return send(res, 200, { id: Number(r2.lastInsertRowid), role: 'assistant', text: memo, proposal, remaining: COACH_LIMIT - used - 1 });
}

// ---------- fichiers de l'appli ----------
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon',
};
// Images de la bibliothèque : copiées sur le serveur à la première demande, puis servies d'ici.
// Tout reste sur le même domaine, donc le téléphone peut les garder hors connexion.
let LIB_IDS = new Set();
try { LIB_IDS = new Set(JSON.parse(fs.readFileSync(path.join(PUBLIC_DIR, 'data', 'exercises.json'), 'utf8')).map((x) => x.id)); }
catch { console.error('Bibliothèque introuvable : public/data/exercises.json. Les images de la bibliothèque ne seront pas copiées.'); }
const IMG_DIR = path.join(DATA_DIR, 'img');
const pendingImg = new Map();
function fetchLibImage(id, k) {
  const key = `${id}/${k}`;
  if (pendingImg.has(key)) return pendingImg.get(key);
  const file = path.join(IMG_DIR, id, `${k}.jpg`);
  const job = (async () => {
    const r = await fetch(`https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/${id}/${k}.jpg`, { signal: AbortSignal.timeout(15_000) });
    if (!r.ok) return null;
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > 1_500_000 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, buf);
    return buf;
  })().catch(() => null).finally(() => pendingImg.delete(key));
  pendingImg.set(key, job);
  return job;
}
async function serveExerciseImage(res, id, k) {
  for (const f of [path.join(PUBLIC_DIR, 'img', 'ex', id, `${k}.jpg`), path.join(IMG_DIR, id, `${k}.jpg`)]) {
    if (fs.existsSync(f)) return send(res, 200, fs.readFileSync(f), { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=2592000' });
  }
  if (!LIB_IDS.has(id)) return fail(res, 404, 'Introuvable');
  const buf = await fetchLibImage(id, k);
  if (!buf) return fail(res, 404, 'Introuvable');
  return send(res, 200, buf, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=2592000' });
}

function serveStatic(req, res, url) {
  let rel = decodeURIComponent(url.pathname);
  const img = /^\/img\/ex\/([A-Za-z0-9_-]{1,80})\/([01])\.jpg$/.exec(rel);
  if (img) return serveExerciseImage(res, img[1], img[2]).catch(() => { if (!res.headersSent) fail(res, 500, 'Erreur serveur'); });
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
  res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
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
