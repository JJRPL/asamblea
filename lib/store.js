'use strict';
/*
 * Capa de almacenamiento.
 * Mantiene todo el estado en memoria y lo guarda en un archivo JSON
 * de forma sincrónica y atómica (escribe a un .tmp y luego renombra).
 * Node.js procesa una sola operación a la vez, así que las escrituras
 * no se pisan entre sí aunque voten muchos apartamentos al mismo tiempo.
 *
 * Sin dependencias nativas: no requiere compilación.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SEED_FILE = path.join(ROOT, 'data', 'apartments.json');
const DB_FILE = process.env.DB_PATH || path.join(ROOT, 'data', 'db.json');
const DATA_DIR = path.dirname(DB_FILE);

let state = null;

function seedState() {
  const seed = JSON.parse(fs.readFileSync(SEED_FILE, 'utf8'));
  const apartments = {};
  for (const a of seed) {
    apartments[a.apt] = {
      apt: a.apt,
      name: a.name || '',
      coef: typeof a.coef === 'number' ? a.coef : 0,
      code: null,
    };
  }
  return {
    apartments,
    questions: [],
    votes: [],
    meta: { codesGeneratedAt: null },
    nextQuestionId: 1,
  };
}

function load() {
  if (state) return state;
  try {
    if (fs.existsSync(DB_FILE)) {
      state = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
      // Reincorpora apartamentos nuevos del seed si se agregaron luego.
      const seed = JSON.parse(fs.readFileSync(SEED_FILE, 'utf8'));
      let changed = false;
      for (const a of seed) {
        if (!state.apartments[a.apt]) {
          state.apartments[a.apt] = { apt: a.apt, name: a.name || '', coef: a.coef || 0, code: null };
          changed = true;
        }
      }
      if (changed) save();
      return state;
    }
  } catch (e) {
    console.error('No se pudo leer la base de datos, se recrea desde el seed:', e.message);
  }
  state = seedState();
  save();
  return state;
}

function save() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tmp, DB_FILE); // renombrado atómico: evita archivos corruptos
}

/* ----------------------- Lecturas ----------------------- */

function apartmentsList() {
  return Object.values(load().apartments).sort((a, b) => a.apt.localeCompare(b.apt));
}

function totalCoef() {
  return apartmentsList().reduce((s, a) => s + (a.coef || 0), 0);
}

function getApartmentByCode(code) {
  if (!code) return null;
  const clean = String(code).trim();
  return apartmentsList().find((a) => a.code && a.code === clean) || null;
}

function questions() {
  return load().questions;
}

function getQuestion(id) {
  return load().questions.find((q) => q.id === Number(id)) || null;
}

function votesFor(apt) {
  return load().votes.filter((v) => v.apt === apt);
}

function hasVoted(apt, questionId) {
  return load().votes.some((v) => v.apt === apt && v.questionId === Number(questionId));
}

/* ----------------------- Escrituras ----------------------- */

function generateCodes() {
  const s = load();
  const used = new Set();
  // Genera códigos únicos de 5 dígitos (10000–99999) para cada apartamento.
  for (const apt of Object.values(s.apartments)) {
    let code;
    do {
      code = String(Math.floor(10000 + Math.random() * 90000));
    } while (used.has(code));
    used.add(code);
    apt.code = code;
  }
  s.meta.codesGeneratedAt = new Date().toISOString();
  save();
  return apartmentsList();
}

function addQuestion(text, options) {
  const s = load();
  const q = {
    id: s.nextQuestionId++,
    text: String(text).trim(),
    options: options.map((o) => String(o).trim()).filter(Boolean),
    status: 'open',
    createdAt: new Date().toISOString(),
  };
  s.questions.push(q);
  save();
  return q;
}

function setQuestionStatus(id, status) {
  const q = getQuestion(id);
  if (!q) return null;
  q.status = status === 'open' ? 'open' : 'closed';
  save();
  return q;
}

function deleteQuestion(id) {
  const s = load();
  const idx = s.questions.findIndex((q) => q.id === Number(id));
  if (idx === -1) return false;
  s.questions.splice(idx, 1);
  s.votes = s.votes.filter((v) => v.questionId !== Number(id));
  save();
  return true;
}

function recordVote(apt, questionId, option) {
  const s = load();
  const vote = {
    apt,
    questionId: Number(questionId),
    option: String(option),
    votedAt: new Date().toISOString(),
  };
  s.votes.push(vote);
  save();
  return vote;
}

module.exports = {
  load, save,
  apartmentsList, totalCoef, getApartmentByCode,
  questions, getQuestion, votesFor, hasVoted,
  generateCodes, addQuestion, setQuestionStatus, deleteQuestion, recordVote,
  DB_FILE,
};
