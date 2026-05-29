'use strict';
const $ = (id) => document.getElementById(id);
let ADMIN = sessionStorage.getItem('adminCode') || null;
let STATE = null;

/* ---------------- Login ---------------- */
async function tryLogin(code) {
  const r = await fetch('/api/admin/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code }),
  });
  return r.ok;
}
$('btn-login').addEventListener('click', doLogin);
$('admin-code').addEventListener('keydown', (e) => { if (e.key === 'Enter') doLogin(); });
async function doLogin() {
  const code = $('admin-code').value.trim();
  $('login-msg').innerHTML = '';
  if (!(await tryLogin(code))) {
    $('login-msg').innerHTML = '<div class="msg err">Código incorrecto.</div>';
    return;
  }
  ADMIN = code; sessionStorage.setItem('adminCode', code);
  enterPanel();
}
async function enterPanel() {
  $('login-view').classList.add('hidden');
  $('panel-view').classList.remove('hidden');
  await loadState();
}
$('btn-logout').addEventListener('click', () => { sessionStorage.removeItem('adminCode'); location.reload(); });
$('btn-refresh').addEventListener('click', loadState);

/* If we already have a stored code, verify and enter. */
(async () => { if (ADMIN && (await tryLogin(ADMIN))) enterPanel(); })();

/* ---------------- Fetch helpers ---------------- */
async function api(path, opts = {}) {
  opts.headers = Object.assign({ 'x-admin-code': ADMIN }, opts.headers || {});
  const r = await fetch(path, opts);
  if (r.status === 401) { sessionStorage.removeItem('adminCode'); location.reload(); throw new Error('401'); }
  return r;
}
async function loadState() {
  const r = await api('/api/admin/state');
  STATE = await r.json();
  renderStats(); renderCodes(); renderQuestions(); renderResults();
}

/* ---------------- Tabs ---------------- */
document.querySelectorAll('.tab[data-tab]').forEach((t) => {
  t.addEventListener('click', () => {
    document.querySelectorAll('.tab[data-tab]').forEach((x) => x.classList.remove('active'));
    t.classList.add('active');
    document.querySelectorAll('.tab-panel').forEach((p) => p.classList.add('hidden'));
    $('tab-' + t.dataset.tab).classList.remove('hidden');
  });
});

/* ---------------- Resumen ---------------- */
function renderStats() {
  const s = STATE.stats;
  const cards = [
    ['Apartamentos', s.totalApartments],
    ['Códigos generados', s.codesGenerated],
    ['Han votado (al menos 1)', s.votedAtLeastOne],
    ['Pendientes', s.pendingAtLeastOne],
    ['% participación', pct(s.totalApartments ? (s.votedAtLeastOne / s.totalApartments) * 100 : 0)],
    ['Preguntas (abiertas)', `${s.questionsTotal} (${s.questionsOpen})`],
  ];
  $('stat-grid').innerHTML = cards.map((c) =>
    `<div class="stat"><div class="n">${c[1]}</div><div class="l">${c[0]}</div></div>`).join('');
}

/* ---------------- Códigos ---------------- */
$('gen-codes').addEventListener('click', async () => {
  const hasCodes = STATE.stats.codesGenerated > 0;
  const warn = hasCodes
    ? 'Ya existen códigos. ¿Regenerar TODOS? Los códigos anteriores dejarán de funcionar (los votos ya registrados se conservan).'
    : '¿Generar un código único de 5 dígitos para cada apartamento?';
  if (!confirm(warn)) return;
  await api('/api/admin/generate-codes', { method: 'POST' });
  await loadState();
  alert('Códigos generados. Recuerda exportarlos y entregarlos a cada apartamento.');
});
$('code-search').addEventListener('input', renderCodes);
function renderCodes() {
  const info = STATE.stats.codesGeneratedAt
    ? 'Generados el ' + fmt(STATE.stats.codesGeneratedAt)
    : 'Aún no se han generado códigos.';
  $('codes-info').textContent = info;
  const term = ($('code-search').value || '').toLowerCase();
  const rows = STATE.apartments
    .filter((a) => !term || a.apt.toLowerCase().includes(term) || (a.name || '').toLowerCase().includes(term))
    .map((a) => `<tr>
      <td>${a.apt}</td><td>${esc(a.name)}</td><td>${a.coef}</td>
      <td class="code">${a.code || '—'}</td>
      <td>${a.answered}</td>
      <td class="muted">${a.lastVoteAt ? fmt(a.lastVoteAt) : '—'}</td></tr>`).join('');
  $('codes-body').innerHTML = rows || '<tr><td colspan="6" class="muted">Sin resultados.</td></tr>';
}

/* ---------------- Preguntas ---------------- */
function addOptField(value = '') {
  const div = document.createElement('div');
  div.className = 'opt-field';
  div.innerHTML = `<input type="text" value="${esc(value)}" placeholder="Opción" />
    <button title="Quitar" onclick="this.parentElement.remove()">✕</button>`;
  $('opt-fields').appendChild(div);
}
function resetQForm() {
  $('q-new-text').value = '';
  $('opt-fields').innerHTML = '';
  ['Sí', 'No'].forEach(addOptField);
  $('q-new-msg').innerHTML = '';
}
$('add-opt').addEventListener('click', () => addOptField());
$('create-q').addEventListener('click', async () => {
  const text = $('q-new-text').value.trim();
  const options = [...document.querySelectorAll('#opt-fields input')].map((i) => i.value.trim()).filter(Boolean);
  if (!text) { qmsg('Escribe el texto de la pregunta.', 'err'); return; }
  if (options.length < 2) { qmsg('Agrega al menos dos opciones.', 'err'); return; }
  const r = await api('/api/admin/questions', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, options }),
  });
  const data = await r.json();
  if (!r.ok) { qmsg(data.error || 'Error al crear.', 'err'); return; }
  resetQForm(); await loadState(); qmsg('Pregunta creada y abierta para votación.', 'ok');
});
function qmsg(t, type) { $('q-new-msg').innerHTML = `<div class="msg ${type}">${t}</div>`; }

function renderQuestions() {
  if (!STATE.questions.length) { $('questions-list').innerHTML = '<p class="muted">Aún no hay preguntas.</p>'; return; }
  $('questions-list').innerHTML = STATE.questions.map((q) => `
    <div class="q-block">
      <div class="section-head">
        <div><b>#${q.id} · ${esc(q.text)}</b>
          <div class="hint" style="margin-top:4px">${q.options.map((o) => esc(o.option)).join(' · ')}</div>
        </div>
        <span class="pill ${q.status === 'open' ? 'open' : 'closed'}">${q.status === 'open' ? 'Abierta' : 'Cerrada'}</span>
      </div>
      <div class="muted" style="font-size:13px;margin-bottom:10px">${q.voted} votos registrados · ${pct(q.participationByCoef)} del coeficiente</div>
      <div class="toolbar">
        ${q.status === 'open'
          ? `<button class="btn-danger btn-sm" onclick="setStatus(${q.id},'closed')">Cerrar votación</button>`
          : `<button class="btn-sm" onclick="setStatus(${q.id},'open')">Reabrir</button>`}
        <button class="btn-ghost btn-sm" onclick="delQuestion(${q.id})">Eliminar</button>
      </div>
    </div>`).join('');
}
window.setStatus = async (id, status) => {
  await api(`/api/admin/questions/${id}/status`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status }),
  });
  await loadState();
};
window.delQuestion = async (id) => {
  if (!confirm('¿Eliminar esta pregunta y TODOS sus votos? Esta acción no se puede deshacer.')) return;
  await api(`/api/admin/questions/${id}`, { method: 'DELETE' });
  await loadState();
};

/* ---------------- Resultados ---------------- */
function renderResults() {
  if (!STATE.questions.length) { $('results-list').innerHTML = '<div class="card"><p class="muted">Aún no hay preguntas para mostrar resultados.</p></div>'; return; }
  $('results-list').innerHTML = STATE.questions.map((q) => {
    const maxCoef = Math.max(0.0001, ...q.options.map((o) => o.coef));
    const opts = q.options.map((o) => `
      <div class="opt-row">
        <div class="top"><b>${esc(o.option)}</b><span>${o.count} aptos · ${o.coef}% coef. · <b>${o.pctCoef}%</b></span></div>
        <div class="bar"><span style="width:${(o.coef / maxCoef) * 100}%"></span></div>
      </div>`).join('');
    return `<div class="card">
      <div class="section-head">
        <h2 style="font-size:20px">#${q.id} · ${esc(q.text)}</h2>
        <span class="pill ${q.status === 'open' ? 'open' : 'closed'}">${q.status === 'open' ? 'Abierta' : 'Cerrada'}</span>
      </div>
      ${opts}
      <div class="stat-grid" style="margin-top:14px">
        <div class="stat"><div class="n">${q.voted}</div><div class="l">Votaron</div></div>
        <div class="stat"><div class="n">${q.pending}</div><div class="l">Pendientes</div></div>
        <div class="stat"><div class="n">${pct(q.participationByCount)}</div><div class="l">Particip. por apto</div></div>
        <div class="stat"><div class="n">${pct(q.participationByCoef)}</div><div class="l">Particip. por coeficiente</div></div>
      </div>
    </div>`;
  }).join('');
}

/* ---------------- Exportaciones ---------------- */
async function download(path, filename) {
  const r = await api(path);
  const blob = await r.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; document.body.appendChild(a); a.click();
  a.remove(); URL.revokeObjectURL(url);
}
$('exp-codes').addEventListener('click', () => download('/api/admin/export/codes.csv', 'codigos.csv'));
$('exp-codes2').addEventListener('click', () => download('/api/admin/export/codes.csv', 'codigos.csv'));
$('exp-votes').addEventListener('click', () => download('/api/admin/export/votes.csv', 'votos.csv'));

/* ---------------- Utils ---------------- */
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function pct(n) { return (Math.round(n * 10) / 10) + '%'; }
function fmt(iso) { try { return new Date(iso).toLocaleString('es-CO', { timeZone: 'America/Bogota' }); } catch (e) { return iso; } }

resetQForm();
