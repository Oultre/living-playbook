/* Living Playbook: interface, saving, and export. */
{
const PB = window.PB, E = PB.engine, esc = E.esc;
const $ = s => document.querySelector(s);
const CFG = window.PB_CONFIG || {};
const KEY = CFG.key || 'living-playbook-v1';
const ROLE = { '1s': '#1 Strong', '2s': '#2 Strong', '3s': '#3 Strong', '1w': '#1 Weak', '2w': '#2 Weak', '3w': '#3 Weak', b: 'Back', b2: 'Second Back' };
const ROLE_ORDER = ['1s', '2s', '3s', '1w', '2w', '3w', 'b', 'b2'];
const POSKEYS = PB.POSITIONS.map(p => p[0]);

/* ---------- State ---------- */
const clone = o => JSON.parse(JSON.stringify(o));
const pagesDefault = () => Object.fromEntries(Object.entries(PB.PAGES).map(([k, p]) => [k, clone(p.blocks)]));
function defaults() {
  const T = CFG.team || {};
  return { app: 'living-playbook', v: 1, team: { name: T.name || '', season: T.season || String(new Date().getFullYear() + 1), color: T.color || '#1f5fbf', logo: T.logo || null },
    system: 'spread', terms: { pos: {}, form: {}, tag: {}, motion: {}, play: {} }, pages: pagesDefault(), plays: [...PB.SYSTEMS.spread.plays], cfg: {}, film: {}, exp: { front: 'over', cov: 'c3', defense: true } };
}
const isHex = c => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);
const str = (v, max = 4000) => (typeof v === 'string' ? v.slice(0, max) : '');
const OLD_HEADS = {"Who we are": "Who We Are", "What we want": "What We Want", "How we practice": "How We Practice", "How a play is called": "How a Play Is Called", "No huddle": "No Huddle", "When to use them": "When to Use Them", "Covered and uncovered": "Covered and Uncovered", "Big on big": "Big on Big"}; /* earlier default headings, now in title case */
function sanitize(o) {
  const d = defaults();
  if (!o || typeof o !== 'object' || o.app !== 'living-playbook') return null;
  const t = o.team || {};
  d.team = { name: str(t.name, 80), season: str(t.season, 12) || d.team.season, color: isHex(t.color) ? t.color : d.team.color,
    logoRemoved: t.logoRemoved === true,
    logo: typeof t.logo === 'string' && /^data:image\/(png|jpeg);base64,/.test(t.logo) && t.logo.length < 1.5e6 ? t.logo : null };
  if (PB.SYSTEMS[o.system]) d.system = o.system;
  for (const g of ['pos', 'form', 'tag', 'motion', 'play']) {
    const src = (o.terms || {})[g] || {};
    for (const [k, v] of Object.entries(src)) if (typeof v === 'string') d.terms[g][k.slice(0, 20)] = v.slice(0, 60);
  }
  for (const k of Object.keys(PB.PAGES)) {
    const b = (o.pages || {})[k];
    if (Array.isArray(b)) d.pages[k] = b.filter(x => Array.isArray(x)).slice(0, 40).map(([h, t]) => [OLD_HEADS[str(h, 120)] || str(h, 120), str(t)]);
  }
  if (Array.isArray(o.plays)) d.plays = o.plays.filter(k => PB.PLAYS[k]);
  for (const [k, c] of Object.entries(o.cfg || {})) if (PB.PLAYS[k] && c && PB.FORMATIONS[c.form] && PB.FRONTS[c.front] && PB.COVERAGES[c.cov])
    d.cfg[k] = { form: c.form, front: c.front, cov: c.cov, strength: c.strength === 'left' ? 'left' : 'right', outcome: ['give', 'keep', 'pitch'].includes(c.outcome) ? c.outcome : undefined, tag: PB.TAGS[c.tag] && PB.tagFits(c.form, c.tag) ? c.tag : undefined };
  if (o.reps && typeof o.reps === 'object') for (const [k, v] of Object.entries(o.reps)) if (v && Number.isFinite(v.score) && Number.isFinite(v.total)) { d.reps = d.reps || {}; d.reps[k.slice(0, 20)] = { score: v.score, total: v.total, date: str(v.date, 20) }; }
  d.film = sanitizeFilm(o.film);
  if (o.bookEdits && typeof o.bookEdits === 'object') for (const [k, v] of Object.entries(o.bookEdits).slice(0, 400)) {
    if (!/^[\w-]{1,20}$/.test(k) || !v || !Array.isArray(v.rows)) continue;
    d.bookEdits = d.bookEdits || {};
    d.bookEdits[k] = { rows: v.rows.filter(r => Array.isArray(r)).slice(0, 40).map(r => [str(r[0], 20), str(r[1], 1200)]) };
  }
  if (typeof o.playerName === 'string') d.playerName = o.playerName.slice(0, 60);
  const x = o.exp || {};
  d.exp = { front: PB.FRONTS[x.front] ? x.front : 'over', cov: PB.COVERAGES[x.cov] ? x.cov : 'c3', defense: x.defense !== false };
  return d;
}
/* ---------- Film ---------- */
/* Clips live in S.film, keyed by play key or 'book:<page id>'. Each clip: { u: link, t: label, s: start sec, n: snap sec or null, e: end sec or null, f, st, d, c: look for reps } */
const FILM_MAX = 8;
const IN_ARTIFACT = () => !!(window.claude && typeof window.claude.use === 'function') || /claude(usercontent)?\.(ai|com)$/.test(location.hostname);
const AS_FILE = location.protocol === 'file:';
function parseTime(v) {
  v = String(v == null ? '' : v).trim(); if (!v) return null;
  let m = v.match(/^(\d{1,3}):([0-5]\d)$/); if (m) return +m[1] * 60 + +m[2];
  m = v.match(/^(\d{1,2}):([0-5]\d):([0-5]\d)$/); if (m) return +m[1] * 3600 + +m[2] * 60 + +m[3];
  m = v.match(/^(\d{1,5})$/); if (m) return +m[1];
  return NaN;
}
const fmtTime = s => s == null ? '' : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
function ytT(t) { if (!t) return 0; if (/^\d+$/.test(t)) return +t; const m = t.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/); return m ? (+(m[1] || 0)) * 3600 + (+(m[2] || 0)) * 60 + (+(m[3] || 0)) : 0; }
const OWN_RE = /^film\/[\w.-]{1,80}\.(mp4|m4v|webm)$/i, DEV_RE = /^device:[\w-]{6,40}$/;
function filmSrc(u) {
  u = String(u == null ? '' : u).trim();
  if (OWN_RE.test(u)) return { kind: 'own', name: 'This Playbook' };
  if (DEV_RE.test(u)) return { kind: 'device', id: u.slice(7), name: 'This Device' };
  let x; try { x = new URL(String(u).trim()); } catch (e) { return null; }
  if (!/^https?:$/.test(x.protocol)) return null;
  const h = x.hostname.replace(/^(www|m)\./, '');
  let id = null;
  if (h === 'youtu.be') id = x.pathname.slice(1).split('/')[0];
  else if (/(^|\.)youtube(-nocookie)?\.com$/.test(h)) id = x.searchParams.get('v') || (x.pathname.match(/^\/(?:embed|shorts|live)\/([\w-]{6,})/) || [])[1];
  if (id && /^[\w-]{6,20}$/.test(id)) return { kind: 'yt', id, t: ytT(x.searchParams.get('t') || x.searchParams.get('start') || ''), name: 'YouTube' };
  if (h === 'vimeo.com' || h === 'player.vimeo.com') { const m = x.pathname.match(/\/(?:video\/)?(\d{5,})(?:\/([\da-f]{6,}))?/); if (m) return { kind: 'vimeo', id: m[1], hash: m[2] || x.searchParams.get('h') || '', name: 'Vimeo' }; }
  if (h === 'drive.google.com') { const m = x.pathname.match(/\/file\/d\/([\w-]{10,})/); const q = x.searchParams.get('id'); if (m || q) return { kind: 'drive', id: m ? m[1] : q, name: 'Google Drive' }; }
  if (/\.(mp4|m4v|webm|mov)$/i.test(x.pathname)) return { kind: 'file', name: 'Video File' };
  if (/(^|\.)hudl\.com$/.test(h)) return { kind: 'link', name: 'Hudl' };
  return { kind: 'link', name: h };
}
function cleanClip(c) {
  if (!c || typeof c !== 'object') return null;
  const u = str(c.u, 600).trim(); if (!filmSrc(u)) return null;
  const n = v => Number.isFinite(v) && v >= 0 && v < 360000 ? Math.round(v) : null;
  const k = { u, t: str(c.t, 60), s: n(c.s) || 0, n: n(c.n), e: n(c.e) };
  if (k.n != null && k.n < k.s) k.n = null;
  if (k.e != null && k.e <= (k.n != null ? k.n : k.s)) k.e = null;
  if (PB.FORMATIONS[c.f]) k.f = c.f;
  if (c.st === 'left' || c.st === 'right') k.st = c.st;
  if (PB.TAGS[c.g]) k.g = c.g;
  if (PB.FRONTS[c.d]) k.d = c.d;
  if (PB.COVERAGES[c.c]) k.c = c.c;
  return k;
}
function sanitizeFilm(o) {
  const out = {};
  if (!o || typeof o !== 'object') return out;
  for (const [k, list] of Object.entries(o).slice(0, 400)) {
    if (!Array.isArray(list) || !(PB.PLAYS[k] || /^(book|route):[\w-]{1,20}$/.test(k))) continue;
    const l = list.map(cleanClip).filter(Boolean).slice(0, FILM_MAX);
    if (l.length) out[k] = l;
  }
  return out;
}
/* Team film: clips stored with the playbook (film/film.json beside the app). Read-only here; coaches add their own on top. */
const TEAMFILM = {};
const userClips = key => (S.film && S.film[key]) || [];
const teamClips = key => TEAMFILM[key] || [];
const clipsOf = key => [...teamClips(key).map(c => ({ ...c, team: true })), ...userClips(key)];
function loadTeamFilm() {
  if (!CFG.filmUrl && !window.PB_FILM) return;
  (window.PB_FILM ? Promise.resolve(window.PB_FILM) : fetch(CFG.filmUrl).then(r => r.ok ? r.json() : {})).then(o => {
    const clean = sanitizeFilm(o && o.clips ? o.clips : o);
    for (const k of Object.keys(TEAMFILM)) delete TEAMFILM[k];
    Object.assign(TEAMFILM, clean);
    const f = document.querySelector('.film');
    if (f) drawFilm(f.dataset.filmKey); else if (view === 'reps' && !(REPS && REPS.list && REPS.list.length)) render();
  }).catch(() => { });
}
/* Clips from this device: the video itself stays in this browser (IndexedDB) and never travels in the team file. */
const VDB = { db: null };
function vdb() {
  if (VDB.db) return VDB.db;
  VDB.db = new Promise((res, rej) => { try { const q = indexedDB.open('living-playbook-film', 1); q.onupgradeneeded = () => q.result.createObjectStore('clips'); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); } catch (e) { rej(e); } });
  VDB.db.catch(() => { VDB.db = null; });
  return VDB.db;
}
async function vput(id, blob) { const db = await vdb(); return new Promise((res, rej) => { const t = db.transaction('clips', 'readwrite'); t.objectStore('clips').put(blob, id); t.oncomplete = res; t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); }); }
async function vget(id) { const db = await vdb(); return new Promise((res, rej) => { const q = db.transaction('clips').objectStore('clips').get(id); q.onsuccess = () => res(q.result || null); q.onerror = () => rej(q.error); }); }
async function vdel(id) { try { const db = await vdb(); db.transaction('clips', 'readwrite').objectStore('clips').delete(id); } catch (e) { } }
const blobUrls = {};
async function hydrateFilm(root = document) {
  for (const v of root.querySelectorAll('video[data-device]')) {
    const id = v.dataset.device; if (v.dataset.done) continue; v.dataset.done = '1';
    try {
      if (!blobUrls[id]) { const b = await vget(id); if (!b) throw new Error('missing'); blobUrls[id] = URL.createObjectURL(b); }
      v.src = blobUrls[id] + `#t=${v.dataset.from || 0}${v.dataset.to ? ',' + v.dataset.to : ''}`;
    } catch (e) { const box = v.closest('.filmbox'); if (box) box.outerHTML = `<div class="filmbox off"><p>This clip was added from another device or browser, so it isn\u2019t saved here. Add it again from this device to watch it here.</p></div>`; }
  }
}
/* The team file never carries device clips, since the video itself can't travel with it. */
function teamFileData() {
  const o = clone(S);
  if (o.film) { for (const k of Object.keys(o.film)) { o.film[k] = o.film[k].filter(c => !DEV_RE.test(c.u)); if (!o.film[k].length) delete o.film[k]; } }
  return o;
}
const playFilmKey = pk => pk;
const bookFilmKey = id => 'book:' + id;
/* A clip can drive a rep when it has a snap time and a player that can stop there. */
const repReady = c => c.n != null && ['yt', 'file', 'own', 'device'].includes((filmSrc(c.u) || {}).kind);
/* Links a phone can open from a printed QR code. */
const qrAble = c => ['yt', 'vimeo', 'drive', 'file', 'link'].includes((filmSrc(c.u) || {}).kind);
function watchUrl(c, at) {
  const src = filmSrc(c.u); if (!src) return c.u;
  const t = at == null ? c.s : at;
  if (src.kind === 'yt') return `https://youtu.be/${src.id}${t ? '?t=' + t : ''}`;
  if (src.kind === 'vimeo') return `https://vimeo.com/${src.id}${src.hash ? '/' + src.hash : ''}${t ? '#t=' + t + 's' : ''}`;
  if (src.kind === 'file') return c.u.split('#')[0] + (t ? '#t=' + t : '');
  return c.u;
}
/* How film can play here: 'all' on the website, 'link' inside claude.ai (other sites cannot be framed), 'noyt' when opened as a file (YouTube refuses file pages). */
const filmMode = () => IN_ARTIFACT() ? 'link' : AS_FILE ? 'noyt' : 'all';
function canEmbed(src) { if (src.kind === 'own' || src.kind === 'device') return true; const m = filmMode(); return m === 'all' ? src.kind !== 'link' : m === 'noyt' ? src.kind === 'file' : false; }
function clipLabel(c, i) { return c.t.trim() || `Clip ${i + 1}`; }
function filmPlayer(c, { from, to, autoplay = false, title = 'Film' } = {}) {
  const src = filmSrc(c.u);
  if (!src) return '';
  const a = from == null ? c.s : from, b = to == null ? c.e : to;
  const open = ['own', 'device'].includes(src.kind) ? '' : `<a class="filmlink" href="${esc(watchUrl(c, a))}" target="_blank" rel="noopener">Open in ${esc(src.name)}</a>`;
  if (!navigator.onLine && !['link', 'device'].includes(src.kind)) return `<div class="filmbox off"><p>Film needs an internet connection. The diagrams and reps still work offline.</p></div>`;
  if (!canEmbed(src)) {
    const why = src.kind === 'link' ? `This film plays on ${esc(src.name)}.` : filmMode() === 'link' ? 'Film opens in a new tab from this view.' : 'Film opens in a new tab when the playbook is opened as a file.';
    return `<div class="filmbox off"><p>${why}${src.kind === 'link' && /hudl/i.test(src.name) ? ' You may need to sign in to Hudl.' : ''}</p><a class="btn" href="${esc(watchUrl(c, a))}" target="_blank" rel="noopener">Watch on ${esc(src.name)}</a></div>`;
  }
  let frame;
  if (src.kind === 'yt') {
    const q = new URLSearchParams({ rel: '0', playsinline: '1', modestbranding: '1' });
    if (a) q.set('start', a); if (b != null) q.set('end', b); if (autoplay) { q.set('autoplay', '1'); q.set('mute', '1'); }
    frame = `<iframe src="https://www.youtube-nocookie.com/embed/${src.id}?${q}" title="${esc(title)}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen loading="lazy" referrerpolicy="strict-origin-when-cross-origin"></iframe>`;
  } else if (src.kind === 'vimeo') {
    const q = new URLSearchParams(); if (src.hash) q.set('h', src.hash); if (autoplay) { q.set('autoplay', '1'); q.set('muted', '1'); }
    frame = `<iframe src="https://player.vimeo.com/video/${src.id}?${q}${a ? '#t=' + a + 's' : ''}" title="${esc(title)}" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen loading="lazy"></iframe>`;
  } else if (src.kind === 'drive') {
    frame = `<iframe src="https://drive.google.com/file/d/${src.id}/preview" title="${esc(title)}" allow="autoplay; fullscreen" allowfullscreen loading="lazy"></iframe>`;
  } else if (src.kind === 'device') {
    frame = `<video controls playsinline preload="metadata" ${autoplay ? 'autoplay muted' : ''} data-device="${esc(src.id)}" data-from="${a || 0}" ${b != null ? `data-to="${b}"` : ''} title="${esc(title)}"></video>`;
  } else {
    frame = `<video controls playsinline preload="metadata" ${autoplay ? 'autoplay muted' : ''} data-from="${a || 0}" ${b != null ? `data-to="${b}"` : ''} src="${esc(c.u.split('#')[0])}#t=${a || 0}${b != null ? ',' + b : ''}" title="${esc(title)}"></video>`;
  }
  const note = src.kind === 'drive' && a ? `<p class="small">Google Drive starts from the beginning. Skip to ${fmtTime(a)}.</p>` : '';
  return `<div class="filmbox"><div class="filmframe">${frame}</div>${note}${open}</div>`;
}
/* Stop a direct video file at its end mark (YouTube does this itself with the end setting). */
document.addEventListener('timeupdate', e => {
  const v = e.target; if (!(v instanceof HTMLVideoElement) || !v.dataset.to) return;
  if (v.currentTime >= +v.dataset.to) { v.pause(); v.currentTime = +v.dataset.to; }
}, true);
let filmOpen = {};
function filmCardHTML(key, isBook) {
  const list = clipsOf(key), sel = Math.min(filmOpen[key] || 0, Math.max(0, list.length - 1));
  const nt = teamClips(key).length;
  const items = list.map((c, i) => {
    const src = filmSrc(c.u) || { name: 'Link' };
    const meta = [c.team ? 'Team Film' : src.name, c.s ? `Starts at ${fmtTime(c.s)}` : '', c.n != null ? `Snap at ${fmtTime(c.n)}` : '', repReady(c) ? 'Ready for Virtual Reps' : ''].filter(Boolean).join(' · ');
    return `<li class="clip ${i === sel ? 'on' : ''}"><button class="cliphead" data-film-play="${i}" aria-pressed="${i === sel}"><b>${esc(clipLabel(c, i))}</b><span class="small">${esc(meta)}</span></button>${c.team ? '' : `<div class="row"><button class="btn" data-film-edit="${i - nt}">Edit</button><button class="btn" data-film-del="${i - nt}">Remove</button></div>`}</li>`;
  }).join('');
  return `<div class="card film" data-film-key="${esc(key)}" data-film-book="${isBook ? 1 : ''}"><h2>Film</h2>
    ${list.length ? filmPlayer(list[sel], { title: clipLabel(list[sel], sel) }) + `<ul class="cliplist">${items}</ul>` : `<p class="small">No film yet. Paste a YouTube, Vimeo, Google Drive, or Hudl link to show this play on film.</p>`}
    <div class="row">${userClips(key).length < FILM_MAX ? `<button class="btn" data-film-add="1">Add Film</button>` : `<p class="small">This play has the most clips it can hold (${FILM_MAX}). Remove one to add another.</p>`}</div></div>`;
}
function drawFilm(key) {
  const el = document.querySelector(`.film[data-film-key="${CSS.escape(key)}"]`); if (!el) return;
  el.outerHTML = filmCardHTML(key, !!el.dataset.filmBook);
  hydrateFilm();
}
function filmSheet(key, idx, isBook) {
  const list = userClips(key), c = idx == null ? null : list[idx];
  let devId = c && DEV_RE.test(c.u) ? c.u : null, devFile = null;
  const pk = isBook ? null : key, base = pk ? cfgOf(pk) : null;
  const anyOpt = (obj, sel) => `<option value="">Any</option>${opt(obj, sel || '')}`;
  openSheet(c ? 'Edit Film' : 'Add Film', `
    <div class="f"><span class="lbl" id="fmSrcLbl">Where the Film Is</span><div class="seg" role="group" aria-labelledby="fmSrcLbl"><button data-fmsrc="link" aria-pressed="${!devId}">A Link</button><button data-fmsrc="device" aria-pressed="${!!devId}">From This Device</button></div></div>
    <div class="f" id="fmLinkF" ${devId ? 'hidden' : ''}><label for="fmUrl">Link</label><input type="url" id="fmUrl" inputmode="url" autocomplete="off" placeholder="https://youtu.be/..." value="${esc(c && !devId ? c.u : '')}" aria-describedby="fmUrlMsg"><p class="small" id="fmUrlMsg">YouTube (unlisted works), Vimeo, Google Drive, a video file link, or Hudl.</p></div>
    <div class="f" id="fmDevF" ${devId ? '' : 'hidden'}><label for="fmFile">Video File</label><input type="file" id="fmFile" accept="video/mp4,video/webm,video/quicktime,video/*" aria-describedby="fmFileMsg"><p class="small" id="fmFileMsg">${devId ? 'A video is saved for this clip. Choose another file to replace it.' : 'Plays inside the app, even offline. It stays on this device only and does not go out in the team file.'}</p></div>
    <div class="f"><label for="fmLabel">Label</label><input type="text" id="fmLabel" maxlength="60" placeholder="vs Cover 3, Week 4" value="${esc(c ? c.t : '')}"></div>
    <div class="grid2"><div class="f"><label for="fmStart">Start Time</label><input type="text" id="fmStart" inputmode="numeric" placeholder="1:20" value="${esc(c && c.s ? fmtTime(c.s) : '')}" aria-describedby="fmStartMsg"><p class="small" id="fmStartMsg">Minutes and seconds. Leave blank to start at the beginning.</p></div>
    <div class="f"><label for="fmEnd">End Time</label><input type="text" id="fmEnd" inputmode="numeric" placeholder="1:32" value="${esc(c && c.e != null ? fmtTime(c.e) : '')}" aria-describedby="fmEndMsg"><p class="small" id="fmEndMsg">Optional. Where the play is over.</p></div></div>
    <fieldset class="stack16"><legend>For Virtual Reps</legend>
      <p class="small">Add the snap time and the reps can show this film. The player watches up to the snap, answers, then sees the rest. Works with YouTube links, video file links, and video from this device.</p>
      <div class="f"><label for="fmSnap">Snap Time</label><input type="text" id="fmSnap" inputmode="numeric" placeholder="1:24" value="${esc(c && c.n != null ? fmtTime(c.n) : '')}" aria-describedby="fmSnapMsg"><p class="small" id="fmSnapMsg">The moment the ball is snapped.</p></div>
      ${pk ? `<p class="small">Set the look on the film so the question matches what the player sees.</p>
      <div class="grid2"><div class="f"><label for="fmForm">Formation</label><select id="fmForm">${opt(PB.FORMATIONS, (c && c.f) || base.form, formL)}</select></div>
      <div class="f"><label for="fmTag">Tag</label><select id="fmTag"><option value="">No Tag</option>${PB.TAG_ORDER.map(t => `<option value="${t}" ${c && c.g === t ? 'selected' : ''}>${esc(tagL(t))}</option>`).join('')}</select></div>
      <div class="f"><label for="fmStr">Strength</label><select id="fmStr"><option value="right" ${(c && c.st) !== 'left' ? 'selected' : ''}>Right</option><option value="left" ${(c && c.st) === 'left' ? 'selected' : ''}>Left</option></select></div>
      <div class="f"><label for="fmFront">Front</label><select id="fmFront">${anyOpt(PB.FRONTS, c && c.d)}</select></div>
      <div class="f"><label for="fmCov">Coverage</label><select id="fmCov">${anyOpt(PB.COVERAGES, c && c.c)}</select></div></div>` : ''}
    </fieldset>
    <div id="fmMsg" aria-live="polite"></div>
    <div class="actionbar" style="position:static;border:0;padding:0"><button class="btn" id="fmCancel">Cancel</button><button class="btn main" id="fmSave" style="flex:1">${c ? 'Save Changes' : 'Add Film'}</button></div>`, () => {
    $('#fmCancel').onclick = closeSheet;
    document.querySelectorAll('[data-fmsrc]').forEach(b => b.onclick = () => { const d = b.dataset.fmsrc === 'device'; document.querySelectorAll('[data-fmsrc]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); $('#fmLinkF').hidden = d; $('#fmDevF').hidden = !d; });
    $('#fmFile').onchange = () => { const f = $('#fmFile').files[0]; devFile = f || null; if (f && !$('#fmLabel').value) $('#fmLabel').value = f.name.replace(/\.[^.]+$/, '').slice(0, 60); };
    $('#fmUrl').addEventListener('change', () => { const src = filmSrc($('#fmUrl').value); if (src && src.t && !$('#fmStart').value) $('#fmStart').value = fmtTime(src.t); });
    $('#fmSave').onclick = async () => {
      const errs = [];
      const dev = $('[data-fmsrc="device"]').getAttribute('aria-pressed') === 'true';
      const mark = (id, msg) => { const el = $('#' + id); el.setAttribute('aria-invalid', msg ? 'true' : 'false'); const m = $('#' + id + 'Msg'); if (m) { if (!m.dataset.help) m.dataset.help = m.textContent; m.textContent = msg || m.dataset.help; m.classList.toggle('err', !!msg); m.classList.toggle('small', !msg); } if (msg) errs.push(id); };
      let u = $('#fmUrl').value.trim(); const src = filmSrc(u);
      if (dev) mark('fmFile', !devFile && !devId ? 'Choose a video file from this device.' : devFile && devFile.size > 500e6 ? 'That file is over 500 MB. Trim it to the play first.' : devFile && !/^video\//.test(devFile.type) && !/\.(mp4|m4v|mov|webm)$/i.test(devFile.name) ? 'That file isn\u2019t a video. Pick an MP4, MOV, or WebM file.' : '');
      else mark('fmUrl', !u ? 'Paste the link to the film.' : !src || ['own', 'device'].includes(src.kind) ? 'That doesn\u2019t look like a web link. It should start with https://' : '');
      const s = parseTime($('#fmStart').value), e = parseTime($('#fmEnd').value), n = parseTime($('#fmSnap').value);
      const bad = 'Use minutes and seconds, like 1:20.';
      mark('fmStart', Number.isNaN(s) ? bad : '');
      mark('fmSnap', Number.isNaN(n) ? bad : n != null && s != null && !Number.isNaN(s) && n < s ? 'The snap can\u2019t come before the start time.' : '');
      mark('fmEnd', Number.isNaN(e) ? bad : e != null && !Number.isNaN(n) && e <= (n != null ? n : (s || 0)) ? 'The end has to come after the start and the snap.' : '');
      if (pk && $('#fmTag').value && !PB.tagFits($('#fmForm').value, $('#fmTag').value)) { $('#fmTag').setAttribute('aria-invalid', 'true'); $('#fmMsg').innerHTML = `<p class="err">${esc(tagL($('#fmTag').value))} doesn\u2019t fit ${esc(formL($('#fmForm').value))}. Pick another tag or formation.</p>`; $('#fmTag').focus(); return; }
      if (errs.length) { $('#fmMsg').innerHTML = `<p class="err">Fix the ${errs.length === 1 ? 'field' : 'fields'} marked above.</p>`; $('#' + errs[0]).focus(); return; }
      if (dev) {
        if (devFile) {
          const id = 'device:' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
          $('#fmSave').disabled = true; $('#fmMsg').innerHTML = '<p class="small">Saving the video on this device.</p>';
          try { await vput(id.slice(7), devFile); } catch (er) { $('#fmSave').disabled = false; $('#fmMsg').innerHTML = `<p class="err">${er && er.name === 'QuotaExceededError' ? 'This device is out of room for video. Remove some clips or use a link instead.' : 'This browser won\u2019t save video here. Use a link instead.'}</p>`; return; }
          if (devId) { vdel(devId.slice(7)); delete blobUrls[devId.slice(7)]; }
          devId = id;
        }
        u = devId;
      } else if (devId) { vdel(devId.slice(7)); }
      const clip = cleanClip({ u, t: $('#fmLabel').value, s: s || 0, n, e, f: pk ? $('#fmForm').value : undefined, g: pk ? $('#fmTag').value : undefined, st: pk ? $('#fmStr').value : undefined, d: pk ? $('#fmFront').value : undefined, c: pk ? $('#fmCov').value : undefined });
      S.film = S.film || {}; const l = [...userClips(key)];
      if (c) l[idx] = clip; else l.push(clip);
      S.film[key] = l.slice(0, FILM_MAX); filmOpen[key] = teamClips(key).length + (c ? idx : l.length - 1); save();
      closeSheet(); drawFilm(key);
      toast(n != null && !repReady(clip) ? 'Film saved. Virtual Reps can use YouTube, video files, and clips from this device, not this kind of link.' : DEV_RE.test(clip.u) ? 'Film saved on this device.' : c ? 'Film updated.' : 'Film added.');
    };
  });
}
document.addEventListener('click', e => {
  const t = e.target.closest('[data-film-add],[data-film-edit],[data-film-del],[data-film-play]'); if (!t) return;
  const card = t.closest('.film'); if (!card) return;
  const key = card.dataset.filmKey, isBook = !!card.dataset.filmBook;
  if (t.dataset.filmAdd) filmSheet(key, null, isBook);
  else if (t.dataset.filmEdit != null) filmSheet(key, +t.dataset.filmEdit, isBook);
  else if (t.dataset.filmPlay != null) { filmOpen[key] = +t.dataset.filmPlay; drawFilm(key); }
  else if (t.dataset.filmDel != null) {
    const i = +t.dataset.filmDel, before = userClips(key).slice(), gone = before[i];
    S.film[key] = before.filter((_, j) => j !== i); if (!S.film[key].length) delete S.film[key];
    filmOpen[key] = 0; save(); drawFilm(key);
    const purge = setTimeout(() => { if (DEV_RE.test(gone.u) && !Object.values(S.film || {}).some(l => l.some(x => x.u === gone.u))) vdel(gone.u.slice(7)); }, 7000);
    toast(`Removed ${clipLabel(gone, i)}.`, () => { clearTimeout(purge); S.film[key] = before; save(); drawFilm(key); });
  }
});
addEventListener('online', () => { const f = document.querySelector('.film'); if (f) drawFilm(f.dataset.filmKey); });
addEventListener('offline', () => { const f = document.querySelector('.film'); if (f) drawFilm(f.dataset.filmKey); });
/* QR codes for printouts */
function qrPng(text, px = 300) {
  if (!window.qrcode) return null;
  const q = window.qrcode(0, 'M'); q.addData(text); q.make();
  const n = q.getModuleCount(), quiet = 4, cell = Math.floor(px / (n + quiet * 2)), size = cell * (n + quiet * 2);
  const cv = document.createElement('canvas'); cv.width = cv.height = size; const g = cv.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, size, size); g.fillStyle = '#000';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) g.fillRect((c + quiet) * cell, (r + quiet) * cell, cell, cell);
  return cv.toDataURL('image/png');
}

function load() {
  try {
    const raw = localStorage.getItem(KEY); const s = raw ? sanitize(JSON.parse(raw)) : null;
    if (s && !s.team.logo && !s.team.logoRemoved && CFG.team && CFG.team.logo) s.team.logo = CFG.team.logo;
    return s;
  } catch (e) { return null; }
}
let S = load() || defaults();
let saveTimer = 0;
function save() { clearTimeout(saveTimer); saveTimer = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { } }, 250); }

/* ---------- Labels ---------- */
const posL = k => (S.terms.pos[k] || '').trim() || k;
const formL = k => (S.terms.form[k] || '').trim() || PB.FORMATIONS[k].name;
const motL = k => (S.terms.motion[k] || '').trim() || PB.MOTIONS[k].name;
const playL = k => (S.terms.play[k] || '').trim() || PB.PLAYS[k].name;
const tagL = k => ((S.terms.tag || {})[k] || '').trim() || PB.TAGS[k].name;
const lookL = c => `${formL(c.form)} ${c.strength === 'left' ? 'Left' : 'Right'}${c.tag && PB.TAGS[c.tag] ? ' ' + tagL(c.tag) : ''}`;
const tok = t => esc(t).replace(/\{([A-Z]{1,2})\}/g, (m, k) => POSKEYS.includes(k) ? esc(posL(k)) : m);
const plain = t => String(t).replace(/\{([A-Z]{1,2})\}/g, (m, k) => POSKEYS.includes(k) ? posL(k) : m);
const PR = new Intl.PluralRules('en-US');
const plural = (n, one, many) => `${n} ${PR.select(n) === 'one' ? one : many}`;
const teamName = () => S.team.name.trim() || (CFG.team && CFG.team.name) || 'Your Team';
const sysName = () => PB.SYSTEMS[S.system].name;
const cfgOf = pk => S.cfg[pk] || { form: PB.PLAYS[pk].best, strength: 'right', front: S.exp.front, cov: S.exp.cov };

/* ---------- Color ---------- */
function lum(hex) { const c = [1, 3, 5].map(i => parseInt(hex.substr(i, 2), 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; }
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
function applyTeam() {
  const c = S.team.color;
  const onW = contrast(c, '#ffffff'), onB = contrast(c, '#111111');
  document.documentElement.style.setProperty('--accent', c);
  const on = onW >= onB ? '#ffffff' : '#111111';
  document.documentElement.style.setProperty('--on-accent', on);
  /* Offense chips wear the team color when it reads well on the field, white otherwise */
  E.style = contrast(c, '#ffffff') >= 4.5 ? { fill: '#ffffff', line: c, ink: c } : { fill: '#ffffff', line: '#14301c', ink: '#14301c' };
  const mk = $('#mark');
  mk.innerHTML = S.team.logo ? `<img src="${esc(S.team.logo)}" alt="">` : esc(teamName().charAt(0).toUpperCase());
  $('#teamTitle').textContent = teamName();
  $('#teamSub').textContent = `Offensive Playbook${S.team.season.trim() ? ' · ' + S.team.season.trim() : ''}`;
}

/* ---------- Navigation ---------- */
const frontName = k => k === 'team' ? 'Your Team' : k === 'terms' ? 'Terminology' : PB.PAGES[k].name;
const bookPlays = cat => S.plays.filter(k => PB.PLAYS[k] && PB.PLAYS[k].cat === cat);
function order() { return [...PB.FRONT_ORDER, ...bookPlays('run').map(k => 'play-' + k), ...bookPlays('pass').map(k => 'play-' + k), 'library']; }
function viewName(v) {
  if (v.startsWith('rt-')) return rtViewName(v.slice(3));
  if (v.startsWith('book-')) { const k = v.slice(5); if (k === 'plays') return 'Plays'; if (k === 'forms') return 'Formations'; const p = BOOK && BOOK.byId[k]; return p ? p.title : 'Page'; }
  return v.startsWith('play-') ? playL(v.slice(5)) : v === 'library' ? 'Play Library' : v === 'reps' ? 'Virtual Reps' : v === 'results' ? (TEAM.coach ? 'Team Results' : 'Your Results') : frontName(v);
}
function navHTML() {
  const t = v => `<button class="tab" data-go="${v}" ${v === view ? 'aria-current="page"' : ''}>${esc(viewName(v))}</button>`;
  return `<h3>Front of the Book</h3>${PB.FRONT_ORDER.map(t).join('')}
    ${CFG.book ? `<h3>${esc(CFG.book.name)}</h3><button class="tab" data-go="book-plays" ${view === 'book-plays' ? 'aria-current="page"' : ''}>Plays${BOOK ? `<span class="tag">${BOOK.plays.length}</span>` : ''}</button><button class="tab" data-go="book-forms" ${view === 'book-forms' ? 'aria-current="page"' : ''}>Formations${BOOK ? `<span class="tag">${BOOK.forms.length}</span>` : ''}</button>` : ''}
    ${CFG.routes ? `<h3>Route Tree</h3>${['split', 'slot'].map(k => `<button class="tab" data-go="rt-${k}" ${view === 'rt-' + k || (view.startsWith('rt-') && RT && RT.byId[view.slice(3)] && RT.byId[view.slice(3)].tree === k) ? 'aria-current="page"' : ''}>${esc(RT && RT.trees[k] ? RT.trees[k].name : k === 'split' ? 'Split Receivers' : 'Slot Receivers')}${RT && RT.trees[k] ? `<span class="tag">${RT.trees[k].routes.length}</span>` : ''}</button>`).join('')}${['split', 'slot'].map(k => `<button class="tab" data-go="rt-${k}-rules" ${view === 'rt-' + k + '-rules' ? 'aria-current="page"' : ''}>${k === 'split' ? 'Split Receiver Rules' : 'Slot Receiver Rules'}</button>`).join('')}` : ''}
    <h3>Run Game</h3>${bookPlays('run').map(k => t('play-' + k)).join('') || '<p class="small">No runs yet</p>'}
    <h3>Pass Game</h3>${bookPlays('pass').map(k => t('play-' + k)).join('') || '<p class="small">No passes yet</p>'}
    <h3>Plays</h3><button class="tab" data-go="library" ${view === 'library' ? 'aria-current="page"' : ''}>Play Library<span class="tag">${S.plays.length} of ${PB.ALL_PLAYS.length}</span></button><button class="tab" data-go="reps" ${view === 'reps' ? 'aria-current="page"' : ''}>Virtual Reps</button>${CFG.teamResults ? `<button class="tab" data-go="results" ${view === 'results' ? 'aria-current="page"' : ''}>${TEAM.coach ? 'Team Results' : 'Your Results'}</button>` : ''}`;
}
function renderNav() { $('#side').innerHTML = navHTML(); }

let view = 'team';
function validView(v) { return PB.FRONT_ORDER.includes(v) || v === 'library' || v === 'reps' || (v === 'results' && !!CFG.teamResults) || (v.startsWith('play-') && PB.PLAYS[v.slice(5)]) || (!!CFG.book && /^book-(plays|forms|\d+)$/.test(v)) || (!!CFG.routes && /^rt-[\w-]{1,30}$/.test(v)); }
function go(v, push = true) {
  if (!validView(v)) v = 'team';
  stopAnim(); if (v !== 'results') stopTeam(); editing = null; view = v;
  if (push && location.hash.slice(1) !== v) { try { location.hash = v; } catch (e) { } }
  render(); window.scrollTo(0, 0); $('#view').focus({ preventScroll: true });
}
window.addEventListener('hashchange', () => { const v = location.hash.slice(1); if (v && v !== view && validView(v)) go(v, false); });

/* ---------- Diagrams ---------- */
function offOnlySVG(fk, extra = '', vb = '-27 -4 54 12') {
  const off = E.buildOffense(fk, 1);
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" role="img" aria-label="${esc(formL(fk))}">${E.fieldSVG()}${extra}`;
  for (const o of off) s += E.chip(o, posL(o.key), o.x, o.y);
  return s + `<ellipse cx="0" cy="-0.55" rx=".55" ry=".35" fill="#8a4b22" stroke="#fff" stroke-width=".08"/></svg>`;
}
function motionSVG(mk) {
  const m = PB.MOTIONS[mk], f = PB.FORMATIONS[m.base].p[m.who];
  const pts = [f, ...m.path];
  const d = 'M' + pts.map(p => `${p[0]} ${-p[1]}`).join(' L');
  const a = pts[pts.length - 2], b = pts[pts.length - 1];
  const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L;
  const bx = b[0] - ux * 0.9, by = b[1] - uy * 0.9;
  const head = `<path d="M${b[0]} ${-b[1]} L${bx - uy * 0.5} ${-(by + ux * 0.5)} L${bx + uy * 0.5} ${-(by - ux * 0.5)} Z" fill="#ffd23f"/>`;
  return offOnlySVG(m.base, `<path d="${d}" fill="none" stroke="#ffd23f" stroke-width=".3" stroke-dasharray=".7 .45"/>${head}`, '-27 -9 54 13');
}
/* A tag drawn on the first formation it fits: ghost rings where players started, arrows to where the tag puts them. */
const TAG_BASE = ['trey', 'doubles', 'trips', 'pistol', 'singleback', 'ace', 'empty', 'flexbone', 'bunch', 'wide'];
const tagBase = k => TAG_BASE.find(f => PB.tagFits(f, k));
/* Frame each tag on the part of the field it changes, so the move reads at thumbnail size. */
function tagFrame(k) {
  const fk = tagBase(k); if (!fk) return { x: -27, w: 54 };
  const from = PB.tagged(fk), to = PB.tagged(fk, k), xs = [-5, 5];
  for (const key of Object.keys(to)) if (Math.hypot(to[key][0] - from[key][0], to[key][1] - from[key][1]) >= 0.5) xs.push(from[key][0], to[key][0]);
  let a = Math.max(-27, Math.min(...xs) - 3), b = Math.min(27, Math.max(...xs) + 3);
  if (b - a < 30) { const m = (a + b) / 2; a = Math.max(-27, m - 15); b = Math.min(27, a + 30); a = b - 30; }
  for (const [x] of Object.values(to)) { if (x > b - 1.3 && x < b + 2) b = Math.min(27, x + 2.5); if (x < a + 1.3 && x > a - 2) a = Math.max(-27, x - 2.5); }
  return { x: a, w: b - a };
}
function tagSVG(k) {
  const fk = tagBase(k); if (!fk) return '';
  const from = PB.tagged(fk), to = PB.tagged(fk, k), fr = tagFrame(k);
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${fr.x} -5 ${fr.w} 13" role="img" aria-label="${esc(formL(fk))} Right ${esc(tagL(k))}">${E.fieldSVG()}`;
  for (const key of Object.keys(to)) {
    const [x0, y0] = from[key], [x1, y1] = to[key];
    if (Math.hypot(x1 - x0, y1 - y0) < 0.5) continue;
    s += `<circle cx="${x0}" cy="${-y0}" r="1.05" fill="none" stroke="#ffffff" stroke-opacity=".55" stroke-width=".18" stroke-dasharray=".4 .3"/>`;
    const dx = x1 - x0, dy = -(y1 - y0), L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L, ex = x1 - ux * 1.25, ey = -y1 - uy * 1.25, sx = x0 + ux * 1.15, sy = -y0 + uy * 1.15;
    if (L > 2.6) s += `<path d="M${sx} ${sy} L${ex} ${ey}" stroke="#ffd23f" stroke-width=".25" fill="none"/><path d="M${ex + ux * 0.7} ${ey + uy * 0.7} L${ex - uy * 0.45} ${ey + ux * 0.45} L${ex + uy * 0.45} ${ey - ux * 0.45} Z" fill="#ffd23f"/>`;
  }
  const off = E.buildOffense(fk, 1, k);
  for (const o of off) s += E.chip(o, posL(o.key), o.x, o.y);
  return s + `<ellipse cx="0" cy="-0.55" rx=".55" ry=".35" fill="#8a4b22" stroke="#fff" stroke-width=".08"/></svg>`;
}
const tagFitsList = k => Object.keys(PB.FORMATIONS).filter(f => PB.tagFits(f, k)).map(formL);
function playSVG(r, defense = true) { return E.staticSVG(r, posL, { defense, aria: `${playL(r.cfg.play)} diagram` }); }

/* ---------- Views ---------- */
let editing = null;
function nextBtn() {
  const o = order(), i = o.indexOf(view), n = o[i + 1];
  return n ? `<button class="btn main" data-go="${n}">Next: ${esc(viewName(n))}</button>` : '';
}
function render() {
  renderNav(); applyTeam();
  const v = view, el = $('#view');
  if (v === 'team') el.innerHTML = teamView();
  else if (v === 'terms') el.innerHTML = termsView();
  else if (v === 'library') el.innerHTML = libraryView();
  else if (v === 'reps') el.innerHTML = repsView();
  else if (v === 'results') { el.innerHTML = resultsView(); watchTeam(); drawTeam(); }
  else if (v.startsWith('book-')) { el.innerHTML = bookView(v.slice(5)); mountBook(v.slice(5)); }
  else if (v.startsWith('rt-')) el.innerHTML = rtView(v.slice(3));
  else if (v.startsWith('play-')) { el.innerHTML = playView(v.slice(5)); mountPlay(v.slice(5)); }
  else el.innerHTML = pageView(v);
  document.title = `${viewName(v)} · ${teamName()} Playbook`;
  document.body.classList.toggle('has-bar', !!el.querySelector('.actionbar .btn'));
  hydrateFilm(el);
}

function teamView() {
  const sys = Object.entries(PB.SYSTEMS).map(([k, s]) => `<button class="sys" data-sys="${k}" aria-pressed="${S.system === k}"><span class="small">${esc(s.who)}</span><b>${esc(s.name)}</b><span class="small">${esc(s.note)}</span><span class="small">${s.plays.map(p => esc(PB.PLAYS[p].name)).join(' · ')}</span></button>`).join('');
  return `<div class="head"><span class="small">Start Here</span><h1>Your Team</h1><p>Name the book, pick a color and a system. It saves in this browser as you type. Save a team file to keep a copy or hand it to another coach.</p></div>
  <div class="grid2">
    <div class="card fields">
      <div class="f"><label for="tName">Team Name</label><input type="text" id="tName" value="${esc(S.team.name)}" placeholder="Your Team" autocomplete="organization" maxlength="80"></div>
      <div class="f"><label for="tSeason">Season</label><input type="number" id="tSeason" inputmode="numeric" min="1990" max="2100" value="${esc(S.team.season)}"></div>
      <div class="f"><label for="tColor">Team Color</label><input type="color" id="tColor" value="${esc(S.team.color)}"></div>
      <div class="f"><label for="tLogo">Logo (PNG or JPG)</label><input type="file" id="tLogo" accept="image/png,image/jpeg">
        <div id="logoMsg"></div>
        ${S.team.logo ? '<div class="row"><button class="btn" id="rmLogo">Remove Logo</button></div>' : ''}
        <p class="small">The logo stays in this browser and in your team file. It is never sent anywhere.</p></div>
    </div>
    <div class="card"><span class="lbl">Cover</span><div class="cover" id="coverPrev">${coverInner()}</div></div>
  </div>
  <section class="stack16"><div class="head"><h2>Pick a System to Start From</h2><p class="small">A system loads position names and a play list. You can change every word afterward.</p></div><div class="systems">${sys}</div></section>
  <div class="actionbar">${nextBtn()}</div>`;
}
const coverInner = () => `<div class="mark">${S.team.logo ? `<img src="${esc(S.team.logo)}" alt="">` : esc(teamName().charAt(0).toUpperCase())}</div><h2>${esc(teamName())}</h2><p>Offensive Playbook${S.team.season.trim() ? ' · ' + esc(S.team.season.trim()) : ''}</p><p class="small">${esc(sysName())} System · ${plural(S.plays.length, 'Play', 'Plays')} · ${plural(Object.keys(PB.FORMATIONS).length, 'Formation', 'Formations')}</p>`;

function termRow(grp, k, gen, note) {
  const val = S.terms[grp][k] || '';
  return `<tr><td class="gen" data-l="Generic">${esc(gen)}${note ? `<span class="small">${esc(note)}</span>` : ''}</td><td data-l="Your Name"><input type="text" data-term="${grp}:${k}" value="${esc(val)}" placeholder="${esc(gen)}" aria-label="Your name for ${esc(gen)}" maxlength="60"></td></tr>`;
}
const termTable = (title, rows) => `<div class="card"><h2>${title}</h2><table class="stack terms"><thead><tr><th>Generic</th><th>Your Name</th></tr></thead><tbody>${rows}</tbody></table></div>`;
function callText() { const pk = S.plays[0] || 'iz'; return `${formL('trey')} Right · ${motL('jet')} · ${playL(pk)} · on one`; }
function termsView() {
  return `<div class="head"><span class="small">Front of the Book</span><h1>Terminology</h1><p>Left is the generic name. Right is what your team calls it. Type once and every page, diagram, and export follows. Leave a box empty to keep the generic name.</p></div>
  <div class="card"><span class="lbl">Sample Call with Your Words</span><div class="callbox" id="callbox">${esc(callText())}</div></div>
  ${termTable('Positions', PB.POSITIONS.map(([k, d]) => termRow('pos', k, k, d)).join(''))}
  ${termTable('Formations', Object.entries(PB.FORMATIONS).map(([k, f]) => termRow('form', k, f.name, f.note)).join(''))}
  ${termTable('Formation Tags', PB.TAG_ORDER.map(k => termRow('tag', k, PB.TAGS[k].name, PB.TAGS[k].note)).join(''))}
  ${termTable('Motions and Shifts', Object.entries(PB.MOTIONS).map(([k, m]) => termRow('motion', k, m.name)).join(''))}
  ${termTable('Plays', PB.ALL_PLAYS.map(k => termRow('play', k, PB.PLAYS[k].name, PB.PLAYS[k].fam + (S.plays.includes(k) ? ' · In Your Book' : ''))).join(''))}
  <div class="row"><button class="btn" id="resetTerms">Reset to ${esc(sysName())} Names</button></div>
  <div class="actionbar">${nextBtn()}</div>`;
}

function pageView(k) {
  const P = PB.PAGES[k], blocks = S.pages[k];
  const extra = k === 'formations'
    ? `<section class="stack16"><h2>Our Formations</h2><div class="thumbs">${Object.keys(PB.FORMATIONS).map(f => `<div class="thumb card"><div class="fieldwrap" style="aspect-ratio:54/12">${offOnlySVG(f)}</div><h3>${esc(formL(f))}</h3><p class="small">${esc(PB.FORMATIONS[f].note)}. Shown right.</p></div>`).join('')}</div></section>`
    : k === 'tags'
      ? `<section class="stack16"><h2>Our Tags</h2><div class="thumbs">${PB.TAG_ORDER.map(t => `<div class="thumb card"><div class="fieldwrap" style="aspect-ratio:${tagFrame(t).w}/13">${tagSVG(t)}</div><h3>${esc(tagL(t))}</h3><p class="small">${esc(PB.TAGS[t].note)}</p><p class="small">Shown from ${esc(formL(tagBase(t)))} Right. Fits: ${esc(tagFitsList(t).join(', '))}.</p></div>`).join('')}</div></section>`
    : k === 'motions'
      ? `<section class="stack16"><h2>Our Motions</h2><div class="thumbs">${Object.keys(PB.MOTIONS).map(m => `<div class="thumb card"><div class="fieldwrap" style="aspect-ratio:54/13">${motionSVG(m)}</div><h3>${esc(motL(m))}</h3><p class="small">${tok(PB.MOTIONS[m].note.replace(/^Slot/, '{S}'))} Shown from ${esc(formL(PB.MOTIONS[m].base))} Right.</p></div>`).join('')}</div></section>` : '';
  if (editing === k) {
    return `<div class="head"><span class="small">Front of the Book · Editing</span><h1>${esc(P.name)}</h1><p class="small">Type {Q}, {H}, {X} and the other position letters in braces to use your position names. They update when you rename a position.</p></div>
    <div class="card">${blocks.map(([h, t], i) => `<div class="edit-block"><div class="f"><label for="bh${i}">Section Title</label><input type="text" id="bh${i}" data-bh="${i}" value="${esc(h)}" maxlength="120"></div><div class="f"><label for="bt${i}">Text</label><textarea id="bt${i}" data-bt="${i}" rows="4">${esc(t)}</textarea></div><div class="row"><button class="btn danger" data-rmblock="${i}">Remove Section</button></div></div>`).join('')}
    <div class="row"><button class="btn" id="addBlock">Add a Section</button><button class="btn" id="resetPage">Reset This Page</button></div></div>
    <div class="actionbar"><button class="btn main" id="doneEdit">Done Editing</button></div>`;
  }
  return `<div class="head"><span class="small">Front of the Book</span><h1>${esc(P.name)}</h1></div>
  <div class="card">${blocks.length ? blocks.map(([h, t]) => `<div class="block"><h3>${tok(h)}</h3><p>${tok(t).replace(/\n/g, '<br>')}</p></div>`).join('') : '<p class="small">This page is empty. Edit it to add sections.</p>'}
  <div class="row"><button class="btn" id="editPage">Edit This Page</button></div></div>
  ${extra}
  <div class="actionbar">${nextBtn()}</div>`;
}

function libraryView() {
  const item = k => { const P = PB.PLAYS[k]; return `<div class="libitem"><input type="checkbox" id="lib-${k}" data-lib="${k}" ${S.plays.includes(k) ? 'checked' : ''}><label for="lib-${k}"><b>${esc(playL(k))}</b><span class="small">${esc(P.fam)} · ${esc(P.note)}</span></label></div>`; };
  const runs = PB.ALL_PLAYS.filter(k => PB.PLAYS[k].cat === 'run'), pass = PB.ALL_PLAYS.filter(k => PB.PLAYS[k].cat === 'pass');
  return `<div class="head"><span class="small">Plays</span><h1>Play Library</h1><p>Tick the plays that belong in your book. ${S.plays.length} of ${PB.ALL_PLAYS.length} ${S.plays.length === 1 ? 'is' : 'are'} in it now.</p></div>
  <section class="stack16"><h2>Run Game</h2><div class="lib">${runs.map(item).join('')}</div></section>
  <section class="stack16"><h2>Pass Game</h2><div class="lib">${pass.map(item).join('')}</div></section>
  <div class="actionbar">${S.plays.length ? `<button class="btn main" data-go="play-${S.plays[0]}">Open the First Play</button>` : ''}</div>`;
}

function opt(obj, sel, lab) { return Object.keys(obj).map(k => `<option value="${k}" ${k === sel ? 'selected' : ''}>${esc(lab ? lab(k) : obj[k].name)}</option>`).join(''); }
function playView(pk) {
  const P = PB.PLAYS[pk], c = cfgOf(pk);
  const renamed = playL(pk) !== P.name ? `<span class="small">Generic name: ${esc(P.name)}</span>` : '';
  return `<div class="head"><span class="small">${P.cat === 'run' ? 'Run Game' : 'Pass Game'} · ${esc(P.fam)}</span><h1>${esc(playL(pk))}</h1>${renamed}</div>
  <div class="card">
    <div class="controls">
      <div class="f"><label for="cForm">Formation</label><select id="cForm">${opt(PB.FORMATIONS, c.form, formL)}</select></div>
      <div class="f"><label for="cTag">Tag</label><select id="cTag" aria-describedby="tagHelp"><option value="">No Tag</option>${PB.TAG_ORDER.map(k => { const ok = PB.tagFits(c.form, k); return `<option value="${k}" ${k === c.tag ? 'selected' : ''} ${ok ? '' : 'disabled'}>${esc(tagL(k))}${ok ? '' : ' (Doesn\u2019t Fit)'}</option>`; }).join('')}</select><span class="small" id="tagHelp" hidden>Tags that don\u2019t fit ${esc(formL(c.form))} are grayed out.</span></div>
      <div class="f"><span class="lbl" id="strLbl">Strength</span><div class="seg" role="group" aria-labelledby="strLbl"><button data-str="right" aria-pressed="${c.strength === 'right'}">Right</button><button data-str="left" aria-pressed="${c.strength === 'left'}">Left</button></div></div>
      <div class="f"><label for="cFront">Front</label><select id="cFront">${opt(PB.FRONTS, c.front)}</select></div>
      <div class="f"><label for="cCov">Coverage</label><select id="cCov">${opt(PB.COVERAGES, c.cov)}</select></div>
      ${P.option ? `<div class="f"><span class="lbl" id="ocLbl">Show the Result</span><div class="seg" role="group" aria-labelledby="ocLbl" id="ocSeg"></div></div>` : ''}
    </div>
    <div id="fieldArea"></div>
    <div class="legend" id="legend"></div>
    <div class="actionbar playbar"><button class="btn main" id="runPlay" disabled>Run the Play</button><button class="btn" id="slowBtn" aria-pressed="false">Slow</button><button class="btn" id="resetPlay" disabled>Reset</button><span class="small status" id="playStatus" aria-live="polite"></span></div>
  </div>
  <div class="grid2" id="playInfo"></div>
  ${filmCardHTML(playFilmKey(pk), false)}
  <div class="row"><label class="libitem" style="flex:1"><input type="checkbox" data-lib="${pk}" ${S.plays.includes(pk) ? 'checked' : ''}><span>Include ${esc(playL(pk))} in My Book</span></label></div>
`;
}

/* ---------- Imported playbook (CFG.book) ---------- */
/* ---------- Route tree (CFG.routes) ---------- */
let RT = null, rtErr = null;
const rtLabel = r => (r.call ? r.call + ' ' : '') + r.name;
const LEVELS = { quick: 'Quick', intermediate: 'Intermediate', deep: 'Deep' };
function loadRoutes() {
  if (!CFG.routes || RT) return;
  (window.PB_ROUTES ? Promise.resolve(window.PB_ROUTES) : fetch(CFG.routes.url).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })).then(d => {
    const trees = {}, byId = {};
    for (const k of ['split', 'slot']) {
      const t = d.trees && d.trees[k]; if (!t) continue;
      const rows = a => Array.isArray(a) ? a.map(r => Array.isArray(r) ? r.map(x => str(x, 400)) : str(r, 400)) : [];
      const routes = (t.routes || []).map(r => ({ id: str(r.id, 20).replace(/[^\w]/g, ''), call: str(r.call, 10), name: str(r.name, 40), level: LEVELS[r.level] ? r.level : 'quick', depth: str(r.depth, 40), brk: str(r.brk, 80), tag: str(r.tag, 80),
        steps: rows(r.steps), stem: str(r.stem, 400), release: str(r.release, 400), leverage: str(r.leverage, 400), img: /^routes\/[\w-]+\.png$/.test(r.img) ? r.img : '', tree: k }));
      const R = t.rules || {};
      trees[k] = { key: k, name: str(t.name, 40), note: str(t.note, 200), img: /^routes\/[\w-]+\.png$/.test(t.img) ? t.img : '', routes, rules: { terms: rows(R.terms), release: rows(R.release), musts: rows(R.musts), breaks: rows(R.breaks), leverage: rows(R.leverage) } };
      for (const r of routes) byId[r.id] = r;
    }
    RT = { title: str(d.title, 80), trees, byId };
    renderNav(); if (view.startsWith('rt-') || view === 'reps') render();
  }).catch(() => { rtErr = 'The route tree did not load. Check your connection and reload the page.'; if (view.startsWith('rt-')) render(); });
}
const rtImg = p => (window.PB_IMG && window.PB_IMG[p]) || p;
const routeFilmKey = id => 'route:' + id;
function rtViewName(k) {
  if (!RT) return 'Route Tree';
  if (RT.trees[k]) return RT.trees[k].name;
  if (k.endsWith('-rules') && RT.trees[k.slice(0, -6)]) return RT.trees[k.slice(0, -6)].name.replace(/s$/, '') + ' Rules';
  const r = RT.byId[k]; return r ? rtLabel(r) : 'Route';
}
const lvl = l => `<span class="lvl lvl-${l}">${LEVELS[l]}</span>`;
function rtView(k) {
  if (!RT) return `<div class="head"><span class="small">Route Tree</span><h1>Route Tree</h1></div><div class="card">${rtErr ? `<p class="err">${esc(rtErr)}</p>` : '<p class="small">Loading the route tree.</p>'}</div>`;
  const t = RT.trees[k];
  if (t) return `<div class="head"><span class="small">Route Tree</span><h1>${esc(t.name.replace(/s$/, ''))} Route Tree</h1><p>${esc(t.note)}</p></div>
    <div class="card"><div class="rtimg"><img src="${esc(rtImg(t.img))}" alt="${esc(t.name)} route tree diagram" width="1167" height="785"></div></div>
    <section class="stack16"><h2>Route Calls</h2><div class="card"><table class="stack rtcalls"><thead><tr><th>Call</th><th>Type</th><th>Depth</th><th>Break</th></tr></thead><tbody>${t.routes.map(r => `<tr><td data-l="Call"><button class="linkbtn" data-go="rt-${r.id}">${esc(rtLabel(r))}</button></td><td data-l="Type">${lvl(r.level)}</td><td data-l="Depth">${esc(r.depth)}</td><td data-l="Break">${esc(r.brk)}</td></tr>`).join('')}</tbody></table></div></section>
    <div class="actionbar"><button class="btn" data-go="rt-${k}-rules">Coaching Rules</button><button class="btn main" data-go="rt-${t.routes[0].id}">Start With ${esc(rtLabel(t.routes[0]))}</button></div>`;
  if (k.endsWith('-rules') && RT.trees[k.slice(0, -6)]) {
    const tt = RT.trees[k.slice(0, -6)], R = tt.rules;
    const table = (h, rows) => `<table class="stack"><thead><tr>${h.map(x => `<th>${x}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map((c, i) => `<td data-l="${h[i]}">${i === 0 ? `<b>${esc(c)}</b>` : esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    return `<div class="head"><span class="small">Route Tree</span><h1>${esc(rtViewName(k))}</h1><p>Coaching rules for every ${esc(tt.name.toLowerCase().replace(/s$/, ''))} route.</p></div>
    <section class="stack16"><h2>Key Terms</h2><div class="card"><dl class="rtdl">${R.terms.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join('')}</dl></div></section>
    ${R.release.length ? `<section class="stack16"><h2>Slot Release Rules</h2><div class="card"><ul class="rtlist">${R.release.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div></section>` : ''}
    <section class="stack16"><h2>Break Mechanics</h2><div class="card">${table(['Break', 'Routes', 'Technique'], R.breaks)}</div></section>
    <section class="stack16"><h2>Leverage Cheat Sheet</h2><div class="card">${table(['Defender', 'Attack With', 'Why'], R.leverage)}</div></section>
    <section class="stack16"><h2>Non-Negotiables</h2><div class="card"><ul class="rtlist">${R.musts.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div></section>
    <div class="actionbar"><button class="btn main" data-go="rt-${tt.key}">Back to the Route Tree</button></div>`;
  }
  const r = RT.byId[k]; if (!r) return '';
  const list = RT.trees[r.tree].routes, i = list.indexOf(r), prev = list[i - 1], next = list[i + 1];
  return `<div class="head"><span class="small">${esc(RT.trees[r.tree].name)} · ${LEVELS[r.level]}</span><h1>${esc(rtLabel(r))}</h1><p>${esc(r.tag)}</p></div>
  <div class="rtgrid"><div class="card"><div class="rtroute"><img src="${esc(rtImg(r.img))}" alt="${esc(rtLabel(r))} route diagram" width="378" height="400"></div><p class="small">Shown aligned on the right. Flip everything for the left.</p></div>
    <div class="card"><h2>Run It</h2><ol class="rtlist">${r.steps.map(x => `<li>${esc(x)}</li>`).join('')}</ol>
      <dl class="rtdl"><dt>Depth</dt><dd>${esc(r.depth)}</dd><dt>Break</dt><dd>${esc(r.brk)}</dd><dt>Stem</dt><dd>${esc(r.stem)}</dd><dt>Release</dt><dd>${esc(r.release)}</dd><dt>Leverage</dt><dd>${esc(r.leverage)}</dd></dl></div></div>
  ${filmCardHTML(routeFilmKey(r.id), true)}
  <div class="actionbar">${prev ? `<button class="btn" data-go="rt-${prev.id}">Previous</button>` : ''}${next ? `<button class="btn main" data-go="rt-${next.id}">Next: ${esc(rtLabel(next))}</button>` : `<button class="btn main" data-go="rt-${r.tree}">Back to the Route Tree</button>`}</div>`;
}
/* Route tree reps: depth, break, break technique and leverage questions drawn straight from the route tree. */
function routeReps(treeKey, n) {
  const t = RT && RT.trees[treeKey]; if (!t) return [];
  const R = t.rules, byLabel = new Map(t.routes.map(r => [rtLabel(r).toLowerCase(), r]));
  const named = s => s.split(/,\s*/).map(x => byLabel.get(x.trim().toLowerCase())).filter(Boolean);
  const qs = [];
  const four = (answer, pool) => { const others = shuffle([...new Set(pool.filter(x => x && x !== answer))]).slice(0, 3); return others.length < 2 ? null : shuffle([answer, ...others]).map(x => ({ id: x, t: x })); };
  for (const r of t.routes) {
    let c = four(r.depth, t.routes.map(x => x.depth));
    if (c) qs.push({ kind: 'route', route: r, ctx: `${t.name} · ${LEVELS[r.level]}`, q: `${rtLabel(r)}. What is the depth?`, choices: c, answer: r.depth, explain: `${rtLabel(r)}: ${r.depth}. Break: ${r.brk}.` });
    c = four(r.brk, t.routes.map(x => x.brk));
    if (c) qs.push({ kind: 'route', route: r, ctx: `${t.name} · ${LEVELS[r.level]}`, q: `${rtLabel(r)}. Where does it break?`, choices: c, answer: r.brk, explain: `${rtLabel(r)}: ${r.brk}.` });
    const b = R.breaks.find(row => named(row[1]).includes(r));
    if (b) { c = four(b[0], R.breaks.map(x => x[0])); if (c) qs.push({ kind: 'route', route: r, ctx: `${t.name} · Break Mechanics`, q: `${rtLabel(r)}. Which break technique?`, choices: c, answer: b[0], explain: `${b[0]}: ${b[2]}` }); }
  }
  for (const row of R.leverage) {
    const good = named(row[1]); if (!good.length) continue;
    const bad = t.routes.filter(r => !good.includes(r));
    for (const g of good) {
      const c = four(rtLabel(g), bad.map(rtLabel)); if (!c) continue;
      qs.push({ kind: 'route', route: g, ctx: `${t.name} · Leverage`, title: 'Leverage', q: `${row[0]}. Which of these routes attacks it?`, choices: c, answer: rtLabel(g), explain: `${row[0]}: ${row[1]}. ${row[2]}` });
    }
  }
  /* Spread the questions over as many routes as possible. */
  const out = [], seen = new Set();
  for (const q of shuffle(qs)) { if (out.length >= n) break; if (!seen.has(q.route.id)) { out.push(q); seen.add(q.route.id); } }
  for (const q of shuffle(qs)) { if (out.length >= n) break; if (!out.includes(q)) out.push(q); }
  return out;
}

let BOOK = null, bookErr = null, bookQ = '', bookGroup = '';
function loadBook() {
  if (!CFG.book || BOOK) return;
  (window.PB_BOOK ? Promise.resolve(window.PB_BOOK) : fetch(CFG.book.url).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })).then(b => {
    const pages = (b.pages || []).map(p => ({ id: String(p.id), title: str(p.title, 120), type: p.type === 'formation' ? 'formation' : 'play', group: str(p.group, 60), vs: p.vs ? str(p.vs, 40) : '',
      rows: Array.isArray(p.rows) ? p.rows.map(r => [str(r[0], 20), str(r[1], 1200)]) : [], note: str(p.note, 400), img: /^book\/p\d{3}\.png$/.test(p.img) ? p.img : '',
      match: p.match && PB.PLAYS[p.match.play] ? { play: p.match.play, form: PB.FORMATIONS[p.match.form] ? p.match.form : null } : null }));
    BOOK = { source: str(b.source, 120), pages, plays: pages.filter(p => p.type === 'play'), forms: pages.filter(p => p.type === 'formation'), byId: Object.fromEntries(pages.map(p => [p.id, p])) };
    renderNav(); if (view.startsWith('book-')) render();
  }).catch(() => { bookErr = 'The imported playbook did not load. Check your connection and reload the page.'; if (view.startsWith('book-')) render(); });
}
const bookImg = p => (window.PB_IMG && window.PB_IMG[p.img]) || p.img;
/* Coaches can rewrite a page's assignments. Edits live in the team file; the imported page stays as it was. */
const rowsOf = p => (S.bookEdits && S.bookEdits[p.id] ? S.bookEdits[p.id].rows : p.rows);
const isEdited = p => !!(S.bookEdits && S.bookEdits[p.id]);
function setRows(p, rows) { S.bookEdits = S.bookEdits || {}; S.bookEdits[p.id] = { rows }; save(); }
function asgEditHTML(p) {
  const rows = rowsOf(p);
  return `<div class="card asgedit"><h2>Edit Assignments</h2>
    <p class="small">Changes save as you type and go out in your team file. The original drawing doesn\u2019t change.</p>
    <div class="stack16" id="asgRows">${rows.map(([a, b], i) => `<div class="asgrow"><div class="f"><label for="ap${i}">Position</label><input type="text" id="ap${i}" data-ap="${i}" value="${esc(a)}" maxlength="20" autocomplete="off" placeholder="X"></div><div class="f"><label for="at${i}">Assignment</label><textarea id="at${i}" data-at="${i}" rows="2" maxlength="1200">${esc(b)}</textarea></div><button class="btn" data-asgdel="${i}" aria-label="Remove the ${esc(a || 'blank')} row">Remove</button></div>`).join('') || '<p class="small">No rows yet. Add one for each position that has a job.</p>'}</div>
    <div class="row"><button class="btn" id="asgAdd">Add a Row</button>${isEdited(p) ? '<button class="btn" id="asgReset">Reset to the Original</button>' : ''}</div></div>`;
}
const bookCount = n => plural(n, 'Page', 'Pages');
function bookView(k) {
  const name = esc(CFG.book.name);
  if (bookErr) return `<div class="head"><span class="small">${name}</span><h1>Imported Playbook</h1></div><p class="err">${esc(bookErr)}</p>`;
  if (!BOOK) return `<div class="head"><span class="small">${name}</span><h1>Loading</h1></div><p class="small">Loading the imported pages.</p>`;
  if (k === 'plays' || k === 'forms') {
    const list = k === 'plays' ? BOOK.plays : BOOK.forms;
    const groups = [...new Set(list.map(p => p.group))];
    return `<div class="head"><span class="small">${name}</span><h1>${k === 'plays' ? 'Plays' : 'Formations'}</h1><p>Imported from ${esc(BOOK.source)}. Each page keeps your original drawing and assignments.${k === 'plays' ? ' Plays with a close match in the play library can be animated.' : ''}</p></div>
    <div class="controls"><div class="f"><label for="bookQ">Search</label><input type="search" id="bookQ" value="${esc(bookQ)}" placeholder="Play name, front, or assignment" autocomplete="off"></div>
    <div class="f"><label for="bookG">Formation</label><select id="bookG"><option value="">All Formations</option>${groups.map(g => `<option ${g === bookGroup ? 'selected' : ''}>${esc(g)}</option>`).join('')}</select></div></div>
    <div id="bookList" aria-live="polite"></div>`;
  }
  const p = BOOK.byId[k];
  if (!p) return `<div class="head"><h1>Page Not Found</h1></div><p class="err">That page is not in the imported playbook.</p>`;
  const seq = p.type === 'play' ? BOOK.plays : BOOK.forms, i = seq.indexOf(p), prev = seq[i - 1], next = seq[i + 1];
  const m = p.match;
  return `<div class="head"><span class="small">${name} · ${esc(p.group)}${p.vs ? ' · vs. ' + esc(p.vs) : ''}</span><h1>${esc(p.title)}</h1></div>
  <div class="card"><div class="bookimg"><img src="${esc(bookImg(p))}" alt="${esc(p.title)} diagram" width="1241" height="702"></div>
  ${p.note ? `<p class="small">${esc(p.note)}</p>` : ''}</div>
  <div class="stack16">
    ${editing === 'book-' + p.id ? asgEditHTML(p) : `<div class="card"><h2>Assignments</h2>${isEdited(p) ? '<p class="small">Edited by your staff. Reset to the Original brings back the imported version.</p>' : ''}${rowsOf(p).length ? `<table class="stack"><thead><tr><th>Position</th><th>Assignment</th></tr></thead><tbody>${rowsOf(p).map(([a, b]) => `<tr><td data-l="Position"><b>${esc(a)}</b></td><td data-l="Assignment">${esc(b)}</td></tr>`).join('')}</tbody></table>` : '<p class="small">This page has no written assignments yet. Add them with Edit Assignments.</p>'}<div class="row"><button class="btn" id="asgEdit">${rowsOf(p).length ? 'Edit Assignments' : 'Add Assignments'}</button></div></div>`}
    ${filmCardHTML(bookFilmKey(p.id), true)}
    <div class="card"><h2>${m ? 'Closest Library Play' : 'Source'}</h2>
      ${m ? `<p>The library\u2019s animated <b>${esc(playL(m.play))}</b> is the nearest match. It is a teaching version, so check it against your drawing.</p><div class="row"><button class="btn" data-animate="${m.play}" data-form="${m.form || ''}">Animate ${esc(playL(m.play))}</button></div>` : ''}
      <p class="small">Page ${esc(p.id)} of ${esc(BOOK.source)}. Use the arrow keys to move between pages.</p></div>
  </div>
  <div class="actionbar">${editing === 'book-' + p.id ? '<button class="btn main" id="asgDone">Done Editing</button>' : `${prev ? `<button class="btn" data-go="book-${prev.id}">Previous</button>` : ''}${next ? `<button class="btn main" data-go="book-${next.id}">Next: ${esc(next.title)}</button>` : `<button class="btn main" data-go="book-${p.type === 'play' ? 'plays' : 'forms'}">Back to the List</button>`}`}</div>`;
}
function bookListHTML(k) {
  const q = bookQ.trim().toLowerCase();
  const list = (k === 'plays' ? BOOK.plays : BOOK.forms).filter(p => (!bookGroup || p.group === bookGroup) && (!q || (p.title + ' ' + p.vs + ' ' + rowsOf(p).map(r => r.join(' ')).join(' ')).toLowerCase().includes(q)));
  if (!list.length) return `<p class="small">Nothing matches that search. Try a play name like Trio or a front like 4-3.</p>`;
  const cnt = {}; for (const p of list) cnt[p.group] = (cnt[p.group] || 0) + 1;
  const groups = Object.keys(cnt).sort((a, b) => (a === 'Specials') - (b === 'Specials') || cnt[b] - cnt[a] || a.localeCompare(b));
  return `<p class="small">${bookCount(list.length)}</p>` + groups.map(g => `<section class="stack16"><h2>${esc(g)}</h2><div class="thumbs">${list.filter(p => p.group === g).map(p => `<button class="bookcard" data-go="book-${p.id}"><span class="bookimg"><img src="${esc(bookImg(p))}" alt="" loading="lazy" width="1241" height="702"></span><b>${esc(p.title)}</b><span class="small">${p.rows.length ? plural(p.rows.length, 'Assignment', 'Assignments') : 'Drawing Only'}${p.match ? ' · Animates as ' + esc(playL(p.match.play)) : ''}</span></button>`).join('')}</div></section>`).join('');
}
function mountBook(k) {
  if (!BOOK || !(k === 'plays' || k === 'forms')) return;
  const draw = () => { $('#bookList').innerHTML = bookListHTML(k); };
  draw();
  $('#bookQ').addEventListener('input', e => { bookQ = e.target.value; draw(); });
  $('#bookG').addEventListener('change', e => { bookGroup = e.target.value; draw(); });
}
document.addEventListener('click', e => {
  if (!view.startsWith('book-') || !BOOK) return;
  const p = BOOK.byId[view.slice(5)]; if (!p) return;
  const t = e.target.closest('button'); if (!t) return;
  if (t.id === 'asgEdit') { editing = view; render(); const f = $('#ap0') || $('#asgAdd'); if (f) f.focus(); }
  else if (t.id === 'asgDone') { const rows = rowsOf(p).filter(([a, b]) => a.trim() || b.trim()); if (isEdited(p)) setRows(p, rows); editing = null; render(); toast('Assignments saved.'); }
  else if (t.id === 'asgAdd') { setRows(p, [...rowsOf(p).map(r => [...r]), ['', '']]); render(); const n = rowsOf(p).length - 1; $('#ap' + n).focus(); }
  else if (t.dataset.asgdel != null) { const before = rowsOf(p).map(r => [...r]), i = +t.dataset.asgdel; setRows(p, before.filter((_, j) => j !== i)); render(); toast(`Removed the ${before[i][0] || 'blank'} row.`, () => { setRows(p, before); render(); }); }
  else if (t.id === 'asgReset') { const before = S.bookEdits[p.id]; delete S.bookEdits[p.id]; save(); render(); toast('Back to the original assignments.', () => { S.bookEdits[p.id] = before; save(); render(); }); }
});
document.addEventListener('input', e => {
  const t = e.target; if (!view.startsWith('book-') || !BOOK || !(t.dataset.ap || t.dataset.at)) return;
  const p = BOOK.byId[view.slice(5)]; if (!p) return;
  const rows = rowsOf(p).map(r => [...r]), i = +(t.dataset.ap || t.dataset.at);
  if (!rows[i]) return; rows[i][t.dataset.ap != null ? 0 : 1] = t.value; setRows(p, rows);
});
document.addEventListener('keydown', e => {
  if (!view.startsWith('book-') || !BOOK || editing === view || $('#sheet').classList.contains('open') || /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return;
  const p = BOOK.byId[view.slice(5)]; if (!p) return;
  const seq = p.type === 'play' ? BOOK.plays : BOOK.forms, i = seq.indexOf(p);
  if (e.key === 'ArrowRight' && seq[i + 1]) go('book-' + seq[i + 1].id);
  if (e.key === 'ArrowLeft' && seq[i - 1]) go('book-' + seq[i - 1].id);
});

/* ---------- Virtual Reps ---------- */
const OL_KEYS = ['LT', 'LG', 'C', 'RG', 'RT'];
const BACK_JOBS = {
  iz: 'Aim at the playside A gap, then read the first down lineman past the center',
  oz: 'Aim at the outside leg of the end man and take the first crease',
  power: 'Square up, follow the puller, and hit inside the kick-out',
  counter: 'Jab step away, then follow the pulling tackle through the hole',
  zoneRead: 'Inside zone path at the playside A gap while the quarterback reads the backside end',
  powerRead: 'Sweep path, stay wide while the quarterback reads the playside end',
  speedOption: 'Pitch relationship: five yards outside and one yard behind the quarterback',
  tripleDive: 'Dive at the outside leg of the playside guard and take the fake hard',
  triplePitch: 'Orbit motion, then a pitch relationship with the quarterback',
  midline: 'Dive the playside A gap, tight to the center'
};
let REPS = null; /* { mode, pos, n, list, i, correct, answer, missed } */
const shuffle = a => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const pick = a => a[Math.floor(Math.random() * a.length)];
const posName = k => OL_KEYS.includes(k) ? ({ LT: 'Left Tackle', LG: 'Left Guard', C: 'Center', RG: 'Right Guard', RT: 'Right Tackle' })[k] : `${posL(k)} (${({ Q: 'Quarterback', H: 'Running Back', F: 'Fullback', T: 'Tailback', X: 'Split End', Z: 'Flanker', Y: 'Tight End', S: 'Slot', W: 'Second Slot', U: 'Second Tight End' })[k] || k})`;
const defName = d => `${d.label}${d.key ? '' : ''}`;
const filmPlays = () => S.plays.filter(pk => clipsOf(playFilmKey(pk)).some(repReady));
/* force = { pk, clip } builds a rep for that play from that film clip; otherwise a diagram rep from any play. */
function libRep(pos, force) {
  for (let tries = 0; tries < (force ? 12 : 60); tries++) {
    const pk = force ? force.pk : pick(S.plays); if (!pk) return null;
    const P = PB.PLAYS[pk], base = cfgOf(pk);
    const film = force ? force.clip : null;
    const c = { play: pk, form: base.form, strength: pick(['right', 'left']), front: pick(Object.keys(PB.FRONTS)), cov: pick(Object.keys(PB.COVERAGES)), outcome: pick(['give', 'keep', 'pitch']) };
    if (base.tag && PB.tagFits(c.form, base.tag)) c.tag = base.tag;
    if (film) { c.form = film.f || base.form; c.tag = PB.tagFits(c.form, film.g) && film.g ? film.g : undefined; c.strength = film.st || base.strength || 'right'; if (film.d) c.front = film.d; if (film.c) c.cov = film.c; }
    const r = E.plan(c);
    r.film = film;
    if (r.error) continue;
    const me = r.off.find(o => o.key === pos);
    if (!me) continue;
    const ctx = `${lookL(c)} vs. ${PB.FRONTS[c.front].name}, ${PB.COVERAGES[c.cov].name}`;
    if (P.cat === 'run' && pos !== 'Q' && (me === r.ballCarrier || me === r.pitchMan || me === r.diveBack || (me.route === 'carry'))) {
      const opt = P.option, pitchMe = me === r.pitchMan && opt === 'triple';
      const job = pitchMe ? 'triplePitch' : opt === 'triple' ? 'tripleDive' : (opt || pk);
      const right = BACK_JOBS[job]; if (!right) continue;
      const opts = shuffle([right, ...shuffle(Object.values(BACK_JOBS).filter(t => t !== right)).slice(0, 3)]);
      return { kind: 'choice', r, c, me, ctx, q: `${playL(pk)}. What is your job?`, choices: opts.map(t => ({ id: t, t })), answer: right, explain: right + '.' };
    }
    if (OL_KEYS.includes(pos) || (P.cat === 'run' && me.block && pos !== 'Q')) {
      if (!me.block || P.cat !== 'run') continue;
      return { kind: 'tap', r, c, me, ctx, q: `${playL(pk)}. Tap the defender you block.`, answer: me.block.d.id, explain: `You ${({ zone: 'zone block', reach: 'reach', down: 'block down on', back: 'block back on', hinge: 'hinge on', climb: 'climb to', kick: 'pull and kick out', wrap: 'pull and wrap to', stalk: 'stalk', arc: 'arc release and block' })[me.block.type] || 'block'} the ${me.block.d.label}.` };
    }
    if (pos === 'Q') {
      if (P.cat === 'pass' && r.primary) {
        const rec = r.off.filter(o => !o.ol && o.key !== 'Q' && o.route && o.route !== 'block');
        const opts = shuffle([r.primary, ...shuffle(rec.filter(o => o !== r.primary)).slice(0, 3)]);
        return { kind: 'choice', r, c, me, ctx, q: `${playL(pk)}. Who is your first read vs. ${PB.COVERAGES[c.cov].name}?`, choices: opts.map(o => ({ id: o.key, t: `${posL(o.key)}: ${PB.ROUTE_NAMES[o.route] || o.route}` })), answer: r.primary.key, explain: plain(r.readText) };
      }
      if (P.option && r.keys) {
        const key = r.keys.read || r.keys.pitch;
        if (!key) continue;
        return { kind: 'tap', r, c, me, ctx, q: `${playL(pk)}. Tap the defender you read first.`, answer: key.id, explain: plain(P.read) };
      }
      continue;
    }
    if (P.cat === 'pass' && me.route && me.route !== 'block' && me.route !== 'check' && me.route !== 'fake') {
      const right = PB.ROUTE_NAMES[me.route] || me.route;
      const others = [...new Set(r.off.filter(o => o !== me && o.route && PB.ROUTE_NAMES[o.route]).map(o => PB.ROUTE_NAMES[o.route]))].filter(t => t !== right);
      const pool = [...new Set([...others, ...shuffle(Object.values(PB.ROUTE_NAMES)).filter(t => t !== right && t !== 'Block')])];
      const opts = shuffle([right, ...pool.slice(0, 3)]);
      return { kind: 'choice', r, c, me, ctx, q: `${playL(pk)}. What is your route vs. ${PB.COVERAGES[c.cov].name}?`, choices: opts.map(t => ({ id: t, t })), answer: right, explain: `${posL(pos)} runs ${right}.` };
    }
  }
  return null;
}
function bookRep(used, useFilm) {
  const all = BOOK.plays.filter(p => rowsOf(p).length >= 3 && !used.has(p.id));
  const filmed = useFilm ? all.filter(p => clipsOf(bookFilmKey(p.id)).some(repReady)) : [];
  const pages = [...shuffle(filmed), ...shuffle(all.filter(p => !filmed.includes(p)))];
  for (const p of pages) {
    const distinct = [...new Map(rowsOf(p).map(r => [r[1].trim(), r])).values()].filter(r => r[1].trim());
    if (distinct.length < 3) continue;
    const row = pick(distinct);
    const opts = shuffle([row, ...shuffle(distinct.filter(x => x !== row)).slice(0, 3)]);
    return { kind: 'book', film: useFilm ? pick(clipsOf(bookFilmKey(p.id)).filter(repReady)) || null : null, page: p, ctx: `${p.group}${p.vs ? ' vs. ' + p.vs : ''}`, q: `${p.title}. What is the ${row[0]} assignment?`, choices: opts.map(x => ({ id: x[1], t: x[1] })), answer: row[1], explain: `${row[0]}: ${row[1]}` };
  }
  return null;
}
function startReps(mode, pos, n, film) {
  const list = [], used = new Set();
  if (mode !== 'book' && film) {
    const pairs = shuffle(S.plays.flatMap(pk => clipsOf(playFilmKey(pk)).filter(repReady).map(clip => ({ pk, clip }))));
    for (const f of pairs) { if (list.length >= n) break; const rep = libRep(pos, f); if (rep) { rep.film = f.clip; list.push(rep); } }
  }
  for (let k = 0; k < n * 3 && list.length < n; k++) {
    const rep = mode === 'book' ? bookRep(used, film) : libRep(pos, null);
    if (!rep) break;
    if (rep.r && rep.r.film) rep.film = rep.r.film;
    if (rep.page) used.add(rep.page.id);
    list.push(rep);
  }
  REPS = { mode, pos, n, film, list, i: 0, correct: 0, answer: null, missed: [], err: list.length ? null : (mode === 'book' ? 'No HHS pages have enough assignments to quiz on.' : `No plays in your book give the ${posName(pos)} a rep to answer. Add more plays in the play library or pick another position.`) };
  render();
}
function repsSetupView() {
  const book = !!(CFG.book && BOOK);
  const mode = (REPS && REPS.mode) || 'lib', pos = (REPS && REPS.pos) || 'Z', n = (REPS && REPS.n) || 10;
  const nFilm = mode === 'route' ? 0 : mode === 'book' ? (BOOK ? BOOK.plays.filter(p => clipsOf(bookFilmKey(p.id)).some(repReady)).length : 0) : filmPlays().length;
  const useFilm = nFilm > 0 && !(REPS && REPS.film === false);
  const grp = (label, keys) => `<optgroup label="${label}">${keys.map(k => `<option value="${k}" ${k === pos ? 'selected' : ''}>${esc(posName(k))}</option>`).join('')}</optgroup>`;
  const last = Object.entries(S.reps || {}).map(([k, v]) => `<li>${esc(k.startsWith('book') ? 'HHS Assignments' : k.startsWith('route:') ? modeName('route', k.slice(6)) : posName(k.split(':')[1]))}: ${v.score} of ${v.total} on ${esc(v.date)}</li>`).join('');
  return `<div class="head"><span class="small">Plays</span><h1>Virtual Reps</h1><p>A walk-through without 22 people on the field. Pick a position, answer your assignment before the snap, then watch the play run.</p></div>
  <div class="card fields">
    ${book ? `<div class="f"><span class="lbl" id="rmLbl">What to Rep</span><div class="seg" role="group" aria-labelledby="rmLbl"><button data-rmode="lib" aria-pressed="${mode === 'lib'}">Library Plays</button><button data-rmode="book" aria-pressed="${mode === 'book'}">HHS Assignments</button>${RT ? `<button data-rmode="route" aria-pressed="${mode === 'route'}">Route Tree</button>` : ''}</div></div>` : ''}
    ${mode === 'route' ? `<div class="f"><label for="rTree">Receivers</label><select id="rTree">${['split', 'slot'].filter(k => RT && RT.trees[k]).map(k => `<option value="${k}" ${k === ((REPS && REPS.tree) || 'split') ? 'selected' : ''}>${esc(RT.trees[k].name)}</option>`).join('')}</select><p class="small">Questions on depth, breaks, break technique and leverage, straight from the route tree.</p></div>` : ''}
    <div class="f" ${mode !== 'lib' ? 'hidden' : ''}><label for="rPos">Position</label><select id="rPos">${grp('Quarterback', ['Q'])}${grp('Receivers', ['X', 'Z', 'Y', 'S', 'W', 'U'])}${grp('Backs', ['H', 'F'])}${grp('Line', OL_KEYS)}</select></div>
    ${nFilm ? `<div class="f"><span class="lbl" id="rfLbl">Film</span><div class="seg" role="group" aria-labelledby="rfLbl"><button data-rfilm="1" aria-pressed="${useFilm}">Use Film</button><button data-rfilm="0" aria-pressed="${!useFilm}">Diagrams Only</button></div><p class="small">${nFilm} ${mode === 'book' ? (nFilm === 1 ? 'page has' : 'pages have') : (nFilm === 1 ? 'play has' : 'plays have')} film ready for reps. Film reps come first, then diagram reps fill the rest.${filmMode() !== 'all' ? ' Film opens in a new tab from this view.' : ''}</p></div>` : ''}
    <div class="f"><label for="rN">Number of Reps</label><select id="rN">${[5, 10, 20].map(k => `<option ${k === n ? 'selected' : ''}>${k}</option>`).join('')}</select></div>
    ${REPS && REPS.err ? `<p class="err">${esc(REPS.err)}</p>` : ''}
    ${last ? `<div><span class="lbl">Last Results</span><ul class="small">${last}</ul></div>` : ''}
  </div>
  <div class="actionbar"><button class="btn main" id="startReps">Start Reps</button></div>`;
}
function repView() {
  const R = REPS, rep = R.list[R.i], done = R.answer !== null;
  const ok = done && R.answer === rep.answer;
  const nar = window.innerWidth < 600;
  const field = rep.kind === 'route' ? (done ? `<div class="rtroute rtrep"><img src="${esc(rtImg(rep.route.img))}" alt="${esc(rtLabel(rep.route))} route diagram" width="378" height="400"></div>` : '') : rep.kind === 'book' ? `<div class="bookimg"><img src="${esc(bookImg(rep.page))}" alt="${esc(rep.page.title)} diagram" width="1241" height="702"></div>` : `<div class="fieldwrap" id="fw" ${nar ? 'style="aspect-ratio:47/28.5"' : ''}>${repSVG(rep, done, nar)}</div>`;
  const choices = rep.kind === 'tap'
    ? `<p class="small">${done ? '' : 'Tap a defender on the field. Keyboard: Tab to a defender, then press Enter.'}</p>`
    : `<div class="choices" role="group" aria-label="Answers">${rep.choices.map((c, i) => { const st = !done ? '' : c.id === rep.answer ? 'right' : c.id === R.answer ? 'wrong' : ''; return `<button class="choice ${st}" data-ans="${esc(c.id)}" ${done ? 'disabled' : ''}><span class="key">${i + 1}</span><span class="verbatim">${esc(c.t)}</span>${st === 'right' ? '<span class="ansmark">Correct Answer</span>' : st === 'wrong' ? '<span class="ansmark">Your Answer</span>' : ''}</button>`; }).join('')}</div>`;
  const fc = rep.film;
  const filmHTML = !fc ? '' : `<div class="repfilm"><span class="lbl">${done ? 'After the Snap' : 'Before the Snap'}</span>${filmPlayer(fc, done ? { from: fc.n, to: fc.e != null ? fc.e : fc.n + 10, autoplay: true, title: 'After the snap' } : { from: fc.s, to: fc.n, autoplay: true, title: 'Before the snap' })}<p class="small">${done ? 'Watch the play finish.' : `Watch the look. The film stops at the snap${filmMode() === 'all' && filmSrc(fc.u).kind !== 'link' ? '' : ` (${fmtTime(fc.n)}), so pause it there`}, then answer.`}</p></div>`;
  return `<div class="head"><span class="small">Virtual Reps · Rep ${R.i + 1} of ${R.list.length} · ${plural(R.correct, 'Correct Answer', 'Correct Answers')}</span><h1>${esc(rep.kind === 'route' ? 'Route Tree' : rep.kind === 'book' ? rep.page.title : playL(rep.c.play))}</h1><p class="small">${esc(rep.ctx)}${rep.kind !== 'book' && rep.kind !== 'route' ? ` · You are the ${esc(posName(R.pos))}, ringed in yellow` : ''}</p></div>
  <div class="card">${filmHTML}${field}
    <p class="repq"><b>${esc(rep.q)}</b></p>${choices}
    <div aria-live="polite">${done ? `<p class="${ok ? 'okmsg' : 'err'}">${ok ? 'Correct.' : 'Not quite.'} ${esc(rep.explain)}</p>` : ''}</div>
  </div>
  <div class="actionbar"><button class="btn" id="quitReps">End Session</button>${done ? `<button class="btn main" id="nextRep">${R.i + 1 < R.list.length ? 'Next Rep' : 'See Results'}</button>` : `<button class="btn" id="skipRep">Skip</button>`}</div>`;
}
function repSVG(rep, done, nar) {
  const r = rep.r, me = rep.me;
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${nar ? '-23.5 -19 47 28.5' : `${E.VB.x} ${E.VB.y} ${E.VB.w} ${E.VB.h}`}" role="img" aria-label="Formation before the snap">${E.fieldSVG()}`;
  if (done) { const keep = r.primary; if (rep.kind === 'choice' && REPS.pos !== 'Q') r.primary = me; s += `<g id="asg">${E.assignmentsSVG(r, 1)}</g>`; r.primary = keep; }
  r.def.forEach((d, i) => {
    let g = E.defChip(done ? d : { ...d, key: undefined }, d.x, d.y).replace('<g ', `<g data-e="d${i}" `);
    if (rep.kind === 'tap' && !done) g = g.replace('<g ', `<g class="tapdef" data-def="${d.id}" role="button" tabindex="0" aria-label="Defender ${esc(d.label)}" `).replace('</g>', '<circle r="1.9" fill="transparent"/></g>');
    if (done && rep.kind === 'tap' && d.id === rep.answer) g = g.replace('</g>', '<circle r="1.6" fill="none" stroke="#3ddc84" stroke-width=".3"/></g>');
    if (done && rep.kind === 'tap' && d.id === REPS.answer && REPS.answer !== rep.answer) g = g.replace('</g>', '<circle r="1.6" fill="none" stroke="#ff6b6b" stroke-width=".3"/></g>');
    s += g;
  });
  r.off.forEach((o, i) => { let g = E.chip(o, posL(o.key), o.x, o.y).replace('<g ', `<g data-e="o${i}" `); if (o === me) g = g.replace('</g>', '<circle r="1.55" fill="none" stroke="#ffd23f" stroke-width=".3"/></g>'); s += g; });
  return s + `<ellipse id="ball" cx="0" cy="-0.55" rx=".55" ry=".35" fill="#8a4b22" stroke="#fff" stroke-width=".08"/></svg>`;
}
function repsResultView() {
  const R = REPS, pct = Math.round(R.correct / R.list.length * 100);
  return `<div class="head"><span class="small">Virtual Reps</span><h1>Rep Report</h1><p>${esc(modeName(R.mode, R.pos))}</p></div>
  <div class="card"><div class="score"><span class="big">${R.correct} of ${R.list.length}</span><span class="small">${pct}% Correct</span></div>
  ${!(TEAM.db && TEAM.uid) ? `<div class="sendcoach"><h2>Send to Your Coach</h2><p class="small">Your coach can\u2019t see these results from here, so send them yourself.</p><div class="f"><label for="pName">Your Name</label><input type="text" id="pName" autocomplete="name" value="${esc(S.playerName || '')}" maxlength="60"></div><div class="row"><a class="btn" id="mailCoach" href="${esc(mailHref(R))}">Email Results</a><button class="btn" id="copyRes">Copy Results</button></div><div id="sendMsg" aria-live="polite"></div></div>` : ''}
  ${R.saveMsg ? (R.saveMsg === 'ok' ? '<p class="okmsg">Saved to the team results.</p>' : `<p class="${R.saveMsg.startsWith('Saving') ? 'small' : 'err'}">${esc(R.saveMsg)}</p>`) : ''}
  ${R.missed.length ? `<h2>Missed Reps</h2><table class="stack"><thead><tr><th>Play</th><th>Question</th><th>Your Answer</th><th>Correct Answer</th></tr></thead><tbody>${R.missed.map(m => `<tr><td data-l="Play">${esc(m.play)}</td><td data-l="Question">${esc(m.q)}</td><td data-l="Your Answer">${esc(m.yours)}</td><td data-l="Correct Answer">${esc(m.right)}</td></tr>`).join('')}</tbody></table>` : '<p class="okmsg">No missed reps.</p>'}</div>
  <div class="actionbar"><button class="btn" id="repsSetup">Change Position</button><button class="btn main" id="repsAgain">Run It Again</button></div>`;
}
function resultsText(R) {
  const who = (S.playerName || '').trim() || 'A player';
  const what = modeName(R.mode, R.pos);
  const lines = [`${who}: Virtual Reps, ${what}`, `Score: ${R.correct} of ${R.list.length} (${Math.round(R.correct / R.list.length * 100)}%) on ${new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`];
  if (R.missed.length) { lines.push('', 'Missed:'); R.missed.forEach(m => lines.push(`- ${m.play}: ${m.q} Answered ${m.yours}, correct is ${m.right}.`)); }
  return lines.join('\n');
}
const mailHref = R => `mailto:?subject=${encodeURIComponent(`${teamName()} Virtual Reps: ${(S.playerName || '').trim() || 'Player'}`)}&body=${encodeURIComponent(resultsText(R))}`;
function repsView() {
  if (CFG.book && !BOOK && !bookErr) loadBook();
  if (!REPS || REPS.err || !REPS.list.length) return repsSetupView();
  if (REPS.i >= REPS.list.length) return repsResultView();
  return repView();
}
function answerRep(id) {
  const R = REPS, rep = R.list[R.i];
  if (!rep || R.answer !== null) return;
  R.answer = id;
  const label = x => rep.kind === 'tap' ? ((rep.r.def.find(d => d.id === x) || {}).label || 'No Answer') : ((rep.choices.find(c => c.id === x) || {}).t || 'No Answer');
  if (id === rep.answer) R.correct++;
  else R.missed.push({ play: rep.kind === 'route' ? (rep.title || rtLabel(rep.route)) : rep.kind === 'book' ? rep.page.title : playL(rep.c.play), q: rep.q.replace(/^[^.]*\.\s*/, ''), yours: id === '__skip' ? 'Skipped' : label(id), right: label(rep.answer) });
  render();
  if (rep.kind !== 'book' && rep.kind !== 'route' && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    stopAnim(); const sim = new E.Sim(rep.r); const asg = $('#asg'); if (asg) asg.setAttribute('opacity', '.35');
    let last = performance.now(); anim = { raf: 0 };
    const tick = now => { let dt = Math.min(0.05, (now - last) / 1000); last = now; while (dt > 0) { const st = Math.min(dt, 1 / 60); sim.step(st); dt -= st; } drawSim(sim); if (sim.done) { anim = null; return; } anim.raf = requestAnimationFrame(tick); };
    anim.raf = requestAnimationFrame(tick);
  }
  const nb = $('#nextRep'); if (nb) nb.focus();
}
function nextRep() {
  const R = REPS; R.i++; R.answer = null; stopAnim();
  if (R.i >= R.list.length) {
    S.reps = S.reps || {};
    S.reps[R.mode === 'book' ? 'book' : R.mode === 'route' ? 'route:' + R.pos : 'lib:' + R.pos] = { score: R.correct, total: R.list.length, date: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) };
    save();
    if (CFG.teamResults) { R.saveMsg = 'Saving to the team results.'; saveTeamRep(R).then(m => { R.saveMsg = m; if (view === 'reps' && REPS === R) render(); }); }
  }
  render(); window.scrollTo(0, 0);
}
document.addEventListener('click', e => {
  if (view !== 'reps') return;
  const t = e.target.closest('button,[data-def]'); if (!t) return;
  if (t.dataset.rmode) { REPS = { ...(REPS || {}), mode: t.dataset.rmode, list: [], err: null }; render(); return; }
  if (t.dataset.rfilm) { REPS = { ...(REPS || {}), film: t.dataset.rfilm === '1', list: [], err: null }; render(); return; }
  if (t.id === 'startReps' && REPS && REPS.mode === 'route') { const tree = $('#rTree').value, n = +$('#rN').value, list = routeReps(tree, n); REPS = { mode: 'route', tree, pos: tree, n, list, i: 0, correct: 0, answer: null, missed: [], err: list.length ? null : 'The route tree did not load yet. Try again in a moment.' }; render(); return; }
  if (t.id === 'startReps') { const mode = (REPS && REPS.mode) || 'lib', f = $('[data-rfilm="1"]'); startReps(mode, $('#rPos') ? $('#rPos').value : 'Z', +$('#rN').value, !!(f && f.getAttribute('aria-pressed') === 'true')); return; }
  if (t.dataset.ans !== undefined) { answerRep(t.dataset.ans); return; }
  if (t.dataset.def) { answerRep(t.dataset.def); return; }
  if (t.id === 'nextRep') nextRep();
  if (t.id === 'skipRep') { answerRep('__skip'); }
  if (t.id === 'quitReps' || t.id === 'repsSetup') { stopAnim(); REPS = { mode: REPS.mode, pos: REPS.pos, tree: REPS.tree, n: REPS.n, film: REPS.film, list: [] }; render(); }
  if (t.id === 'repsAgain') { if (REPS.mode === 'route') { const list = routeReps(REPS.tree, REPS.n); REPS = { ...REPS, list, i: 0, correct: 0, answer: null, missed: [] }; render(); } else startReps(REPS.mode, REPS.pos, REPS.n, REPS.film); }
});
document.addEventListener('input', e => {
  if (e.target.id !== 'pName' || !REPS) return;
  S.playerName = e.target.value; save();
  const a = $('#mailCoach'); if (a) a.href = mailHref(REPS);
});
document.addEventListener('click', async e => {
  if (!e.target.closest('#copyRes') || !REPS) return;
  const m = $('#sendMsg');
  try { await navigator.clipboard.writeText(resultsText(REPS)); m.innerHTML = '<p class="okmsg">Copied. Paste it into a text to your coach.</p>'; }
  catch (err) { m.innerHTML = '<p class="err">Copy was blocked here. Use Email Results instead.</p>'; }
});
document.addEventListener('keydown', e => {
  if (view !== 'reps' || !REPS || !REPS.list.length || REPS.i >= REPS.list.length || /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return;
  const rep = REPS.list[REPS.i];
  if (REPS.answer === null && rep.choices && /^[1-4]$/.test(e.key) && rep.choices[+e.key - 1]) answerRep(rep.choices[+e.key - 1].id);
  else if (REPS.answer === null && e.key === 'Enter' && document.activeElement.dataset && document.activeElement.dataset.def) answerRep(document.activeElement.dataset.def);
});

/* ---------- Team results (shared database, when the page declares it) ---------- */
const TEAM = { db: null, user: null, uid: null, coach: false, ready: false, unsub: null, docs: [], loading: false, err: null, timer: 0 };
async function initTeam() {
  if (!CFG.teamResults || !(window.claude && typeof window.claude.use === 'function')) { TEAM.ready = true; return; }
  const [db, user] = await Promise.all([window.claude.use('db').catch(() => null), window.claude.use('user').catch(() => null)]);
  TEAM.db = db; TEAM.user = user;
  if (user) { TEAM.uid = await user.id(); TEAM.coach = await user.canEdit(); }
  TEAM.ready = true; renderNav(); if (view === 'results') render();
}
async function saveTeamRep(R) {
  if (!TEAM.db || !TEAM.uid) return CFG.teamResults ? 'This view cannot reach the team results, so this session stays on this device.' : '';
  try {
    const ref = TEAM.db.doc('reps/' + TEAM.uid);
    const snap = await ref.get();
    const prev = snap.exists ? snap.data() : {};
    const sessions = [{ at: Date.now(), mode: R.mode, pos: R.mode === 'book' ? 'book' : R.mode === 'route' ? 'route-' + R.pos : R.pos, score: R.correct, total: R.list.length, missed: R.missed.slice(0, 10).map(m => ({ play: m.play, q: m.q })) }, ...(Array.isArray(prev.sessions) ? prev.sessions : [])].slice(0, 30);
    await ref.set({ sessions, updatedAt: Date.now() });
    return 'ok';
  } catch (e) {
    return e && e.code === 'invalid_argument' ? 'Saved on this device only. Ask your coach to share the playbook with you as a Contributor so your reps reach the team results.' : 'The team results could not be reached. This session is saved on this device.';
  }
}
function stopTeam() { if (TEAM.unsub) { TEAM.unsub(); TEAM.unsub = null; } clearTimeout(TEAM.timer); }
function watchTeam() {
  stopTeam();
  if (!TEAM.db || !TEAM.uid) return;
  TEAM.loading = true; TEAM.err = null;
  TEAM.timer = setTimeout(() => { if (TEAM.loading) { TEAM.err = 'The team results can\u2019t be reached yet. They will appear when the connection comes back.'; drawTeam(); } }, 10000);
  const done = () => { TEAM.loading = false; clearTimeout(TEAM.timer); };
  const fail = () => { done(); TEAM.err = 'The team results stopped updating. Reload the page to try again.'; drawTeam(); };
  if (TEAM.coach) TEAM.unsub = TEAM.db.collection('reps').onSnapshot(snap => { if (!snap.metadata.fromCache) { done(); TEAM.err = null; } TEAM.docs = snap.docs.map(d => ({ id: d.id, ...d.data() })); drawTeam(); }, fail);
  else TEAM.unsub = TEAM.db.doc('reps/' + TEAM.uid).onSnapshot(snap => { if (!snap.metadata.fromCache) { done(); TEAM.err = null; } TEAM.docs = snap.exists ? [{ id: snap.id, ...snap.data() }] : []; drawTeam(); }, fail);
}
const sessName = x => x.pos === 'book' ? 'HHS Assignments' : /^route-/.test(x.pos) ? modeName('route', x.pos.slice(6)) : posName(x.pos);
function modeName(mode, pos) { return mode === 'book' ? 'HHS Assignments' : mode === 'route' ? `Route Tree: ${RT && RT.trees[pos] ? RT.trees[pos].name : pos === 'slot' ? 'Slot Receivers' : 'Split Receivers'}` : posName(pos); }
const fmtDate = t => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
async function drawTeam() {
  const el = $('#teamBody'); if (!el || view !== 'results') return;
  if (TEAM.err && !TEAM.docs.length) { el.innerHTML = `<p class="err">${esc(TEAM.err)}</p>`; return; }
  if (TEAM.loading && !TEAM.docs.length) { el.innerHTML = '<p class="small">Loading results.</p>'; return; }
  const rows = TEAM.docs.filter(d => Array.isArray(d.sessions) && d.sessions.length).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  if (!rows.length) { el.innerHTML = TEAM.coach ? '<p class="small">No reps yet. Share the playbook with your players as Contributors, then have them run Virtual Reps.</p>' : '<p class="small">No reps saved yet. Finish a Virtual Reps session and it shows up here.</p>'; return; }
  const note = TEAM.err ? `<p class="err">${esc(TEAM.err)}</p>` : '';
  if (TEAM.coach) {
    const ps = TEAM.user ? await TEAM.user.profiles(rows.map(r => r.id)) : {};
    el.innerHTML = note + `<table class="stack"><thead><tr><th>Player</th><th class="num">Sessions</th><th>Last Rep</th><th class="num">Last Score</th><th class="num">Average</th><th>Most Missed</th></tr></thead><tbody>${rows.map(d => {
      const ss = d.sessions, last = ss[0];
      const avg = Math.round(ss.reduce((a, x) => a + (x.total ? x.score / x.total : 0), 0) / ss.length * 100);
      const cnt = {}; ss.forEach(x => (x.missed || []).forEach(m => { cnt[m.play] = (cnt[m.play] || 0) + 1; }));
      const top = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0];
      const nm = (ps[d.id] && ps[d.id].name) || 'Player';
      return `<tr><td data-l="Player">${esc(nm)}</td><td data-l="Sessions" class="num">${ss.length}</td><td data-l="Last Rep">${esc(sessName(last))}, ${esc(fmtDate(last.at))}</td><td data-l="Last Score" class="num">${last.score} of ${last.total}</td><td data-l="Average" class="num">${avg}%</td><td data-l="Most Missed">${top ? esc(top[0]) + ' (' + top[1] + ')' : 'None'}</td></tr>`;
    }).join('')}</tbody></table>`;
  } else {
    const ss = rows[0].sessions;
    el.innerHTML = note + `<table class="stack"><thead><tr><th>Date</th><th>What You Repped</th><th class="num">Score</th><th>Missed</th></tr></thead><tbody>${ss.map(x => `<tr><td data-l="Date">${esc(fmtDate(x.at))}</td><td data-l="What You Repped">${esc(sessName(x))}</td><td data-l="Score" class="num">${x.score} of ${x.total}</td><td data-l="Missed">${esc((x.missed || []).map(m => m.play).join(', ') || 'None')}</td></tr>`).join('')}</tbody></table>`;
  }
}
function resultsView() {
  const can = TEAM.db && TEAM.uid;
  return `<div class="head"><span class="small">Plays</span><h1>${TEAM.coach ? 'Team Results' : 'Your Results'}</h1><p>${TEAM.coach ? 'Every player\u2019s Virtual Reps, newest first. Players need Contributor access on this playbook for their reps to save here.' : 'Your saved Virtual Reps sessions. Your coaches see these too.'}</p></div>
  <div class="card" id="teamBody">${!TEAM.ready ? '<p class="small">Loading results.</p>' : can ? '' : '<p class="err">Team results need the playbook opened on claude.ai while signed in. Your reps still save on this device.</p>'}</div>
  <div class="actionbar"><button class="btn main" data-go="reps">Run Virtual Reps</button></div>`;
}

/* ---------- Live play ---------- */
let anim = null, cur = null, slow = false;
function stopAnim() { if (anim) cancelAnimationFrame(anim.raf); anim = null; }
function mountPlay(pk) {
  const c = cfgOf(pk);
  cur = E.plan({ play: pk, ...c });
  const area = $('#fieldArea'), info = $('#playInfo'), P = cur.P;
  if (cur.error) {
    area.innerHTML = `<p class="err">${esc(cur.error)}</p>`;
    $('#legend').innerHTML = ''; info.innerHTML = '';
    $('#runPlay').disabled = true; $('#resetPlay').disabled = true; return;
  }
  const nar = window.innerWidth < 600;
  area.innerHTML = `<div class="fieldwrap" id="fw" ${nar ? 'style="aspect-ratio:47/28.5"' : ''}>${liveSVG(cur, nar)}</div>`;
  const seg = $('#ocSeg');
  if (seg) seg.innerHTML = cur.outcomes.map(k => `<button data-oc="${k}" aria-pressed="${cur.outcome === k}">${{ give: 'Give', keep: 'Keep', pitch: 'Pitch' }[k]}</button>`).join('');
  $('#legend').innerHTML = P.option
    ? `<span><i class="hl"></i>Ball Carrier (Yellow)</span><span><i class="ring"></i>Read Keys (Dashed Yellow Ring)</span><span>Motion (Dashed)</span>`
    : P.cat === 'pass'
    ? `<span><i></i>Routes and Protection (White)</span><span><i class="hl"></i>First Read vs. ${esc(PB.COVERAGES[c.cov].name)} (Yellow)</span><span>Defense (Letters)</span>`
    : `<span><i></i>Paths and Blocks (White, T Marks the Block)</span><span>Defense (Letters)</span>`;
  $('#runPlay').disabled = false; $('#runPlay').textContent = 'Run the Play'; $('#resetPlay').disabled = true; $('#playStatus').textContent = '';
  const rows = P.cat === 'pass'
    ? ROLE_ORDER.filter(k => cur.roles[k]).map(k => { const p = cur.roles[k]; return `<tr><td data-l="Number">${ROLE[k]}</td><td data-l="Player">${esc(posL(p.key))}</td><td data-l="Route">${esc(PB.ROUTE_NAMES[p.route] || p.route)}${cur.primary === p ? ' (First Read)' : ''}</td></tr>`; }).join('')
      + `<tr><td data-l="Number">Line</td><td data-l="Player">Five Linemen</td><td data-l="Route">Big on Big</td></tr>`
    : P.rules.map(([w, t]) => `<tr><td data-l="Who">${tok(w === 'Back' ? '{H}' : w)}</td><td data-l="Rule">${tok(t)}</td></tr>`).join('');
  const head = P.cat === 'pass' ? '<tr><th>Number</th><th>Player</th><th>Route</th></tr>' : '<tr><th>Who</th><th>Rule</th></tr>';
  info.innerHTML = `<div class="card"><h2>${P.cat === 'pass' ? 'Routes by Number' : 'Blocking Rules'}</h2><p>${tok(P.note)}</p><table class="stack"><thead>${head}</thead><tbody>${rows}</tbody></table></div>
    <div class="card"><h2>${P.cat === 'pass' ? 'Read vs. ' + esc(PB.COVERAGES[c.cov].name) : 'The Read'}</h2><div class="readbox"><p>${tok(P.cat === 'pass' ? cur.readText : P.read)}</p>${P.option ? `<p><b>Shown:</b> ${esc(P.outcomes[cur.outcome])}</p>` : ''}</div>
    <p class="small">${esc(lookL(c))} vs ${esc(PB.FRONTS[c.front].name)}, ${esc(PB.COVERAGES[c.cov].name)}. ${esc(PB.FRONTS[c.front].note)} ${esc(PB.COVERAGES[c.cov].note)}</p>
    <p class="small">Simplified teaching drawing. Check it against your own football before it goes in front of players.</p></div>`;
}
function liveSVG(r, nar) {
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${nar ? '-23.5 -19 47 28.5' : `${E.VB.x} ${E.VB.y} ${E.VB.w} ${E.VB.h}`}" role="img" aria-label="${esc(playL(r.cfg.play))} against ${esc(PB.FRONTS[r.cfg.front].name)}, ${esc(PB.COVERAGES[r.cfg.cov].name)}">${E.fieldSVG()}<g id="asg">${E.assignmentsSVG(r, 1)}</g>`;
  r.def.forEach((d, i) => { s += E.defChip(d, d.x, d.y).replace('<g ', `<g data-e="d${i}" `); });
  r.off.forEach((o, i) => { s += E.chip(o, posL(o.key), o.x, o.y).replace('<g ', `<g data-e="o${i}" `); });
  return s + `<ellipse id="ball" cx="0" cy="-0.55" rx=".55" ry=".35" fill="#8a4b22" stroke="#fff" stroke-width=".08"/></svg>`;
}
function drawSim(sim) {
  const fw = $('#fw'); if (!fw) return;
  let oi = 0, di = 0;
  for (const e of sim.ents) {
    const id = e.side === 'o' ? 'o' + (oi++) : 'd' + (di++);
    const g = fw.querySelector(`[data-e="${id}"]`);
    if (g) g.setAttribute('transform', `translate(${e.x.toFixed(2)} ${(-e.y).toFixed(2)})`);
  }
  const b = fw.querySelector('#ball'); b.setAttribute('cx', sim.ball.x.toFixed(2)); b.setAttribute('cy', (-sim.ball.y).toFixed(2));
}
function runPlay() {
  if (!cur || cur.error) return;
  stopAnim();
  const sim = new E.Sim(cur); drawSim(sim);
  const asg = $('#asg'); if (asg) asg.setAttribute('opacity', '.3');
  $('#runPlay').textContent = 'Running'; $('#runPlay').disabled = true; $('#resetPlay').disabled = false; $('#playStatus').textContent = 'Snap';
  let last = performance.now();
  anim = { raf: 0 };
  const tick = now => {
    let dt = Math.min(0.05, (now - last) / 1000) * (slow ? 0.35 : 1); last = now;
    while (dt > 0) { const st = Math.min(dt, 1 / 60); sim.step(st); dt -= st; }
    drawSim(sim);
    if (sim.done) { anim = null; $('#runPlay').disabled = false; $('#runPlay').textContent = 'Run It Again'; $('#playStatus').textContent = 'Done'; return; }
    anim.raf = requestAnimationFrame(tick);
  };
  anim.raf = requestAnimationFrame(tick);
}
function resetPlay() { stopAnim(); const pk = view.slice(5); mountPlay(pk); }
function setCfg(pk, patch) { S.cfg[pk] = { ...cfgOf(pk), ...patch }; save(); stopAnim(); mountPlay(pk); }

/* ---------- Sheets and toast ---------- */
let lastFocus = null, sheetClose = null;
function openSheet(title, html, mount) {
  lastFocus = document.activeElement;
  $('#sheetTitle').textContent = title; $('#sheetBody').innerHTML = html;
  $('#sheet').classList.add('open'); $('#scrim').classList.add('open'); $('#sheet').setAttribute('aria-hidden', 'false');
  for (const el of document.querySelectorAll('.top,.shell')) el.inert = true;
  if (mount) mount();
  setTimeout(() => { const f = $('#sheetBody').querySelector('button,input,select,textarea'); (f || $('#closeSheet')).focus(); }, 30);
}
function closeSheet() {
  $('#sheet').classList.remove('open'); $('#scrim').classList.remove('open'); $('#sheet').setAttribute('aria-hidden', 'true');
  $('#sheet').style.transform = '';
  for (const el of document.querySelectorAll('.top,.shell')) el.inert = false;
  if (lastFocus && lastFocus.focus) lastFocus.focus();
}
let toastT = 0, toastUndo = null;
function toast(text, undo) {
  $('#toastText').textContent = text; toastUndo = undo || null;
  $('#toastBtn').style.display = undo ? '' : 'none';
  $('#toast').classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => $('#toast').classList.remove('show'), 6000);
}

function navSheet() {
  openSheet('Contents', navHTML() + '<div class="row" style="padding-top:16px"><button class="btn" id="openFile2" style="flex:1">Team File</button></div>');
}

/* ---------- Downloads ---------- */
let dlP = null;
function downloads() {
  if (!dlP) dlP = (window.claude && typeof window.claude.use === 'function') ? window.claude.use('downloads').catch(() => null) : Promise.resolve(null);
  return dlP;
}
async function saveFile(filename, data, msgEl) {
  const dl = await downloads();
  if (!dl && CFG.offline) {
    const blob = data instanceof Blob ? data : new Blob([data], { type: 'application/octet-stream' });
    const standalone = window.matchMedia && matchMedia('(display-mode: standalone)').matches || navigator.standalone;
    if (standalone && navigator.canShare && typeof File === 'function') {
      try {
        const f = new File([blob], filename, { type: blob.type || 'application/octet-stream' });
        if (navigator.canShare({ files: [f] })) { await navigator.share({ files: [f] }); msgEl.innerHTML = `<p class="okmsg">Shared ${esc(filename)}. Pick Save to Files to keep a copy.</p>`; return true; }
      } catch (e) { if (e && e.name === 'AbortError') { msgEl.innerHTML = '<p class="small">Cancelled. Nothing was saved.</p>'; return false; } }
    }
    try {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      msgEl.innerHTML = `<p class="okmsg">Saved ${esc(filename)} to your Downloads folder.</p>`; return true;
    } catch (e) { msgEl.innerHTML = '<p class="err">Your browser blocked the download. Try another browser.</p>'; return false; }
  }
  if (!dl) { msgEl.innerHTML = `<p class="err">Saving files is not available in this view. Open the playbook on claude.ai in its own tab, or use the copy option below.</p>`; return false; }
  try { await dl.save({ filename, data }); msgEl.innerHTML = `<p class="okmsg">Saved ${esc(filename)}</p>`; return true; }
  catch (e) {
    const code = e && e.code;
    const m = code === 'declined' ? 'The download was cancelled. Nothing was saved.' : code === 'rate_limited' ? 'Another save is still open. Finish it, then try again.'
      : code === 'host_unavailable' ? 'This app cannot save files. Open the playbook in a browser on a computer to save it.' : 'The file could not be saved here. Try again in a moment.';
    msgEl.innerHTML = `<p class="err">${m}</p>`; return false;
  }
}
const slug = s => (s || 'team').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'team';

function fileSheet() {
  openSheet('Team File', `
    <p>Your book saves in this browser on its own. A team file is a copy you keep: use it to move the book to another computer, back it up, or give another coach a head start.</p>
    <div class="f"><label for="loadFile">Load a Team File</label><input type="file" id="loadFile" accept=".json,application/json"></div>
    <div id="fileMsg"></div>
    <details><summary class="small" style="min-height:44px;display:flex;align-items:center;cursor:pointer">No Downloads Here? Copy or Paste the Team File as Text</summary>
      <div class="stack16" style="padding-top:8px"><div class="row"><button class="btn" id="copyFile">Copy Team File</button></div>
      <div class="f"><label for="pasteBox">Paste a Team File</label><textarea id="pasteBox" rows="4" spellcheck="false"></textarea></div>
      <div class="row"><button class="btn" id="loadPaste">Load Pasted File</button></div></div></details>
    <div class="stack16" id="startOverArea"><div class="row"><button class="btn danger" id="startOver">Start a New Book</button></div></div>
    <div class="actionbar" style="position:static;border:0;padding:0"><button class="btn main" id="saveTeam" style="flex:1">Save Team File</button></div>`, () => {
    const msg = $('#fileMsg');
    $('#saveTeam').onclick = () => saveFile(`${slug(S.team.name)}-playbook.json`, JSON.stringify(teamFileData(), null, 1), msg);
    $('#loadFile').onchange = e => { const f = e.target.files[0]; if (!f) return; const rd = new FileReader(); rd.onload = () => importText(rd.result, msg); rd.onerror = () => { msg.innerHTML = '<p class="err">That file could not be read.</p>'; }; rd.readAsText(f); };
    $('#copyFile').onclick = async () => { try { await navigator.clipboard.writeText(JSON.stringify(teamFileData())); msg.innerHTML = '<p class="okmsg">Copied. Paste it into a note or a message.</p>'; } catch (e) { msg.innerHTML = '<p class="err">Copy was blocked. Select the text in the box and copy it yourself.</p>'; $('#pasteBox').value = JSON.stringify(teamFileData()); } };
    $('#loadPaste').onclick = () => importText($('#pasteBox').value, msg, $('#pasteBox'));
    $('#startOver').onclick = () => {
      $('#startOverArea').innerHTML = `<p class="err">This clears every change in this browser. Team files you saved are not touched.</p><div class="row"><button class="btn danger" id="yesClear">Yes, Clear It</button><button class="btn" id="noClear">Keep My Book</button></div>`;
      $('#noClear').onclick = () => { closeSheet(); };
      $('#yesClear').onclick = () => { const prev = clone(S); S = defaults(); save(); closeSheet(); go('team'); toast('Started a new book', () => { S = prev; save(); render(); }); };
    };
  });
}
function importText(text, msg, box) {
  let o = null;
  try { o = JSON.parse(text); } catch (e) { }
  const clean = sanitize(o);
  if (!clean) { msg.innerHTML = '<p class="err">That is not a Living Playbook team file. Check that you picked the right file.</p>'; if (box) box.classList.add('bad'); return; }
  if (box) box.classList.remove('bad');
  const prev = clone(S); S = clean; save(); closeSheet(); go('team'); toast(`Loaded ${teamName()}`, () => { S = prev; save(); render(); });
}

/* ---------- Export ---------- */
function exportSheet() {
  openSheet('Export the Playbook', `
    <p>Builds the whole book: cover, front pages, terminology, formations, motions, and one page per play. Every play is drawn in its saved formation against the front and coverage below.</p>
    <div class="grid2"><div class="f"><label for="eFront">Draw Plays Against</label><select id="eFront">${opt(PB.FRONTS, S.exp.front)}</select></div>
    <div class="f"><label for="eCov">Coverage</label><select id="eCov">${opt(PB.COVERAGES, S.exp.cov)}</select></div></div>
    <label class="libitem"><input type="checkbox" id="eDef" ${S.exp.defense ? 'checked' : ''}><span>Draw the Defense on Play Pages</span></label>
    <div id="expMsg" aria-live="polite"></div>
    <div class="actionbar" style="position:static;border:0;padding:0"><button class="btn" id="ePpt">Download PowerPoint</button><button class="btn main" id="ePdf" style="flex:1">Download PDF</button></div>`, () => {
    const upd = () => { S.exp = { front: $('#eFront').value, cov: $('#eCov').value, defense: $('#eDef').checked }; save(); };
    ['#eFront', '#eCov', '#eDef'].forEach(s => $(s).onchange = upd);
    $('#ePdf').onclick = () => runExport('pdf');
    $('#ePpt').onclick = () => runExport('pptx');
  });
}
const libs = {};
function loadScript(src) {
  if (!libs[src]) libs[src] = new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => { delete libs[src]; rej(new Error('load')); }; document.head.appendChild(s); });
  return libs[src];
}
function svgToPng(svg, w, h) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.drawImage(img, 0, 0, w, h); res(c.toDataURL('image/png')); };
    img.onerror = rej;
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg.replace('<svg ', `<svg width="${w}" height="${h}" `));
  });
}
async function bookContent(progress) {
  const plays = S.plays.map(pk => {
    const c = { ...cfgOf(pk), front: S.exp.front, cov: S.exp.cov };
    return { pk, c, r: E.plan({ play: pk, ...c }) };
  });
  const img = {};
  let n = 0; const total = plays.length + Object.keys(PB.FORMATIONS).length + Object.keys(PB.MOTIONS).length;
  for (const f of Object.keys(PB.FORMATIONS)) { img['f-' + f] = await svgToPng(offOnlySVG(f), 1080, 240); progress(++n, total); }
  for (const m of Object.keys(PB.MOTIONS)) { img['m-' + m] = await svgToPng(motionSVG(m), 1080, 260); progress(++n, total); }
  for (const t of PB.TAG_ORDER) { if (tagBase(t)) img['t-' + t] = await svgToPng(tagSVG(t), 1080, Math.round(1080 * 13 / tagFrame(t).w)); }
  for (const p of plays) { if (!p.r.error) img['p-' + p.pk] = await svgToPng(playSVG(p.r, S.exp.defense), 1620, 930); progress(++n, total); }
  for (const p of plays) { const c = clipsOf(playFilmKey(p.pk)).find(qrAble); if (c) { try { img['q-' + p.pk] = qrPng(watchUrl(c), 330); } catch (e) { } } }
  return { plays, img };
}
function playRows(r) {
  if (r.P.cat === 'pass') return ROLE_ORDER.filter(k => r.roles[k]).map(k => [ROLE[k], posL(r.roles[k].key), (PB.ROUTE_NAMES[r.roles[k].route] || r.roles[k].route) + (r.primary === r.roles[k] ? ' (First Read)' : '')]).concat([['Line', 'Five Linemen', 'Big on Big']]);
  return r.P.rules.map(([w, t]) => [plain(w === 'Back' ? '{H}' : w), plain(t)]);
}
async function runExport(kind) {
  const msg = $('#expMsg'), b1 = $('#ePdf'), b2 = $('#ePpt');
  if (!S.plays.length) { msg.innerHTML = '<p class="err">Your book has no plays yet. Add some in the play library first.</p>'; return; }
  b1.disabled = b2.disabled = true;
  msg.innerHTML = '<p class="small">Loading the export tools</p>';
  try {
    if (kind === 'pdf') { if (!window.jspdf) await loadScript('vendor/jspdf.umd.min.js'); }
    else if (!window.PptxGenJS) await loadScript('vendor/pptxgen.bundle.js');
    if (!window.qrcode && S.plays.some(pk => clipsOf(playFilmKey(pk)).some(qrAble))) await loadScript('vendor/qrcode.js').catch(() => {});
  } catch (e) { msg.innerHTML = '<p class="err">The export tools did not load. Check your connection and try again.</p>'; b1.disabled = b2.disabled = false; return; }
  try {
    const content = await bookContent((n, t) => { msg.innerHTML = `<p class="small">Drawing diagrams, ${n} of ${t}</p>`; });
    msg.innerHTML = '<p class="small">Putting the pages together</p>';
    const blob = kind === 'pdf' ? buildPDF(content) : await buildPPTX(content);
    await saveFile(`${slug(S.team.name)}-playbook.${kind}`, blob, msg);
  } catch (e) { msg.innerHTML = `<p class="err">Something went wrong while building the file. Try again, and if it keeps happening, try the other format.</p>`; console.error(e); }
  b1.disabled = b2.disabled = false;
}
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.substr(i, 2), 16));
function frontPages() { return PB.FRONT_ORDER.filter(k => PB.PAGES[k]).map(k => ({ k, name: PB.PAGES[k].name, blocks: S.pages[k].map(([h, t]) => [plain(h), plain(t)]) })); }
function termGroups() {
  return [['Positions', PB.POSITIONS.map(([k, d]) => [`${k} (${d})`, posL(k)])], ['Formations', Object.keys(PB.FORMATIONS).map(k => [PB.FORMATIONS[k].name, formL(k)])],
    ['Motions', Object.keys(PB.MOTIONS).map(k => [PB.MOTIONS[k].name, motL(k)])], ['Plays', S.plays.map(k => [PB.PLAYS[k].name, playL(k)])]];
}

function buildPDF({ plays, img }) {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: 'pt', format: 'letter' });
  const W = 612, H = 792, M = 54, CW = W - 2 * M, acc = rgb(S.team.color);
  const ink = [24, 32, 27], mute = [86, 97, 89];
  let y = M;
  const footer = () => { doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...mute); doc.text(`${teamName()} Offensive Playbook`, M, H - 30); doc.text(String(doc.getNumberOfPages()), W - M, H - 30, { align: 'right' }); };
  const newPage = () => { doc.addPage(); y = M; doc.setFillColor(...acc); doc.rect(0, 0, W, 6, 'F'); footer(); };
  const need = h => { if (y + h > H - 54) newPage(); };
  const title = (t, kicker, w = CW) => { if (kicker) { doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(...mute); doc.text(kicker.toUpperCase(), M, y); y += 18; } doc.setFont('helvetica', 'bold'); doc.setFontSize(26); doc.setTextColor(...ink); doc.text(doc.splitTextToSize(t, w), M, y + 8); y += 40; };
  const para = (t, size = 11, bold = false) => { doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size); doc.setTextColor(...ink); const lines = doc.splitTextToSize(t, CW); for (const ln of lines) { need(size * 1.45); doc.text(ln, M, y); y += size * 1.45; } };
  const table = (rows, widths) => {
    doc.setFontSize(11);
    for (const row of rows) {
      const cells = row.map((c, i) => doc.splitTextToSize(String(c), widths[i] - 8));
      const h = Math.max(...cells.map(c => c.length)) * 15 + 8;
      need(h);
      let x = M; row.forEach((c, i) => { doc.setFont('helvetica', i === 0 ? 'bold' : 'normal'); doc.setTextColor(...ink); doc.text(cells[i], x, y + 11); x += widths[i]; });
      y += h; doc.setDrawColor(221, 225, 218); doc.line(M, y - 4, W - M, y - 4);
    }
  };
  /* Cover */
  doc.setFillColor(...acc); doc.rect(0, 0, W, 180, 'F');
  if (S.team.logo) { try { doc.addImage(S.team.logo, S.team.logo.includes('image/png') ? 'PNG' : 'JPEG', M, 230, 130, 130); } catch (e) { } }
  else { doc.setFillColor(...acc); doc.roundedRect(M, 250, 110, 110, 12, 12, 'F'); doc.setFont('helvetica', 'bold'); doc.setFontSize(64); doc.setTextColor(...rgb(getComputedStyle(document.documentElement).getPropertyValue('--on-accent').trim() || '#ffffff')); doc.text(teamName().charAt(0).toUpperCase(), M + 55, 328, { align: 'center' }); }
  doc.setFont('helvetica', 'bold'); doc.setFontSize(44); doc.setTextColor(...ink); doc.text(doc.splitTextToSize(teamName(), CW), M, 430);
  doc.setFontSize(20); doc.setFont('helvetica', 'normal'); doc.text(`Offensive Playbook${S.team.season.trim() ? ', ' + S.team.season.trim() : ''}`, M, 470);
  doc.setFontSize(12); doc.setTextColor(...mute); doc.text(`${sysName()} System · ${plural(plays.length, 'Play', 'Plays')}`, M, 496);
  /* Front pages */
  for (const p of frontPages()) {
    newPage(); title(p.name, 'Front of the Book');
    for (const [h, t] of p.blocks) { need(40); para(h, 13, true); y += 2; para(t); y += 12; }
    if (p.k === 'formations') { y += 8; let col = 0; for (const f of Object.keys(PB.FORMATIONS)) { const w = (CW - 16) / 2, h = w * 12 / 54 + 30; if (col === 0) need(h); doc.addImage(img['f-' + f], 'PNG', M + col * (w + 16), y, w, w * 12 / 54); doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor(...ink); doc.text(formL(f), M + col * (w + 16), y + w * 12 / 54 + 15); col++; if (col === 2) { col = 0; y += h; } } if (col) y += (CW - 16) / 2 * 12 / 54 + 30; }
    if (p.k === 'tags') { y += 8; for (const t of PB.TAG_ORDER) { if (!img['t-' + t]) continue; const h = Math.min(CW * 0.6 * 13 / tagFrame(t).w, 76), w = CW * 0.6, iw = h * tagFrame(t).w / 13; need(h + 36); doc.addImage(img['t-' + t], 'PNG', M, y, iw, h); doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(...ink); doc.text(tagL(t), M + w + 16, y + 14); doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.text(doc.splitTextToSize(PB.TAGS[t].note, CW - w - 16), M + w + 16, y + 30); y += h + 20; } }
    if (p.k === 'motions') { y += 8; for (const m of Object.keys(PB.MOTIONS)) { const w = CW * 0.6, h = w * 13 / 54; need(h + 36); doc.addImage(img['m-' + m], 'PNG', M, y, w, h); doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(...ink); doc.text(motL(m), M + w + 16, y + 14); doc.setFont('helvetica', 'normal'); doc.setFontSize(11); doc.text(doc.splitTextToSize(plain(PB.MOTIONS[m].note.replace(/^Slot/, '{S}')), CW - w - 16), M + w + 16, y + 30); y += h + 20; } }
    if (p.k === 'philosophy') {
      newPage(); title('Terminology', 'Front of the Book');
      for (const [g, rows] of termGroups()) { need(50); para(g, 13, true); y += 4; table([['Generic', 'Our Name'], ...rows], [CW / 2, CW / 2]); y += 12; }
    }
  }
  /* Plays */
  for (const { pk, c, r } of plays) {
    newPage();
    const qr = img['q-' + pk];
    if (qr) { const q = 66; doc.addImage(qr, 'PNG', W - M - q, M - 14, q, q); doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(...mute); doc.text('Scan for Film', W - M - q / 2, M - 14 + q + 9, { align: 'center' }); }
    title(playL(pk), `${r.P.cat === 'run' ? 'Run Game' : 'Pass Game'} · ${r.P.fam}`, qr ? CW - 84 : CW);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(11); doc.setTextColor(...mute);
    doc.text(`${lookL(c)}${S.exp.defense ? ` vs ${PB.FRONTS[c.front].name}, ${PB.COVERAGES[c.cov].name}` : ''}`, M, y - 8); y += 6;
    if (r.error) { para(r.error); continue; }
    const h = CW * 31 / 54; doc.addImage(img['p-' + pk], 'PNG', M, y, CW, h); y += h + 18;
    para(plain(r.P.note)); y += 8;
    table(playRows(r), r.P.cat === 'pass' ? [CW * 0.28, CW * 0.22, CW * 0.5] : [CW * 0.3, CW * 0.7]); y += 8;
    need(60); para(r.P.cat === 'pass' ? `Read vs. ${PB.COVERAGES[c.cov].name}` : 'The Read', 13, true); para(plain(r.P.cat === 'pass' ? r.readText : r.P.read + (r.P.option ? ' ' + r.P.outcomes[r.outcome] : '')));
  }
  return doc.output('blob');
}

async function buildPPTX({ plays, img }) {
  const pptx = new window.PptxGenJS(); pptx.layout = 'LAYOUT_16x9';
  const acc = S.team.color.slice(1), font = 'Arial', ink = '18201B', mute = '566159';
  const band = sl => sl.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 10, h: 0.08, fill: { color: acc }, line: { color: acc } });
  const kick = (sl, t) => sl.addText(t.toUpperCase(), { x: 0.5, y: 0.25, w: 9, h: 0.3, fontFace: font, fontSize: 11, bold: true, color: mute });
  const ttl = (sl, t) => sl.addText(t, { x: 0.5, y: 0.5, w: 9, h: 0.6, fontFace: font, fontSize: 28, bold: true, color: ink });
  /* Cover */
  let sl = pptx.addSlide();
  sl.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 10, h: 1.4, fill: { color: acc }, line: { color: acc } });
  if (S.team.logo) sl.addImage({ data: S.team.logo, x: 0.6, y: 1.8, w: 1.5, h: 1.5, sizing: { type: 'contain', w: 1.5, h: 1.5 } });
  sl.addText(teamName(), { x: 2.4, y: 1.9, w: 7, h: 0.8, fontFace: font, fontSize: 40, bold: true, color: ink });
  sl.addText(`Offensive Playbook${S.team.season.trim() ? ', ' + S.team.season.trim() : ''}`, { x: 2.4, y: 2.7, w: 7, h: 0.5, fontFace: font, fontSize: 20, color: ink });
  sl.addText(`${sysName()} System · ${plural(plays.length, 'Play', 'Plays')}`, { x: 2.4, y: 3.2, w: 7, h: 0.4, fontFace: font, fontSize: 14, color: mute });
  /* Front pages */
  for (const p of frontPages()) {
    sl = pptx.addSlide(); band(sl); kick(sl, 'Front of the Book'); ttl(sl, p.name);
    const runs = []; p.blocks.forEach(([h, t], i) => { runs.push({ text: h, options: { bold: true, fontSize: 15, breakLine: true, paraSpaceBefore: i ? 10 : 0 } }); runs.push({ text: t, options: { fontSize: 13, breakLine: true } }); });
    sl.addText(runs, { x: 0.5, y: 1.2, w: 9, h: 4, fontFace: font, color: ink, valign: 'top', fit: 'shrink' });
    if (p.k === 'formations') {
      const ks = Object.keys(PB.FORMATIONS);
      for (let pg = 0; pg < ks.length; pg += 6) {
        sl = pptx.addSlide(); band(sl); kick(sl, 'Front of the Book'); ttl(sl, 'Our Formations');
        ks.slice(pg, pg + 6).forEach((f, i) => { const x = 0.5 + (i % 2) * 4.6, y = 1.25 + Math.floor(i / 2) * 1.4; sl.addImage({ data: img['f-' + f], x, y, w: 4.4, h: 4.4 * 12 / 54 }); sl.addText(formL(f), { x, y: y + 1.0, w: 4.4, h: 0.3, fontFace: font, fontSize: 12, bold: true, color: ink }); });
      }
    }
    if (p.k === 'tags') {
      const ks = PB.TAG_ORDER.filter(t => img['t-' + t]);
      for (let pg = 0; pg < ks.length; pg += 4) {
        sl = pptx.addSlide(); band(sl); kick(sl, 'Front of the Book'); ttl(sl, 'Our Formation Tags');
        ks.slice(pg, pg + 4).forEach((t, i) => { const x = 0.5 + (i % 2) * 4.6, y = 1.25 + Math.floor(i / 2) * 2.1; const ih = Math.min(1.05, 4.4 * 13 / tagFrame(t).w), iw = ih * tagFrame(t).w / 13; sl.addImage({ data: img['t-' + t], x, y, w: iw, h: ih }); sl.addText([{ text: tagL(t) + '  ', options: { bold: true } }, { text: PB.TAGS[t].note }], { x, y: y + 1.1, w: 4.4, h: 0.85, fontFace: font, fontSize: 11, color: ink, valign: 'top', fit: 'shrink' }); });
      }
    }
    if (p.k === 'motions') {
      const ks = Object.keys(PB.MOTIONS);
      for (let pg = 0; pg < ks.length; pg += 4) {
        sl = pptx.addSlide(); band(sl); kick(sl, 'Front of the Book'); ttl(sl, 'Our Motions');
        ks.slice(pg, pg + 4).forEach((m, i) => { const x = 0.5 + (i % 2) * 4.6, y = 1.25 + Math.floor(i / 2) * 2.1; sl.addImage({ data: img['m-' + m], x, y, w: 4.4, h: 4.4 * 13 / 54 }); sl.addText([{ text: motL(m) + '  ', options: { bold: true } }, { text: plain(PB.MOTIONS[m].note.replace(/^Slot/, '{S}')) }], { x, y: y + 1.1, w: 4.4, h: 0.85, fontFace: font, fontSize: 11, color: ink, valign: 'top', fit: 'shrink' }); });
      }
    }
    if (p.k === 'philosophy') {
      sl = pptx.addSlide(); band(sl); kick(sl, 'Front of the Book'); ttl(sl, 'Terminology');
      const groups = termGroups(); const half = [groups.slice(0, 2), groups.slice(2)];
      half.forEach((gs, col) => {
        const rows = []; gs.forEach(([g, rs]) => { rows.push([{ text: g, options: { bold: true, fill: { color: 'E9ECE5' } } }, { text: 'Our Name', options: { bold: true, fill: { color: 'E9ECE5' } } }]); rs.forEach(rw => rows.push(rw.map(t => ({ text: t })))); });
        sl.addTable(rows, { x: 0.5 + col * 4.6, y: 1.2, w: 4.4, fontFace: font, fontSize: 8, color: ink, border: { type: 'solid', pt: 0.5, color: 'DDE1DA' }, rowH: 0.18, autoPage: false });
      });
    }
  }
  /* Plays */
  for (const { pk, c, r } of plays) {
    sl = pptx.addSlide(); band(sl); kick(sl, `${r.P.cat === 'run' ? 'Run Game' : 'Pass Game'} · ${r.P.fam}`);
    const qr = img['q-' + pk];
    if (qr) { sl.addText(playL(pk), { x: 0.5, y: 0.5, w: 7.9, h: 0.6, fontFace: font, fontSize: 28, bold: true, color: ink }); const fu = watchUrl(clipsOf(playFilmKey(pk)).find(qrAble)); sl.addImage({ data: qr, x: 8.75, y: 0.15, w: 0.75, h: 0.75, hyperlink: { url: fu, tooltip: 'Watch the Film' } }); sl.addText('Scan or Click for Film', { x: 8.3, y: 0.9, w: 1.65, h: 0.22, fontFace: font, fontSize: 8, bold: true, color: mute, align: 'center', hyperlink: { url: fu } }); }
    else ttl(sl, playL(pk));
    if (r.error) { sl.addText(r.error, { x: 0.5, y: 1.3, w: 9, h: 1, fontFace: font, fontSize: 14, color: ink }); continue; }
    sl.addImage({ data: img['p-' + pk], x: 0.5, y: 1.25, w: 5.6, h: 5.6 * 31 / 54 });
    sl.addText(`${lookL(c)}${S.exp.defense ? ` vs ${PB.FRONTS[c.front].name}, ${PB.COVERAGES[c.cov].name}` : ''}`, { x: 0.5, y: 4.55, w: 5.6, h: 0.3, fontFace: font, fontSize: 11, color: mute });
    const rows = playRows(r).map(rw => rw.map(t => ({ text: t })));
    sl.addText(plain(r.P.note), { x: 6.3, y: 1.2, w: 3.2, h: 0.9, fontFace: font, fontSize: 11, color: ink, valign: 'top', fit: 'shrink' });
    sl.addTable(rows, { x: 6.3, y: 2.15, w: 3.2, fontFace: font, fontSize: 8, color: ink, border: { type: 'solid', pt: 0.5, color: 'DDE1DA' }, autoPage: false });
    sl.addText([{ text: (r.P.cat === 'pass' ? `Read vs. ${PB.COVERAGES[c.cov].name}` : 'The Read') + '\n', options: { bold: true } }, { text: plain(r.P.cat === 'pass' ? r.readText : r.P.read + (r.P.option ? ' ' + r.P.outcomes[r.outcome] : '')) }], { x: 0.5, y: 4.85, w: 9, h: 0.65, fontFace: font, fontSize: 11, color: ink, valign: 'top', fit: 'shrink' });
  }
  return await pptx.write({ outputType: 'blob' });
}

/* ---------- Logo ---------- */
function readLogo(file, msg) {
  if (!file) return;
  if (!/^image\/(png|jpeg)$/.test(file.type)) { msg.innerHTML = '<p class="err">Pick a PNG or JPG image.</p>'; return; }
  const rd = new FileReader();
  rd.onload = () => {
    const im = new Image();
    im.onload = () => {
      const k = Math.min(1, 512 / Math.max(im.width, im.height)), c = document.createElement('canvas');
      c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      S.team.logo = c.toDataURL('image/png'); S.team.logoRemoved = false; save(); render();
    };
    im.onerror = () => { msg.innerHTML = '<p class="err">That image could not be opened. Try another file.</p>'; };
    im.src = rd.result;
  };
  rd.readAsDataURL(file);
}

/* ---------- Events ---------- */
document.addEventListener('click', e => {
  const t = e.target.closest('button,[data-go]'); if (!t) return;
  if (t.dataset.go) { if ($('#sheet').classList.contains('open')) closeSheet(); go(t.dataset.go); return; }
  if (t.dataset.sys) {
    const k = t.dataset.sys, prev = clone(S), P = PB.SYSTEMS[k];
    S.system = k; S.plays = [...P.plays]; S.terms = { pos: { ...(P.terms.pos || {}) }, form: { ...(P.terms.form || {}) }, tag: { ...(P.terms.tag || {}) }, motion: { ...(P.terms.motion || {}) }, play: { ...(P.terms.play || {}) } };
    save(); render(); toast(`Loaded ${P.name} names and plays`, () => { S = prev; save(); render(); }); return;
  }
  if (t.dataset.animate) { const k = t.dataset.animate; if (t.dataset.form) S.cfg[k] = { ...cfgOf(k), form: t.dataset.form }; save(); go('play-' + k); return; }
  if (t.dataset.oc) { setCfg(view.slice(5), { outcome: t.dataset.oc }); return; }
  if (t.dataset.str) { setCfg(view.slice(5), { strength: t.dataset.str }); document.querySelectorAll('[data-str]').forEach(b => b.setAttribute('aria-pressed', b === t)); return; }
  if (t.dataset.rmblock !== undefined) { S.pages[editing].splice(+t.dataset.rmblock, 1); save(); render(); return; }
  switch (t.id) {
    case 'openNav': navSheet(); break;
    case 'openFile': fileSheet(); break;
    case 'openFile2': closeSheet(); fileSheet(); break;
    case 'openExport': exportSheet(); break;
    case 'closeSheet': closeSheet(); break;
    case 'toastBtn': if (toastUndo) toastUndo(); $('#toast').classList.remove('show'); break;
    case 'rmLogo': S.team.logo = null; S.team.logoRemoved = true; save(); render(); break;
    case 'resetTerms': { const prev = clone(S.terms), P = PB.SYSTEMS[S.system]; S.terms = { pos: { ...(P.terms.pos || {}) }, form: { ...(P.terms.form || {}) }, tag: { ...(P.terms.tag || {}) }, motion: {}, play: { ...(P.terms.play || {}) } }; save(); render(); toast('Names reset', () => { S.terms = prev; save(); render(); }); break; }
    case 'editPage': editing = view; render(); break;
    case 'doneEdit': editing = null; render(); break;
    case 'addBlock': S.pages[editing].push(['New section', '']); save(); render(); { const i = S.pages[editing].length - 1; const el = $('#bh' + i); if (el) { el.focus(); el.select(); } } break;
    case 'resetPage': { const prev = clone(S.pages[editing]), k = editing; S.pages[k] = clone(PB.PAGES[k].blocks); save(); render(); toast('Page reset', () => { S.pages[k] = prev; save(); render(); }); break; }
    case 'runPlay': runPlay(); break;
    case 'resetPlay': resetPlay(); break;
    case 'slowBtn': slow = !slow; t.setAttribute('aria-pressed', slow); t.textContent = slow ? 'Slow: On' : 'Slow'; break;
  }
});
$('#scrim').addEventListener('click', closeSheet);
document.addEventListener('keydown', e => {
  const open = $('#sheet').classList.contains('open');
  if (e.key === 'Escape' && open) closeSheet();
  if (e.key === 'Tab' && open) { /* keep focus inside the sheet */
    const f = [...$('#sheet').querySelectorAll('button,input,select,textarea,summary,[href]')].filter(x => !x.disabled && x.offsetParent);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
});
/* Drag the sheet down by its handle or title bar to close it */
{
  let y0 = 0, t0 = 0, dy = 0, drag = false;
  const sh = $('#sheet');
  sh.addEventListener('pointerdown', e => {
    if (!e.target.closest('.grab,.shead') || e.target.closest('button')) return;
    drag = true; y0 = e.clientY; t0 = performance.now(); dy = 0; sh.classList.add('dragging'); sh.setPointerCapture(e.pointerId);
  });
  sh.addEventListener('pointermove', e => { if (!drag) return; dy = Math.max(0, e.clientY - y0); sh.style.transform = `translateY(${dy}px)`; });
  const end = () => {
    if (!drag) return; drag = false; sh.classList.remove('dragging');
    const v = dy / Math.max(1, performance.now() - t0);
    if (dy > 120 || v > 0.6) closeSheet(); else sh.style.transform = '';
  };
  sh.addEventListener('pointerup', end); sh.addEventListener('pointercancel', end);
}
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'tName') { S.team.name = t.value; save(); applyTeam(); $('#coverPrev').innerHTML = coverInner(); }
  else if (t.id === 'tSeason') { S.team.season = t.value; save(); applyTeam(); $('#coverPrev').innerHTML = coverInner(); }
  else if (t.id === 'tColor') { if (isHex(t.value)) { S.team.color = t.value; save(); applyTeam(); } }
  else if (t.dataset.term) { const [g, k] = t.dataset.term.split(':'); if (t.value.trim()) S.terms[g][k] = t.value; else delete S.terms[g][k]; save(); $('#callbox').textContent = callText(); renderNav(); }
  else if (t.dataset.bh !== undefined) { S.pages[editing][+t.dataset.bh][0] = t.value; save(); }
  else if (t.dataset.bt !== undefined) { S.pages[editing][+t.dataset.bt][1] = t.value; save(); }
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'tLogo') readLogo(t.files[0], $('#logoMsg'));
  else if (t.id === 'cForm') { const pk = view.slice(5), had = cfgOf(pk).tag, keep = had && PB.tagFits(t.value, had); S.cfg[pk] = { ...cfgOf(pk), form: t.value, tag: keep ? had : undefined }; save(); render(); if (had && !keep) toast(`${tagL(had)} doesn\u2019t fit ${formL(t.value)}, so the tag was taken off.`); $('#cForm') && $('#cForm').focus(); }
  else if (t.id === 'cTag') setCfg(view.slice(5), { tag: t.value || undefined });
  else if (t.id === 'cFront') setCfg(view.slice(5), { front: t.value });
  else if (t.id === 'cCov') setCfg(view.slice(5), { cov: t.value });
  else if (t.dataset.lib) {
    const k = t.dataset.lib;
    if (t.checked) { if (!S.plays.includes(k)) S.plays = PB.ALL_PLAYS.filter(p => p === k || S.plays.includes(p)); }
    else S.plays = S.plays.filter(p => p !== k);
    save(); renderNav();
    if (view === 'library') { const p = $('#view .head p'); if (p) p.textContent = `Tick the plays that belong in your book. ${S.plays.length} of ${PB.ALL_PLAYS.length} ${S.plays.length === 1 ? 'is' : 'are'} in it now.`; }
  }
});

const start = location.hash.slice(1);
loadBook();
loadRoutes();
loadTeamFilm();
initTeam();
go(validView(start) ? start : 'team', false);
downloads();
}
