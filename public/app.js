import { EXERCISES, WARMUP, SESSIONS, ROTATION, BLOCK_TEMPLATES, MACRO_TEMPLATES, WORLD } from './program.js';

// ============ état ============
const S = { me: null, settings: null, entries: [], photos: [], lib: null, online: navigator.onLine, ui: {} };
const app = document.getElementById('app');
const VERSIONS = {
  top: { label: 'Top', sub: 'salle', color: 'var(--accent)' },
  calme: { label: 'Calme', sub: 'salle, 30 min', color: 'var(--calme)' },
  flemme: { label: 'Flemme', sub: 'maison, 15 min', color: 'var(--flemme)' },
};
const NOLOAD = new Set(['squat_elastique', 'pompes', 'pompes_inclinees', 'rowing_elastique', 'pont_fessier', 'pont_une_jambe', 'band_pull_apart', 'dead_bug', 'split_squat']);
const PAIN_ZONES = [['epaule', 'Épaule'], ['genou', 'Genou'], ['dos', 'Dos'], ['cou', 'Cou'], ['poitrine', 'Poitrine / sternum'], ['autre', 'Autre']];
const MUSCLES_FR = { abdominals: 'Abdominaux', abductors: 'Abducteurs', adductors: 'Adducteurs', biceps: 'Biceps', calves: 'Mollets', chest: 'Pectoraux', forearms: 'Avant-bras', glutes: 'Fessiers', hamstrings: 'Ischios', lats: 'Grand dorsal', 'lower back': 'Bas du dos', 'middle back': 'Milieu du dos', neck: 'Cou', quadriceps: 'Quadriceps', shoulders: 'Épaules', traps: 'Trapèzes', triceps: 'Triceps' };
const EQUIP_FR = { bands: 'Élastiques', barbell: 'Barre', 'body only': 'Poids du corps', cable: 'Poulie', dumbbell: 'Haltères', 'e-z curl bar': 'Barre EZ', 'exercise ball': 'Ballon', 'foam roll': 'Rouleau', kettlebells: 'Kettlebell', machine: 'Machine', 'medicine ball': 'Médecine-ball', other: 'Autre', null: 'Aucun' };

// ============ outils ============
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => { const a = new Uint8Array(12); crypto.getRandomValues(a); return btoa(String.fromCharCode(...a)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const pad = (n) => String(n).padStart(2, '0');
const toKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fromKey = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const today = () => toKey(new Date());
const addDays = (k, n) => { const d = fromKey(k); d.setDate(d.getDate() + n); return toKey(d); };
const mondayOf = (k) => { const d = fromKey(k); const wd = (d.getDay() + 6) % 7; d.setDate(d.getDate() - wd); return toKey(d); };
const daysBetween = (a, b) => Math.round((fromKey(b) - fromKey(a)) / 86400000);
const fmtDate = (k, opts = { weekday: 'long', day: 'numeric', month: 'long' }) => fromKey(k).toLocaleDateString('fr-FR', opts);
const num = (x) => (Math.round(x * 100) / 100).toLocaleString('fr-FR');
const roundTo = (x, step) => Math.max(0, Math.round(x / step) * step);
const clone = (o) => JSON.parse(JSON.stringify(o));
const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;

function toast(msg) {
  document.querySelector('.toast')?.remove();
  const t = document.createElement('div');
  t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 3200);
}

// ============ réseau et hors connexion ============
async function api(path, { method = 'GET', body, raw } = {}) {
  const headers = { 'x-appli': '1' };
  if (body !== undefined && !raw) headers['Content-Type'] = 'application/json';
  if (raw) headers['Content-Type'] = 'image/jpeg';
  const res = await fetch(`/api/${path}`, { method, headers, body: raw ? body : body !== undefined ? JSON.stringify(body) : undefined, credentials: 'same-origin' });
  const data = res.headers.get('content-type')?.includes('json') ? await res.json() : null;
  if (!res.ok) throw Object.assign(new Error(data?.error || 'Erreur'), { status: res.status });
  return data;
}
const cacheKey = () => `cache:${S.me?.id}`;
const queueKey = () => `queue:${S.me?.id}`;
function saveCache() {
  try { localStorage.setItem(cacheKey(), JSON.stringify({ me: S.me, settings: S.settings, entries: S.entries, photos: S.photos })); } catch {}
}
function queue() { try { return JSON.parse(localStorage.getItem(queueKey()) || '[]'); } catch { return []; } }
function setQueue(q) { localStorage.setItem(queueKey(), JSON.stringify(q)); }
let flushing = false;
async function flush() {
  if (flushing || !S.me) return;
  flushing = true;
  try {
    let q = queue();
    while (q.length) {
      const job = q[0];
      try { await api(job.path, { method: job.method, body: job.body }); }
      catch (e) { if (!e.status || e.status >= 500) break; if (e.status === 401) { S.me = null; route(); break; } }
      q = queue().slice(1); setQueue(q);
    }
  } finally { flushing = false; }
}
function enqueue(method, path, body) {
  const q = queue().filter((j) => j.path !== path); // garde la dernière version
  q.push({ method, path, body }); setQueue(q); flush();
}
function saveSettings() { saveCache(); enqueue('PUT', 'settings', S.settings); clearTimeout(S.ui.warmT); S.ui.warmT = setTimeout(() => warmOffline(false), 5000); }
function saveEntry(entry) {
  const i = S.entries.findIndex((e) => e.id === entry.id);
  if (i >= 0) S.entries[i] = entry; else S.entries.push(entry);
  S.entries.sort((a, b) => (a.date + (a.startedAt || '')).localeCompare(b.date + (b.startedAt || '')));
  saveCache(); enqueue('PUT', `entries/${entry.id}`, entry);
}
function deleteEntry(id) {
  S.entries = S.entries.filter((e) => e.id !== id);
  saveCache(); enqueue('DELETE', `entries/${id}`);
}
window.addEventListener('online', () => { S.online = true; flush(); });
window.addEventListener('offline', () => { S.online = false; });

// ============ réglages et cycles ============
function newCycle(macro, start, perWeek) {
  const m = MACRO_TEMPLATES[macro];
  return { id: uid(), name: m.name, macro, start, offset: 0, perWeek, blocks: m.blocks.map((tpl) => ({ tpl })) };
}
function defaultSettings() {
  return { v: 1, perWeek: 3, days: [1, 3, 5], hour: '18:30', cycles: [newCycle('premier', today(), 3)], custom: {}, sessions: null };
}
const workouts = () => S.entries.filter((e) => e.kind === 'workout');
const curCycle = () => S.settings.cycles[S.settings.cycles.length - 1];
const sessionsDef = () => S.settings.sessions || SESSIONS;
function getEx(id) {
  const c = S.settings?.custom?.[id];
  if (c) return { type: 'reps', step: 2.5, alt: [], ...c, custom: true };
  return EXERCISES[id] || { name: id, muscles: '', type: 'reps', step: 1, alt: [] };
}
const hasLoad = (id) => { const ex = getEx(id); return ex.type === 'reps' && (ex.custom ? ex.load !== false : !NOLOAD.has(id)); };
function imgUrl(id, k = 0) {
  const ex = getEx(id);
  if (!ex.img) return null;
  return `/img/ex/${encodeURIComponent(ex.img)}/${k}.jpg`;
}
// Les images passent toutes par le serveur de l'appli (il les copie depuis la bibliothèque à la première demande).
const remoteImg = (img, k) => `/img/ex/${encodeURIComponent(img)}/${k}.jpg`;

// ---------- hors connexion ----------
async function warmOffline(full = false) {
  if (!('caches' in window) || !navigator.onLine || S.ui.offline?.running) return;
  const ids = new Set();
  for (const k of ROTATION) for (const v of Object.keys(VERSIONS)) for (const it of sessionsDef()[k][v]) { const img = getEx(it.e).img; if (img) ids.add(img); }
  for (const e of Object.values(EXERCISES)) if (e.img) ids.add(e.img);
  for (const c of Object.values(S.settings.custom || {})) if (c.img) ids.add(c.img);
  if (full) { await loadLib(); S.lib.forEach((x) => ids.add(x.id)); }
  const urls = ['/data/exercises.json', ...[...ids].flatMap((id) => [0, 1].map((k) => `/img/ex/${encodeURIComponent(id)}/${k}.jpg`))];
  const cache = await caches.open('media');
  S.ui.offline = { running: true, full, done: 0, total: urls.length };
  for (let i = 0; i < urls.length; i += 6) {
    await Promise.all(urls.slice(i, i + 6).map(async (u) => {
      if (!(await cache.match(u))) { try { const r = await fetch(u); if (r.ok) await cache.put(u, r); } catch {} }
      S.ui.offline.done++;
    }));
    if (full && i % 60 === 0 && parseHash().path === '/profil') render();
  }
  S.ui.offline.running = false;
  S.ui.offlineCount = null;
  try { await navigator.storage?.persist?.(); } catch {}
  if (full) { toast('Bibliothèque disponible hors connexion'); if (parseHash().path === '/profil') render(); }
}
async function offlineStatus() {
  if (!('caches' in window)) { S.ui.offlineCount = -1; return render(); }
  S.ui.offlineCount = 'loading';
  const keys = await (await caches.open('media')).keys();
  let usage = '';
  try { const est = await navigator.storage.estimate(); usage = `${num(Math.round((est.usage || 0) / 1e5) / 10)} Mo utilisés`; } catch {}
  S.ui.offlineCount = { images: keys.filter((k) => k.url.includes('/img/')).length, lib: keys.some((k) => k.url.includes('/data/exercises.json')), usage };
  if (parseHash().path === '/profil') render();
}

function cycleInfo(c = curCycle()) {
  const per = c.perWeek || S.settings.perWeek;
  const done = workouts().filter((w) => w.cycleId === c.id).length;
  const pos = Math.max(0, done + (c.offset || 0));
  const total = c.blocks.length * 8;
  const rawWeek = Math.floor(pos / per);
  const finished = rawWeek >= total;
  const week = Math.min(rawWeek, total - 1);
  const bi = Math.floor(week / 8);
  const wb = week % 8;
  const tpl = BLOCK_TEMPLATES[c.blocks[bi].tpl];
  let acc = 0, pi = 0;
  for (let i = 0; i < tpl.phases.length; i++) { if (wb < acc + tpl.phases[i].weeks) { pi = i; break; } acc += tpl.phases[i].weeks; }
  return { c, per, done, pos, total, week, finished, bi, wb, tpl, pi, ph: tpl.phases[pi], inWeek: pos % per };
}
function nextSessionKey(c = curCycle()) {
  const ws = workouts().filter((w) => w.cycleId === c.id);
  const last = ws[ws.length - 1];
  if (!last) return ROTATION[0];
  return ROTATION[(ROTATION.indexOf(last.session) + 1) % ROTATION.length];
}
function planItem(item, version, ph) {
  const ex = getEx(item.e);
  let s = item.s, r = item.r;
  if (version === 'top') {
    if (ph.sets != null) s = ph.sets;
    if (ph.reps != null && ex.type === 'reps') r = ph.reps;
  } else if (ph.label === 'Allègement') s = Math.max(1, s - 1);
  if (ex.type === 'cardio') s = 1;
  if (ex.type === 'time') s = Math.min(s, 3);
  return { s, r, rir: ph.rir, rest: version === 'top' ? ph.rest : 60 };
}
const unit = (id) => ({ reps: 'rép.', time: 's', cardio: 'min' }[getEx(id).type]);
function targetText(id, t) {
  const ex = getEx(id);
  if (ex.type === 'cardio') return `${t.r} min`;
  return `${t.s} × ${t.r}${ex.type === 'time' ? ' s' : ''}${ex.perSide ? ' /côté' : ''}`;
}

// Conseil de charge à partir de la dernière fois.
function lastPerf(id, beforeId) {
  const ws = workouts();
  for (let i = ws.length - 1; i >= 0; i--) {
    if (ws[i].id === beforeId) continue;
    const it = ws[i].items.find((x) => x.e === id && x.sets.some((s) => s.done));
    if (it) return { w: ws[i], it };
  }
  return null;
}
function suggest(id, target) {
  const ex = getEx(id);
  const lp = lastPerf(id);
  if (!lp) return { w: null, r: target.r, text: ex.type === 'reps' && hasLoad(id) ? `Choisis une charge où il te reste ${target.rir} répétitions en fin de série.` : '' };
  const done = lp.it.sets.filter((s) => s.done);
  const lastW = Math.max(0, ...done.map((s) => Number(s.w) || 0));
  const lastR = Math.max(0, ...done.map((s) => Number(s.r) || 0));
  const prev = lp.it.target || target;
  const gap = daysBetween(lp.w.date, today());
  const success = lp.it.sets.every((s) => s.done) && done.every((s) => Number(s.r) >= prev.r) && (lp.it.rir == null || lp.it.rir >= prev.rir);
  const last = `La dernière fois : ${done.length} × ${hasLoad(id) ? `${lastR} à ${num(lastW)} kg` : `${lastR} ${unit(id)}`}`;
  if (gap > 14) {
    const w = hasLoad(id) ? roundTo(lastW * 0.9, ex.step) : null;
    return { w, r: target.r, last, text: `Tu reviens après ${gap} jours : on allège${w ? ` à ${num(w)} kg` : ''}.` };
  }
  if (hasLoad(id)) {
    if (Math.abs(prev.r - target.r) > 2) return { w: lastW, r: target.r, last, text: `Nouvelle phase : ajuste la charge pour garder ${target.rir} répétitions en réserve.` };
    if (success) { const w = roundTo(lastW + ex.step, ex.step); return { w, r: target.r, last, text: `Monte à ${num(w)} kg : tout était réussi.` }; }
    return { w: lastW, r: target.r, last, text: `Reste à ${num(lastW)} kg jusqu’à réussir toutes les séries.` };
  }
  if (ex.type === 'time') return success ? { r: lastR + 5, last, text: `Vise ${lastR + 5} s.` } : { r: lastR || target.r, last, text: 'Même durée que la dernière fois.' };
  if (ex.type === 'reps') return success ? { r: Math.max(target.r, lastR + 1), last, text: 'Vise 1 répétition de plus.' } : { r: target.r, last, text: 'Mêmes répétitions jusqu’à réussir toutes les séries.' };
  return { r: target.r, last, text: '' };
}

// ============ flamme, stats, badges ============
function flame() {
  const per = S.settings.perWeek;
  const ws = workouts();
  const cur = mondayOf(today());
  const counts = {};
  ws.forEach((w) => { const k = mondayOf(w.date); counts[k] = (counts[k] || 0) + 1; });
  const weeks = [];
  let streak = 0, best = 0;
  const used = {};
  if (ws.length) {
    for (let k = mondayOf(ws[0].date); k <= cur; k = addDays(k, 7)) {
      const c = counts[k] || 0;
      let st;
      if (c >= per) { st = 'ok'; streak++; }
      else if (k === cur) st = 'pending';
      else if (streak > 0 && !used[k.slice(0, 7)]) { used[k.slice(0, 7)] = true; st = 'joker'; streak++; }
      else { st = 'miss'; streak = 0; }
      best = Math.max(best, streak);
      weeks.push({ k, c, st });
    }
  }
  return { streak, best, weeks, thisWeek: counts[cur] || 0, per, jokerLeft: !used[cur.slice(0, 7)] };
}
const volumeOf = (w) => w.items.reduce((a, it) => a + (hasLoad(it.e) ? it.sets.filter((s) => s.done).reduce((b, s) => b + (Number(s.w) || 0) * (Number(s.r) || 0), 0) : 0), 0);
function records() {
  const best = {};
  const prs = [];
  for (const w of workouts()) {
    for (const it of w.items) {
      if (!hasLoad(it.e)) continue;
      for (const s of it.sets.filter((x) => x.done && Number(x.w) > 0)) {
        const e1 = Number(s.w) * (1 + Number(s.r) / 30);
        const b = best[it.e];
        if (!b || Number(s.w) > b.w) { if (b) prs.push({ e: it.e, date: w.date, wid: w.id }); best[it.e] = { w: Number(s.w), r: Number(s.r), e1: Math.max(e1, b?.e1 || 0), date: w.date }; }
        else if (e1 > b.e1) b.e1 = e1;
      }
    }
  }
  return { best, prs };
}
function badges() {
  const ws = workouts();
  const fl = flame();
  const vol = ws.reduce((a, w) => a + volumeOf(w), 0);
  const reviews = S.entries.filter((e) => e.kind === 'review').length;
  const measures = S.entries.filter((e) => e.kind === 'measure').length;
  const versions = new Set(ws.map((w) => w.version));
  const { prs } = records();
  const anyGap = ws.some((w, i) => i > 0 && daysBetween(ws[i - 1].date, w.date) >= 14);
  const hour = (w) => Number((w.startedAt || 'T12').split('T')[1]?.slice(0, 2));
  const plank = Math.max(0, ...ws.flatMap((w) => w.items.filter((i) => getEx(i.e).type === 'time').flatMap((i) => i.sets.filter((s) => s.done).map((s) => Number(s.r)))));
  const cycleWeeks = Math.max(0, ...S.settings.cycles.map((c) => Math.floor(Math.max(0, workouts().filter((w) => w.cycleId === c.id).length + (c.offset || 0)) / (c.perWeek || 3))));
  const minutesWeek = {};
  ws.forEach((w) => { const k = mondayOf(w.date); minutesWeek[k] = (minutesWeek[k] || 0) + (w.durationMin || 0); });
  const list = [
    ['1re séance', 'Ta toute première séance', ws.length >= 1],
    ['10 séances', 'Dix séances enregistrées', ws.length >= 10],
    ['25 séances', '', ws.length >= 25],
    ['50 séances', '', ws.length >= 50],
    ['100 séances', '', ws.length >= 100],
    ['250 séances', '', ws.length >= 250],
    ['Flamme 4', '4 semaines d’affilée', fl.best >= 4],
    ['Flamme 8', '', fl.best >= 8],
    ['Flamme 12', '3 mois sans lâcher', fl.best >= 12],
    ['Flamme 26', '6 mois', fl.best >= 26],
    ['Flamme 52', 'Un an', fl.best >= 52],
    ['Flemme vaincue', 'Une séance en version Flemme', versions.has('flemme')],
    ['3 couleurs', 'Les trois versions au moins une fois', versions.size === 3],
    ['Retour gagnant', 'Reprendre après 2 semaines d’arrêt', anyGap],
    ['Bloc fini', '8 semaines d’un cycle', cycleWeeks >= 8],
    ['Cycle fini', '24 semaines', cycleWeeks >= 24],
    ['1 tonne', 'Volume total soulevé', vol >= 1000],
    ['10 tonnes', '', vol >= 10000],
    ['100 tonnes', '', vol >= 100000],
    ['1er record', 'Battre une charge', prs.length >= 1],
    ['10 records', '', prs.length >= 10],
    ['Planche 1 min', 'Gainage tenu 60 s', plank >= 60],
    ['Planche 2 min', '', plank >= 120],
    ['Lève-tôt', 'Séance avant 8 h', ws.some((w) => hour(w) < 8)],
    ['Week-end', 'Séance un samedi ou dimanche', ws.some((w) => [0, 6].includes(fromKey(w.date).getDay()))],
    ['150 minutes', 'Une semaine à 150 min ou plus', Object.values(minutesWeek).some((m) => m >= 150)],
    ['À l’écoute', 'Remplacer un exercice plutôt que forcer', ws.some((w) => w.items.some((i) => i.replacedFrom))],
    ['Premier bilan', 'Bilan du dimanche', reviews >= 1],
    ['10 bilans', '', reviews >= 10],
    ['Mensurations', 'Première mesure', measures >= 1],
    ['Photo avant', 'Première photo de suivi', S.photos.length >= 1],
  ];
  return list.map(([name, desc, got]) => ({ name, desc, got }));
}

// ============ rendu ============
const ICONS = {
  '#/': '<path d="M4 11l8-7 8 7v9a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/>',
  '#/cycles': '<circle cx="12" cy="12" r="8"/><path d="M12 7v5l3 2"/>',
  '#/coach': '<path d="M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-8l-4 4v-4H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z"/>',
  '#/suivi': '<path d="M5 20V11M12 20V5M19 20v-6"/>',
  '#/profil': '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
};
function tabs(active) {
  const t = [['#/', 'Aujourd’hui'], ['#/cycles', 'Cycles'], ['#/coach', 'Coach'], ['#/suivi', 'Suivi'], ['#/profil', 'Profil']];
  return `<div class="tabs"><nav aria-label="Navigation principale">${t.map(([h, l]) => `<a href="${h}" ${active === h ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${ICONS[h]}</svg><span>${l}</span></a>`).join('')}</nav></div>`;
}
const back = (href, label) => `<a class="back" href="${href}"><svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>${esc(label)}</a>`;
const head = (sub, title) => `<header class="ph"><h1>${esc(title)}</h1>${sub ? `<p class="ph-sub">${esc(sub)}</p>` : ''}</header>`;
function flameSvg(size = 22) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><path fill="#ff7a1a" d="M12 2c1 4 7 6.5 7 12.5a7 7 0 0 1-14 0c0-3 1.5-5 3-6.5 0 2 1 3.5 2 3.5C9.5 8 10 4.5 12 2z"/><path fill="#ffd23f" d="M12 12.5c2 2 3.5 3.2 3.5 5.3a3.5 3.5 0 0 1-7 0c0-2.1 2-3.3 3.5-5.3z"/></svg>`;
}
function choice(name, options, value, multi = false) {
  return `<div class="choice" role="group">${options.map(([v, l]) => {
    const on = multi ? (value || []).includes(v) : value === v;
    return `<button type="button" data-act="pick" data-name="${name}" data-value="${esc(v)}" data-multi="${multi ? 1 : ''}" aria-pressed="${on}">${esc(l)}</button>`;
  }).join('')}</div>`;
}
function exImgs(id) {
  const ex = getEx(id);
  if (!ex.img) return '';
  return `<div class="pics">${[0, 1].map((k) => `<img src="${imgUrl(id, k)}" data-fallback="${remoteImg(ex.img, k)}" alt="${esc(ex.name)}, position ${k ? 'd’arrivée' : 'de départ'}" loading="lazy">`).join('')}</div>`;
}
document.addEventListener('error', (e) => {
  const el = e.target;
  if (el.tagName === 'IMG' && el.dataset.fallback && el.src !== el.dataset.fallback) el.src = el.dataset.fallback;
  else if (el.tagName === 'IMG') el.style.visibility = 'hidden';
}, true);

// ---------- connexion ----------
function viewAuth(mode) {
  const signup = mode === 'signup';
  return `<main class="page">
    ${head('Appli sport', signup ? 'Créer mon compte' : 'Connexion')}
    <form class="stack" data-form="${mode}">
      ${signup ? '<div class="field"><label for="name">Prénom</label><input id="name" name="name" type="text" autocomplete="given-name" required></div>' : ''}
      <div class="field"><label for="email">Email</label><input id="email" name="email" type="email" autocomplete="email" required></div>
      <div class="field"><label for="password">Mot de passe${signup ? ' (8 caractères minimum)' : ''}</label><input id="password" name="password" type="password" autocomplete="${signup ? 'new-password' : 'current-password'}" required minlength="${signup ? 8 : 1}"></div>
      ${signup ? '<div class="field"><label for="invite">Code d’invitation</label><input id="invite" name="invite" type="text" autocomplete="off" required></div>' : ''}
      <p class="error" id="err" role="alert"></p>
      <button class="btn" type="submit">${signup ? 'Créer mon compte' : 'Me connecter'}</button>
    </form>
    <a class="btn ghost" href="${signup ? '#/login' : '#/signup'}">${signup ? 'J’ai déjà un compte' : 'Créer un compte avec un code d’invitation'}</a>
  </main>`;
}

// ---------- aujourd'hui ----------
function viewToday() {
  const live = getLive();
  const info = cycleInfo();
  const fl = flame();
  const key = S.ui.session || nextSessionKey();
  const version = S.ui.version || 'top';
  const def = sessionsDef()[key];
  const items = def[version].map((it) => ({ ...it, t: planItem(it, version, info.ph) }));
  const ws = workouts();
  const last = ws[ws.length - 1];
  const gap = last ? daysBetween(last.date, today()) : 0;
  const reviews = S.entries.filter((e) => e.kind === 'review');
  const lastReview = reviews[reviews.length - 1];
  const reviewDue = ws.length > 0 && [0, 1].includes(new Date().getDay()) && (!lastReview || daysBetween(lastReview.date, today()) >= 6);
  const series = items.reduce((a, i) => a + (getEx(i.e).type === 'cardio' ? 0 : i.t.s), 0);
  const weekBars = Array.from({ length: info.per }, (_, i) => `<div style="flex:1;height:10px;border-radius:5px;background:${i < fl.thisWeek ? 'var(--accent)' : 'var(--line)'}"></div>`).join('');

  const ticks = Array.from({ length: info.per }, (_, i) => `<i class="${i < fl.thisWeek ? 'on' : ''}"></i>`).join('');
  return `<main class="page">
    ${live ? `<a class="notice" href="#/seance"><b>Séance en cours</b><span>${esc(sessionsDef()[live.session].name)}, reprends où tu en étais</span></a>` : ''}
    ${info.finished ? `<a class="notice" href="#/cycles/suite"><b>Cycle terminé, bravo</b><span>Prépare le cycle suivant</span></a>` : ''}
    ${reviewDue ? `<a class="notice" href="#/bilan"><b>Bilan de la semaine</b><span>3 questions, 2 minutes</span></a>` : ''}
    <section class="hero">
      <div class="row between"><span class="hero-date">${esc(fmtDate(today()))}</span><span class="flame-pill" aria-label="Flamme : ${fl.streak} semaines">${flameSvg(18)} ${fl.streak} sem.</span></div>
      <h1 class="hero-title">${esc(def.name)}</h1>
      <p class="hero-sub">${esc(info.tpl.name)}, semaine ${info.wb + 1} sur 8, phase ${esc(info.ph.label.toLowerCase())}</p>
      <div class="ticks" aria-hidden="true">${ticks}</div>
      <p class="hero-sub">${fl.thisWeek} séance${fl.thisWeek > 1 ? 's' : ''} sur ${info.per} cette semaine.${fl.thisWeek < info.per ? ` Encore ${info.per - fl.thisWeek} pour la flamme.` : ' Flamme assurée.'}</p>
    </section>
    ${gap > 14 && !live ? `<div class="card"><span class="card-title">Content de te revoir</span><p class="small">Dernière séance il y a ${gap} jours : les charges proposées sont allégées de 10 %.</p><button class="btn ghost small" data-act="shiftWeek" data-n="-1">Reculer d’une semaine dans le cycle</button></div>` : ''}
    <div class="row between"><h2>Ta version du jour</h2>${choice('session', ROTATION.map((k) => [k, k]), key)}</div>
    <div class="versions" role="group" aria-label="Version de la séance">${Object.entries(VERSIONS).map(([k, v]) => `<button type="button" style="--c:${v.color}" data-act="version" data-value="${k}" aria-pressed="${version === k}">${v.label}<small>${v.sub}</small></button>`).join('')}</div>
    <p class="small muted">Les trois comptent pour ta flamme. Environ ${{ top: '50', calme: '30', flemme: '15' }[version]} minutes, ${series} séries, ${info.ph.rir} répétitions en réserve.</p>
    <ol class="group">${items.map((it) => `<li class="item">${thumb(it.e, 44)}<div class="grow"><div class="name">${esc(getEx(it.e).name)}</div><div class="small muted">${esc(getEx(it.e).muscles)}</div></div><span class="qty">${targetText(it.e, it.t)}</span></li>`).join('')}</ol>
    <div class="cta-bar"><button class="btn" data-act="start">${live ? 'Recommencer cette séance' : 'Commencer'}</button></div>
  </main>${tabs('#/')}`;
}

// ---------- séance en cours ----------
const liveKey = () => `live:${S.me.id}`;
function getLive() { try { return JSON.parse(localStorage.getItem(liveKey()) || 'null'); } catch { return null; } }
function setLive(l) { if (l) localStorage.setItem(liveKey(), JSON.stringify(l)); else localStorage.removeItem(liveKey()); }
function startSession() {
  const info = cycleInfo();
  const key = S.ui.session || nextSessionKey();
  const version = S.ui.version || 'top';
  const items = sessionsDef()[key][version].map((it) => buildItem(it.e, planItem(it, version, info.ph)));
  setLive({ id: uid(), date: today(), startedAt: new Date().toISOString(), cycleId: info.c.id, block: info.bi, week: info.wb, phase: info.ph.label, session: key, version, items, idx: 0, warmup: false, restUntil: null });
  location.hash = '#/seance';
}
function buildItem(e, target) {
  const sg = suggest(e, target);
  const r = getEx(e).type === 'cardio' ? target.r : sg.r ?? target.r;
  return { e, target, rir: null, sets: Array.from({ length: target.s }, () => ({ w: sg.w ?? '', r, done: false })) };
}
function viewSeance() {
  const L = getLive();
  if (!L) { location.hash = '#/'; return ''; }
  const v = VERSIONS[L.version];
  if (!L.warmup) {
    return `<main class="page">${back('#/', 'Retour')}${head(`${sessionsDef()[L.session].name} · ${v.label}`, 'Échauffement')}
      <div class="card">${WARMUP[L.version].map((w) => `<div class="row"><span aria-hidden="true">•</span><span>${esc(w)}</span></div>`).join('')}</div>
      <p class="small muted">5 minutes qui protègent ton épaule et ton genou.</p>
      <button class="btn" data-act="warmupDone">C’est parti</button>
      <button class="link" data-act="warmupDone">Passer l’échauffement</button></main>`;
  }
  const it = L.items[L.idx];
  const ex = getEx(it.e);
  const sg = suggest(it.e, it.target);
  const load = hasLoad(it.e);
  const isLast = L.idx === L.items.length - 1;
  const remaining = L.restUntil ? Math.max(0, Math.round((L.restUntil - Date.now()) / 1000)) : 0;
  const rows = it.sets.map((s, i) => `<div class="set ${load ? '' : 'noload'}">
      <span class="n">${i + 1}</span>
      ${load ? stepper(`w-${i}`, s.w, 'Charge en kg', ex.step) : ''}
      ${stepper(`r-${i}`, s.r, ex.type === 'cardio' ? 'Minutes' : ex.type === 'time' ? 'Secondes' : 'Répétitions', ex.type === 'time' ? 5 : 1)}
      <button class="check" data-act="toggleSet" data-i="${i}" aria-pressed="${s.done}" aria-label="Valider la série ${i + 1}">✓</button></div>`).join('');
  return `<main class="page">
    ${remaining > 0 ? `<div class="rest" role="timer" aria-live="off"><span>Repos : <span id="restLeft">${Math.floor(remaining / 60)}:${pad(remaining % 60)}</span></span><button data-act="skipRest">Passer</button></div>` : ''}
    <div class="row between">${back('#/', 'Accueil')}<button class="link" data-act="pain">J’ai mal</button></div>
    <div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="${L.items.length}" aria-valuenow="${L.idx + 1}" aria-label="Exercice ${L.idx + 1} sur ${L.items.length}">${L.items.map((x, i) => `<i class="${i < L.idx ? 'done' : i === L.idx ? 'now' : ''}"></i>`).join('')}</div>
    ${head(`Exercice ${L.idx + 1} sur ${L.items.length}, ${ex.muscles.toLowerCase()}`, ex.name)}
    ${exImgs(it.e)}
    <details class="card" ${L.idx === 0 || !lastPerf(it.e) ? 'open' : ''}><summary class="card-title">Consigne</summary><p class="small">${esc(ex.cue || 'Mouvement contrôlé, dos neutre.')}</p>${ex.link ? `<a href="${esc(ex.link)}" target="_blank" rel="noopener">Voir la vidéo</a>` : ''}</details>
    <div class="card"><span class="card-title">Objectif : ${targetText(it.e, it.target)} · ${it.target.rir} rép. en réserve</span>
      ${sg.last ? `<span class="small muted">${esc(sg.last)}</span>` : ''}${sg.text ? `<span class="small">${esc(sg.text)}</span>` : ''}</div>
    <div class="set-head ${load ? '' : 'noload'}"><span></span>${load ? '<span>Charge (kg)</span>' : ''}<span>${ex.type === 'cardio' ? 'Minutes' : ex.type === 'time' ? 'Secondes' : 'Répétitions'}</span><span></span></div>
    <div class="sets">${rows}</div>
    <div class="row"><button class="btn ghost small grow" data-act="allDone">Tout fait comme prévu</button><button class="btn ghost small" data-act="addSet" aria-label="Ajouter une série">+ série</button></div>
    ${ex.type !== 'cardio' ? `<div class="stack"><span class="small">Après la dernière série, combien de répétitions tu aurais encore pu faire ?</span>${choice('rir', [['0', '0'], ['1', '1'], ['2', '2'], ['3', '3 ou +']], it.rir == null ? null : String(it.rir))}</div>` : ''}
    <div class="row"><a class="btn ghost grow" href="#/remplacer">Remplacer</a><button class="btn ghost grow" data-act="askCoachLive">Demander au coach</button></div>
    <div class="cta-bar row">${L.idx > 0 ? '<button class="btn ghost" data-act="prevEx" aria-label="Exercice précédent">‹</button>' : ''}
      ${isLast ? '<a class="btn grow" href="#/fin">Terminer la séance</a>' : '<button class="btn grow" data-act="nextEx">Exercice suivant</button>'}</div>
    <button class="link" data-act="abandon">Abandonner la séance</button>
  </main>`;
}
function stepper(name, value, label, step) {
  return `<div class="stepper"><button type="button" data-act="step" data-name="${name}" data-d="${-step}" aria-label="Moins (${esc(label)})">−</button><input inputmode="decimal" type="number" step="any" min="0" data-bind="${name}" value="${esc(value)}" aria-label="${esc(label)}"><button type="button" data-act="step" data-name="${name}" data-d="${step}" aria-label="Plus (${esc(label)})">+</button></div>`;
}
let restTimer = null;
function tickRest() {
  clearInterval(restTimer);
  restTimer = setInterval(() => {
    const L = getLive();
    const el = document.getElementById('restLeft');
    if (!L?.restUntil || !el) { clearInterval(restTimer); return; }
    const left = Math.max(0, Math.round((L.restUntil - Date.now()) / 1000));
    el.textContent = `${Math.floor(left / 60)}:${pad(left % 60)}`;
    if (left === 0) { clearInterval(restTimer); navigator.vibrate?.([200, 100, 200]); L.restUntil = null; setLive(L); render(); toast('Repos terminé'); }
  }, 1000);
}

function viewRemplacer() {
  const L = getLive();
  if (!L) { location.hash = '#/'; return ''; }
  const it = L.items[L.idx];
  const ex = getEx(it.e);
  const alts = [...new Set([...(ex.alt || []), ...Object.keys(S.settings.custom || {})])].filter((a) => a !== it.e);
  return `<main class="page">${back('#/seance', 'Retour à l’exercice')}${head(`Au lieu de : ${ex.name}`, 'Remplacer')}
    <p class="small muted">Machine prise, pas le matériel, ou une gêne ? Choisis un exercice voisin.</p>
    ${alts.map((a) => `<button class="card" style="text-align:left;border:0" data-act="replace" data-e="${esc(a)}"><span class="card-title">${esc(getEx(a).name)}</span><span class="small muted">${esc(getEx(a).muscles)}</span></button>`).join('')}
    <a class="btn ghost" href="#/biblio?pick=1">Chercher dans la bibliothèque</a>
    <button class="btn ghost" data-act="skipEx">Passer cet exercice aujourd’hui</button>
    <div class="card alert small"><b>Douleur à la poitrine, malaise ou essoufflement anormal :</b> arrête la séance. Si la douleur serre, dure ou s’accompagne de sueurs, appelle le 15.</div>
  </main>`;
}
function viewPain() {
  return `<main class="page">${back('#/seance', 'Retour à l’exercice')}${head('Écoute ton corps', 'Où as-tu mal ?')}
    <div class="stack">${PAIN_ZONES.map(([k, l]) => `<button class="btn ghost" data-act="painZone" data-z="${k}">${l}</button>`).join('')}</div></main>`;
}
function viewChest() {
  return `<main class="page">${head('Sécurité', 'Arrête la séance')}
    <div class="card alert"><p><b>Une douleur à la poitrine pendant l’effort ne se gère pas en changeant d’exercice.</b></p>
    <p>Arrête-toi et assieds-toi. Si elle serre ou oppresse, dure plus de quelques minutes, ou vient avec essoufflement, sueurs, malaise ou douleur dans le bras ou la mâchoire : <b>appelle le 15</b>.</p>
    <p>Même si elle passe, parles-en à ton médecin avant la prochaine séance.</p></div>
    <a class="btn danger" href="tel:15">Appeler le 15</a>
    <a class="btn ghost" href="#/fin">Enregistrer et terminer la séance</a></main>`;
}

// ---------- fin de séance ----------
function viewFin() {
  const L = getLive();
  if (!L) { location.hash = '#/'; return ''; }
  const f = L.finish || (L.finish = { painZones: [] });
  const chest = (f.painZones || []).includes('poitrine');
  return `<main class="page">${back('#/seance', 'Retour à la séance')}${head('Durée, charges et volume : notés tout seuls', 'Séance faite')}
    <div class="card"><span class="card-title">Fatigue</span>${choice('fatigue', [['1', 'Légère'], ['2', 'Moyenne'], ['3', 'Forte']], f.fatigue)}</div>
    <div class="card"><span class="card-title">Douleur</span>${choice('pain', [['0', 'Aucune'], ['1', 'Gêne'], ['2', 'Douleur']], f.pain)}
      ${f.pain && f.pain !== '0' ? `<span class="small muted">Où ?</span>${choice('painZones', PAIN_ZONES, f.painZones, true)}` : ''}</div>
    ${chest ? '<div class="card alert small"><b>Douleur à la poitrine :</b> pas de séance avant d’en avoir parlé à ton médecin. Si elle serre, dure ou s’accompagne de malaise, appelle le 15.</div>' : ''}
    <div class="card"><span class="card-title">Sommeil la nuit dernière</span>${choice('sleep', [['1', 'Mauvais'], ['2', 'Moyen'], ['3', 'Bon']], f.sleep)}</div>
    <div class="card"><span class="card-title">Moral</span>${choice('mood', [['1', 'Bas'], ['2', 'Correct'], ['3', 'Top']], f.mood)}</div>
    <div class="field"><label for="note">Note (facultatif)</label><textarea id="note" data-bind="note">${esc(f.note || '')}</textarea></div>
    <button class="btn" data-act="finish">Enregistrer</button></main>`;
}
function finishSession() {
  const L = getLive();
  const f = L.finish || {};
  const end = new Date();
  const before = badges().filter((b) => b.got).map((b) => b.name);
  const prevBest = records().best;
  const entry = {
    kind: 'workout', id: L.id, date: L.date, startedAt: L.startedAt, endedAt: end.toISOString(),
    durationMin: Math.max(1, Math.round((end - new Date(L.startedAt)) / 60000)),
    cycleId: L.cycleId, block: L.block, week: L.week, phase: L.phase, session: L.session, version: L.version,
    items: L.items.map((it) => ({ e: it.e, name: getEx(it.e).name, target: it.target, rir: it.rir, replacedFrom: it.replacedFrom || null, skipped: !!it.skipped,
      sets: it.sets.map((s) => ({ w: s.w === '' ? null : Number(s.w), r: Number(s.r) || 0, done: !!s.done, at: s.at || null })) })),
    fatigue: f.fatigue ? Number(f.fatigue) : null, pain: f.pain ? Number(f.pain) : null, painZones: f.painZones || [],
    sleep: f.sleep ? Number(f.sleep) : null, mood: f.mood ? Number(f.mood) : null, note: f.note || '',
  };
  entry.volume = Math.round(volumeOf(entry));
  const newPrs = entry.items.filter((it) => hasLoad(it.e) && prevBest[it.e] && Math.max(0, ...it.sets.filter((s) => s.done).map((s) => s.w || 0)) > prevBest[it.e].w).map((it) => it.name);
  saveEntry(entry);
  setLive(null);
  S.ui.session = null;
  const after = badges().filter((b) => b.got).map((b) => b.name);
  S.ui.summary = { entry, newPrs, newBadges: after.filter((b) => !before.includes(b)) };
  location.hash = '#/bravo';
}
function viewBravo() {
  const sm = S.ui.summary;
  if (!sm) { location.hash = '#/'; return ''; }
  const fl = flame();
  return `<main class="page"><div style="display:flex;justify-content:center;padding-top:20px">${flameSvg(96)}</div>
    ${head(fl.streak ? `${fl.streak} semaine${fl.streak > 1 ? 's' : ''} de flamme` : `Séance ${fl.thisWeek} sur ${fl.per} cette semaine`, 'Bravo')}
    <div class="grid3"><div class="stat"><b>${sm.entry.durationMin}</b><span>minutes</span></div><div class="stat"><b>${num(sm.entry.volume)}</b><span>kg soulevés</span></div><div class="stat"><b>${sm.entry.items.reduce((a, i) => a + i.sets.filter((s) => s.done).length, 0)}</b><span>séries</span></div></div>
    ${sm.newPrs.length ? `<div class="card accent"><span class="card-title">Record battu</span><span>${esc(sm.newPrs.join(', '))}</span></div>` : ''}
    ${sm.newBadges.length ? `<div class="card accent"><span class="card-title">Nouveau badge</span><span>${esc(sm.newBadges.join(', '))}</span></div>` : ''}
    <p class="small muted">${fl.thisWeek >= fl.per ? 'Ta semaine est validée.' : `Encore ${fl.per - fl.thisWeek} séance${fl.per - fl.thisWeek > 1 ? 's' : ''} cette semaine pour la flamme.`}</p>
    <a class="btn" href="#/">Retour</a></main>`;
}

// ---------- cycles ----------
function cycleWeekCounts(c) {
  const counts = {};
  workouts().filter((w) => w.cycleId === c.id).forEach((w) => { const k = (w.block || 0) * 8 + (w.week || 0); counts[k] = (counts[k] || 0) + 1; });
  return counts;
}
function phaseText(ph) {
  return `${ph.sets != null ? `${ph.sets} séries` : 'séries de ta séance'}, ${ph.reps != null ? `${ph.reps} répétitions` : 'répétitions de ta séance'}, ${ph.rir} en réserve, repos de ${ph.rest >= 120 ? `${num(ph.rest / 60)} min` : `${ph.rest} s`}`;
}
function viewCycles() {
  const info = cycleInfo();
  const c = info.c;
  const counts = cycleWeekCounts(c);
  const total = c.blocks.length * 8;
  const pct = Math.round(((info.finished ? total : info.week) / total) * 100);
  const end = addDays(mondayOf(today()), 7 * (total - info.week));
  const blocks = c.blocks.map((b, bi) => {
    const tpl = BLOCK_TEMPLATES[b.tpl];
    const status = info.finished || bi < info.bi ? 'terminé' : bi === info.bi ? 'en cours' : 'à venir';
    let w = bi * 8;
    const rows = tpl.phases.flatMap((ph) => Array.from({ length: ph.weeks }, () => {
      const k = w++; const now = k === info.week && !info.finished; const n = counts[k] || 0;
      return `<tr style="${now ? 'background:var(--bg);font-weight:700' : ''}"><td>${(k % 8) + 1}${now ? ' ◀' : ''}</td><td>${esc(ph.label)}</td><td>${ph.sets != null && ph.reps != null ? `${ph.sets} × ${ph.reps}` : ph.sets != null ? `${ph.sets} séries` : ph.reps != null ? `× ${ph.reps}` : 'séance'}</td><td>${ph.rir}</td><td>${k < info.week || info.finished ? `${n}/${info.per}` : now ? `${n}/${info.per}` : ''}</td></tr>`;
    })).join('');
    const change = bi > info.bi && !info.finished ? `<div class="stack"><span class="small muted">Changer ce bloc :</span>${choice(`blk-${bi}`, Object.entries(BLOCK_TEMPLATES).map(([k, t]) => [k, t.name]), b.tpl)}</div>` : '';
    return `<details class="card ${bi === info.bi && !info.finished ? 'accent' : ''}" ${bi === info.bi ? 'open' : ''}>
      <summary><div class="row between"><span class="card-title">Bloc ${bi + 1} · ${esc(tpl.name)}</span><span class="small muted">${status}</span></div>
      <span class="small muted">Semaines ${bi * 8 + 1} à ${bi * 8 + 8} · ${esc(tpl.goal)}</span></summary>
      <table><thead><tr><th>Sem.</th><th>Phase</th><th>Top</th><th>Réserve</th><th>Faites</th></tr></thead><tbody>${rows}</tbody></table>
      <span class="small muted">Top : séries et répétitions imposées à la version Top (« séance » : celles de ta séance). Calme et Flemme gardent leurs séries, avec la même réserve.</span>
      ${change}</details>`;
  }).join('');
  const sess = ROTATION.map((k) => `<div class="small"><b>${esc(sessionsDef()[k].name)}</b> : ${sessionsDef()[k].top.map((it) => esc(getEx(it.e).name)).join(', ')}</div>`).join('');
  const past = S.settings.cycles.slice(0, -1).reverse();
  return `<main class="page">${head(`Cycle ${S.settings.cycles.length} · ${c.name}`, 'Mes cycles')}
    <div class="card accent"><div class="row between"><span class="card-title">Semaine ${info.finished ? total : info.week + 1} sur ${total}</span><span class="small muted">fin vers le ${esc(fmtDate(end, { day: 'numeric', month: 'short' }))}</span></div>
      <div class="meter"><i style="width:${pct}%"></i></div>
      <span class="small"><b>Maintenant : bloc ${info.bi + 1} ${esc(info.tpl.name)}, phase ${esc(info.ph.label)}</b></span>
      <span class="small muted">${phaseText(info.ph)}</span></div>
    <details class="card"><summary class="card-title">Comment ça marche ?</summary>
      <p class="small">Un <b>cycle</b> dure ${total} semaines (6 mois) et se découpe en <b>blocs</b> de 8 semaines, chacun avec un objectif. Chaque bloc enchaîne des <b>phases</b> : 3 semaines, 3 semaines, une semaine plus dure, puis une semaine d’allègement pour récupérer.</p>
      <p class="small">Une semaine du cycle avance quand tu as fait tes ${info.per} séances, peu importe la version. Si tu rates du temps, tu reprends où tu en étais.</p>
      <p class="small">La phase règle séries, répétitions, réserve et repos. Toutes tes séries réussies avec la réserve prévue ? La charge monte la fois suivante.</p></details>
    <h2>Les ${c.blocks.length} blocs</h2>
    ${blocks}
    <div class="row"><button class="btn ghost small grow" data-act="shiftWeek" data-n="-1">Reculer d’une semaine</button><button class="btn ghost small grow" data-act="shiftWeek" data-n="1">Avancer d’une semaine</button></div>
    <div class="card"><div class="row between"><span class="card-title">Tes séances</span><a href="#/seances">Modifier ›</a></div>${sess}</div>
    <a class="card accent" href="#/cycles/suite"><span class="card-title">Préparer le cycle suivant</span><span class="small muted">À la fin des ${total} semaines, ou quand tu veux changer d’objectif</span></a>
    ${past.length ? `<h2>Cycles précédents</h2>${past.map((p) => { const i = cycleInfo(p); return `<div class="card"><span class="card-title">${esc(p.name)}</span><span class="small muted">Depuis le ${esc(fmtDate(p.start, { day: 'numeric', month: 'long', year: 'numeric' }))} · ${plural(i.done, 'séance', 'séances')} · ${p.blocks.map((b) => BLOCK_TEMPLATES[b.tpl].name).join(' → ')}</span></div>`; }).join('')}` : ''}
  </main>${tabs('#/cycles')}`;
}
function viewSuite() {
  const info = cycleInfo();
  const ws = workouts().filter((w) => w.cycleId === info.c.id);
  const vol = ws.reduce((a, w) => a + volumeOf(w), 0);
  const sel = S.ui.nextMacro || 'muscle';
  const per = S.ui.nextPer || S.settings.perWeek;
  const m = MACRO_TEMPLATES[sel];
  return `<main class="page">${back('#/cycles', 'Mes cycles')}${head(`Cycle ${S.settings.cycles.length + 1}`, 'La suite')}
    <div class="card"><span class="card-title">Bilan du cycle en cours</span><span class="small">${plural(ws.length, 'séance', 'séances')} sur ${info.c.blocks.length * 8 * info.per} prévues · ${num(Math.round(vol / 100) / 10)} tonnes soulevées</span></div>
    <div class="card"><span class="card-title">Objectif</span>${choice('nextMacro', Object.entries(MACRO_TEMPLATES).map(([k, v]) => [k, v.name]), sel)}</div>
    <div class="card"><span class="card-title">Séances par semaine</span>${choice('nextPer', [['2', '2'], ['3', '3'], ['4', '4']], String(per))}</div>
    <div class="card"><span class="card-title">Ce qui est proposé</span>${m.blocks.map((b, i) => `<div class="row between small"><span><b>Bloc ${i + 1}</b> · ${esc(BLOCK_TEMPLATES[b].name)}</span><span class="muted">8 semaines</span></div>`).join('')}
      <span class="small muted">Les séances A, B, C restent les tiennes ; séries, répétitions et repos changent selon la phase.</span></div>
    <button class="btn" data-act="createCycle">Commencer ce cycle aujourd’hui</button>
    <p class="small muted">L’ancien cycle reste dans ton historique.</p></main>`;
}

// ---------- éditeur de séances ----------
function thumb(id, size = 56) {
  const ex = getEx(id);
  if (!ex.img) return `<div aria-hidden="true" style="width:${size}px;height:${size}px;border-radius:10px;background:var(--bg);flex:none"></div>`;
  return `<img src="/img/ex/${encodeURIComponent(ex.img)}/0.jpg" data-fallback="${remoteImg(ex.img, 0)}" alt="" style="width:${size}px;height:${size}px;object-fit:cover;border-radius:10px;flex:none" loading="lazy">`;
}
function viewSeances() {
  const key = S.ui.editKey || 'A';
  const version = S.ui.editVersion || 'top';
  const def = sessionsDef()[key];
  const list = def[version];
  const info = cycleInfo();
  const unitLabel = (id) => ({ reps: 'Répétitions', time: 'Secondes', cardio: 'Minutes' }[getEx(id).type]);
  return `<main class="page">${back('#/cycles', 'Mes cycles')}${head('Choisis une séance et une version', 'Mes séances')}
    ${choice('editKey', ROTATION.map((k) => [k, `Séance ${k}`]), key)}
    <div class="versions" role="group" aria-label="Version">${Object.entries(VERSIONS).map(([k, v]) => `<button type="button" style="--c:${v.color};min-height:52px;font-size:15px" data-act="pick" data-name="editVersion" data-value="${k}" aria-pressed="${version === k}">${v.label}<small>${v.sub}</small></button>`).join('')}</div>
    <div class="field"><label for="edName">Nom de la séance</label><input id="edName" type="text" data-bind="edName" value="${esc(def.name)}"></div>
    ${version === 'top' && (info.ph.sets != null || info.ph.reps != null) ? `<p class="small muted">En ce moment, la phase « ${esc(info.ph.label)} » impose ${[info.ph.sets != null ? `${info.ph.sets} séries` : '', info.ph.reps != null ? `${info.ph.reps} répétitions` : ''].filter(Boolean).join(' et ')} en version Top. Tes réglages reviennent ensuite.</p>` : ''}
    ${list.map((it, i) => `<div class="card">
      <div class="row">${thumb(it.e)}<div class="grow"><span class="card-title">${i + 1}. ${esc(getEx(it.e).name)}</span><br><span class="small muted">${esc(getEx(it.e).muscles)}</span></div></div>
      <div class="grid2"><div class="field"><label>Séries</label>${stepper(`es-${i}`, it.s, 'Séries', 1)}</div><div class="field"><label>${unitLabel(it.e)}</label>${stepper(`er-${i}`, it.r, unitLabel(it.e), getEx(it.e).type === 'time' ? 5 : 1)}</div></div>
      <div class="grid4" style="gap:6px"><button class="btn ghost small" data-act="edMove" data-i="${i}" data-d="-1" ${i === 0 ? 'disabled' : ''} aria-label="Monter">↑</button><button class="btn ghost small" data-act="edMove" data-i="${i}" data-d="1" ${i === list.length - 1 ? 'disabled' : ''} aria-label="Descendre">↓</button><a class="btn ghost small" href="#/choisir?mode=replace&i=${i}">Changer</a><button class="btn ghost small" data-act="edDel" data-i="${i}">Retirer</button></div>
    </div>`).join('')}
    <a class="btn" href="#/choisir?mode=add">+ Ajouter un exercice</a>
    <button class="btn ghost" data-act="askCoachSession">Demander au coach de l’adapter</button>
    ${S.settings.sessions ? '<button class="link" data-act="edReset">Revenir aux séances d’origine</button>' : ''}
  </main>`;
}
function viewChoisir(params) {
  const mode = params.get('mode') || 'add';
  const i = Number(params.get('i') || 0);
  const q = (S.ui.pickQ || '').trim().toLowerCase();
  const norm = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const nq = norm(q);
  const mine = [...Object.keys(EXERCISES), ...Object.keys(S.settings.custom || {})].filter((id) => !nq || norm(getEx(id).name).includes(nq) || norm(getEx(id).muscles).includes(nq));
  if (!S.lib) loadLib().then(render).catch(() => {});
  const lib = q && S.lib ? S.lib.filter((x) => norm(x.name).includes(nq) || x.primaryMuscles.some((m) => norm(MUSCLES_FR[m]).includes(nq))).filter((x) => !S.settings.custom[`lib_${x.id}`]).slice(0, 25) : [];
  const item = (id, label, sub, img, lib) => `<button class="card" style="border:0;text-align:left" data-act="pickEx" data-id="${esc(id)}" data-lib="${lib ? 1 : ''}" data-mode="${mode}" data-i="${i}"><div class="row">${img}<div class="grow"><span class="card-title">${esc(label)}</span><br><span class="small muted">${esc(sub)}</span></div></div></button>`;
  return `<main class="page">${back('#/seances', 'Retour')}${head(mode === 'add' ? 'Ajouter à la séance' : 'Remplacer l’exercice', 'Choisir')}
    <div class="field"><label for="pickq">Chercher un exercice ou un muscle</label><input id="pickq" type="search" data-bind="pickQ" value="${esc(S.ui.pickQ || '')}" placeholder="Ex. : épaules, fente, row"></div>
    <h2>Exercices de l’appli</h2>
    ${mine.map((id) => item(id, getEx(id).name, getEx(id).muscles, thumb(id), false)).join('') || '<p class="small muted">Aucun.</p>'}
    ${q ? `<h2>Bibliothèque (noms en anglais)</h2>${lib.map((x) => item(x.id, x.name, x.primaryMuscles.map((m) => MUSCLES_FR[m] || m).join(', ') + ' · ' + (EQUIP_FR[String(x.equipment)] || ''), `<img src="/img/ex/${encodeURIComponent(x.id)}/0.jpg" data-fallback="${remoteImg(x.id, 0)}" alt="" style="width:56px;height:56px;object-fit:cover;border-radius:10px;flex:none" loading="lazy">`, true)).join('') || '<p class="small muted">Rien trouvé. Essaie en anglais : row, press, curl, lunge.</p>'}` : '<p class="small muted">Tape un mot pour chercher aussi dans les 887 exercices de la bibliothèque.</p>'}
    <a class="btn ghost" href="#/creer">Créer mon propre exercice</a>
  </main>`;
}

// ---------- coach ----------
function coachContext() {
  const info = cycleInfo();
  const fl = flame();
  const p = S.settings.profile || {};
  const L = [];
  L.push(`Aujourd’hui : ${today()}`);
  L.push(`Profil : âge ${p.age || '?'}, taille ${p.height || '?'} cm, poids ${p.weight || '?'} kg, niveau ${p.level || '?'}`);
  if (p.goal) L.push(`Objectifs : ${p.goal}`);
  if (p.history) L.push(`Antécédents, blessures, douleurs : ${p.history}`);
  if (p.sports) L.push(`Sports pratiqués : ${p.sports}`);
  if (p.equipment) L.push(`Matériel à la maison : ${p.equipment}`);
  L.push(`Rythme : ${S.settings.perWeek} séances par semaine`);
  L.push(`Cycle en cours : « ${info.c.name} », commencé le ${info.c.start}, semaine ${info.week + 1}/${info.total}${info.finished ? ' (terminé)' : ''}. Blocs : ${info.c.blocks.map((b, i) => `${i + 1}=${b.tpl}`).join(', ')}. Bloc actuel ${info.bi + 1} (${info.tpl.name}), phase ${info.ph.label} : ${phaseText(info.ph)}.`);
  L.push(`Flamme : ${fl.streak} semaines (record ${fl.best}), ${fl.thisWeek}/${fl.per} séances cette semaine.`);
  L.push('Séances actuelles (id exercice, séries × rép/s/min) :');
  for (const k of ROTATION) for (const v of Object.keys(VERSIONS)) L.push(`- ${k} ${v} « ${sessionsDef()[k].name} » : ${sessionsDef()[k][v].map((it) => `${it.e} ${it.s}×${it.r}`).join(', ')}`);
  const custom = Object.keys(S.settings.custom || {});
  if (custom.length) { L.push('Exercices perso (id : nom, muscles, type) :'); for (const id of custom) { const e = getEx(id); L.push(`- ${id} : ${e.name} (${e.muscles}, ${e.type})`); } }
  const ws = workouts().slice(-6);
  L.push(`Dernières séances (${workouts().length} au total) :`);
  for (const w of ws) {
    const ex = w.items.filter((it) => it.sets.some((s) => s.done)).map((it) => { const d = it.sets.filter((s) => s.done); const top = d.reduce((a, s) => ((s.w || 0) > (a.w || 0) ? s : a), d[0]); return `${it.e} ${d.length}×${top.r}${top.w ? `@${top.w}kg` : ''}${it.rir != null ? ` RIR${it.rir}` : ''}${it.replacedFrom ? ` (remplace ${it.replacedFrom})` : ''}`; }).join('; ');
    L.push(`- ${w.date} ${w.session} ${w.version} ${w.durationMin} min, fatigue ${w.fatigue ?? '?'}/3, douleur ${w.pain ?? '?'}/2${w.painZones?.length ? ` (${w.painZones.join(', ')})` : ''}, sommeil ${w.sleep ?? '?'}/3, moral ${w.mood ?? '?'}/3${w.note ? `, note « ${w.note.slice(0, 120)} »` : ''} : ${ex}`);
  }
  const { best } = records();
  if (Object.keys(best).length) L.push(`Records : ${Object.entries(best).map(([e, b]) => `${e} ${b.w}kg×${b.r}`).join(', ')}`);
  const ms = S.entries.filter((e) => e.kind === 'measure');
  if (ms.length) { const f = ms[0], l = ms[ms.length - 1]; L.push(`Mesures : première ${f.date} ${JSON.stringify(f)} ; dernière ${l.date} ${JSON.stringify(l)}`.replace(/"kind":"measure",|"id":"[^"]+",/g, '')); }
  const rv = S.entries.filter((e) => e.kind === 'review').slice(-2);
  for (const r of rv) L.push(`Bilan du ${r.date} : marché « ${r.good} », freiné « ${r.hard} », à changer « ${r.change} », énergie ${r.energy ?? '?'}/3`);
  const live = getLive();
  if (live) L.push(`Séance en cours : ${live.session} ${live.version}, exercice ${live.idx + 1}/${live.items.length} (${live.items[live.idx].e})`);
  return L.join('\n');
}
async function loadCoach() {
  try { const r = await api('coach'); S.coach = { ...r, loaded: true }; }
  catch { S.coach = { enabled: false, messages: [], loaded: true, offline: true }; }
  render();
}
function md(t) {
  return esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/^[-•] (.*)$/gm, '• $1').replace(/\n/g, '<br>');
}
const TYPE_FR = { reps: 'répétitions', time: 'secondes', cardio: 'minutes' };
function planNames(plan) {
  const created = {};
  for (const p of plan) if (p.type === 'exercice') created[p.id] = p.nom;
  const name = (id) => created[id] || (EXERCISES[id] || S.settings.custom[id] ? getEx(id).name : null);
  return { created, name, label: (id) => esc(name(id) || id) + (name(id) ? '' : ' <span class="error">(inconnu, ignoré)</span>') };
}
function describeProposal(p, N) {
  const v = (k) => esc(VERSIONS[k]?.label || k);
  const exLine = (x, i) => `<div class="small">${i + 1}. ${N.label(x.e)} <span class="muted">${x.s} × ${x.r}</span></div>`;
  switch (p.type) {
    case 'exercice': return `<div class="stack" style="gap:4px"><b>Nouvel exercice : ${esc(p.nom)}</b><span class="small muted">${esc(p.muscles)}, mesuré en ${TYPE_FR[p.exType]}${p.charge ? ', avec charge' : ''}</span><span class="small">${esc(p.consigne)}</span>${p.ajouter_a ? `<span class="small">Placé dans la séance ${esc(p.ajouter_a.session)} ${v(p.ajouter_a.version)}, ${p.ajouter_a.s} × ${p.ajouter_a.r}</span>` : ''}</div>`;
    case 'seance': return `<div class="stack" style="gap:4px"><b>${esc(p.nom || `Séance ${p.session}`)}, version ${v(p.version)}, réécrite</b>${p.exercices.map(exLine).join('')}</div>`;
    case 'retouche': {
      const cur = clone(sessionsDef()[p.session][p.version]);
      const lines = p.operations.map((o) => {
        const tgt = o.numero && cur[o.numero - 1] ? esc(getEx(cur[o.numero - 1].e).name) : `n° ${o.numero ?? '?'}`;
        const sr = o.s && o.r ? ` (${o.s} × ${o.r})` : o.s ? ` (${o.s} séries)` : o.r ? ` (${o.r})` : '';
        const out = { ajouter: `Ajouter ${N.label(o.e)}${sr}${o.position ? ` en position ${o.position}` : ''}`, retirer: `Retirer ${tgt}`, remplacer: `Remplacer ${tgt} par ${N.label(o.e)}${sr}`, regler: `${tgt} : ${[o.s ? `${o.s} séries` : '', o.r ? `${o.r} ${TYPE_FR[getEx(cur[o.numero - 1]?.e).type] || 'répétitions'}` : ''].filter(Boolean).join(', ')}`, deplacer: `Déplacer ${tgt} en position ${o.position ?? '?'}` }[o.op];
        if (o.op === 'ajouter' && o.e) cur.splice(o.position ? o.position - 1 : cur.length, 0, { e: o.e });
        if (o.op === 'retirer' && o.numero) cur.splice(o.numero - 1, 1);
        if (o.op === 'remplacer' && cur[o.numero - 1] && o.e) cur[o.numero - 1].e = o.e;
        return `<div class="small">• ${out}</div>`;
      }).join('');
      return `<div class="stack" style="gap:4px"><b>Séance ${esc(p.session)}, version ${v(p.version)}</b>${lines}</div>`;
    }
    case 'rythme': return `<b>Passer à ${p.perWeek} séances par semaine</b>`;
    case 'decalage': return `<b>${p.semaines < 0 ? 'Reculer' : 'Avancer'} de ${plural(Math.abs(p.semaines), 'semaine', 'semaines')} dans le cycle</b>`;
    case 'bloc': return `<b>Bloc ${p.bloc} : ${esc(BLOCK_TEMPLATES[p.blocType]?.name || p.blocType)}</b>`;
    case 'cycle': {
      const blocs = p.blocs.length ? p.blocs : MACRO_TEMPLATES[p.objectif].blocks;
      return `<div class="stack" style="gap:4px"><b>Nouveau cycle : ${esc(p.nom || MACRO_TEMPLATES[p.objectif].name)}</b><span class="small">${p.perWeek} séances par semaine, ${blocs.length * 8} semaines</span><span class="small muted">${blocs.map((b) => esc(BLOCK_TEMPLATES[b].name)).join(' → ')}</span>${p.seances.map((x) => `<span class="small">Séance ${esc(x.session)} ${v(x.version)} : ${x.exercices.map((e) => N.label(e.e)).join(', ')}</span>`).join('')}</div>`;
    }
    default: return '';
  }
}
function proposalCard(m) {
  const plan = Array.isArray(m.proposal) ? m.proposal : [m.proposal];
  const applied = (S.settings.appliedProposals || []).includes(m.id);
  const N = planNames(plan);
  return `<div class="card accent"><span class="card-title">${plan.length > 1 ? `Plan en ${plan.length} changements` : 'Proposition'}</span>
    ${plan.map((p) => `<div style="padding:8px 0;border-top:1px solid var(--line)">${describeProposal(p, N)}</div>`).join('')}
    ${applied ? '<span class="small"><b>Traité ✓</b></span>' : `<div class="row"><button class="btn small grow" data-act="applyProposal" data-id="${m.id}">${plan.length > 1 ? 'Tout appliquer' : 'Appliquer'}</button><button class="btn ghost small" data-act="ignoreProposal" data-id="${m.id}">Ignorer</button></div>`}</div>`;
}
function applyPlan(plan) {
  const st = clone(S.settings);
  st.custom = st.custom || {};
  const sess = () => st.sessions || (st.sessions = clone(SESSIONS));
  const known = (id) => !!(EXERCISES[id] || st.custom[id]);
  const defR = (id) => { const t = EXERCISES[id]?.type || st.custom[id]?.type; return t === 'time' ? 30 : t === 'cardio' ? 8 : 10; };
  const skipped = [];
  const info = cycleInfo();
  for (const p of plan) {
    if (p.type === 'exercice') {
      st.custom[p.id] = { name: p.nom, muscles: p.muscles, cue: p.consigne, type: p.exType, load: p.charge && p.exType === 'reps', step: 2.5, alt: [], byCoach: true };
      if (p.ajouter_a) { const list = sess()[p.ajouter_a.session][p.ajouter_a.version]; list.splice(p.ajouter_a.position ? p.ajouter_a.position - 1 : list.length, 0, { e: p.id, s: p.ajouter_a.s, r: p.ajouter_a.r }); }
    } else if (p.type === 'seance') {
      const ex = p.exercices.filter((x) => known(x.e));
      if (!ex.length) { skipped.push(`séance ${p.session}`); continue; }
      sess()[p.session][p.version] = ex.map((x) => ({ e: x.e, s: x.s, r: x.r }));
      if (p.nom) sess()[p.session].name = p.nom;
    } else if (p.type === 'retouche') {
      const list = sess()[p.session][p.version];
      for (const o of p.operations) {
        const i = (o.numero || 0) - 1;
        if (o.op === 'ajouter' && o.e && known(o.e)) list.splice(o.position ? Math.min(o.position - 1, list.length) : list.length, 0, { e: o.e, s: o.s || 3, r: o.r || defR(o.e) });
        else if (o.op === 'retirer' && list[i] && list.length > 1) list.splice(i, 1);
        else if (o.op === 'remplacer' && list[i] && o.e && known(o.e)) { list[i].e = o.e; if (o.s) list[i].s = o.s; if (o.r) list[i].r = o.r; }
        else if (o.op === 'regler' && list[i]) { if (o.s) list[i].s = o.s; if (o.r) list[i].r = o.r; }
        else if (o.op === 'deplacer' && list[i] && o.position) { const [x] = list.splice(i, 1); list.splice(Math.min(o.position - 1, list.length), 0, x); }
        else skipped.push(`${o.op} n° ${o.numero ?? '?'}`);
      }
    } else if (p.type === 'rythme') {
      st.perWeek = p.perWeek; st.cycles[st.cycles.length - 1].perWeek = p.perWeek;
    } else if (p.type === 'decalage') {
      const c = st.cycles[st.cycles.length - 1]; const per = c.perWeek || st.perWeek;
      const done = workouts().filter((w) => w.cycleId === c.id).length;
      c.offset = Math.max(-done, (c.offset || 0) + p.semaines * per);
    } else if (p.type === 'bloc') {
      const idx = p.bloc - 1; const c = st.cycles[st.cycles.length - 1];
      if (idx <= info.bi && !info.finished) { skipped.push(`bloc ${p.bloc} déjà commencé`); continue; }
      while (c.blocks.length <= idx && c.blocks.length < 6) c.blocks.push({ tpl: p.blocType });
      if (c.blocks[idx]) c.blocks[idx].tpl = p.blocType;
    } else if (p.type === 'cycle') {
      const c = newCycle(p.objectif, today(), p.perWeek);
      if (p.blocs.length) c.blocks = p.blocs.map((tpl) => ({ tpl }));
      if (p.nom) c.name = p.nom;
      st.cycles.push(c); st.perWeek = p.perWeek;
      for (const x of p.seances) { const ex = x.exercices.filter((e) => known(e.e)); if (ex.length) { sess()[x.session][x.version] = ex.map((e) => ({ e: e.e, s: e.s, r: e.r })); if (x.nom) sess()[x.session].name = x.nom; } }
    }
  }
  return { st, skipped };
}
function viewCoach() {
  if (!S.coach) { loadCoach(); return `<main class="page">${head('Ton préparateur, qui connaît tes séances', 'Coach')}<p class="muted">Chargement…</p></main>${tabs('#/coach')}`; }
  const C = S.coach;
  const hasProfile = S.settings.profile && (S.settings.profile.goal || S.settings.profile.history);
  const chips = ['Analyse ma dernière semaine', 'Explique-moi ma phase actuelle', 'J’ai une gêne à l’épaule, que changer ?', 'Adapte ma séance B pour la maison', 'Comment bien faire le soulevé de terre roumain ?'];
  const bubbles = (C.messages || []).map((m) => m.role === 'user'
    ? `<div class="bubble-me">${md(m.text)}</div>`
    : `<div class="bubble-coach">${md(m.text.replace(/\n\[Proposition envoyée[^\]]*\]$/, ''))}</div>${m.proposal ? proposalCard(m) : ''}`).join('');
  return `<main class="page">${head('Ton préparateur, qui connaît tes séances', 'Coach')}
    ${!C.enabled ? `<div class="card"><span class="card-title">${C.offline ? 'Pas de réseau' : 'Le coach n’est pas encore activé'}</span><span class="small">${C.offline ? 'Le coach a besoin d’Internet.' : 'La personne qui gère le serveur doit ajouter une clé d’API Anthropic (voir le README).'}</span></div>` : ''}
    ${!hasProfile ? '<a class="card accent" href="#/profil"><span class="card-title">Remplis ton profil sportif</span><span class="small muted">Âge, objectifs, blessures : le coach s’en sert pour t’aider.</span></a>' : ''}
    <div class="stack" style="gap:10px">${bubbles || '<p class="small muted">Pose ta question. Le coach voit ton cycle, tes séances, ton historique et tes ressentis. Il peut te proposer de modifier une séance : rien ne change tant que tu n’appuies pas sur Appliquer.</p>'}</div>
    ${C.loading ? '<p class="small muted" role="status">Le coach réfléchit…</p>' : ''}
    ${C.enabled ? `<div class="chips">${chips.map((c) => `<button type="button" data-act="coachChip" data-t="${esc(c)}">${esc(c)}</button>`).join('')}</div>
    <div class="field"><label for="coachIn">Ton message</label><textarea id="coachIn" data-bind="coachDraft" rows="3">${esc(S.ui.coachDraft || '')}</textarea></div>
    <button class="btn" data-act="coachSend" ${C.loading ? 'disabled' : ''}>Envoyer</button>` : ''}
    <p class="small muted">Le coach ne remplace pas un médecin. Tes messages et tes données d’entraînement sont envoyés à Claude (Anthropic) pour répondre.${C.messages?.length ? ' <button class="link small" style="display:inline;padding:0;min-height:0" data-act="coachClear">Effacer la conversation</button>' : ''}</p>
  </main>${tabs('#/coach')}`;
}
// ---------- suivi ----------
function viewSuivi() {
  const fl = flame();
  const ws = workouts();
  const last12 = fl.weeks.slice(-12);
  while (last12.length < 12) last12.unshift({ st: 'none' });
  const tot = ws.reduce((a, w) => a + volumeOf(w), 0);
  return `<main class="page">${head('Ta progression', 'Suivi')}
    <div class="card"><div class="row between"><span class="card-title">Flamme</span><span class="badge-pill" style="background:var(--bg)">${flameSvg()} ${fl.streak} sem. · record ${fl.best}</span></div>
      <div class="weeks" aria-label="12 dernières semaines">${last12.map((w) => `<div class="${w.st}" title="${w.k ? esc(fmtDate(w.k, { day: 'numeric', month: 'short' })) : ''}"></div>`).join('')}</div>
      <span class="small muted">${fl.per} séances par semaine gardent la flamme. Un joker par mois couvre une semaine ratée${fl.jokerLeft ? ' (disponible ce mois-ci)' : ' (déjà utilisé ce mois-ci)'}.</span></div>
    <div class="grid3"><div class="stat"><b>${ws.length}</b><span>séances</span></div><div class="stat"><b>${num(Math.round(ws.reduce((a, w) => a + (w.durationMin || 0), 0) / 6) / 10)}</b><span>heures</span></div><div class="stat"><b>${num(Math.round(tot / 100) / 10)}</b><span>tonnes</span></div></div>
    <div class="grid2"><a class="card accent" href="#/stats"><span class="card-title">Statistiques</span><span class="small muted">et repères mondiaux</span></a>
      <a class="card accent" href="#/badges"><span class="card-title">Badges</span><span class="small muted">${badges().filter((b) => b.got).length} sur ${badges().length}</span></a></div>
    <a class="card" href="#/corps"><span class="card-title">Corps : mensurations et photos</span><span class="small muted">Une fois par mois, même heure, même lumière</span></a>
    <a class="card" href="#/historique"><span class="card-title">Historique des séances</span></a>
    <a class="card" href="#/bilan"><span class="card-title">Bilan de la semaine</span><span class="small muted">${S.entries.filter((e) => e.kind === 'review').length} bilan(s) fait(s)</span></a>
  </main>${tabs('#/suivi')}`;
}
function bars(values, fmt = (v) => v) {
  const max = Math.max(1, ...values);
  return `<div class="bars">${values.map((v) => `<div class="${v ? '' : 'zero'}" style="height:${Math.max(3, Math.round((v / max) * 70))}px" title="${esc(fmt(v))}"></div>`).join('')}</div>`;
}
function viewStats() {
  const ws = workouts();
  const cur = mondayOf(today());
  const keys = Array.from({ length: 12 }, (_, i) => addDays(cur, -7 * (11 - i)));
  const by = (fn) => keys.map((k) => ws.filter((w) => mondayOf(w.date) === k).reduce((a, w) => a + fn(w), 0));
  const counts = by(() => 1);
  const vols = by(volumeOf);
  const mins = by((w) => w.durationMin || 0);
  const v = { top: 0, calme: 0, flemme: 0 };
  ws.forEach((w) => { v[w.version] = (v[w.version] || 0) + 1; });
  const { best } = records();
  const recent = ws.filter((w) => daysBetween(w.date, today()) <= 28);
  const avg = (f) => { const xs = recent.map((w) => w[f]).filter((x) => x != null); return xs.length ? num(Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10) : '–'; };
  const daysThisWeek = new Set(ws.filter((w) => mondayOf(w.date) === cur).map((w) => w.date)).size;
  const last4 = keys.slice(-4).map((k) => new Set(ws.filter((w) => mondayOf(w.date) === k).map((w) => w.date)).size);
  const avgDays = num(last4.reduce((a, b) => a + b, 0) / 4);
  const minWeek = mins[11];
  const pct = Math.min(100, Math.round((minWeek / WORLD.cardio.value) * 100));
  return `<main class="page">${back('#/suivi', 'Suivi')}${head('12 dernières semaines', 'Statistiques')}
    <div class="card"><span class="card-title">Séances par semaine</span>${bars(counts)}</div>
    <div class="card"><span class="card-title">Volume soulevé par semaine</span>${bars(vols, (x) => `${x} kg`)}<span class="small muted">Cette semaine : ${num(vols[11])} kg</span></div>
    <div class="card"><span class="card-title">Tes versions</span><div class="grid3"><div class="stat"><b style="color:var(--accent)">${v.top}</b><span>Top</span></div><div class="stat"><b style="color:var(--calme)">${v.calme}</b><span>Calme</span></div><div class="stat"><b style="color:var(--flemme)">${v.flemme}</b><span>Flemme</span></div></div></div>
    <div class="card"><span class="card-title">Ressenti sur 4 semaines</span><span class="small">Fatigue ${avg('fatigue')} /3 · Sommeil ${avg('sleep')} /3 · Moral ${avg('mood')} /3</span></div>
    <h2>Face au monde</h2>
    <div class="card"><span class="card-title">Renforcement musculaire</span>
      <span class="small">Cette semaine : ${plural(daysThisWeek, 'jour', 'jours')} · moyenne sur 4 semaines : ${avgDays}.</span>
      <span class="small muted">L’OMS recommande au moins ${WORLD.muscleDays.value} jours par semaine. ${daysThisWeek >= 2 ? 'Objectif atteint.' : ''}</span></div>
    <div class="card"><span class="card-title">Activité de la semaine</span>
      <div class="meter"><i style="width:${pct}%"></i></div>
      <span class="small">${minWeek} min sur ${WORLD.cardio.value} recommandées par l’OMS.</span>
      <span class="small muted">Environ ${WORLD.inactive.value} % ${WORLD.inactive.text} (${WORLD.inactive.source}). ${minWeek >= 150 ? 'Cette semaine, tu fais partie des personnes assez actives.' : 'Tes séances comptent ; la marche et le vélo aussi.'}</span></div>
    <div class="card"><span class="card-title">Tes records</span>
      ${Object.keys(best).length ? `<table><thead><tr><th>Exercice</th><th>Meilleure</th><th>Max estimé</th></tr></thead><tbody>${Object.entries(best).map(([e, b]) => `<tr><td>${esc(getEx(e).name)}</td><td>${num(b.w)} kg × ${b.r}</td><td>${num(Math.round(b.e1))} kg</td></tr>`).join('')}</tbody></table><span class="small muted">Max estimé sur 1 répétition (formule d’Epley). Ne le teste pas pour de vrai pendant la reprise.</span>` : '<span class="small muted">Tes records apparaîtront après tes premières séances.</span>'}</div>
    <p class="small muted">Sources : <a href="${WORLD.inactive.url}" target="_blank" rel="noopener">OMS 2024</a>, <a href="${WORLD.cardio.url}" target="_blank" rel="noopener">recommandations OMS</a>.</p>
  </main>`;
}
function viewBadges() {
  const bs = badges();
  const got = bs.filter((b) => b.got).length;
  const icon = (on) => `<svg width="52" height="52" viewBox="0 0 48 48" aria-hidden="true"><path d="M24 3 42 13.5v21L24 45 6 34.5v-21z" fill="${on ? 'var(--accent)' : 'var(--card)'}" stroke="${on ? 'var(--accent)' : 'var(--line)'}" stroke-width="2"/><path d="M24 15l2.8 5.8 6.2.9-4.5 4.4 1.1 6.3-5.6-3-5.6 3 1.1-6.3-4.5-4.4 6.2-.9z" fill="${on ? '#fff' : 'var(--line)'}"/></svg>`;
  return `<main class="page">${back('#/suivi', 'Suivi')}${head(`${got} sur ${bs.length}`, 'Badges')}
    <div class="grid4">${bs.map((b) => `<div class="badge ${b.got ? 'got' : ''}" title="${esc(b.desc)}">${icon(b.got)}<span>${esc(b.name)}</span><span class="visually-hidden">${b.got ? 'obtenu' : 'pas encore'}</span></div>`).join('')}</div>
    <p class="small muted">Les badges récompensent la régularité et l’écoute de ton corps, pas le fait de forcer.</p></main>`;
}
function viewHistorique() {
  const ws = workouts().slice().reverse();
  return `<main class="page">${back('#/suivi', 'Suivi')}${head(plural(ws.length, 'séance', 'séances'), 'Historique')}
    ${ws.map((w) => `<details class="card"><summary><div class="row between"><span class="card-title">${esc(fmtDate(w.date, { weekday: 'short', day: 'numeric', month: 'short' }))} · ${esc(sessionsDef()[w.session]?.name || w.session)}</span><span class="small" style="color:${VERSIONS[w.version]?.color}">${VERSIONS[w.version]?.label}</span></div>
      <span class="small muted">${w.durationMin} min · ${num(w.volume || 0)} kg${w.fatigue ? ` · fatigue ${w.fatigue}/3` : ''}${w.painZones?.length ? ` · douleur : ${w.painZones.map((z) => (PAIN_ZONES.find((p) => p[0] === z) || [, z])[1].toLowerCase()).join(', ')}` : ''}</span></summary>
      ${w.items.map((it) => `<div class="small"><b>${esc(it.name || getEx(it.e).name)}</b>${it.replacedFrom ? ' (remplacé)' : ''} : ${it.sets.filter((s) => s.done).map((s) => (s.w ? `${num(s.w)} kg × ${s.r}` : `${s.r} ${unit(it.e)}`)).join(' · ') || 'non fait'}</div>`).join('')}
      ${w.note ? `<p class="small muted">${esc(w.note)}</p>` : ''}
      <button class="link" style="color:var(--danger)" data-act="delWorkout" data-id="${esc(w.id)}">Supprimer cette séance</button></details>`).join('') || '<p class="muted">Pas encore de séance.</p>'}
  </main>`;
}
function viewBilan() {
  const b = S.ui.review || (S.ui.review = {});
  const reviews = S.entries.filter((e) => e.kind === 'review').slice().reverse();
  const fl = flame();
  return `<main class="page">${back('#/suivi', 'Suivi')}${head(`${fl.thisWeek} séance(s) cette semaine`, 'Bilan')}
    <div class="field"><label for="r1">Qu’est-ce qui a marché ?</label><textarea id="r1" data-bind="rv-good">${esc(b.good || '')}</textarea></div>
    <div class="field"><label for="r2">Qu’est-ce qui t’a freiné ?</label><textarea id="r2" data-bind="rv-hard">${esc(b.hard || '')}</textarea></div>
    <div class="field"><label for="r3">Une chose à changer la semaine prochaine ?</label><textarea id="r3" data-bind="rv-change">${esc(b.change || '')}</textarea></div>
    <div class="card"><span class="card-title">Énergie cette semaine</span>${choice('rvEnergy', [['1', 'Basse'], ['2', 'Correcte'], ['3', 'Haute']], b.energy)}</div>
    <button class="btn" data-act="saveReview">Enregistrer le bilan</button>
    ${reviews.length ? `<h2>Bilans précédents</h2>${reviews.slice(0, 10).map((r) => `<div class="card small"><b>${esc(fmtDate(r.date, { day: 'numeric', month: 'long' }))}</b>${r.change ? `<span>À changer : ${esc(r.change)}</span>` : ''}${r.good ? `<span class="muted">Marché : ${esc(r.good)}</span>` : ''}</div>`).join('')}` : ''}
  </main>`;
}

// ---------- corps ----------
const MEASURES = [['weight', 'Poids (kg)'], ['waist', 'Tour de taille (cm)'], ['chest', 'Tour de poitrine (cm)'], ['arm', 'Tour de bras (cm)'], ['thigh', 'Tour de cuisse (cm)'], ['fat', 'Masse grasse (%)'], ['muscle', 'Masse musculaire (kg)']];
function lineChart(points) {
  if (points.length < 2) return '';
  const xs = points.map((p) => fromKey(p.date).getTime());
  const ys = points.map((p) => p.v);
  const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
  const [y0, y1] = [Math.min(...ys) - 0.5, Math.max(...ys) + 0.5];
  const P = points.map((p, i) => `${10 + ((xs[i] - x0) / (x1 - x0 || 1)) * 280},${110 - ((p.v - y0) / (y1 - y0)) * 100}`);
  return `<svg class="chart" viewBox="0 0 300 120" role="img" aria-label="Évolution du poids"><polyline fill="none" stroke="var(--accent)" stroke-width="3" points="${P.join(' ')}"/>${P.map((p) => `<circle cx="${p.split(',')[0]}" cy="${p.split(',')[1]}" r="4" fill="var(--accent)"/>`).join('')}</svg>`;
}
function viewCorps() {
  const ms = S.entries.filter((e) => e.kind === 'measure');
  const first = ms[0], last = ms[ms.length - 1];
  const f = S.ui.measure || (S.ui.measure = { date: today() });
  const poses = ['face', 'profil', 'dos'];
  const byPose = (p) => S.photos.filter((x) => x.pose === p);
  return `<main class="page">${back('#/suivi', 'Suivi')}${head('Une fois par mois', 'Corps')}
    ${last ? `<div class="card"><span class="card-title">Dernière mesure · ${esc(fmtDate(last.date, { day: 'numeric', month: 'long' }))}</span>
      ${MEASURES.filter(([k]) => last[k] != null).map(([k, l]) => { const d = first && first !== last && first[k] != null ? last[k] - first[k] : null; return `<div class="row between small"><span>${l}</span><span><b>${num(last[k])}</b>${d != null ? ` <span class="muted">(${d >= 0 ? '+' : ''}${num(d)} depuis le début)</span>` : ''}</span></div>`; }).join('')}
      ${lineChart(ms.filter((m) => m.weight != null).map((m) => ({ date: m.date, v: m.weight })))}</div>` : ''}
    <div class="card"><span class="card-title">Nouvelle mesure</span>
      <div class="field"><label for="m-date">Date</label><input id="m-date" type="date" data-bind="m-date" value="${esc(f.date)}"></div>
      <div class="grid2">${MEASURES.map(([k, l]) => `<div class="field"><label for="m-${k}">${l}</label><input id="m-${k}" type="number" inputmode="decimal" step="any" data-bind="m-${k}" value="${esc(f[k] ?? '')}"></div>`).join('')}</div>
      <span class="small muted">Masse grasse et musculaire : recopie la balance du club si tu veux. Ces balances donnent une tendance, pas une mesure précise.</span>
      <button class="btn" data-act="saveMeasure">Enregistrer</button></div>
    <h2>Photos</h2>
    <p class="small muted">Privées : visibles seulement quand tu es connecté. Même lumière, même tenue, à jeun le matin.</p>
    ${S.online ? `<div class="grid3">${poses.map((p) => `<label class="btn ghost small" style="text-transform:capitalize">${p}<input type="file" accept="image/*" data-photo="${p}" hidden></label>`).join('')}</div>` : '<p class="small">Les photos s’ajoutent quand tu es connecté à Internet.</p>'}
    ${poses.map((p) => { const ph = byPose(p); if (!ph.length) return ''; const a = ph[0], b = ph[ph.length - 1];
      return `<div class="card"><span class="card-title" style="text-transform:capitalize">${p}</span>${ph.length > 1 ? `<div class="grid2"><figure style="margin:0"><img src="/api/photos/${a.id}" alt="Photo ${p} du ${esc(a.date)}" style="width:100%;border-radius:12px"><figcaption class="small muted">${esc(fmtDate(a.date, { day: 'numeric', month: 'short', year: 'numeric' }))}</figcaption></figure><figure style="margin:0"><img src="/api/photos/${b.id}" alt="Photo ${p} du ${esc(b.date)}" style="width:100%;border-radius:12px"><figcaption class="small muted">${esc(fmtDate(b.date, { day: 'numeric', month: 'short', year: 'numeric' }))}</figcaption></figure></div>` : ''}
      <details><summary class="small">Toutes (${ph.length})</summary><div class="thumbs">${ph.map((x) => `<div><img src="/api/photos/${x.id}" alt="Photo ${p} du ${esc(x.date)}" loading="lazy"><button class="link small" data-act="delPhoto" data-id="${x.id}">Supprimer</button></div>`).join('')}</div></details></div>`; }).join('')}
    ${ms.length ? `<details class="card"><summary class="card-title">Toutes les mesures (${ms.length})</summary>${ms.slice().reverse().map((m) => `<div class="row between small"><span>${esc(m.date)} · ${MEASURES.filter(([k]) => m[k] != null).map(([k, l]) => `${l.split(' (')[0]} ${num(m[k])}`).join(', ')}</span><button class="link" data-act="delMeasure" data-id="${esc(m.id)}">Suppr.</button></div>`).join('')}</details>` : ''}
  </main>`;
}
async function uploadPhoto(file, pose) {
  const img = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => null);
  if (!img) return toast('Image illisible');
  const scale = Math.min(1, 1280 / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.85));
  try {
    const p = await api(`photos?date=${today()}&pose=${pose}`, { method: 'POST', body: blob, raw: true });
    S.photos.push(p); saveCache(); toast('Photo ajoutée'); render();
  } catch (e) { toast(e.message); }
}

// ---------- bibliothèque ----------
async function loadLib() {
  if (!S.lib) S.lib = await (await fetch('/data/exercises.json')).json();
  return S.lib;
}
function viewBiblio(params) {
  if (!S.lib) { loadLib().then(render).catch(() => toast('Bibliothèque indisponible hors connexion')); return `<main class="page">${back('#/', 'Retour')}<p>Chargement de la bibliothèque…</p></main>`; }
  const q = (S.ui.libQ || '').trim().toLowerCase();
  const mu = S.ui.libMuscle || '';
  const eq = S.ui.libEquip || '';
  const res = S.lib.filter((x) => (!q || x.name.toLowerCase().includes(q) || (MUSCLES_FR[x.primaryMuscles[0]] || '').toLowerCase().includes(q)) && (!mu || x.primaryMuscles.includes(mu)) && (!eq || String(x.equipment) === eq)).slice(0, 40);
  const pick = params.get('pick');
  return `<main class="page">${back(pick ? '#/remplacer' : '#/seances', 'Retour')}${head(`${S.lib.length} exercices · noms en anglais`, 'Bibliothèque')}
    <div class="field"><label for="libq">Chercher</label><input id="libq" type="search" data-bind="libQ" value="${esc(S.ui.libQ || '')}" placeholder="Ex. : row, lunge, press"></div>
    <div class="grid2"><select aria-label="Muscle" data-bind="libMuscle"><option value="">Tous les muscles</option>${Object.entries(MUSCLES_FR).map(([k, l]) => `<option value="${k}" ${mu === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <select aria-label="Matériel" data-bind="libEquip"><option value="">Tout matériel</option>${Object.entries(EQUIP_FR).map(([k, l]) => `<option value="${k}" ${eq === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    <div id="libres" class="stack">${res.map((x) => `<a class="card" href="#/exo?id=${encodeURIComponent(x.id)}${pick ? '&pick=1' : ''}"><div class="row"><img src="/img/ex/${encodeURIComponent(x.id)}/0.jpg" data-fallback="${remoteImg(x.id, 0)}" alt="" style="width:56px;height:56px;object-fit:cover;border-radius:10px" loading="lazy"><div class="grow"><span class="card-title">${esc(x.name)}</span><br><span class="small muted">${esc(x.primaryMuscles.map((m) => MUSCLES_FR[m] || m).join(', '))} · ${esc(EQUIP_FR[String(x.equipment)] || x.equipment)}</span></div></div></a>`).join('') || '<p class="muted">Aucun résultat.</p>'}</div>
    <h2>Pas trouvé ?</h2>
    <a class="btn ghost" target="_blank" rel="noopener" href="https://www.youtube.com/results?search_query=${encodeURIComponent((S.ui.libQ || 'exercice musculation') + ' exécution')}">Chercher une vidéo sur YouTube</a>
    <a class="btn ghost" href="#/creer${pick ? '?pick=1' : ''}">Créer mon exercice</a>
  </main>`;
}
function viewExo(params) {
  if (!S.lib) { loadLib().then(render); return '<main class="page"><p>Chargement…</p></main>'; }
  const x = S.lib.find((e) => e.id === params.get('id'));
  if (!x) return `<main class="page">${back('#/biblio', 'Bibliothèque')}<p>Exercice introuvable.</p></main>`;
  const pick = params.get('pick');
  if (S.ui.exoFor !== x.id) { S.ui.exoFor = x.id; S.ui.exoName = undefined; }
  const f = S.ui.exoName ?? x.name;
  return `<main class="page">${back(`#/biblio${pick ? '?pick=1' : ''}`, 'Bibliothèque')}${head(`${x.primaryMuscles.map((m) => MUSCLES_FR[m] || m).join(', ')} · ${EQUIP_FR[String(x.equipment)] || x.equipment} · ${x.level}`, x.name)}
    <div class="pics">${[0, 1].map((k) => `<img src="/img/ex/${encodeURIComponent(x.id)}/${k}.jpg" data-fallback="${remoteImg(x.id, k)}" alt="${esc(x.name)}, position ${k + 1}">`).join('')}</div>
    <div class="card"><span class="card-title">Consignes (en anglais)</span><ol class="small" style="margin:0;padding-left:18px">${x.instructions.map((i) => `<li>${esc(i)}</li>`).join('')}</ol></div>
    <div class="field"><label for="exoName">Nom en français (facultatif)</label><input id="exoName" type="text" data-bind="exoName" value="${esc(f)}"></div>
    <button class="btn" data-act="addLib" data-id="${esc(x.id)}" data-pick="${pick ? 1 : ''}">${pick ? 'Utiliser à la place' : 'Ajouter à mes exercices'}</button></main>`;
}
function viewCreer(params) {
  const c = S.ui.create || (S.ui.create = { type: 'reps', load: 'oui' });
  return `<main class="page">${back('#/biblio', 'Bibliothèque')}${head('Ton exercice', 'Créer')}
    <div class="field"><label for="c-name">Nom</label><input id="c-name" type="text" data-bind="c-name" value="${esc(c.name || '')}"></div>
    <div class="field"><label for="c-muscles">Muscles</label><input id="c-muscles" type="text" data-bind="c-muscles" value="${esc(c.muscles || '')}" placeholder="Ex. : épaules"></div>
    <div class="field"><label for="c-link">Lien vidéo ou page (facultatif)</label><input id="c-link" type="text" inputmode="url" data-bind="c-link" value="${esc(c.link || '')}"></div>
    <div class="field"><label for="c-cue">Consigne (facultatif)</label><textarea id="c-cue" data-bind="c-cue">${esc(c.cue || '')}</textarea></div>
    <div class="card"><span class="card-title">Mesuré en</span>${choice('cType', [['reps', 'Répétitions'], ['time', 'Secondes'], ['cardio', 'Minutes']], c.type)}</div>
    ${c.type === 'reps' ? `<div class="card"><span class="card-title">Avec une charge en kg ?</span>${choice('cLoad', [['oui', 'Oui'], ['non', 'Non']], c.load)}</div>` : ''}
    <button class="btn" data-act="createEx" data-pick="${params.get('pick') ? 1 : ''}">Créer</button></main>`;
}

// ---------- profil ----------
function viewProfil() {
  const st = S.settings;
  const q = queue().length;
  return `<main class="page">${head(S.me.email, S.me.name)}
    ${q ? `<div class="card small">${q} modification(s) en attente d’envoi. Elles partiront dès que tu auras du réseau.</div>` : ''}
    <details class="card" ${S.settings.profile ? '' : 'open'}><summary class="card-title">Mon profil sportif</summary>
      <span class="small muted">Le coach s’en sert pour adapter ses conseils. Rien n’est obligatoire.</span>
      <div class="grid3">${[['age', 'Âge'], ['height', 'Taille (cm)'], ['weight', 'Poids (kg)']].map(([k, l]) => `<div class="field"><label for="pf-${k}">${l}</label><input id="pf-${k}" type="number" inputmode="decimal" data-bind="pf-${k}" value="${esc(st.profile?.[k] ?? '')}"></div>`).join('')}</div>
      <span class="small muted">Niveau</span>${choice('pfLevel', [['debutant', 'Débutant'], ['reprise', 'Reprise'], ['intermediaire', 'Intermédiaire'], ['avance', 'Avancé']], st.profile?.level)}
      ${[['goal', 'Objectifs'], ['history', 'Blessures, opérations, douleurs'], ['sports', 'Sports pratiqués, avant et maintenant'], ['equipment', 'Matériel à la maison']].map(([k, l]) => `<div class="field"><label for="pf-${k}">${l}</label><textarea id="pf-${k}" data-bind="pf-${k}" rows="2">${esc(st.profile?.[k] ?? '')}</textarea></div>`).join('')}
    </details>
    <div class="card"><span class="card-title">Séances par semaine</span>${choice('perWeek', [['2', '2'], ['3', '3'], ['4', '4']], String(st.perWeek))}</div>
    <div class="card"><span class="card-title">Rappels dans ton agenda</span>
      ${choice('days', [[1, 'Lun'], [2, 'Mar'], [3, 'Mer'], [4, 'Jeu'], [5, 'Ven'], [6, 'Sam'], [0, 'Dim']].map(([v, l]) => [String(v), l]), st.days.map(String), true)}
      <div class="field"><label for="hour">Heure</label><input id="hour" type="time" data-bind="hour" value="${esc(st.hour)}"></div>
      <button class="btn ghost small" data-act="ics">Télécharger le calendrier (.ics)</button>
      <span class="small muted">Importe-le dans Google Agenda, par exemple dans ton agenda Ma Journée. Rappel 30 minutes avant.</span></div>
    <div class="card"><span class="card-title">Hors connexion</span>
      <span class="small">Tes séances, leurs images et la liste des 887 exercices restent sur ton téléphone : tu peux t’entraîner sans réseau, et tout part au serveur dès qu’il revient.</span>
      ${(() => { const o = S.ui.offlineCount; if (o == null) { setTimeout(offlineStatus, 0); return ''; } if (o === 'loading') return ''; if (o === -1) return '<span class="small error">Ce navigateur ne garde pas l’appli hors connexion.</span>'; return `<span class="small muted">${o.images} images gardées${o.lib ? ', bibliothèque comprise' : ''}${o.usage ? `, ${o.usage}` : ''}.</span>`; })()}
      ${S.ui.offline?.running && S.ui.offline.full ? `<div class="meter"><i style="width:${Math.round((S.ui.offline.done / S.ui.offline.total) * 100)}%"></i></div><span class="small muted">${S.ui.offline.done} sur ${S.ui.offline.total}…</span>` : `<button class="btn ghost small" data-act="warmFull">Garder aussi toutes les images de la bibliothèque (environ 50 Mo)</button><span class="small muted">De préférence en Wi-Fi. Sans réseau, le coach et les photos ne marchent pas.</span>`}</div>
    <div class="card"><span class="card-title">Mes données</span>
      <a class="btn ghost small" href="/api/export" download>Tout exporter (JSON)</a>
      <button class="btn ghost small" data-act="csv">Exporter les séries (tableur CSV)</button></div>
    <div class="card"><span class="card-title">Inviter des potes</span><span class="small">Envoie-leur l’adresse de l’appli et le code d’invitation. Chacun a son compte et ses données ; personne ne voit celles des autres.</span></div>
    <details class="card"><summary class="card-title">Mot de passe</summary>
      <div class="field"><label for="pw-old">Mot de passe actuel</label><input id="pw-old" type="password" autocomplete="current-password" data-bind="pwOld"></div>
      <div class="field"><label for="pw-new">Nouveau mot de passe</label><input id="pw-new" type="password" autocomplete="new-password" data-bind="pwNew"></div>
      <button class="btn ghost small" data-act="changePw">Changer</button></details>
    <button class="btn ghost" data-act="logout">Me déconnecter</button>
    <details class="card"><summary class="card-title" style="color:var(--danger)">Supprimer mon compte</summary>
      <p class="small">Tout est effacé : séances, mesures, photos. Exporte d’abord si tu veux garder une copie.</p>
      <div class="field"><label for="pw-del">Mot de passe</label><input id="pw-del" type="password" autocomplete="current-password" data-bind="pwDel"></div>
      <button class="btn danger small" data-act="deleteAccount">Supprimer définitivement</button></details>
  </main>${tabs('#/profil')}`;
}
function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function makeIcs() {
  const st = S.settings;
  const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
  const [hh, mm] = st.hour.split(':');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Appli sport//FR', 'CALSCALE:GREGORIAN'];
  for (const d of st.days) {
    let k = today();
    while (fromKey(k).getDay() !== Number(d)) k = addDays(k, 1);
    lines.push('BEGIN:VEVENT', `UID:${uid()}@appli-sport`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`,
      `DTSTART;TZID=Europe/Paris:${k.replace(/-/g, '')}T${hh}${mm}00`, 'DURATION:PT1H', `RRULE:FREQ=WEEKLY;BYDAY=${DAYS[d]}`,
      'SUMMARY:Séance de sport', 'DESCRIPTION:Top, Calme ou Flemme : les trois comptent.',
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Séance dans 30 minutes', 'TRIGGER:-PT30M', 'END:VALARM', 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}
function makeCsv() {
  const rows = [['date', 'seance', 'version', 'bloc', 'semaine', 'phase', 'exercice', 'serie', 'charge_kg', 'repetitions_ou_duree', 'faite', 'rep_en_reserve', 'fatigue', 'douleur', 'sommeil', 'moral']];
  for (const w of workouts()) for (const it of w.items) it.sets.forEach((s, i) => rows.push([w.date, w.session, w.version, (w.block ?? 0) + 1, (w.week ?? 0) + 1, w.phase, it.name || getEx(it.e).name, i + 1, s.w ?? '', s.r, s.done ? 1 : 0, it.rir ?? '', w.fatigue ?? '', w.pain ?? '', w.sleep ?? '', w.mood ?? '']));
  return rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\n');
}

// ============ routeur ============
const ROUTES = {
  '/': viewToday, '/seance': viewSeance, '/remplacer': viewRemplacer, '/douleur': viewPain, '/poitrine': viewChest, '/fin': viewFin, '/bravo': viewBravo,
  '/cycles': viewCycles, '/cycles/suite': viewSuite, '/seances': viewSeances, '/choisir': viewChoisir, '/coach': viewCoach,
  '/suivi': viewSuivi, '/stats': viewStats, '/badges': viewBadges, '/historique': viewHistorique, '/bilan': viewBilan, '/corps': viewCorps,
  '/biblio': viewBiblio, '/exo': viewExo, '/creer': viewCreer, '/profil': viewProfil,
};
function parseHash() {
  const [p, q] = (location.hash.slice(1) || '/').split('?');
  return { path: p || '/', params: new URLSearchParams(q || '') };
}
let lastPath = null;
function render() {
  const { path, params } = parseHash();
  if (!S.me) { app.innerHTML = viewAuth(path === '/signup' ? 'signup' : 'login'); return; }
  const view = ROUTES[path] || viewToday;
  const focusBind = document.activeElement?.dataset?.bind;
  const caret = document.activeElement?.selectionStart;
  app.innerHTML = view(params);
  if (path !== lastPath) { window.scrollTo(0, 0); lastPath = path; }
  if (focusBind) { const el = app.querySelector(`[data-bind="${focusBind}"]`); if (el && el.type !== 'number') { el.focus(); try { el.setSelectionRange(caret, caret); } catch {} } }
  if (path === '/seance') tickRest();
}
function route() { render(); }
window.addEventListener('hashchange', route);

// ============ actions ============
function updLive(fn) { const L = getLive(); if (!L) return; fn(L); setLive(L); render(); }
const ACTIONS = {
  version: (d) => { S.ui.version = d.value; render(); },
  start: () => {
    if (getLive() && !confirm('Une séance est déjà en cours. La remplacer ?')) return;
    startSession();
  },
  warmupDone: () => updLive((L) => { L.warmup = true; }),
  step: (d) => {
    const [k, i] = d.name.split('-');
    if (k === 'w' || k === 'r') return updLive((L) => { const s = L.items[L.idx].sets[Number(i)]; const key = k; s[key] = Math.max(0, roundTo((Number(s[key]) || 0) + Number(d.d), 0.5)); fillNext(L.items[L.idx].sets, Number(i), key); });
    if (k === 'es' || k === 'er') return editSessions((list) => { const it = list[Number(i)]; const f = k === 'es' ? 's' : 'r'; it[f] = Math.max(1, (Number(it[f]) || 0) + Number(d.d)); });
  },
  toggleSet: (d) => updLive((L) => {
    const it = L.items[L.idx]; const s = it.sets[Number(d.i)];
    s.done = !s.done; s.at = s.done ? new Date().toISOString() : null;
    const allDone = it.sets.every((x) => x.done);
    L.restUntil = s.done && !(allDone && L.idx === L.items.length - 1) ? Date.now() + it.target.rest * 1000 : null;
  }),
  allDone: () => updLive((L) => { const it = L.items[L.idx]; it.sets.forEach((s) => { if (!s.done) { s.done = true; s.at = new Date().toISOString(); } }); if (it.rir == null) it.rir = it.target.rir; L.restUntil = null; }),
  addSet: () => updLive((L) => { const it = L.items[L.idx]; const p = it.sets[it.sets.length - 1] || { w: '', r: it.target.r }; it.sets.push({ w: p.w, r: p.r, done: false }); }),
  skipRest: () => updLive((L) => { L.restUntil = null; }),
  nextEx: () => updLive((L) => { L.idx = Math.min(L.items.length - 1, L.idx + 1); L.restUntil = null; }),
  prevEx: () => updLive((L) => { L.idx = Math.max(0, L.idx - 1); }),
  abandon: () => { if (confirm('Abandonner la séance ? Rien ne sera enregistré.')) { setLive(null); location.hash = '#/'; } },
  pain: () => { location.hash = '#/douleur'; },
  painZone: (d) => {
    updLive((L) => { L.finish = L.finish || { painZones: [] }; L.finish.pain = '2'; if (!L.finish.painZones.includes(d.z)) L.finish.painZones.push(d.z); });
    location.hash = d.z === 'poitrine' ? '#/poitrine' : '#/remplacer';
  },
  replace: (d) => { replaceCurrent(d.e); },
  skipEx: () => updLive((L) => { L.items[L.idx].skipped = true; if (L.idx < L.items.length - 1) L.idx++; location.hash = '#/seance'; }),
  finish: () => finishSession(),
  shiftWeek: (d) => {
    const c = curCycle(); const per = c.perWeek || S.settings.perWeek;
    const done = workouts().filter((w) => w.cycleId === c.id).length;
    c.offset = Math.max(-done, (c.offset || 0) + Number(d.n) * per);
    saveSettings(); render(); toast(Number(d.n) < 0 ? 'Une semaine en arrière' : 'Une semaine en avant');
  },
  createCycle: () => {
    const per = Number(S.ui.nextPer || S.settings.perWeek);
    S.settings.perWeek = per;
    S.settings.cycles.push(newCycle(S.ui.nextMacro || 'muscle', today(), per));
    saveSettings(); toast('Nouveau cycle lancé'); location.hash = '#/cycles';
  },
  edDel: (d) => editSessions((list) => list.splice(Number(d.i), 1)),
  pickEx: (d) => {
    let id = d.id;
    if (d.lib) {
      const x = S.lib.find((e) => e.id === d.id);
      id = `lib_${x.id}`.slice(0, 64);
      S.settings.custom[id] = { name: x.name, muscles: x.primaryMuscles.map((m) => MUSCLES_FR[m] || m).join(', '), img: x.id, type: 'reps', load: !['body only', 'bands', 'null'].includes(String(x.equipment)), step: 2.5, cue: x.instructions.join(' '), alt: [] };
    }
    const ex = getEx(id);
    editSessions((list) => {
      if (d.mode === 'replace' && list[Number(d.i)]) list[Number(d.i)].e = id;
      else list.push({ e: id, s: 3, r: ex.type === 'time' ? 30 : ex.type === 'cardio' ? 8 : 10 });
    });
    S.ui.pickQ = ''; toast(d.mode === 'replace' ? 'Exercice remplacé' : 'Exercice ajouté'); location.hash = '#/seances';
  },
  coachChip: (d) => { S.ui.coachDraft = d.t; render(); document.getElementById('coachIn')?.focus(); },
  coachSend: async () => {
    const text = (S.ui.coachDraft || '').trim();
    if (!text || S.coach.loading) return;
    S.coach.messages.push({ role: 'user', text });
    S.ui.coachDraft = ''; S.coach.loading = true; render();
    try {
      const r = await api('coach', { method: 'POST', body: { text, context: coachContext() } });
      S.coach.messages.push(r);
    } catch (e) { S.coach.messages.pop(); S.ui.coachDraft = text; toast(e.message); }
    S.coach.loading = false; render();
    window.scrollTo(0, document.body.scrollHeight);
  },
  coachClear: async () => { if (!confirm('Effacer toute la conversation avec le coach ?')) return; try { await api('coach', { method: 'DELETE' }); S.coach.messages = []; render(); } catch (e) { toast(e.message); } },
  askCoachSession: () => { const k = S.ui.editKey || 'A'; const v = S.ui.editVersion || 'top'; S.ui.coachDraft = `Peux-tu améliorer ma séance ${k} en version ${VERSIONS[v].label} ? `; location.hash = '#/coach'; },
  askCoachLive: () => { const L = getLive(); const it = L.items[L.idx]; S.ui.coachDraft = `Je suis en pleine séance ${L.session} (${VERSIONS[L.version].label}), exercice ${getEx(it.e).name} : `; location.hash = '#/coach'; },
  applyProposal: (d) => {
    const m = S.coach.messages.find((x) => String(x.id) === String(d.id));
    if (!m?.proposal) return;
    const plan = Array.isArray(m.proposal) ? m.proposal : [m.proposal];
    const { st, skipped } = applyPlan(plan);
    st.appliedProposals = [...(st.appliedProposals || []), m.id].slice(-200);
    S.settings = st; saveSettings(); render();
    toast(skipped.length ? `Appliqué, sauf : ${skipped.join(', ')}` : 'Appliqué');
  },
  ignoreProposal: (d) => { S.settings.appliedProposals = [...(S.settings.appliedProposals || []), Number(d.id)].slice(-200); saveSettings(); render(); toast('Proposition ignorée'); },
  edMove: (d) => editSessions((list) => { const i = Number(d.i), j = i + Number(d.d); [list[i], list[j]] = [list[j], list[i]]; }),
  edReset: () => { if (confirm('Revenir aux séances d’origine ? Tes modifications seront perdues.')) { S.settings.sessions = null; saveSettings(); render(); } },
  saveReview: () => {
    const b = S.ui.review || {};
    if (!b.good && !b.hard && !b.change) return toast('Réponds à au moins une question');
    saveEntry({ kind: 'review', id: uid(), date: today(), good: b.good || '', hard: b.hard || '', change: b.change || '', energy: b.energy ? Number(b.energy) : null });
    S.ui.review = {}; toast('Bilan enregistré'); render();
  },
  saveMeasure: () => {
    const f = S.ui.measure; const m = { kind: 'measure', id: uid(), date: f.date || today() };
    let any = false;
    for (const [k] of MEASURES) if (f[k] !== undefined && f[k] !== '') { m[k] = Number(f[k]); any = true; }
    if (!any) return toast('Remplis au moins une mesure');
    saveEntry(m); S.ui.measure = { date: today() }; toast('Mesure enregistrée'); render();
  },
  delMeasure: (d) => { if (confirm('Supprimer cette mesure ?')) { deleteEntry(d.id); render(); } },
  delWorkout: (d) => { if (confirm('Supprimer cette séance ? C’est définitif.')) { deleteEntry(d.id); render(); } },
  delPhoto: async (d) => { if (!confirm('Supprimer cette photo ?')) return; try { await api(`photos/${d.id}`, { method: 'DELETE' }); S.photos = S.photos.filter((p) => p.id !== d.id); saveCache(); render(); } catch (e) { toast(e.message); } },
  addLib: (d) => {
    const x = S.lib.find((e) => e.id === d.id);
    const id = `lib_${x.id}`.slice(0, 64);
    S.settings.custom[id] = { name: (S.ui.exoName ?? x.name).trim() || x.name, muscles: x.primaryMuscles.map((m) => MUSCLES_FR[m] || m).join(', '), img: x.id, type: 'reps', load: !['body only', 'bands', 'null'].includes(String(x.equipment)), step: 2.5, cue: x.instructions.join(' '), alt: [] };
    S.ui.exoName = undefined; saveSettings();
    if (d.pick) replaceCurrent(id); else { toast('Ajouté à tes exercices'); location.hash = '#/seances'; }
  },
  createEx: (d) => {
    const c = S.ui.create;
    if (!c.name?.trim()) return toast('Donne un nom à l’exercice');
    if (c.link && !/^https?:\/\//.test(c.link)) return toast('Le lien doit commencer par https://');
    const id = `perso_${uid()}`;
    S.settings.custom[id] = { name: c.name.trim(), muscles: c.muscles || '', link: c.link || '', cue: c.cue || '', type: c.type, load: c.load === 'oui', step: 2.5, alt: [] };
    S.ui.create = null; saveSettings();
    if (d.pick) replaceCurrent(id); else { toast('Exercice créé'); location.hash = '#/seances'; }
  },
  warmFull: () => { if (!navigator.onLine) return toast('Il faut du réseau pour télécharger'); warmOffline(true); render(); },
  ics: () => { if (!S.settings.days.length) return toast('Choisis au moins un jour'); download('seances-sport.ics', makeIcs(), 'text/calendar'); },
  csv: () => download(`series-${today()}.csv`, '﻿' + makeCsv(), 'text/csv'),
  changePw: async () => {
    try { await api('me', { method: 'PATCH', body: { password: S.ui.pwOld, newPassword: S.ui.pwNew } }); S.ui.pwOld = S.ui.pwNew = ''; toast('Mot de passe changé'); render(); }
    catch (e) { toast(e.message); }
  },
  logout: async () => {
    if (queue().length && !confirm('Des modifications ne sont pas encore envoyées. Te déconnecter quand même ?')) return;
    try { await api('logout', { method: 'POST' }); } catch {}
    localStorage.removeItem(cacheKey()); S.me = null; location.hash = '#/login'; render();
  },
  deleteAccount: async () => {
    if (!confirm('Supprimer définitivement ton compte et toutes tes données ?')) return;
    try { await api('me', { method: 'DELETE', body: { password: S.ui.pwDel } }); localStorage.clear(); S.me = null; location.hash = '#/signup'; render(); }
    catch (e) { toast(e.message); }
  },
  pick: (d) => {
    const { name, value, multi } = d;
    if (multi) {
      const target = name === 'days' ? S.settings.days.map(String) : (getLive()?.finish?.painZones || []);
      const next = target.includes(value) ? target.filter((x) => x !== value) : [...target, value];
      if (name === 'days') { S.settings.days = next.map(Number); saveSettings(); render(); }
      else updLive((L) => { L.finish = L.finish || {}; L.finish.painZones = next; });
      return;
    }
    if (['fatigue', 'pain', 'sleep', 'mood'].includes(name)) return updLive((L) => { L.finish = L.finish || { painZones: [] }; L.finish[name] = value; if (name === 'pain' && value === '0') L.finish.painZones = []; });
    if (name === 'rir') return updLive((L) => { L.items[L.idx].rir = Number(value); });
    if (name.startsWith('blk-')) { curCycle().blocks[Number(name.slice(4))].tpl = value; saveSettings(); render(); toast('Bloc modifié'); return; }
    if (name === 'pfLevel') { S.settings.profile = { ...(S.settings.profile || {}), level: value }; saveSettings(); render(); return; }
    if (name === 'session') S.ui.session = value;
    else if (name === 'perWeek') { S.settings.perWeek = Number(value); curCycle().perWeek = Number(value); saveSettings(); }
    else if (name === 'nextMacro') S.ui.nextMacro = value;
    else if (name === 'nextPer') S.ui.nextPer = value;
    else if (name === 'editKey') S.ui.editKey = value;
    else if (name === 'editVersion') S.ui.editVersion = value;
    else if (name === 'rvEnergy') S.ui.review.energy = value;
    else if (name === 'cType') S.ui.create.type = value;
    else if (name === 'cLoad') S.ui.create.load = value;
    render();
  },
};
function replaceCurrent(e) {
  updLive((L) => {
    const it = L.items[L.idx];
    const target = { ...it.target };
    const n = buildItem(e, target);
    n.replacedFrom = it.replacedFrom || it.e;
    L.items[L.idx] = n;
  });
  location.hash = '#/seance';
}
// Une charge saisie se recopie sur les séries suivantes pas encore faites.
function fillNext(sets, i, key) {
  const changed = [];
  for (let j = i + 1; j < sets.length; j++) if (!sets[j].done && (key === 'w' ? sets[j].w === '' || sets[j].w == null || sets[j].copied : sets[j].copied)) { sets[j][key] = sets[i][key]; sets[j].copied = true; changed.push(j); }
  return changed;
}
function editSessions(fn) {
  if (!S.settings.sessions) S.settings.sessions = clone(SESSIONS);
  fn(S.settings.sessions[S.ui.editKey || 'A'][S.ui.editVersion || 'top']);
  saveSettings(); render();
}

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const fn = ACTIONS[el.dataset.act];
  if (fn) { e.preventDefault(); fn(el.dataset); }
});
document.addEventListener('input', (e) => {
  const b = e.target.dataset.bind;
  if (!b) return;
  const v = e.target.value;
  const [k, i] = b.split('-');
  if (k === 'w' || k === 'r') { const L = getLive(); if (L) { const sets = L.items[L.idx].sets; sets[Number(i)][k] = v === '' ? '' : Number(v); const changed = fillNext(sets, Number(i), k); setLive(L); changed.forEach((j) => { const el = app.querySelector(`[data-bind="${k}-${j}"]`); if (el) el.value = sets[j][k]; }); } return; }
  if (k === 'es' || k === 'er') { const list = (S.settings.sessions || (S.settings.sessions = clone(SESSIONS)))[S.ui.editKey || 'A'][S.ui.editVersion || 'top']; list[Number(i)][k === 'es' ? 's' : 'r'] = Math.max(1, Number(v) || 1); saveSettings(); return; }
  if (b === 'note') { const L = getLive(); if (L) { L.finish = L.finish || { painZones: [] }; L.finish.note = v; setLive(L); } return; }
  if (b.startsWith('rv-')) { S.ui.review = S.ui.review || {}; S.ui.review[b.slice(3)] = v; return; }
  if (b.startsWith('m-')) { S.ui.measure[b.slice(2)] = v; return; }
  if (b.startsWith('c-')) { S.ui.create[b.slice(2)] = v; return; }
  if (b === 'hour') { S.settings.hour = v; saveSettings(); return; }
  if (b.startsWith('pf-')) { S.settings.profile = { ...(S.settings.profile || {}), [b.slice(3)]: v }; clearTimeout(S.ui.pfT); S.ui.pfT = setTimeout(saveSettings, 700); return; }
  if (b === 'edName') { if (!S.settings.sessions) S.settings.sessions = clone(SESSIONS); S.settings.sessions[S.ui.editKey || 'A'].name = v.slice(0, 60) || `Séance ${S.ui.editKey || 'A'}`; clearTimeout(S.ui.edT); S.ui.edT = setTimeout(saveSettings, 700); return; }
  if (b === 'pickQ') { S.ui.pickQ = v; clearTimeout(S.ui.libT); S.ui.libT = setTimeout(render, 250); return; }
  if (b === 'coachDraft') { S.ui.coachDraft = v; return; }
  if (b === 'libQ') { S.ui.libQ = v; clearTimeout(S.ui.libT); S.ui.libT = setTimeout(render, 200); return; }
  if (b === 'libMuscle' || b === 'libEquip') { S.ui[b] = v; render(); return; }
  if (b === 'edAdd') { if (v) editSessions((list) => list.push({ e: v, s: 3, r: getEx(v).type === 'time' ? 30 : getEx(v).type === 'cardio' ? 8 : 10 })); return; }
  S.ui[b] = v;
});
document.addEventListener('change', (e) => {
  const p = e.target.dataset.photo;
  if (p && e.target.files?.[0]) uploadPhoto(e.target.files[0], p);
});
document.addEventListener('submit', async (e) => {
  const form = e.target.closest('[data-form]');
  if (!form) return;
  e.preventDefault();
  const body = Object.fromEntries(new FormData(form));
  const err = form.querySelector('#err');
  try {
    S.me = await api(form.dataset.form, { method: 'POST', body });
    await boot();
    location.hash = '#/';
  } catch (x) { err.textContent = x.message; }
});

// ============ démarrage ============
async function boot() {
  try {
    if (!S.me) S.me = await api('me');
    const [settings, entries, photos] = await Promise.all([api('settings'), api('entries'), api('photos')]);
    S.settings = settings || defaultSettings();
    S.entries = entries; S.photos = photos;
    if (!settings) await api('settings', { method: 'PUT', body: S.settings });
    // garde les envois en attente par-dessus les données du serveur
    for (const j of queue()) {
      if (j.method === 'PUT' && j.path.startsWith('entries/')) { const i = S.entries.findIndex((x) => x.id === j.body.id); if (i >= 0) S.entries[i] = j.body; else S.entries.push(j.body); }
      if (j.method === 'DELETE') S.entries = S.entries.filter((x) => `entries/${x.id}` !== j.path);
      if (j.path === 'settings') S.settings = j.body;
    }
    localStorage.setItem('lastUser', S.me.id);
    saveCache(); flush();
  } catch (e) {
    if (e.status === 401) { S.me = null; return; }
    // hors connexion : on reprend le dernier état connu
    const k = `cache:${localStorage.getItem('lastUser')}`;
    const c = JSON.parse(localStorage.getItem(k) || 'null');
    if (c) Object.assign(S, { me: c.me, settings: c.settings, entries: c.entries, photos: c.photos || [] });
    else S.me = null;
  }
  S.settings && (S.settings.custom = S.settings.custom || {});
}
(async () => {
  await boot();
  render();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  if (S.me) setTimeout(() => warmOffline(false), 4000);
  setInterval(flush, 30000);
})();
