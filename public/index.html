import express from 'express';
import cors from 'cors';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3000;

// The token that the remote control uses to authenticate
const REMOTE_TOKEN = process.env.REMOTE_TOKEN || 'dev-only-token-set-me';

app.use(cors());
app.use(express.json({ limit: '256kb' }));

/* -------- station config & state -------- */
const STATION = 'LNH-0001';
const SPECIES = 'Culex quinquefasciatus';
const SAMPLE_CHOICES = [5, 6, 9, 10];
const KEEP_LAST = 30;

let records = [];

function makeRecord(at = new Date()) {
  return {
    timestamp: at.toISOString(),
    station: STATION,
    species: SPECIES,
    samples: SAMPLE_CHOICES[Math.floor(Math.random() * SAMPLE_CHOICES.length)],
    detected: 1,
  };
}

function append(record) {
  records.push(record);
  if (records.length > KEEP_LAST) records = records.slice(-KEEP_LAST);
  return records.length;
}

// Seed initial data so the dashboard isn't empty on first load
for (let i = 8; i >= 1; i--) {
  append(makeRecord(new Date(Date.now() - i * 15 * 60000)));
}

// Auto-scan every 90–180 seconds
(function autoScan() {
  const delay = 90000 + Math.random() * 90000;
  setTimeout(() => { append(makeRecord()); autoScan(); }, delay);
})();

/* -------- API Routes -------- */
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, uptime: Math.round(process.uptime()), count: records.length });
});

app.get('/api/records', (_req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ records });
});

app.post('/api/push', (req, res) => {
  const token = req.get('X-Remote-Token') || req.body?.token;
  if (token !== REMOTE_TOKEN) {
    console.log('❌ Unauthorized push attempt');
    return res.status(401).json({ ok: false, error: 'unauthorized' });
  }
  
  const record = req.body?.record || makeRecord();
  const count = append(record);
  console.log(`✅ Push received: ${record.samples} samples. Total: ${count}`);
  res.json({ ok: true, count, record });
});

/* -------- Static Files & Frontend -------- */
// Serve the public folder
app.use(express.static(path.join(__dirname, 'public')));

// Serve the remote control at /operator (if you decide to use it from here)
app.get('/operator', (_req, res) => {
  res.sendFile(path.join(__dirname, 'remote.html'));
});

// Fail-safe: Send index.html for any unmatched routes
app.use((req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

/* -------- Start Server -------- */
app.listen(PORT, () => {
  console.log(`=========================================`);
  console.log(`🚀 BANTAY-MOS live on port ${PORT}`);
  console.log(`🌐 Dashboard: http://localhost:${PORT}/`);
  console.log(`📡 API:       http://localhost:${PORT}/api/health`);
  console.log(`=========================================`);
});
