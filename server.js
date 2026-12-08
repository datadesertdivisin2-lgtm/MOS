import express from 'express';
import cors from 'cors';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3000;
const REMOTE_TOKEN = process.env.REMOTE_TOKEN || 'dev-only-token-set-me';

app.use(cors());
app.use(express.json({ limit: '256kb' }));

const STATION = 'LNH-0001';
const SPECIES_LIST = ['Culex quinquefasciatus', 'Aedes aegypti', 'Aedes albopictus'];
const SAMPLE_CHOICES = [5, 6, 9, 10, 12, 15];
const KEEP_LAST = 30;

let records = [];

function makeRecord(at = new Date()) {
  return {
    id: Date.now().toString(36) + Math.random().toString(36).substr(2, 5),
    timestamp: at.toISOString(),
    station: STATION,
    species: SPECIES_LIST[Math.floor(Math.random() * SPECIES_LIST.length)],
    samples: SAMPLE_CHOICES[Math.floor(Math.random() * SAMPLE_CHOICES.length)],
    detected: 1, // Default is now 1, but can be overridden by remote
  };
}

function append(record) {
  records.push(record);
  if (records.length > KEEP_LAST) records = records.slice(-KEEP_LAST);
  return records.length;
}

// Seed initial data
for (let i = 8; i >= 1; i--) {
  append(makeRecord(new Date(Date.now() - i * 15 * 60000)));
}

// Auto-scan
(function autoScan() {
  const delay = 90000 + Math.random() * 90000;
  setTimeout(() => { append(makeRecord()); autoScan(); }, delay);
})();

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
    return res.status(401).json({ ok: false, error: 'unauthorized' });
  }
  
  const record = makeRecord();
  if (req.body?.species) record.species = req.body.species;
  if (req.body?.samples) record.samples = parseInt(req.body.samples, 10);
  
  // NEW: Accept custom detected value from the remote
  if (req.body?.detected !== undefined) {
    record.detected = parseInt(req.body.detected, 10);
  }
  
  const count = append(record);
  res.json({ ok: true, count, record });
});

app.delete('/api/records/:id', (req, res) => {
  const initialLen = records.length;
  records = records.filter(r => r.id !== req.params.id);
  res.json({ ok: true, deleted: initialLen - records.length });
});

app.use(express.static(path.join(__dirname, 'public')));

app.get('/operator', (_req, res) => {
  res.sendFile(path.join(__dirname, 'remote.html'));
});

app.use((req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`🚀 BANTAY-MOS live on port ${PORT}`);
});
