import 'dotenv/config';
import express from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import Database from 'better-sqlite3';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT || 3000);
const JWT_SECRET = process.env.JWT_SECRET;
const ADMIN_EMAIL = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase();
const ADMIN_PASSWORD = String(process.env.ADMIN_PASSWORD || '');
const OPENAI_API_KEY = process.env.OPENAI_API_KEY || '';
const OPENAI_MODEL = process.env.OPENAI_MODEL || 'gpt-4.1-mini';

if (!JWT_SECRET || JWT_SECRET.length < 32 || /GANTI|CHANGE_ME|CHANGEME/i.test(JWT_SECRET)) {
  console.error('FATAL: JWT_SECRET wajib diisi minimal 32 karakter di file .env');
  process.exit(1);
}
if (!ADMIN_EMAIL || ADMIN_PASSWORD.length < 12 || /GANTI|CHANGE_ME|CHANGEME/i.test(ADMIN_PASSWORD)) {
  console.error('FATAL: Isi ADMIN_EMAIL dan ADMIN_PASSWORD (minimal 12 karakter) di file .env');
  process.exit(1);
}

const dbPath = path.resolve(process.env.DB_PATH || './data/flexoflow.sqlite');
import fs from 'node:fs';
fs.mkdirSync(path.dirname(dbPath), { recursive: true });
const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'admin', created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS app_state (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  state_json TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT, action TEXT NOT NULL,
  created_at TEXT NOT NULL, detail TEXT
);
`);
const now = () => new Date().toISOString();
const existing = db.prepare('SELECT id FROM users WHERE email=?').get(ADMIN_EMAIL);
if (!existing) {
  const id = crypto.randomUUID();
  const hash = bcrypt.hashSync(ADMIN_PASSWORD, 12);
  db.prepare('INSERT INTO users(id,email,password_hash,role,created_at) VALUES(?,?,?,?,?)')
    .run(id, ADMIN_EMAIL, hash, 'admin', now());
  console.log(`Admin account created: ${ADMIN_EMAIL}`);
} else {
  console.log(`Admin account ready: ${ADMIN_EMAIL}`);
}

app.disable('x-powered-by');
app.use(helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false }));
app.use(express.json({ limit: '20mb' }));
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));

const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false });
const aiLimiter = rateLimit({ windowMs: 60 * 1000, limit: 12, standardHeaders: 'draft-8', legacyHeaders: false });

function auth(req, res, next) {
  const raw = String(req.headers.authorization || '');
  const token = raw.startsWith('Bearer ') ? raw.slice(7) : '';
  if (!token) return res.status(401).json({ error: 'Sesi tidak ditemukan. Silakan login.' });
  try {
    req.user = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
    next();
  } catch {
    return res.status(401).json({ error: 'Sesi tidak valid atau kedaluwarsa. Login kembali.' });
  }
}
function logAction(userId, action, detail = '') {
  db.prepare('INSERT INTO audit_log(user_id,action,created_at,detail) VALUES(?,?,?,?)')
    .run(userId, action, now(), String(detail).slice(0, 500));
}

app.get('/api/health', (_req, res) => res.json({
  ok: true, service: 'Flexoflow API', time: now(), aiConfigured: Boolean(OPENAI_API_KEY)
}));

app.post('/api/auth/login', loginLimiter, async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  if (!email || !password) return res.status(400).json({ error: 'Email dan password wajib diisi.' });
  const user = db.prepare('SELECT id,email,password_hash,role FROM users WHERE email=?').get(email);
  if (!user || !(await bcrypt.compare(password, user.password_hash))) {
    return res.status(401).json({ error: 'Email atau password salah.' });
  }
  const token = jwt.sign({ sub: user.id, email: user.email, role: user.role }, JWT_SECRET, {
    algorithm: 'HS256', expiresIn: '8h', issuer: 'flexoflow'
  });
  logAction(user.id, 'LOGIN');
  res.json({ token, user: { id: user.id, email: user.email, role: user.role }, expiresIn: 28800 });
});

app.get('/api/auth/me', auth, (req, res) => {
  res.json({ user: { id: req.user.sub, email: req.user.email, role: req.user.role } });
});

app.get('/api/state', auth, (req, res) => {
  const row = db.prepare('SELECT state_json,version,updated_at FROM app_state WHERE user_id=?').get(req.user.sub);
  if (!row) return res.json({ state: null, version: 0, updatedAt: null });
  try {
    res.json({ state: JSON.parse(row.state_json), version: row.version, updatedAt: row.updated_at });
  } catch {
    res.status(500).json({ error: 'Data cloud tidak dapat dibaca. Hubungi administrator.' });
  }
});

app.put('/api/state', auth, (req, res) => {
  const state = req.body?.state;
  const baseVersion = Number(req.body?.baseVersion ?? 0);
  if (!state || typeof state !== 'object' || Array.isArray(state)) {
    return res.status(400).json({ error: 'Format state tidak valid.' });
  }
  const serialized = JSON.stringify(state);
  if (Buffer.byteLength(serialized, 'utf8') > 18 * 1024 * 1024) {
    return res.status(413).json({ error: 'Ukuran data terlalu besar. Kompres atau hapus foto lama sebelum sinkronisasi.' });
  }
  const tx = db.transaction(() => {
    const current = db.prepare('SELECT version FROM app_state WHERE user_id=?').get(req.user.sub);
    const currentVersion = current?.version || 0;
    if (currentVersion !== baseVersion) return { conflict: true, version: currentVersion };
    const nextVersion = currentVersion + 1;
    db.prepare(`INSERT INTO app_state(user_id,state_json,version,updated_at) VALUES(?,?,?,?)
      ON CONFLICT(user_id) DO UPDATE SET state_json=excluded.state_json,version=excluded.version,updated_at=excluded.updated_at`)
      .run(req.user.sub, serialized, nextVersion, now());
    return { conflict: false, version: nextVersion };
  });
  const result = tx();
  if (result.conflict) return res.status(409).json({ error: 'Versi data cloud berubah. Ambil data terbaru sebelum mengirim perubahan.', version: result.version });
  logAction(req.user.sub, 'STATE_SYNC', `version=${result.version}; bytes=${Buffer.byteLength(serialized)}`);
  res.json({ ok: true, version: result.version, updatedAt: now() });
});

function fallbackInsight(question, context) {
  const rows = Number(context?.scheduledRows || 0);
  const staff = Number(context?.masterEmployeeCount || 0);
  const days = Number(context?.scheduleDateCount || 0);
  const noShift = Number(context?.rowsWithoutShift || 0);
  const dup = Number(context?.duplicateScheduleRows || 0);
  const ratio = staff ? Math.round(rows / staff * 10) / 10 : 0;
  return [
    'Ringkasan analisis Flexoflow (mode lokal):',
    `• Master karyawan: ${staff}.`,
    `• Tanggal jadwal terisi: ${days}; total baris jadwal: ${rows}.`,
    `• Baris tanpa shift: ${noShift}; jadwal ganda yang terdeteksi: ${dup}.`,
    `• Rasio baris jadwal terhadap master: ${ratio} (bukan jumlah orang unik).`,
    '',
    'Saran awal:',
    noShift ? `1. Lengkapi ${noShift} baris yang belum memiliki shift.` : '1. Pastikan pembagian shift tetap sesuai kebutuhan operasional.',
    dup ? `2. Verifikasi ${dup} baris jadwal ganda agar tidak terjadi kelebihan hitung.` : '2. Periksa kecukupan personel per shift dan jam istirahat.',
    '3. Bandingkan jumlah personel terjadwal dengan volume pekerjaan aktual sebelum mengambil keputusan.',
    '',
    `Pertanyaan diterima: "${String(question).slice(0, 180)}"`,
    'Untuk analisis bahasa alami yang lebih mendalam, konfigurasi OPENAI_API_KEY pada server.'
  ].join('\n');
}

app.post('/api/ai/assistant', auth, aiLimiter, async (req, res) => {
  const question = String(req.body?.question || '').trim();
  const context = req.body?.context;
  if (!question || question.length > 1200) return res.status(400).json({ error: 'Pertanyaan wajib diisi (maksimal 1.200 karakter).' });
  if (!context || typeof context !== 'object' || Array.isArray(context)) return res.status(400).json({ error: 'Ringkasan konteks tidak valid.' });
  const safeContext = {
    masterEmployeeCount: Number(context.masterEmployeeCount || 0),
    scheduleDateCount: Number(context.scheduleDateCount || 0),
    scheduledRows: Number(context.scheduledRows || 0),
    shiftDistribution: context.shiftDistribution && typeof context.shiftDistribution === 'object' ? context.shiftDistribution : {},
    rowsWithoutShift: Number(context.rowsWithoutShift || 0),
    duplicateScheduleRows: Number(context.duplicateScheduleRows || 0),
    rekapMonthCount: Number(context.rekapMonthCount || 0),
    rekapDayCount: Number(context.rekapDayCount || 0),
    rekapEntryCount: Number(context.rekapEntryCount || 0)
  };
  if (!OPENAI_API_KEY) return res.json({ mode: 'fallback', answer: fallbackInsight(question, safeContext) });
  try {
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: OPENAI_MODEL,
        temperature: 0.25,
        messages: [
          { role: 'system', content: 'Anda adalah analis operasional gudang dan HR operations untuk Flexoflow. Jawab dalam Bahasa Indonesia, jelas, praktis, berbasis hanya pada ringkasan agregat yang diberikan. Jangan mengarang angka atau menyimpulkan absensi hadir/tidak hadir dari jadwal. Bedakan fakta, asumsi, dan rekomendasi. Jangan meminta atau mengungkap nama/NIK pribadi. Berikan rekomendasi yang dapat ditindaklanjuti dan sebutkan keterbatasan data.' },
          { role: 'user', content: `Pertanyaan: ${question}\n\nRingkasan agregat JSON:\n${JSON.stringify(safeContext)}` }
        ]
      })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data?.error?.message || `OpenAI API error ${response.status}`);
    const answer = data.choices?.[0]?.message?.content?.trim();
    if (!answer) throw new Error('AI tidak mengembalikan jawaban.');
    logAction(req.user.sub, 'AI_QUERY', question.slice(0, 180));
    res.json({ mode: 'ai', answer });
  } catch (error) {
    console.error('AI request failed:', error.message);
    res.status(502).json({ error: 'Layanan AI gagal merespons. Periksa API key, saldo, model, dan koneksi server.' });
  }
});

app.get('/api/admin/backup', auth, (req, res) => {
  const row = db.prepare('SELECT state_json,version,updated_at FROM app_state WHERE user_id=?').get(req.user.sub);
  const payload = { product: 'Flexoflow', exportedAt: now(), version: row?.version || 0, state: row ? JSON.parse(row.state_json) : null };
  logAction(req.user.sub, 'CLOUD_BACKUP');
  res.setHeader('Content-Disposition', `attachment; filename="flexoflow-cloud-backup-${new Date().toISOString().slice(0,10)}.json"`);
  res.type('application/json').send(JSON.stringify(payload, null, 2));
});

app.get('/api/admin/audit-log', auth, (req, res) => {
  const rows = db.prepare('SELECT action,created_at,detail FROM audit_log WHERE user_id=? ORDER BY id DESC LIMIT 100').all(req.user.sub);
  res.json({ items: rows });
});

app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/')) return res.status(404).json({ error: 'API endpoint tidak ditemukan.' });
  res.sendFile(path.join(__dirname, 'public', 'index.html'), err => { if (err) next(err); });
});

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: 'Terjadi kesalahan internal pada server.' });
});

const server = app.listen(PORT, () => console.log(`Flexoflow running at http://localhost:${PORT}`));
function shutdown() { server.close(() => { db.close(); process.exit(0); }); }
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
