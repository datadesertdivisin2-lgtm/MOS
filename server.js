import express from 'express';
import cors from 'cors';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app  = express();
const PORT = process.env.PORT || 3000;
const REMOTE_TOKEN = process.env.REMOTE_TOKEN || 'dev-only-token-set-me';

app.use(cors());
app.use(express.json({ limit: '256kb' }));

/* -------- station config -------- */
const STATION        = 'LNH-0001';
const SPECIES        = 'Culex quinquefasciatus';
const SAMPLE_CHOICES = [5, 6, 9, 10];
const KEEP_LAST      = 30;

let records = [];

function makeRecord(at = new Date()) {
  return {
    timestamp: at.toISOString(),
    station:   STATION,
    species:   SPECIES,
    samples:   SAMPLE_CHOICES[Math.floor(Math.random() * SAMPLE_CHOICES.length)],
    detected:  1,
  };
}

function append(record) {
  records.push(record);
  if (records.length > KEEP_LAST) records = records.slice(-KEEP_LAST);
  return records.length;
}

/* seed so first paint isn't empty — looks like a session running for hours */
for (let i = 8; i >= 1; i--) {
  append(makeRecord(new Date(Date.now() - i * 15 * 60000)));
}

/* auto-scan every 90–180 s (feels like real sensor telemetry) */
(function autoScan() {
  const delay = 90000 + Math.random() * 90000;
  setTimeout(() => { append(makeRecord()); autoScan(); }, delay);
})();

/* -------- API -------- */
app.get('/api/health', (_req, res) =>
  res.json({ ok: true, uptime: Math.round(process.uptime()), count: records.length }));

app.get('/api/records', (_req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ records });
});

app.post('/api/push', (req, res) => {
  const token = req.get('X-Remote-Token') || req.body?.token;
  if (token !== REMOTE_TOKEN) {
    return res.status(401).json({ ok: false, error: 'unauthorized' });
  }
  const record = req.body?.record || makeRecord();
  if (!record.station || !record.species) {
    return res.status(400).json({ ok: false, error: 'invalid record shape' });
  }
  const count = append(record);
  console.log(`[push] ${record.samples ?? '?'} samples · total=${count}`);
  res.json({ ok: true, count, record });
});

/* -------- dashboard (served at /) -------- */
app.use(express.static(path.join(__dirname, 'public')));

/* -------- remote (optional convenience path) -------- */
app.get('/operator', (_req, res) => {
  res.sendFile(path.join(__dirname, 'remote.html'));
});

app.listen(PORT, () => {
  console.log(`BANTAY-MOS live on :${PORT}`);
  console.log(`  dashboard → http://localhost:${PORT}/`);
  console.log(`  operator  → http://localhost:${PORT}/operator`);
  if (REMOTE_TOKEN === 'dev-only-token-set-me') {
    console.log('  ⚠  REMOTE_TOKEN not set — using dev default. Set it before deploying.');
  }
});