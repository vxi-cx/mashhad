// مَشهَد | MASHHAD — منصة أفلام متعددة المستخدمين
// صفر تبعيات: Node.js فقط (http + node:sqlite + crypto). التشغيل: npm start
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { SAMPLE, MARVEL, CINEMAS } = require('./lib/catalog');

// ---------- إعدادات ----------
try { // قراءة .env بسيطة بدون مكتبات
  for (const line of fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
} catch {}
const PORT = process.env.PORT || 3000;
const TMDB_KEY = process.env.TMDB_API_KEY || '';
const DB_PATH = process.env.DATABASE_PATH || path.join(__dirname, 'data', 'mashhad.db');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
const db = new DatabaseSync(DB_PATH);

// ---------- قاعدة البيانات ----------
db.exec(`
CREATE TABLE IF NOT EXISTS users(
  id INTEGER PRIMARY KEY, username TEXT UNIQUE, email TEXT UNIQUE, pass TEXT,
  name TEXT, bio TEXT DEFAULT '', avatar TEXT DEFAULT '', fav4 TEXT DEFAULT '',
  goal_target INTEGER DEFAULT 100, goal_year INTEGER DEFAULT 2027, created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id INTEGER, created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS items(
  id INTEGER PRIMARY KEY, user_id INTEGER, title TEXT, year INTEGER, type TEXT DEFAULT 'movie',
  status TEXT DEFAULT 'watchlist', rating REAL DEFAULT 0, review TEXT DEFAULT '',
  favorite INTEGER DEFAULT 0, watched_at TEXT DEFAULT '', poster TEXT DEFAULT '',
  source TEXT DEFAULT 'manual', ref TEXT DEFAULT '', created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS lists(id INTEGER PRIMARY KEY, user_id INTEGER, name TEXT, created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS list_items(list_id INTEGER, item_id INTEGER, PRIMARY KEY(list_id,item_id));
CREATE TABLE IF NOT EXISTS follows(follower_id INTEGER, following_id INTEGER, PRIMARY KEY(follower_id,following_id));
CREATE TABLE IF NOT EXISTS activity(id INTEGER PRIMARY KEY, user_id INTEGER, text TEXT, created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS marvel_marks(user_id INTEGER, slug TEXT, watched INTEGER DEFAULT 1, rating REAL DEFAULT 0, PRIMARY KEY(user_id,slug));
CREATE TABLE IF NOT EXISTS episode_marks(user_id INTEGER, ref TEXT, season INTEGER, episode INTEGER, PRIMARY KEY(user_id,ref,season,episode));
`);
const q = (sql, ...a) => db.prepare(sql).all(...a);
const one = (sql, ...a) => db.prepare(sql).get(...a);
const run = (sql, ...a) => db.prepare(sql).run(...a);

// ---------- كلمات المرور والجلسات ----------
function hashPass(p) {
  const salt = crypto.randomBytes(16).toString('hex');
  return salt + ':' + crypto.scryptSync(p, salt, 64).toString('hex');
}
function checkPass(p, stored) {
  const [salt, hash] = String(stored).split(':');
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), crypto.scryptSync(p, salt, 64));
}
function sessionUser(req) {
  const m = (req.headers.cookie || '').match(/mashhad_session=([a-f0-9]+)/);
  if (!m) return null;
  return one('SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=?', m[1]) || null;
}
function logActivity(userId, text) { run('INSERT INTO activity(user_id,text) VALUES(?,?)', userId, text); }

// ---------- بذرة تجريبية ----------
function seed() {
  if (one('SELECT id FROM users LIMIT 1')) return;
  const demo = run('INSERT INTO users(username,email,pass,name,bio,fav4) VALUES(?,?,?,?,?,?)',
    'demo', 'demo@mashhad.app', hashPass('demo1234'), 'حساب تجريبي',
    'حساب تجريبي لاستعراض المنصة — احذفه أو غيّر كلمة مروره قبل النشر العام.', 'Interstellar, Dune: Part Two, Breaking Bad, Avengers: Endgame').lastInsertRowid;
  const sara = run('INSERT INTO users(username,email,pass,name,bio) VALUES(?,?,?,?,?)',
    'sara', 'sara@example.com', hashPass('demo1234'), 'سارة (تجريبي)', 'أحب أفلام نولان والسينما الكورية.').lastInsertRowid;
  const seedItems = [
    ['Interstellar', 2014, 'movie', 'watched', 5, 1], ['Dune: Part Two', 2024, 'movie', 'watched', 4.5, 1],
    ['Oppenheimer', 2023, 'movie', 'watched', 4, 0], ['Parasite', 2019, 'movie', 'watchlist', 0, 0],
    ['Breaking Bad', 2008, 'show', 'watching', 5, 1], ['The Last of Us', 2023, 'show', 'watchlist', 0, 0],
  ];
  for (const [t, y, ty, st, r, f] of seedItems)
    run('INSERT INTO items(user_id,title,year,type,status,rating,favorite,source) VALUES(?,?,?,?,?,?,?,?)', demo, t, y, ty, st, r, f, 'demo');
  run('INSERT INTO items(user_id,title,year,type,status,rating,source) VALUES(?,?,?,?,?,?,?)', sara, 'Inception', 2010, 'movie', 'watched', 5, 'demo');
  const listId = run('INSERT INTO lists(user_id,name) VALUES(?,?)', demo, 'أفضل ما شاهدت').lastInsertRowid;
  for (const it of q('SELECT id FROM items WHERE user_id=? AND favorite=1', demo))
    run('INSERT OR IGNORE INTO list_items VALUES(?,?)', listId, it.id);
  run('INSERT OR IGNORE INTO follows VALUES(?,?)', demo, sara);
  run('INSERT OR IGNORE INTO follows VALUES(?,?)', sara, demo);
  for (const slug of ['mcu-0', 'mcu-7', 'mcu-45']) run('INSERT OR IGNORE INTO marvel_marks(user_id,slug) VALUES(?,?)', demo, slug);
  logActivity(demo, 'قيّم Interstellar بخمس نجوم ⭐');
  logActivity(sara, 'أضافت Inception إلى مكتبتها');
  console.log('Seeded demo account: demo@mashhad.app / demo1234');
}
seed();

// ---------- أدوات عرض ----------
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const LOGO = `<svg width="40" height="40" viewBox="0 0 48 48" aria-label="MASHHAD"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#00D5D8"/><stop offset="1" stop-color="#087E89"/></linearGradient></defs><path d="M6 40V10l10 14L26 10v30h-7V24l-3 4-3-4v16z" fill="url(#g)"/><path d="M33 17l11 7-11 7z" fill="url(#g)"/><circle cx="9.5" cy="15" r="1.6" fill="#050B0D"/><circle cx="9.5" cy="21" r="1.6" fill="#050B0D"/><circle cx="9.5" cy="27" r="1.6" fill="#050B0D"/><circle cx="9.5" cy="33" r="1.6" fill="#050B0D"/></svg>`;
function layout(user, title, body) {
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)} | مَشهَد MASHHAD</title>
<link rel="stylesheet" href="/style.css"></head><body>
<header><div class="nav">
<a class="brand" href="/">${LOGO}<span>مَشهَد<small>MASHHAD</small></span></a>
<nav><a href="/discover">استكشاف</a><a href="/library">مكتبتي</a><a href="/lists">قوائمي</a>
<a href="/marvel">مارفل</a><a href="/cinema">السينما</a><a href="/friends">الأصدقاء</a></nav>
<div class="spacer"></div>
${user ? `<a href="/profile/${esc(user.username)}">${esc(user.name || user.username)}</a>
<a class="btn ghost" href="/settings">الإعدادات</a><a href="/logout">خروج</a>`
      : `<a href="/login">دخول</a><a class="btn" href="/register">حساب جديد</a>`}
</div></header><main>${body}</main>
<footer>مَشهَد | MASHHAD — شاهد • تابع • اكتشف<br><span class="muted">WATCH • TRACK • DISCOVER</span></footer>
</body></html>`;
}
const stars = r => r ? `<span class="stars">${'★'.repeat(Math.round(r))}${'☆'.repeat(5 - Math.round(r))}</span>` : '';
function posterCard(t, href) {
  const inner = t.poster ? `<img src="${esc(t.poster)}" alt="">` : esc(t.title);
  return `<div class="card"><a href="${href}"><div class="poster">${inner}</div></a>
  <div class="body"><a href="${href}"><b>${esc(t.title)}</b></a>
  <div class="muted">${esc(t.year || '')} ${t.type === 'show' ? '• مسلسل' : '• فيلم'} ${t.rating ? '• ★ ' + esc(t.rating) : ''}</div>
  ${t.userRating ? stars(t.userRating) : ''}</div></div>`;
}
function sampleById(id) { return SAMPLE.find(s => s.id === id); }

// ---------- الخصوصية (تُفرض في الخادم، لا في الواجهة فقط) ----------
// مستويات الرؤية: private (أنا فقط) | friends (أصدقاء متبادلون) | public (الكل)
// الافتراضي: عناصر المكتبة والقوائم خاصة، والبروفايل عام — وكلها قابلة للتغيير من الإعدادات.
for (const [table, col, def] of [
  ['users', 'profile_visibility', "'public'"],
  ['users', 'library_default_visibility', "'private'"],
  ['items', 'visibility', "'private'"],
  ['lists', 'visibility', "'private'"],
]) {
  const cols = q(`PRAGMA table_info(${table})`).map(c => c.name);
  if (!cols.includes(col)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} TEXT DEFAULT ${def}`);
}
const VIS = ['private', 'friends', 'public'];
const visLabel = v => ({ private: 'خاص 🔒', friends: 'الأصدقاء 👥', public: 'عام 🌍' }[v] || v);
function areFriends(a, b) {
  if (!a || !b) return false;
  return !!(one('SELECT 1 FROM follows WHERE follower_id=? AND following_id=?', a, b) &&
            one('SELECT 1 FROM follows WHERE follower_id=? AND following_id=?', b, a));
}
// هل يحق للمشاهد رؤية محتوى مالكه بهذا المستوى؟
function canView(viewer, ownerId, visibility) {
  if (viewer && viewer.id === ownerId) return true;
  if (visibility === 'public') return true;
  if (visibility === 'friends') return !!(viewer && areFriends(viewer.id, ownerId));
  return false; // private
}
function visibleItems(viewer, ownerId, extra = '', ...args) {
  return q(`SELECT * FROM items WHERE user_id=? ${extra} ORDER BY created DESC`, ownerId, ...args)
    .filter(it => canView(viewer, ownerId, it.visibility));
}
function visSelect(name, current) {
  return `<select name="${name}">${VIS.map(v =>
    `<option value="${v}" ${v === current ? 'selected' : ''}>${visLabel(v)}</option>`).join('')}</select>`;
}

// ---------- TMDB ----------
async function tmdb(pathname) {
  if (!TMDB_KEY) return null;
  try {
    const r = await fetch(`https://api.themoviedb.org/3${pathname}${pathname.includes('?') ? '&' : '?'}api_key=${TMDB_KEY}&language=ar-SA`);
    if (!r.ok) return null;
    return await r.json();
  } catch { return null; }
}
const tmdbCard = (t, type) => ({
  title: t.title || t.name, year: (t.release_date || t.first_air_date || '').slice(0, 4),
  type, rating: t.vote_average ? t.vote_average.toFixed(1) : '',
  poster: t.poster_path ? 'https://image.tmdb.org/t/p/w342' + t.poster_path : '',
  ref: `tmdb-${type}-${t.id}`,
});

// ---------- صفحات ----------
function homePage(user) {
  const day = Math.floor(Date.now() / 86400000);
  const pick = SAMPLE[day % SAMPLE.length];
  let goal = '';
  if (user) {
    const watched = one("SELECT COUNT(*) c FROM items WHERE user_id=? AND status='watched' AND type='movie'", user.id).c;
    const pct = Math.min(100, Math.round(watched / user.goal_target * 100));
    goal = `<section><h2>هدفك ${user.goal_year}: ${user.goal_target} فيلم</h2>
      <div class="progress"><div style="width:${pct}%"></div></div>
      <p class="muted">شاهدت ${watched} من ${user.goal_target} (${pct}٪)</p></section>`;
  }
  return `<div class="hero">${LOGO}<h1>مَشهَد <span class="muted">MASHHAD</span></h1>
  <p class="tagline">شاهد • تابع • اكتشف</p>
  <p>A WORLD OF ENTERTAINMENT IN ONE PLACE</p>
  ${user ? '<a class="btn" href="/library">مكتبتي</a>' : '<a class="btn" href="/register">أنشئ حسابك مجانًا</a>'}</div>
  ${goal}
  <section><h2>اقتراح اليوم</h2><div class="grid">${posterCard(pick, '/title/' + pick.id)}</div>
  <p>${esc(pick.overview)}</p></section>
  <section><h2>أعمال مختارة</h2><div class="grid">
  ${SAMPLE.map(s => posterCard(s, '/title/' + s.id)).join('')}</div></section>`;
}

async function discoverPage(url) {
  const query = url.searchParams.get('q') || '';
  let cards = '', notice = '';
  if (TMDB_KEY) {
    const data = query
      ? await tmdb(`/search/multi?query=${encodeURIComponent(query)}`)
      : await tmdb('/trending/all/week');
    const results = (data?.results || []).filter(r => r.media_type !== 'person');
    cards = results.map(r => {
      const type = (r.media_type || (r.title ? 'movie' : 'tv')) === 'movie' ? 'movie' : 'show';
      const c = tmdbCard(r, type);
      return posterCard(c, '/title/' + c.ref);
    }).join('');
    if (!cards) notice = '<div class="notice">تعذّر جلب نتائج TMDB الآن، جرّب لاحقًا.</div>';
  } else {
    notice = `<div class="notice">وضع العرض المحلي: أضف <code>TMDB_API_KEY</code> في ملف <code>.env</code>
      لتفعيل الاستكشاف والبحث الحي من TMDB. تظهر الآن أعمال تجريبية مدمجة.</div>`;
    const list = SAMPLE.filter(s => !query || s.title.toLowerCase().includes(query.toLowerCase()));
    cards = list.map(s => posterCard(s, '/title/' + s.id)).join('');
  }
  return `<h1>استكشاف</h1>${notice}
  <form method="get" action="/discover" class="row" style="margin:16px 0">
  <input name="q" value="${esc(query)}" placeholder="ابحث عن فيلم أو مسلسل…" style="flex:1;margin:0">
  <button class="btn">بحث</button></form>
  <div class="grid">${cards || '<p class="muted">لا نتائج.</p>'}</div>`;
}

async function titlePage(user, id) {
  let t = sampleById(id);
  if (!t && id.startsWith('tmdb-') && TMDB_KEY) {
    const [, type, tid] = id.split('-');
    const d = await tmdb(`/${type === 'movie' ? 'movie' : 'tv'}/${tid}?append_to_response=credits,videos,watch/providers`);
    if (d) t = {
      id, title: d.title || d.name, year: (d.release_date || d.first_air_date || '').slice(0, 4),
      type, rating: d.vote_average?.toFixed(1), overview: d.overview || '',
      genres: (d.genres || []).map(g => g.name).join('، '),
      poster: d.poster_path ? 'https://image.tmdb.org/t/p/w500' + d.poster_path : '',
      cast: (d.credits?.cast || []).slice(0, 6).map(c => c.name).join('، '),
      director: (d.credits?.crew || []).find(c => c.job === 'Director')?.name || '',
      runtime: d.runtime || (d.episode_run_time || [])[0] || '',
      seasons: (d.seasons || []).filter(s => s.season_number > 0).map(s => s.episode_count),
      trailer: (d.videos?.results || []).find(v => v.site === 'YouTube' && v.type === 'Trailer')?.key || '',
      providers: (d['watch/providers']?.results?.SA?.flatrate || []).map(p => p.provider_name).join('، '),
    };
  }
  if (!t) return null;
  const mine = user ? one('SELECT * FROM items WHERE user_id=? AND (ref=? OR title=?)', user.id, id, t.title) : null;
  let episodes = '';
  if (t.type === 'show' && t.seasons?.length) {
    const marks = user ? new Set(q('SELECT season,episode FROM episode_marks WHERE user_id=? AND ref=?', user.id, id)
      .map(m => m.season + '-' + m.episode)) : new Set();
    episodes = `<section><h2>الحلقات</h2>` + t.seasons.map((count, si) =>
      `<h3>الموسم ${si + 1}</h3><div>${Array.from({ length: count }, (_, ei) =>
        user ? `<form class="inline" method="post" action="/episode">
          <input type="hidden" name="ref" value="${esc(id)}"><input type="hidden" name="season" value="${si + 1}">
          <input type="hidden" name="episode" value="${ei + 1}">
          <button class="ep ${marks.has((si + 1) + '-' + (ei + 1)) ? 'on' : ''}" title="حلقة ${ei + 1}">${ei + 1}</button></form>`
          : `<span class="ep">${ei + 1}</span>`).join('')}</div>`).join('') +
      (user ? '<p class="muted">اضغط رقم الحلقة لتعليمها كمشاهدة أو إلغاء التعليم.</p>' : '') + '</section>';
  }
  return `<div class="row" style="align-items:flex-start">
    <div style="width:240px">${posterCard(t, '#')}</div>
    <div style="flex:1;min-width:260px"><h1>${esc(t.title)}</h1>
    <p class="muted">${esc(t.year)} • ${t.type === 'show' ? 'مسلسل' : 'فيلم'} ${t.runtime ? '• ' + t.runtime + ' دقيقة' : ''}
    ${t.rating ? '• ★ ' + esc(t.rating) : ''}</p>
    <p>${(t.genres || '').split('،').map(g => `<span class="badge">${esc(g.trim())}</span>`).join('')}</p>
    <p>${esc(t.overview || '')}</p>
    ${t.director ? `<p><b>الإخراج/الإنشاء:</b> ${esc(t.director)}</p>` : ''}
    ${t.cast ? `<p><b>الطاقم:</b> ${esc(t.cast)}</p>` : ''}
    ${t.providers ? `<p><b>شاهده في السعودية:</b> ${esc(t.providers)}</p>` : ''}
    ${t.trailer ? `<p><a class="btn ghost" target="_blank" href="https://www.youtube.com/watch?v=${esc(t.trailer)}">▶ الإعلان الرسمي</a></p>` : ''}
    ${user ? `<form method="post" action="/items" class="formbox" style="margin:16px 0">
      <input type="hidden" name="title" value="${esc(t.title)}"><input type="hidden" name="year" value="${esc(t.year)}">
      <input type="hidden" name="type" value="${t.type}"><input type="hidden" name="ref" value="${esc(id)}">
      <input type="hidden" name="poster" value="${esc(t.poster || '')}">
      <label>الحالة</label><select name="status">
        ${[['watchlist', 'قائمة المشاهدة'], ['watching', 'أشاهد الآن'], ['watched', 'شاهدته']]
          .map(([v, l]) => `<option value="${v}" ${mine?.status === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <label>تقييمي (0–5)</label><input name="rating" type="number" step="0.5" min="0" max="5" value="${mine?.rating || 0}">
      <label>مراجعتي</label><textarea name="review" rows="2">${esc(mine?.review || '')}</textarea>
      <label>تاريخ المشاهدة</label><input name="watched_at" type="date" value="${esc(mine?.watched_at || '')}">
      <label>الخصوصية</label>${visSelect('visibility', mine?.visibility || user.library_default_visibility)}
      <label class="row"><input type="checkbox" name="favorite" value="1" style="width:auto" ${mine?.favorite ? 'checked' : ''}> مفضل ❤</label>
      <button class="btn">${mine ? 'حدّث في مكتبتي' : 'أضف إلى مكتبتي'}</button></form>`
      : '<p><a class="btn" href="/login">سجّل دخولك لإضافته لمكتبتك</a></p>'}
    </div></div>${episodes}`;
}

function libraryPage(user, url) {
  const status = url.searchParams.get('status') || '';
  const items = visibleItems(user, user.id, status ? 'AND status=?' : '', ...(status ? [status] : []));
  const watched = one("SELECT COUNT(*) c FROM items WHERE user_id=? AND status='watched' AND type='movie'", user.id).c;
  const pct = Math.min(100, Math.round(watched / user.goal_target * 100));
  return `<h1>مكتبتي</h1>
  <section><h2>هدف ${user.goal_year}: ${watched}/${user.goal_target} فيلم (${pct}٪)</h2>
  <div class="progress"><div style="width:${pct}%"></div></div></section>
  <p>${[['', 'الكل'], ['watched', 'شاهدت'], ['watching', 'أشاهد الآن'], ['watchlist', 'قائمة المشاهدة']]
    .map(([v, l]) => `<a class="badge" href="/library${v ? '?status=' + v : ''}">${l}</a>`).join('')}
    <a class="badge" href="/import">استيراد من Letterboxd / Trakt / IMDb</a></p>
  <div class="grid">${items.map(it => posterCard(
    { ...it, userRating: it.rating }, it.ref ? '/title/' + it.ref : '/discover?q=' + encodeURIComponent(it.title))).join('')
    || '<p class="muted">مكتبتك فارغة، ابدأ من الاستكشاف.</p>'}</div>
  <section><h2>إضافة يدوية</h2><form method="post" action="/items" class="formbox" style="margin:0">
    <label>العنوان</label><input name="title" required>
    <label>السنة</label><input name="year" type="number">
    <label>النوع</label><select name="type"><option value="movie">فيلم</option><option value="show">مسلسل</option></select>
    <label>الحالة</label><select name="status"><option value="watchlist">قائمة المشاهدة</option>
    <option value="watching">أشاهد الآن</option><option value="watched">شاهدته</option></select>
    <label>الخصوصية</label>${visSelect('visibility', user.library_default_visibility)}
    <button class="btn">إضافة</button></form></section>`;
}

function listsPage(user) {
  const mine = q('SELECT * FROM lists WHERE user_id=? ORDER BY created DESC', user.id);
  return `<h1>قوائمي</h1>
  ${mine.map(l => `<div class="card" style="margin:10px 0"><div class="body">
    <a href="/list/${l.id}"><b>${esc(l.name)}</b></a> <span class="badge">${visLabel(l.visibility)}</span>
    <span class="muted">${one('SELECT COUNT(*) c FROM list_items WHERE list_id=?', l.id).c} عنوان</span>
    <form class="inline" method="post" action="/lists/${l.id}/visibility">${visSelect('visibility', l.visibility)}
    <button class="btn ghost">حفظ الخصوصية</button></form></div></div>`).join('') || '<p class="muted">لا قوائم بعد.</p>'}
  <section><h2>قائمة جديدة</h2><form method="post" action="/lists" class="formbox" style="margin:0">
  <label>الاسم</label><input name="name" required>
  <label>الخصوصية</label>${visSelect('visibility', 'private')}
  <button class="btn">إنشاء</button></form></section>`;
}

function listPage(user, id) {
  const list = one('SELECT * FROM lists WHERE id=?', id);
  if (!list || !canView(user, list.user_id, list.visibility)) return null;
  const items = q(`SELECT i.* FROM items i JOIN list_items li ON li.item_id=i.id WHERE li.list_id=?`, id)
    .filter(it => canView(user, it.user_id, it.visibility));
  const owner = one('SELECT username,name FROM users WHERE id=?', list.user_id);
  let addForm = '';
  if (user && user.id === list.user_id) {
    const mine = q('SELECT * FROM items WHERE user_id=? ORDER BY title', user.id);
    addForm = `<form method="post" action="/list/${id}/add" class="row">
      <select name="item_id" style="flex:1;margin:0">${mine.map(i =>
        `<option value="${i.id}">${esc(i.title)} (${esc(i.year || '')})</option>`).join('')}</select>
      <button class="btn">أضف من مكتبتي</button></form>`;
  }
  return `<h1>${esc(list.name)}</h1>
  <p class="muted">قائمة <a href="/profile/${esc(owner.username)}">${esc(owner.name || owner.username)}</a>
  • ${visLabel(list.visibility)}</p>${addForm}
  <div class="grid" style="margin-top:16px">${items.map(it => posterCard(
    { ...it, userRating: it.rating }, it.ref ? '/title/' + it.ref : '/discover')).join('')
    || '<p class="muted">قائمة فارغة أو عناصرها خاصة.</p>'}</div>`;
}

function marvelPage(user, url) {
  const filter = url.searchParams.get('type') || '';
  const marks = user ? new Map(q('SELECT slug,watched,rating FROM marvel_marks WHERE user_id=?', user.id)
    .map(m => [m.slug, m])) : new Map();
  const done = MARVEL.filter(m => marks.get(m.slug)?.watched).length;
  const typeLabel = { film: 'فيلم', series: 'مسلسل', special: 'سبيشل', oneshot: 'One-Shot' };
  const shown = MARVEL.filter(m => !filter || m.type === filter);
  let html = `<h1>متتبع مارفل MCU</h1>
  <p>${[['', 'الكل'], ['film', 'أفلام'], ['series', 'مسلسلات'], ['special', 'سبيشلات'], ['oneshot', 'One-Shots']]
    .map(([v, l]) => `<a class="badge" href="/marvel${v ? '?type=' + v : ''}">${l} (${v ? MARVEL.filter(m => m.type === v).length : MARVEL.length})</a>`).join('')}</p>`;
  if (user) html += `<div class="progress"><div style="width:${Math.round(done / MARVEL.length * 100)}%"></div></div>
    <p class="muted">شاهدت ${done} من ${MARVEL.length}</p>`;
  for (const phase of [1, 2, 3, 4, 5, 6]) {
    const rows = shown.filter(m => m.phase === phase);
    if (!rows.length) continue;
    html += `<section><h2>المرحلة ${phase}</h2><table>` + rows.map(m => {
      const mark = marks.get(m.slug);
      return `<tr><td>${mark?.watched ? '✅' : '⬜'}</td><td><b>${esc(m.title)}</b></td>
      <td class="muted">${m.year}</td><td><span class="badge">${typeLabel[m.type]}</span></td>
      <td>${mark?.rating ? stars(mark.rating) : ''}</td>
      <td>${user ? `<form class="inline" method="post" action="/marvel/toggle">
        <input type="hidden" name="slug" value="${m.slug}">
        <button class="btn ghost">${mark?.watched ? 'إلغاء' : 'شاهدته'}</button></form>` : ''}</td></tr>`;
    }).join('') + '</table></section>';
  }
  return html;
}

function cinemaPage() {
  return `<h1>سينما السعودية 🎬</h1>
  <div class="notice">بيانات العروض هنا تجريبية للتوضيح. جداول العروض الحية والمقاعد والأسعار
  تُؤكَّد وتُحجز من صفحة السلسلة الرسمية عبر الروابط أدناه.</div>
  <section><h2>يعرض الآن (تجريبي)</h2><div class="grid">
  ${SAMPLE.filter(s => s.type === 'movie').slice(0, 6).map(s => posterCard(s, '/title/' + s.id)).join('')}</div></section>
  <section><h2>سلاسل السينما والحجز الرسمي</h2>
  ${CINEMAS.map(c => `<div class="card" style="margin:10px 0"><div class="body">
    <b>${esc(c.ar)}</b> <span class="muted">${esc(c.name)}</span>
    <div class="muted">${esc(c.cities)}</div>
    <a class="btn" target="_blank" rel="noopener" href="${esc(c.url)}">جدول العروض والحجز</a>
  </div></div>`).join('')}</section>`;
}

function friendsPage(user) {
  const others = q('SELECT * FROM users WHERE id<>? ORDER BY created', user.id);
  const following = new Set(q('SELECT following_id FROM follows WHERE follower_id=?', user.id).map(f => f.following_id));
  const feed = q(`SELECT a.*, u.username, u.name FROM activity a JOIN users u ON u.id=a.user_id
    WHERE a.user_id IN (SELECT following_id FROM follows WHERE follower_id=?) OR a.user_id=?
    ORDER BY a.created DESC LIMIT 30`, user.id, user.id);
  return `<h1>الأصدقاء والنشاط</h1>
  <section><h2>نشاط من تتابعهم</h2>
  ${feed.map(a => `<p>👤 <a href="/profile/${esc(a.username)}">${esc(a.name || a.username)}</a>
    ${esc(a.text)} <span class="muted">${esc(a.created)}</span></p>`).join('') || '<p class="muted">لا نشاط بعد.</p>'}</section>
  <section><h2>اكتشف أعضاء</h2>
  ${others.filter(o => canView(user, o.id, o.profile_visibility)).map(o => `<div class="card" style="margin:10px 0">
    <div class="body row"><div class="avatar" style="width:48px;height:48px;font-size:20px">
    ${o.avatar ? `<img src="${esc(o.avatar)}">` : esc((o.name || o.username)[0])}</div>
    <div style="flex:1"><a href="/profile/${esc(o.username)}"><b>${esc(o.name || o.username)}</b></a>
    <div class="muted">@${esc(o.username)} ${areFriends(user.id, o.id) ? '• صديق متبادل 👥' : ''}</div></div>
    <form method="post" action="/follow"><input type="hidden" name="user_id" value="${o.id}">
    <button class="btn ${following.has(o.id) ? 'ghost' : ''}">${following.has(o.id) ? 'إلغاء المتابعة' : 'تابع'}</button>
    </form></div></div>`).join('')}</section>`;
}

function profilePage(viewer, username) {
  const owner = one('SELECT * FROM users WHERE username=?', username);
  if (!owner) return null;
  if (!canView(viewer, owner.id, owner.profile_visibility))
    return `<div class="notice">🔒 هذا البروفايل خاص، أو متاح للأصدقاء فقط.</div>`;
  const items = visibleItems(viewer, owner.id);
  const watched = items.filter(i => i.status === 'watched');
  const lists = q('SELECT * FROM lists WHERE user_id=?', owner.id)
    .filter(l => canView(viewer, owner.id, l.visibility));
  const followers = one('SELECT COUNT(*) c FROM follows WHERE following_id=?', owner.id).c;
  const following = one('SELECT COUNT(*) c FROM follows WHERE follower_id=?', owner.id).c;
  const isFollowing = viewer && one('SELECT 1 FROM follows WHERE follower_id=? AND following_id=?', viewer.id, owner.id);
  return `<div class="row"><div class="avatar">${owner.avatar ? `<img src="${esc(owner.avatar)}">` : esc((owner.name || owner.username)[0])}</div>
  <div><h1 style="margin:0">${esc(owner.name || owner.username)}</h1>
  <div class="muted">@${esc(owner.username)} • ${followers} متابِع • يتابع ${following}</div>
  <p>${esc(owner.bio || '')}</p>
  ${viewer && viewer.id !== owner.id ? `<form method="post" action="/follow">
    <input type="hidden" name="user_id" value="${owner.id}">
    <button class="btn ${isFollowing ? 'ghost' : ''}">${isFollowing ? 'إلغاء المتابعة' : 'تابع'}</button></form>` : ''}
  </div></div>
  ${owner.fav4 ? `<section><h2>أفضل 4</h2><p>${owner.fav4.split(',').map(f => `<span class="badge">❤ ${esc(f.trim())}</span>`).join('')}</p></section>` : ''}
  <section><h2>إحصائيات ظاهرة لك</h2><p>
  <span class="badge">شاهد ${watched.length}</span><span class="badge">في المكتبة ${items.length}</span>
  <span class="badge">قوائم ${lists.length}</span></p>
  <p class="muted">العناصر الخاصة لا تظهر إلا لصاحبها، وعناصر الأصدقاء تظهر للأصدقاء المتبادلين فقط.</p></section>
  <section><h2>من مكتبته</h2><div class="grid">
  ${items.slice(0, 24).map(it => posterCard({ ...it, userRating: it.rating },
    it.ref ? '/title/' + it.ref : '/discover')).join('') || '<p class="muted">لا عناصر ظاهرة لك.</p>'}</div></section>
  <section><h2>قوائمه</h2>${lists.map(l =>
    `<p>📋 <a href="/list/${l.id}">${esc(l.name)}</a> <span class="badge">${visLabel(l.visibility)}</span></p>`).join('')
    || '<p class="muted">لا قوائم ظاهرة لك.</p>'}</section>`;
}

function settingsPage(user) {
  return `<h1>الإعدادات والخصوصية</h1>
  <form method="post" action="/settings" class="formbox" style="margin:0">
  <label>الاسم الظاهر</label><input name="name" value="${esc(user.name || '')}">
  <label>نبذة</label><textarea name="bio" rows="2">${esc(user.bio || '')}</textarea>
  <label>رابط صورة البروفايل</label><input name="avatar" value="${esc(user.avatar || '')}" placeholder="https://…">
  <label>أفضل 4 أعمال (افصل بفاصلة)</label><input name="fav4" value="${esc(user.fav4 || '')}">
  <label>هدف السنة (عدد الأفلام)</label><input name="goal_target" type="number" value="${user.goal_target}">
  <label>سنة الهدف</label><input name="goal_year" type="number" value="${user.goal_year}">
  <h3>الخصوصية 🔒</h3>
  <label>من يرى بروفايلي؟</label>${visSelect('profile_visibility', user.profile_visibility)}
  <label>الخصوصية الافتراضية لعناصر مكتبتي الجديدة</label>${visSelect('library_default_visibility', user.library_default_visibility)}
  <p class="muted">كل عنصر وقائمة له خصوصيته الخاصة أيضًا، وتُفرض في الخادم:
  الخاص لا يراه أحد غيرك، والأصدقاء يعني المتابعة المتبادلة، والعام يراه الجميع.</p>
  <button class="btn">حفظ</button></form>`;
}

function importPage() {
  return `<h1>استيراد مكتبتك</h1>
  <div class="notice">صدّر بياناتك من Letterboxd (Settings ← Data ← Export) أو Trakt أو IMDb (Ratings ← Export)،
  ثم الصق محتوى ملف CSV هنا أو اختر الملف. تُستورد العناصر بخصوصية «خاص» افتراضيًا.</div>
  <form method="post" action="/import" class="formbox" style="margin:16px 0;max-width:720px">
  <label>المصدر</label><select name="source">
    <option value="letterboxd">Letterboxd</option><option value="trakt">Trakt</option>
    <option value="imdb">IMDb</option><option value="generic">CSV عام (title,year,rating)</option></select>
  <label>اختر ملف CSV</label><input type="file" id="f" accept=".csv,text/csv">
  <label>أو الصق محتوى CSV</label><textarea name="csv" id="csv" rows="10" required></textarea>
  <button class="btn">استيراد</button></form>
  <script>document.getElementById('f').addEventListener('change',e=>{
    const file=e.target.files[0];if(!file)return;
    file.text().then(t=>document.getElementById('csv').value=t);});</script>`;
}

// ---------- استيراد CSV ----------
function parseCsv(text) {
  const rows = []; let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some(x => x.trim())) rows.push(row);
      row = [];
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); if (row.some(x => x.trim())) rows.push(row); }
  if (!rows.length) return [];
  const head = rows[0].map(h => h.trim().toLowerCase());
  return rows.slice(1).map(r => Object.fromEntries(head.map((h, i) => [h, (r[i] || '').trim()])));
}
function importCsv(user, source, text) {
  let added = 0, skipped = 0;
  for (const r of parseCsv(text)) {
    const title = r.name || r.title || r['original title'] || '';
    if (!title) { skipped++; continue; }
    const year = parseInt(r.year || (r['release date'] || '').slice(0, 4)) || null;
    let rating = parseFloat(r.rating || r['your rating'] || 0) || 0;
    if (rating > 5) rating = Math.round(rating / 2 * 2) / 2; // IMDb من 10 إلى 5
    const type = /tv|series|show/i.test(r['title type'] || r.type || '') ? 'show' : 'movie';
    const status = source === 'letterboxd' && r['letterboxd uri'] && !r.date ? 'watchlist' : 'watched';
    if (one('SELECT id FROM items WHERE user_id=? AND title=? AND IFNULL(year,0)=IFNULL(?,0)', user.id, title, year)) { skipped++; continue; }
    run(`INSERT INTO items(user_id,title,year,type,status,rating,source,visibility,watched_at)
         VALUES(?,?,?,?,?,?,?,?,?)`,
      user.id, title, year, type, status, rating, source, 'private', r.date || r['date rated'] || '');
    added++;
  }
  if (added) logActivity(user.id, `استورد ${added} عنوانًا من ${source}`);
  return { added, skipped };
}

// ---------- الخادم ----------
function readBody(req) {
  return new Promise(resolve => {
    let data = '';
    req.on('data', c => { data += c; if (data.length > 5e6) req.destroy(); });
    req.on('end', () => resolve(new URLSearchParams(data)));
  });
}
const send = (res, code, html) => { res.writeHead(code, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(html); };
const redirect = (res, to, headers = {}) => { res.writeHead(302, { Location: to, ...headers }); res.end(); };
const authForm = (title, action, extra = '') => `<div class="formbox"><h1>${title}</h1>
  <form method="post" action="${action}">${extra}
  <label>البريد الإلكتروني</label><input name="email" type="email" required>
  <label>كلمة المرور</label><input name="password" type="password" required minlength="6">
  <button class="btn">${title}</button></form></div>`;

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname;
  const user = sessionUser(req);
  try {
    if (p === '/style.css') {
      res.writeHead(200, { 'Content-Type': 'text/css; charset=utf-8' });
      return res.end(fs.readFileSync(path.join(__dirname, 'public', 'style.css')));
    }
    if (req.method === 'GET') {
      if (p === '/') return send(res, 200, layout(user, 'الرئيسية', homePage(user)));
      if (p === '/discover') return send(res, 200, layout(user, 'استكشاف', await discoverPage(url)));
      if (p.startsWith('/title/')) {
        const html = await titlePage(user, decodeURIComponent(p.slice(7)));
        return html ? send(res, 200, layout(user, 'تفاصيل العمل', html))
          : send(res, 404, layout(user, 'غير موجود', '<h1>العمل غير موجود</h1>'));
      }
      if (p === '/marvel') return send(res, 200, layout(user, 'مارفل', marvelPage(user, url)));
      if (p === '/cinema') return send(res, 200, layout(user, 'السينما', cinemaPage()));
      if (p.startsWith('/profile/')) {
        const html = profilePage(user, decodeURIComponent(p.slice(9)));
        return html ? send(res, 200, layout(user, 'بروفايل', html))
          : send(res, 404, layout(user, 'غير موجود', '<h1>المستخدم غير موجود</h1>'));
      }
      if (p.startsWith('/list/')) {
        const html = listPage(user, parseInt(p.slice(6)));
        return html ? send(res, 200, layout(user, 'قائمة', html))
          : send(res, 404, layout(user, 'غير متاحة', '<h1>القائمة غير موجودة أو خاصة 🔒</h1>'));
      }
      if (p === '/login') return send(res, 200, layout(user, 'دخول',
        authForm('تسجيل الدخول', '/login') +
        '<p class="muted" style="text-align:center">تجريبي: demo@mashhad.app / demo1234</p>'));
      if (p === '/register') return send(res, 200, layout(user, 'حساب جديد',
        authForm('إنشاء حساب', '/register',
          '<label>اسم المستخدم (إنجليزي)</label><input name="username" required pattern="[a-zA-Z0-9_]{3,20}">' +
          '<label>الاسم الظاهر</label><input name="name">')));
      if (p === '/logout') {
        const m = (req.headers.cookie || '').match(/mashhad_session=([a-f0-9]+)/);
        if (m) run('DELETE FROM sessions WHERE token=?', m[1]);
        return redirect(res, '/', { 'Set-Cookie': 'mashhad_session=; Path=/; Max-Age=0' });
      }
      if (!user) return redirect(res, '/login');
      if (p === '/library') return send(res, 200, layout(user, 'مكتبتي', libraryPage(user, url)));
      if (p === '/lists') return send(res, 200, layout(user, 'قوائمي', listsPage(user)));
      if (p === '/friends') return send(res, 200, layout(user, 'الأصدقاء', friendsPage(user)));
      if (p === '/settings') return send(res, 200, layout(user, 'الإعدادات', settingsPage(user)));
      if (p === '/import') return send(res, 200, layout(user, 'استيراد', importPage()));
      return send(res, 404, layout(user, 'غير موجود', '<h1>الصفحة غير موجودة</h1>'));
    }

    // POST
    const body = await readBody(req);
    const g = k => (body.get(k) || '').trim();
    if (p === '/register') {
      const username = g('username').toLowerCase(), email = g('email').toLowerCase();
      if (one('SELECT id FROM users WHERE username=? OR email=?', username, email))
        return send(res, 400, layout(null, 'خطأ', '<div class="notice">اسم المستخدم أو البريد مستخدم من قبل.</div>'));
      const id = run('INSERT INTO users(username,email,pass,name) VALUES(?,?,?,?)',
        username, email, hashPass(g('password')), g('name') || username).lastInsertRowid;
      const token = crypto.randomBytes(32).toString('hex');
      run('INSERT INTO sessions(token,user_id) VALUES(?,?)', token, id);
      logActivity(id, 'انضم إلى مَشهَد 🎬');
      return redirect(res, '/', { 'Set-Cookie': `mashhad_session=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000` });
    }
    if (p === '/login') {
      const u = one('SELECT * FROM users WHERE email=?', g('email').toLowerCase());
      if (!u || !checkPass(g('password'), u.pass))
        return send(res, 401, layout(null, 'خطأ', '<div class="notice">بيانات الدخول غير صحيحة.</div>'));
      const token = crypto.randomBytes(32).toString('hex');
      run('INSERT INTO sessions(token,user_id) VALUES(?,?)', token, u.id);
      return redirect(res, '/', { 'Set-Cookie': `mashhad_session=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000` });
    }
    if (!user) return redirect(res, '/login');

    if (p === '/items') {
      const visibility = VIS.includes(g('visibility')) ? g('visibility') : user.library_default_visibility;
      const existing = one('SELECT id FROM items WHERE user_id=? AND title=?', user.id, g('title'));
      const fields = [g('title'), parseInt(g('year')) || null, g('type') || 'movie', g('status') || 'watchlist',
        Math.min(5, Math.max(0, parseFloat(g('rating')) || 0)), g('review'), g('favorite') ? 1 : 0,
        g('watched_at'), g('poster'), g('ref'), visibility];
      if (existing) run(`UPDATE items SET title=?,year=?,type=?,status=?,rating=?,review=?,favorite=?,
        watched_at=?,poster=?,ref=?,visibility=? WHERE id=?`, ...fields, existing.id);
      else {
        run(`INSERT INTO items(user_id,title,year,type,status,rating,review,favorite,watched_at,poster,ref,visibility)
             VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`, user.id, ...fields);
        if (visibility === 'public') logActivity(user.id, `أضاف «${g('title')}» إلى مكتبته`);
      }
      return redirect(res, '/library');
    }
    if (p === '/episode') {
      const [ref, s, e] = [g('ref'), parseInt(g('season')), parseInt(g('episode'))];
      if (one('SELECT 1 FROM episode_marks WHERE user_id=? AND ref=? AND season=? AND episode=?', user.id, ref, s, e))
        run('DELETE FROM episode_marks WHERE user_id=? AND ref=? AND season=? AND episode=?', user.id, ref, s, e);
      else run('INSERT INTO episode_marks VALUES(?,?,?,?)', user.id, ref, s, e);
      return redirect(res, '/title/' + encodeURIComponent(ref));
    }
    if (p === '/lists') {
      run('INSERT INTO lists(user_id,name,visibility) VALUES(?,?,?)', user.id, g('name'),
        VIS.includes(g('visibility')) ? g('visibility') : 'private');
      return redirect(res, '/lists');
    }
    const listVis = p.match(/^\/lists\/(\d+)\/visibility$/);
    if (listVis) {
      run('UPDATE lists SET visibility=? WHERE id=? AND user_id=?',
        VIS.includes(g('visibility')) ? g('visibility') : 'private', listVis[1], user.id);
      return redirect(res, '/lists');
    }
    const listAdd = p.match(/^\/list\/(\d+)\/add$/);
    if (listAdd) {
      const list = one('SELECT * FROM lists WHERE id=? AND user_id=?', listAdd[1], user.id);
      const item = one('SELECT id FROM items WHERE id=? AND user_id=?', g('item_id'), user.id);
      if (list && item) run('INSERT OR IGNORE INTO list_items VALUES(?,?)', list.id, item.id);
      return redirect(res, '/list/' + listAdd[1]);
    }
    if (p === '/marvel/toggle') {
      const slug = g('slug');
      const mark = one('SELECT watched FROM marvel_marks WHERE user_id=? AND slug=?', user.id, slug);
      if (mark) run('UPDATE marvel_marks SET watched=? WHERE user_id=? AND slug=?', mark.watched ? 0 : 1, user.id, slug);
      else run('INSERT INTO marvel_marks(user_id,slug,watched) VALUES(?,?,1)', user.id, slug);
      return redirect(res, req.headers.referer ? new URL(req.headers.referer).pathname + new URL(req.headers.referer).search : '/marvel');
    }
    if (p === '/follow') {
      const target = parseInt(g('user_id'));
      if (target && target !== user.id) {
        if (one('SELECT 1 FROM follows WHERE follower_id=? AND following_id=?', user.id, target))
          run('DELETE FROM follows WHERE follower_id=? AND following_id=?', user.id, target);
        else run('INSERT INTO follows VALUES(?,?)', user.id, target);
      }
      return redirect(res, '/friends');
    }
    if (p === '/settings') {
      run(`UPDATE users SET name=?,bio=?,avatar=?,fav4=?,goal_target=?,goal_year=?,
           profile_visibility=?,library_default_visibility=? WHERE id=?`,
        g('name'), g('bio'), g('avatar'), g('fav4'),
        Math.max(1, parseInt(g('goal_target')) || 100), parseInt(g('goal_year')) || 2027,
        VIS.includes(g('profile_visibility')) ? g('profile_visibility') : 'public',
        VIS.includes(g('library_default_visibility')) ? g('library_default_visibility') : 'private',
        user.id);
      return redirect(res, '/profile/' + user.username);
    }
    if (p === '/import') {
      const { added, skipped } = importCsv(user, g('source') || 'generic', g('csv'));
      return send(res, 200, layout(user, 'تم الاستيراد',
        `<div class="notice">تم استيراد ${added} عنوانًا (تخطينا ${skipped} مكررًا أو ناقصًا).
         كلها بخصوصية «خاص» افتراضيًا. <a href="/library">اذهب لمكتبتك</a></div>`));
    }
    return send(res, 404, layout(user, 'غير موجود', '<h1>غير موجود</h1>'));
  } catch (err) {
    console.error(err);
    return send(res, 500, layout(user, 'خطأ', '<h1>حدث خطأ، جرّب مرة أخرى.</h1>'));
  }
});
server.listen(PORT, () => console.log(`MASHHAD running at http://localhost:${PORT}`));
