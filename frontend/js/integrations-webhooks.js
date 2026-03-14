// frontend/js/integrations-webhooks.js
// Integrations -> Webhooks (listado + acciones + historial)
//
// Backend requerido:
// - GET    /api/webhooks
// - PATCH  /api/webhooks/:id          body { enabled: true/false }
// - POST   /api/webhooks/:id/test
// - GET    /api/webhooks/:id/logs
//
// Recomendado (producto serio):
// - GET /api/webhooks/logs?limit=50

// ===============================
// Bridge a App (helpers globales)
// - Si App existe, lo usa (timeout + errores normalizados)
// - Si no existe, cae a fallback local
// ===============================
const __App = window.App || {};
const API_BASE = __App.API_BASE || 'http://localhost:3000/api';

async function apiJSON(pathOrUrl, options = {}) {
  if (typeof __App.fetchJSON === 'function') {
    return __App.fetchJSON(pathOrUrl, options);
  }

  const url = String(pathOrUrl).startsWith('http')
    ? pathOrUrl
    : (pathOrUrl.startsWith('/api')
      ? pathOrUrl
      : (API_BASE + (pathOrUrl.startsWith('/') ? '' : '/') + pathOrUrl)
    );

  const res = await fetch(url, {
    headers: { 'Accept': 'application/json', ...(options.headers || {}) },
    ...options
  });

  const ct = (res.headers.get('content-type') || '').toLowerCase();
  const isJson = ct.includes('application/json');
  const body = isJson ? await res.json().catch(() => ({})) : await res.text().catch(() => '');

  if (!res.ok) {
    const msg =
      (body && typeof body === 'object' && (body.error || body.message)) ? (body.error || body.message)
        : (typeof body === 'string' && body.trim() ? body : `HTTP ${res.status}`);
    throw new Error(msg);
  }

  return body;
}

function esc(s) {
  if (typeof __App.escapeHtml === 'function') return __App.escapeHtml(s);
  return String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

(function () {
  const API_WEBHOOKS = '/api/webhooks';
  const API_LOGS = '/api/webhooks/logs?limit=50';

  let openLogsWebhookId = null;
  let openLogsWebhookName = '';

  function $(id) {
    return document.getElementById(id);
  }

  function safeJsonParse(s, fallback) {
    try { return JSON.parse(s); } catch { return fallback; }
  }

  function truncateMiddle(str, max = 46) {
    const s = String(str || '');
    if (s.length <= max) return s;
    const keep = Math.floor((max - 3) / 2);
    return s.slice(0, keep) + '...' + s.slice(-keep);
  }

  // DD/MM/YYYY o DD/MM/YYYY HH:mm
  function formatFechaAR(value, withTime = false) {
    if (!value) return '—';

    const d = new Date(String(value).replace(' ', 'T'));
    if (isNaN(d.getTime())) return String(value);

    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();

    if (!withTime) return `${dd}/${mm}/${yyyy}`;

    const hh = String(d.getHours()).padStart(2, '0');
    const min = String(d.getMinutes()).padStart(2, '0');

    return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
  }

  function parseSqliteDate(value) {
    // acepta "YYYY-MM-DD HH:mm:ss" y variantes
    if (!value) return null;
    const d = new Date(String(value).replace(' ', 'T'));
    if (isNaN(d.getTime())) return null;
    return d;
  }

  function badgeHtml(enabled) {
    if (!enabled) return `<span class="badge badgeOff">Disabled</span>`;
    return `<span class="badge badgeOk">OK</span>`;
  }

  function statusBadgeLog(status, httpStatus) {
    const st = String(status || '').toLowerCase();
    if (st === 'success') return `<span class="badge badgeOk">success</span>`;
    if (httpStatus) return `<span class="badge badgeFail">failed</span>`;
    return `<span class="badge badgeFail">failed</span>`;
  }

  function eventsChipsHtml(events) {
    const arr = Array.isArray(events) ? events : [];
    if (!arr.length) return `<span class="small" style="color:var(--muted2);">—</span>`;
    const show = arr.slice(0, 3);
    const more = arr.length - show.length;
    const chips = show.map(e => `<span class="chip">${esc(e)}</span>`).join('');
    return chips + (more > 0 ? `<span class="chip chipMore">+${more}</span>` : '');
  }

  async function loadWebhooks() {
    const rows = await apiJSON(API_WEBHOOKS);
    return Array.isArray(rows) ? rows : [];
  }

  async function tryLoadLogs() {
    try {
      const rows = await apiJSON(API_LOGS);
      return Array.isArray(rows) ? rows : [];
    } catch {
      return null;
    }
  }

  function setMetaHtml(html) {
    const meta = $('webhooksMeta');
    if (!meta) return;
    meta.innerHTML = html;
  }

  function setMetaText(text) {
    const meta = $('webhooksMeta');
    if (!meta) return;
    meta.textContent = text;
  }

  function setEmpty(text) {
    const empty = $('webhooksEmpty');
    if (!empty) return;
    empty.style.display = 'flex';
    empty.textContent = text;
    const table = $('webhooksTable');
    if (table) table.style.display = 'none';
  }

  function clearEmpty() {
    const empty = $('webhooksEmpty');
    if (empty) empty.style.display = 'none';
    const table = $('webhooksTable');
    if (table) table.style.display = 'table';
  }

  function renderStats(webhooks, logs) {
    const activos = webhooks.filter(w => !!w.enabled).length;

    $('statActivos').textContent = String(activos);
    $('statActivosHint').textContent = `de ${webhooks.length} configurados`;

    if (!Array.isArray(logs)) {
      $('statUltimo').textContent = '—';
      $('statUltimoHint').textContent = 'Logs no disponibles';
      $('statFallos').textContent = '—';
      $('statFallosHint').textContent = 'Logs no disponibles';
      return;
    }

    // Último log (ya viene ordenado DESC en el endpoint)
    const last = logs[0];

    if (last) {
      const isOk = String(last.status || '').toLowerCase() === 'success';
      const when = formatFechaAR(last.created_at, true);

      $('statUltimo').textContent = when;
      $('statUltimoHint').textContent = `${isOk ? 'OK' : 'Error'} • ${last.event || '—'} • HTTP ${last.http_status ?? '-'}`;
    } else {
      $('statUltimo').textContent = '—';
      $('statUltimoHint').textContent = 'Sin envíos aún';
    }

    // Fallos últimos 7 días (por created_at)
    const now = new Date();
    const cutoff = new Date(now.getTime() - (7 * 24 * 60 * 60 * 1000));

    let fail7d = 0;
    for (const l of logs) {
      const st = String(l.status || '').toLowerCase();
      const d = parseSqliteDate(l.created_at);
      if (!d) continue;
      if (d < cutoff) continue;
      if (st !== 'success') fail7d++;
    }

    $('statFallos').textContent = String(fail7d);
    $('statFallosHint').textContent = 'últimos 7 días';
  }

  function wireMetaVerEventosButton() {
    // Si tu integrations.html tiene un modal con id="dlgEventos", lo usamos.
    // Si no existe, el botón no rompe nada.
    const dlg = $('dlgEventos');
    const btn = $('btnVerEventos');

    if (btn) {
      btn.onclick = () => {
        if (dlg && typeof dlg.showModal === 'function') {
          renderEventosWebhooks();
          dlg.showModal();
        } else {
          // fallback: al menos copiables en la misma pantalla
          renderEventosWebhooks();
          alert('No encontré el modal de eventos (dlgEventos). Igual te rendericé la lista si existe el contenedor.');
        }
      };
    }
  }

  function renderMetaHeader(webhooksCount) {
    // Reemplaza "X webhook(s)" por un botón "Ver eventos" como pediste.
    // Requiere que en integrations.html exista un botón con id="btnVerEventos".
    const btnExists = !!$('btnVerEventos');

    if (btnExists) {
      setMetaHtml(`
        <div class="row" style="justify-content:space-between; align-items:center; gap:10px;">
          <div class="small" style="color:var(--muted2);">${webhooksCount} webhook(s)</div>
          <button id="btnVerEventos" class="btn btnTiny" type="button">Ver eventos</button>
        </div>
      `);
      wireMetaVerEventosButton();
      return;
    }

    // Si no existe el botón en HTML, caemos al texto normal
    setMetaText(`${webhooksCount} webhook(s)`);
  }

  function renderTable(webhooks) {
    const tbody = $('webhooksTbody');
    if (!tbody) return;

    tbody.innerHTML = '';
    renderMetaHeader(webhooks.length);

    if (!webhooks.length) {
      setEmpty('No hay webhooks configurados todavía.');
      return;
    }

    clearEmpty();

    for (const w of webhooks) {
      const events = Array.isArray(w.events) ? w.events : safeJsonParse(w.events_json || '[]', []);

      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>
          <div style="font-weight:850;">${esc(w.name || '(sin nombre)')}</div>
          <div class="small">ID ${esc(w.id)}</div>
        </td>

        <td>
          <div class="urlRow">
            <span class="urlText" title="${esc(w.url || '')}">${esc(truncateMiddle(w.url || ''))}</span>
            <button class="btn btnTiny" data-copy-url="${esc(w.url || '')}" type="button">Copiar</button>
          </div>
        </td>

        <td><div class="chipsRow">${eventsChipsHtml(events)}</div></td>

        <td>${badgeHtml(!!w.enabled)}</td>

        <td>
          <div class="row" style="gap:8px; flex-wrap:wrap;">
            <button class="btn btnTiny" data-action="history" data-id="${esc(w.id)}" data-name="${esc(w.name || '')}" type="button">Historial</button>
            <button class="btn btnTiny" data-action="test" data-id="${esc(w.id)}" type="button">Test</button>
            <button class="btn btnTiny" data-action="toggle" data-id="${esc(w.id)}" data-enabled="${w.enabled ? '1' : '0'}" type="button">
              ${w.enabled ? 'Desactivar' : 'Activar'}
            </button>
          </div>
        </td>
      `;
      tbody.appendChild(tr);
    }

    // Copiar URL
    tbody.querySelectorAll('[data-copy-url]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const url = btn.getAttribute('data-copy-url') || '';
        try {
          await navigator.clipboard.writeText(url);
          btn.textContent = 'Copiado';
          setTimeout(() => (btn.textContent = 'Copiar'), 800);
        } catch {
          alert('No pude copiar al portapapeles. Copiala manualmente.');
        }
      });
    });

    // Historial
    tbody.querySelectorAll('[data-action="history"]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-id');
        const name = btn.getAttribute('data-name') || '';
        if (!id) return;
        await openWebhookLogs(id, name);
      });
    });

    // Test
    tbody.querySelectorAll('[data-action="test"]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-id');
        if (!id) return;

        btn.disabled = true;
        const old = btn.textContent;
        btn.textContent = 'Enviando...';

        try {
          await apiJSON(`${API_WEBHOOKS}/${id}/test`, { method: 'POST' });
          btn.textContent = 'OK';
          setTimeout(() => (btn.textContent = old), 900);
          await refresh();
        } catch (e) {
          alert('Error enviando test:\n' + (e?.message || e));
          btn.textContent = old;
        } finally {
          btn.disabled = false;
        }
      });
    });

    // Toggle enabled
    tbody.querySelectorAll('[data-action="toggle"]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-id');
        const enabledNow = btn.getAttribute('data-enabled') === '1';
        const next = !enabledNow;
        if (!id) return;

        btn.disabled = true;
        btn.textContent = next ? 'Activando...' : 'Desactivando...';

        try {
          await apiJSON(`${API_WEBHOOKS}/${id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ enabled: next })
          });
          await refresh();
        } catch (e) {
          alert('Error actualizando webhook:\n' + (e?.message || e));
        } finally {
          btn.disabled = false;
        }
      });
    });
  }

  // Modal eventos
  function renderEventosWebhooks() {
    const el = $('eventosList');
    if (!el) return;

    const eventos = [
      { key: 'venta.created', label: 'Venta creada' },
      { key: 'venta.updated', label: 'Venta actualizada' },
      { key: 'caja.opened', label: 'Caja abierta' },
      { key: 'caja.closed', label: 'Caja cerrada' },
      { key: 'pedido_senado.created', label: 'Pedido señado creado' },
      { key: 'webhook.test', label: 'Evento de prueba' }
    ];

    el.innerHTML = '';

    for (const ev of eventos) {
      const btn = document.createElement('button');
      btn.className = 'pill';
      btn.type = 'button';
      btn.innerHTML = `<strong>${esc(ev.key)}</strong> <span class="small" style="margin-left:6px;">${esc(ev.label)}</span>`;
      btn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(ev.key);
          btn.classList.add('active');
          setTimeout(() => btn.classList.remove('active'), 650);
        } catch {
          alert('No pude copiar. Copialo manualmente:\n' + ev.key);
        }
      });
      el.appendChild(btn);
    }
  }

  async function openWebhookLogs(id, name) {
    openLogsWebhookId = id;
    openLogsWebhookName = name || '';

    const dlg = $('dlgLogs');
    if (!dlg) return;

    $('logsTitle').textContent = `Historial — ${openLogsWebhookName || 'Webhook'}`;
    $('logsSubtitle').textContent = `Webhook ID ${id}`;
    $('logsMeta').textContent = 'Cargando...';

    $('logsEmpty').style.display = 'none';
    $('logsTbody').innerHTML = '';

    dlg.showModal();
    await loadAndRenderWebhookLogs();
  }

  async function loadAndRenderWebhookLogs() {
    if (!openLogsWebhookId) return;

    const tbody = $('logsTbody');
    const empty = $('logsEmpty');
    const meta = $('logsMeta');

    try {
      const rows = await apiJSON(`${API_WEBHOOKS}/${openLogsWebhookId}/logs`);
      const logs = Array.isArray(rows) ? rows : [];

      meta.textContent = `${logs.length} registro(s)`;
      tbody.innerHTML = '';

      if (!logs.length) {
        empty.style.display = 'flex';
        return;
      }

      empty.style.display = 'none';

      for (const l of logs) {
        const tr = document.createElement('tr');

        const created = formatFechaAR(l.created_at, true);
        const ev = l.event || '—';
        const st = l.status || '—';
        const http = (l.http_status === null || l.http_status === undefined) ? '—' : String(l.http_status);
        const dur = (l.duration_ms === null || l.duration_ms === undefined) ? '—' : `${l.duration_ms} ms`;
        const att = (l.attempts === null || l.attempts === undefined) ? '—' : String(l.attempts);

        const errRaw = l.last_error;
        const err = (errRaw === null || errRaw === undefined || String(errRaw).trim() === '') ? '—' : String(errRaw);

        tr.innerHTML = `
          <td class="mono">${esc(created)}</td>
          <td><span class="chip">${esc(ev)}</span></td>
          <td>${statusBadgeLog(st, l.http_status)}</td>
          <td class="mono">${esc(http)}</td>
          <td class="mono">${esc(dur)}</td>
          <td class="mono">${esc(att)}</td>
          <td title="${esc(err)}">${esc(err.length > 70 ? err.slice(0, 70) + '…' : err)}</td>
        `;

        tbody.appendChild(tr);
      }
    } catch (e) {
      meta.textContent = 'Error cargando logs';
      tbody.innerHTML = '';
      empty.style.display = 'flex';
      empty.textContent = 'No se pudieron cargar logs. Revisá el backend.';
    }
  }

  async function refresh() {
    setMetaText('Cargando...');
    try {
      const [webhooks, logs] = await Promise.all([loadWebhooks(), tryLoadLogs()]);
      renderStats(webhooks, logs);
      renderTable(webhooks);
    } catch {
      setMetaText('No se pudo cargar.');
      setEmpty('No se pudo cargar webhooks. Revisá que el backend esté corriendo.');
    }
  }

  async function initIntegrationsWebhooks() {
    await refresh();
  }

  // Para botón “Refrescar” dentro del modal
  async function refreshOpenWebhookLogs() {
    await loadAndRenderWebhookLogs();
  }

  window.initIntegrationsWebhooks = initIntegrationsWebhooks;
  window.renderEventosWebhooks = renderEventosWebhooks;
  window.refreshOpenWebhookLogs = refreshOpenWebhookLogs;
})();
