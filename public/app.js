'use strict';
const $ = (id) => document.getElementById(id);
const show = (id) => $(id).classList.remove('hidden');
const hide = (id) => $(id).classList.add('hidden');

let current = { code: null, apartment: null, pending: [], selected: null };

function msg(el, text, type) {
  el.innerHTML = text ? `<div class="msg ${type}">${text}</div>` : '';
}

/* Paso 1 → consultar código */
$('code').addEventListener('input', (e) => {
  e.target.value = e.target.value.replace(/\D/g, '').slice(0, 5);
});
$('code').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('btn-lookup').click(); });

$('btn-lookup').addEventListener('click', async () => {
  const code = $('code').value.trim();
  msg($('lookup-msg'), '', '');
  if (code.length !== 5) { msg($('lookup-msg'), 'El código debe tener 5 dígitos.', 'err'); return; }
  $('btn-lookup').disabled = true;
  try {
    const r = await fetch('/api/lookup?code=' + encodeURIComponent(code));
    const data = await r.json();
    if (!r.ok) { msg($('lookup-msg'), data.error || 'Código no válido.', 'err'); return; }
    current.code = code;
    current.apartment = data.apartment;
    current.pending = data.pending;
    $('c-apt').textContent = 'Apto ' + data.apartment.apt;
    $('c-name').textContent = data.apartment.name;
    $('c-coef').textContent = data.apartment.coef + ' %';
    hide('step-code'); show('step-confirm');
  } catch (e) {
    msg($('lookup-msg'), 'No se pudo conectar. Revisa tu conexión.', 'err');
  } finally { $('btn-lookup').disabled = false; }
});

/* Paso 2 → confirmar */
$('btn-back').addEventListener('click', () => {
  hide('step-confirm'); show('step-code'); $('code').value = ''; $('code').focus();
});
$('btn-confirm').addEventListener('click', () => {
  hide('step-confirm');
  if (current.pending.length === 0) {
    showDone('Tu apartamento ya respondió todas las preguntas disponibles por ahora.');
  } else {
    show('step-question'); renderQuestion();
  }
});

/* Paso 3 → pregunta */
function renderQuestion() {
  current.selected = null;
  const q = current.pending[0];
  const total = current.pending.length;
  $('q-progress').textContent = total > 1 ? `Pregunta pendiente — quedan ${total}` : 'Pregunta';
  $('q-text').textContent = q.text;
  const wrap = $('q-options');
  wrap.innerHTML = '';
  q.options.forEach((opt) => {
    const div = document.createElement('div');
    div.className = 'option';
    div.innerHTML = `<span class="mark"></span><span>${escapeHtml(opt)}</span>`;
    div.addEventListener('click', () => {
      current.selected = opt;
      [...wrap.children].forEach((c) => c.classList.remove('sel'));
      div.classList.add('sel');
      $('btn-vote').disabled = false;
    });
    wrap.appendChild(div);
  });
  $('btn-vote').disabled = true;
  msg($('vote-msg'), '', '');
}

$('btn-vote').addEventListener('click', async () => {
  if (!current.selected) return;
  const q = current.pending[0];
  $('btn-vote').disabled = true;
  try {
    const r = await fetch('/api/vote', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: current.code, questionId: q.id, option: current.selected }),
    });
    const data = await r.json();
    if (!r.ok) { msg($('vote-msg'), data.error || 'No se pudo registrar el voto.', 'err'); $('btn-vote').disabled = false; return; }
    current.pending = data.pending;
    if (current.pending.length > 0) {
      msg($('vote-msg'), 'Voto registrado. Continúa con la siguiente pregunta.', 'ok');
      setTimeout(renderQuestion, 600);
    } else {
      hide('step-question');
      showDone('Has respondido todas las preguntas disponibles. Si más adelante se habilita una nueva pregunta, podrás volver a ingresar con el mismo código.');
    }
  } catch (e) {
    msg($('vote-msg'), 'No se pudo conectar. Intenta de nuevo.', 'err');
    $('btn-vote').disabled = false;
  }
});

/* Paso 4 → fin */
function showDone(text) {
  $('done-text').textContent = text;
  show('step-done');
}
$('btn-finish').addEventListener('click', () => location.reload());

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
$('code').focus();
