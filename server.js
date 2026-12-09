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
const KEEP_LAST = 50;
let records = [];

// ═══════════ FOGGING ALERTS STORAGE ═══════════
let foggingAlerts = [];
const KEEP_ALERTS = 200;

function uid(prefix = '') {
  return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function makeRecord(at = new Date()) {
  const samples = Math.floor(Math.random() * 60) + 20;
  const rate = (Math.random() * 0.07) + 0.91;
  const detected = Math.round(samples * rate);
  const confidence = parseFloat((rate * 100).toFixed(1));

  return {
    id: uid(),
    timestamp: at.toISOString(),
    station: STATION,
    species: SPECIES_LIST[Math.floor(Math.random() * SPECIES_LIST.length)],
    samples,
    detected,
    confidence,
  };
}

function append(record) {
  records.push(record);
  if (records.length > KEEP_LAST) records = records.slice(-KEEP_LAST);
  return records.length;
}

// ═══════════ FOGGING THRESHOLD (server-side auto-detection) ═══════════
const FOG_SAMPLES_THRESHOLD = 100;
const FOG_DETECTED_THRESHOLD = 50;

function maybeCreateAlert(record) {
  if (record.samples > FOG_SAMPLES_THRESHOLD && record.detected >= FOG_DETECTED_THRESHOLD) {
    if (!foggingAlerts.some(a => a.recordId === record.id)) {
      const alert = {
        id: uid('fog-'),
        recordId: record.id,
        timestamp: new Date().toISOString(),
        station: record.station,
        species: record.species,
        samples: record.samples,
        detected: record.detected,
        confidence: record.confidence,
        location: { lat: null, lng: null, accuracy: null, barangay: 'Awaiting GPS' },
        status: 'pending',
        acknowledgedAt: null,
        resolvedAt: null,
      };
      foggingAlerts.push(alert);
      if (foggingAlerts.length > KEEP_ALERTS) foggingAlerts = foggingAlerts.slice(-KEEP_ALERTS);
      console.log(`🚨 FOGGING ALERT: ${record.species} — ${record.detected}/${record.samples} detected`);
      return alert;
    }
  }
  return null;
}

// Seed initial data
for (let i = 8; i >= 1; i--) {
  append(makeRecord(new Date(Date.now() - i * 15 * 60000)));
}

// Seed one high-density demo record so the fogging alert system is visible immediately
const demoRecord = makeRecord(new Date());
demoRecord.samples = 140;
demoRecord.detected = 128;
demoRecord.confidence = parseFloat(((128 / 140) * 100).toFixed(1));
append(demoRecord);
maybeCreateAlert(demoRecord);

// ═══════════ HEALTH & RECORDS ═══════════
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, uptime: Math.round(process.uptime()), count: records.length, alerts: foggingAlerts.length });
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
  if (req.body?.species) record.species = String(req.body.species);

  if (req.body?.samples !== undefined) {
    const s = parseInt(req.body.samples, 10);
    if (!Number.isNaN(s) && s >= 0) record.samples = s;
  }
  if (req.body?.detected !== undefined) {
    const d = parseInt(req.body.detected, 10);
    if (!Number.isNaN(d) && d >= 0) record.detected = d;
  }

  // Confidence: use provided value if valid, otherwise derive from detected/samples
  const providedConf = parseFloat(req.body?.confidence);
  if (!Number.isNaN(providedConf)) {
    record.confidence = parseFloat(providedConf.toFixed(1));
  } else {
    record.confidence = record.samples > 0
      ? parseFloat(((record.detected / record.samples) * 100).toFixed(1))
      : 0;
  }

  const count = append(record);
  const alert = maybeCreateAlert(record);
  res.json({ ok: true, count, record, alert });
});

// Delete Single
app.delete('/api/records/:id', (req, res) => {
  const initialLen = records.length;
  records = records.filter(r => r.id !== req.params.id);
  res.json({ ok: true, deleted: initialLen - records.length });
});

// Delete Bulk
app.post('/api/records/bulk-delete', (req, res) => {
  const idsToDelete = Array.isArray(req.body?.ids) ? req.body.ids : [];
  const initialLen = records.length;
  records = records.filter(r => !idsToDelete.includes(r.id));
  res.json({ ok: true, deleted: initialLen - records.length });
});

// ═══════════ FOGGING ALERT ENDPOINTS ═══════════

// Get all fogging alerts
app.get('/api/fogging-alerts', (_req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ alerts: foggingAlerts });
});

// Create a fogging alert (triggered by frontend when threshold met)
app.post('/api/fogging-alerts', (req, res) => {
  const { recordId, species, samples, detected, confidence, lat, lng, accuracy, barangay } = req.body || {};

  const s = parseInt(samples, 10);
  const d = parseInt(detected, 10);

  if (!species || Number.isNaN(s) || Number.isNaN(d)) {
    return res.status(400).json({ ok: false, error: 'Missing or invalid required fields' });
  }

  // Prevent duplicate alerts for same record
  if (recordId && foggingAlerts.some(a => a.recordId === recordId)) {
    return res.json({ ok: true, duplicate: true, alert: foggingAlerts.find(a => a.recordId === recordId) });
  }

  const conf = parseFloat(confidence);
  const finalConfidence = !Number.isNaN(conf)
    ? parseFloat(conf.toFixed(1))
    : (s > 0 ? parseFloat(((d / s) * 100).toFixed(1)) : 0);

  const parsedLat = parseFloat(lat);
  const parsedLng = parseFloat(lng);
  const parsedAcc = parseFloat(accuracy);

  const alert = {
    id: uid('fog-'),
    recordId: recordId || null,
    timestamp: new Date().toISOString(),
    station: STATION,
    species: String(species),
    samples: s,
    detected: d,
    confidence: finalConfidence,
    location: {
      lat: !Number.isNaN(parsedLat) ? parsedLat : null,
      lng: !Number.isNaN(parsedLng) ? parsedLng : null,
      accuracy: !Number.isNaN(parsedAcc) ? parsedAcc : null,
      barangay: barangay || 'Unknown',
    },
    status: 'pending', // pending | acknowledged | resolved
    acknowledgedAt: null,
    resolvedAt: null,
  };

  foggingAlerts.push(alert);
  if (foggingAlerts.length > KEEP_ALERTS) foggingAlerts = foggingAlerts.slice(-KEEP_ALERTS);

  res.json({ ok: true, alert });
});

// Clear all resolved alerts (static route BEFORE :id routes)
app.post('/api/fogging-alerts/clear-resolved', (_req, res) => {
  const initialLen = foggingAlerts.length;
  foggingAlerts = foggingAlerts.filter(a => a.status !== 'resolved');
  res.json({ ok: true, deleted: initialLen - foggingAlerts.length });
});

// Update alert location (frontend enriches server-created alerts with GPS)
app.patch('/api/fogging-alerts/:id/location', (req, res) => {
  const alert = foggingAlerts.find(a => a.id === req.params.id);
  if (!alert) return res.status(404).json({ ok: false, error: 'Alert not found' });
  const lat = parseFloat(req.body?.lat);
  const lng = parseFloat(req.body?.lng);
  const acc = parseFloat(req.body?.accuracy);
  if (!Number.isNaN(lat)) alert.location.lat = lat;
  if (!Number.isNaN(lng)) alert.location.lng = lng;
  if (!Number.isNaN(acc)) alert.location.accuracy = acc;
  if (req.body?.barangay) alert.location.barangay = String(req.body.barangay);
  res.json({ ok: true, alert });
});

// Acknowledge an alert
app.post('/api/fogging-alerts/:id/acknowledge', (req, res) => {
  const alert = foggingAlerts.find(a => a.id === req.params.id);
  if (!alert) return res.status(404).json({ ok: false, error: 'Alert not found' });
  alert.status = 'acknowledged';
  alert.acknowledgedAt = new Date().toISOString();
  res.json({ ok: true, alert });
});

// Resolve an alert (fogging completed)
app.post('/api/fogging-alerts/:id/resolve', (req, res) => {
  const alert = foggingAlerts.find(a => a.id === req.params.id);
  if (!alert) return res.status(404).json({ ok: false, error: 'Alert not found' });
  alert.status = 'resolved';
  alert.resolvedAt = new Date().toISOString();
  res.json({ ok: true, alert });
});

// Delete single alert
app.delete('/api/fogging-alerts/:id', (req, res) => {
  const initialLen = foggingAlerts.length;
  foggingAlerts = foggingAlerts.filter(a => a.id !== req.params.id);
  res.json({ ok: true, deleted: initialLen - foggingAlerts.length });
});

// ═══════════ STATIC & FALLBACK ═══════════
app.use(express.static(path.join(__dirname, 'public')));

app.get('/operator', (_req, res) => {
  res.sendFile(path.join(__dirname, 'remote.html'));
});

app.use((req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`🚀 BANTAY-MOS live on port ${PORT}`);
  console.log(`📡 Fogging alert system active — threshold: >100 samples, >=50 detected`);
});
