'use strict';
const express = require('express');
const path = require('path');
const store = require('./lib/store');

const app = express();
const PORT = process.env.PORT || 3000;
// Código de acceso al panel de administrador. Por defecto 9706.
// Para cambiarlo, define la variable de entorno ADMIN_CODE.
const ADMIN_CODE = process.env.ADMIN_CODE || '9706';

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

/* ============================================================
 *  API PÚBLICA  (panel de votación)
 * ============================================================ */

// Consulta un código: devuelve apartamento + preguntas abiertas pendientes.
app.get('/api/lookup', (req, res) => {
  const apt = store.getApartmentByCode(req.query.code);
  if (!apt) return res.status(404).json({ error: 'Código no válido. Verifícalo e intenta de nuevo.' });

  const open = store.questions().filter((q) => q.status === 'open');
  const pending = open
    .filter((q) => !store.hasVoted(apt.apt, q.id))
    .map((q) => ({ id: q.id, text: q.text, options: q.options }));
  const answered = open.filter((q) => store.hasVoted(apt.apt, q.id)).length;

  res.json({
    apartment: { apt: apt.apt, name: apt.name, coef: apt.coef },
    pending,
    answeredOpen: answered,
    totalOpen: open.length,
  });
});

// Registra un voto.
app.post('/api/vote', (req, res) => {
  const { code, questionId, option } = req.body || {};
  const apt = store.getApartmentByCode(code);
  if (!apt) return res.status(404).json({ error: 'Código no válido.' });

  const q = store.getQuestion(questionId);
  if (!q) return res.status(404).json({ error: 'La pregunta no existe.' });
  if (q.status !== 'open') return res.status(409).json({ error: 'La votación de esta pregunta está cerrada.' });
  if (!q.options.includes(String(option))) return res.status(400).json({ error: 'Opción no válida.' });
  if (store.hasVoted(apt.apt, q.id)) return res.status(409).json({ error: 'Este apartamento ya votó esta pregunta.' });

  store.recordVote(apt.apt, q.id, option);

  // Recalcula pendientes para continuar con la siguiente pregunta.
  const open = store.questions().filter((x) => x.status === 'open');
  const pending = open
    .filter((x) => !store.hasVoted(apt.apt, x.id))
    .map((x) => ({ id: x.id, text: x.text, options: x.options }));
  res.json({ ok: true, pending });
});

/* ============================================================
 *  AUTENTICACIÓN DE ADMINISTRADOR
 * ============================================================ */

function requireAdmin(req, res, next) {
  const code = req.get('x-admin-code') || (req.query.adminCode);
  if (code !== ADMIN_CODE) return res.status(401).json({ error: 'Código de administrador incorrecto.' });
  next();
}

app.post('/api/admin/login', (req, res) => {
  const code = (req.body && req.body.code) || '';
  if (code !== ADMIN_CODE) return res.status(401).json({ error: 'Código incorrecto.' });
  res.json({ ok: true });
});

/* ============================================================
 *  API ADMIN  (protegida)
 * ============================================================ */

// Construye el resumen de resultados de una pregunta (por conteo y por coeficiente).
function tallyQuestion(q) {
  const votes = store.load().votes.filter((v) => v.questionId === q.id);
  const aptIndex = {};
  for (const a of store.apartmentsList()) aptIndex[a.apt] = a;

  const byOption = {};
  for (const opt of q.options) byOption[opt] = { option: opt, count: 0, coef: 0 };
  let votedCoef = 0;
  for (const v of votes) {
    const bucket = byOption[v.option] || (byOption[v.option] = { option: v.option, count: 0, coef: 0 });
    const coef = aptIndex[v.apt] ? aptIndex[v.apt].coef : 0;
    bucket.count += 1;
    bucket.coef += coef;
    votedCoef += coef;
  }
  const totalApts = store.apartmentsList().length;
  const totalCoef = store.totalCoef();
  return {
    id: q.id,
    text: q.text,
    status: q.status,
    options: q.options.map((o) => ({
      option: o,
      count: byOption[o].count,
      coef: round2(byOption[o].coef),
      pctCoef: totalCoef ? round2((byOption[o].coef / totalCoef) * 100) : 0,
    })),
    voted: votes.length,
    pending: totalApts - votes.length,
    participationByCount: totalApts ? round2((votes.length / totalApts) * 100) : 0,
    participationByCoef: totalCoef ? round2((votedCoef / totalCoef) * 100) : 0,
  };
}

function round2(n) { return Math.round((n + Number.EPSILON) * 100) / 100; }

// Estado completo para el panel.
app.get('/api/admin/state', requireAdmin, (req, res) => {
  const apts = store.apartmentsList();
  const openQuestions = store.questions().filter((q) => q.status === 'open');

  const apartments = apts.map((a) => {
    const myVotes = store.votesFor(a.apt);
    const last = myVotes.reduce((m, v) => (!m || v.votedAt > m ? v.votedAt : m), null);
    return {
      apt: a.apt,
      name: a.name,
      coef: a.coef,
      code: a.code,
      answered: myVotes.length,
      lastVoteAt: last,
    };
  });

  // Participación general = apartamentos que han votado al menos una pregunta.
  const votedAny = new Set(store.load().votes.map((v) => v.apt));

  res.json({
    stats: {
      totalApartments: apts.length,
      totalCoef: round2(store.totalCoef()),
      codesGenerated: apts.filter((a) => a.code).length,
      codesGeneratedAt: store.load().meta.codesGeneratedAt,
      questionsTotal: store.questions().length,
      questionsOpen: openQuestions.length,
      votedAtLeastOne: votedAny.size,
      pendingAtLeastOne: apts.length - votedAny.size,
    },
    apartments,
    questions: store.questions().map(tallyQuestion),
  });
});

// Generar (o regenerar) códigos.
app.post('/api/admin/generate-codes', requireAdmin, (req, res) => {
  const list = store.generateCodes();
  res.json({ ok: true, count: list.length });
});

// Agregar pregunta.
app.post('/api/admin/questions', requireAdmin, (req, res) => {
  const { text, options } = req.body || {};
  if (!text || !String(text).trim()) return res.status(400).json({ error: 'La pregunta no puede estar vacía.' });
  const opts = Array.isArray(options) ? options.map((o) => String(o).trim()).filter(Boolean) : [];
  if (opts.length < 2) return res.status(400).json({ error: 'Agrega al menos dos opciones.' });
  const q = store.addQuestion(text, opts);
  res.json({ ok: true, question: q });
});

// Cerrar / reabrir pregunta.
app.post('/api/admin/questions/:id/status', requireAdmin, (req, res) => {
  const status = (req.body && req.body.status) || 'closed';
  const q = store.setQuestionStatus(req.params.id, status);
  if (!q) return res.status(404).json({ error: 'Pregunta no encontrada.' });
  res.json({ ok: true, question: { id: q.id, status: q.status } });
});

// Eliminar pregunta (y sus votos).
app.delete('/api/admin/questions/:id', requireAdmin, (req, res) => {
  const ok = store.deleteQuestion(req.params.id);
  if (!ok) return res.status(404).json({ error: 'Pregunta no encontrada.' });
  res.json({ ok: true });
});

/* --------- Exportaciones CSV (con BOM para Excel/acentos) --------- */

function csvEscape(val) {
  const s = val === null || val === undefined ? '' : String(val);
  if (/[",\n;]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
  return s;
}
function sendCsv(res, filename, rows) {
  const body = '\uFEFF' + rows.map((r) => r.map(csvEscape).join(',')).join('\r\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(body);
}

app.get('/api/admin/export/codes.csv', requireAdmin, (req, res) => {
  const rows = [['Apartamento', 'Propietario', 'Coeficiente', 'Codigo', 'Preguntas respondidas', 'Ultimo voto']];
  for (const a of store.apartmentsList()) {
    const myVotes = store.votesFor(a.apt);
    const last = myVotes.reduce((m, v) => (!m || v.votedAt > m ? v.votedAt : m), null);
    rows.push([a.apt, a.name, a.coef, a.code || '', myVotes.length, last ? fmtLocal(last) : '']);
  }
  sendCsv(res, 'codigos.csv', rows);
});

app.get('/api/admin/export/votes.csv', requireAdmin, (req, res) => {
  const aptIndex = {};
  for (const a of store.apartmentsList()) aptIndex[a.apt] = a;
  const qIndex = {};
  for (const q of store.questions()) qIndex[q.id] = q;

  const rows = [['Apartamento', 'Propietario', 'Coeficiente', 'Pregunta', 'Opcion', 'Fecha y hora']];
  const votes = [...store.load().votes].sort((a, b) => a.votedAt.localeCompare(b.votedAt));
  for (const v of votes) {
    const a = aptIndex[v.apt] || {};
    const q = qIndex[v.questionId] || {};
    rows.push([v.apt, a.name || '', a.coef || '', q.text || ('#' + v.questionId), v.option, fmtLocal(v.votedAt)]);
  }
  sendCsv(res, 'votos.csv', rows);
});

function fmtLocal(iso) {
  try {
    return new Date(iso).toLocaleString('es-CO', { timeZone: 'America/Bogota' });
  } catch (e) { return iso; }
}

/* ============================================================ */

app.get('/admin', (req, res) => res.sendFile(path.join(__dirname, 'public', 'admin.html')));

app.listen(PORT, () => {
  console.log(`\n  Sistema de votación corriendo en  http://localhost:${PORT}`);
  console.log(`  Panel de votación:        http://localhost:${PORT}/`);
  console.log(`  Panel de administrador:   http://localhost:${PORT}/admin   (código: ${ADMIN_CODE})`);
  console.log(`  Base de datos:            ${store.DB_FILE}\n`);
});
