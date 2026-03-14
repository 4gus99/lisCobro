// frontend/js/historial-caja.js
// Se inicializa llamando: window.initHistorialCaja()
// (No usamos DOMContentLoaded acá porque el HTML se inyecta dinámicamente)

(function () {
  let __initedHistorialCaja = false;

  // ===============================
  // Bridge a App (helpers globales)
  // - Si App existe, lo usa (timeout + errores normalizados)
  // - Si no existe, fallback local
  // ===============================
  const __App = window.App || {};
  const API_BASE = __App.API_BASE || 'http://localhost:3000/api';

  function $(id) {
    return document.getElementById(id);
  }

  function esc(s) {
    if (typeof __App.escapeHtml === 'function') return __App.escapeHtml(s);
    return String(s || '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#039;');
  }

  function money(n) {
    if (typeof __App.formatMoney === 'function') return __App.formatMoney(n);
    const num = Number(n || 0);
    return num.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function fmtDate(value) {
    if (typeof __App.formatFechaHoraAR === 'function') return __App.formatFechaHoraAR(value);
    if (!value) return '-';
    const d = new Date(String(value).replace(' ', 'T'));
    if (isNaN(d.getTime())) return String(value);
    return d.toLocaleString('es-AR');
  }

  async function apiJSON(pathOrUrl, options = {}) {
    // Preferimos App.fetchJSON si existe (tiene timeout + buen error handling)
    if (typeof __App.fetchJSON === 'function') {
      return __App.fetchJSON(pathOrUrl, options);
    }

    // Fallback local
    const url = String(pathOrUrl).startsWith('http')
      ? String(pathOrUrl)
      : (String(pathOrUrl).startsWith('/api')
        ? String(pathOrUrl)
        : (API_BASE + (String(pathOrUrl).startsWith('/') ? '' : '/') + String(pathOrUrl))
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
        (body && typeof body === 'object' && (body.error || body.message))
          ? (body.error || body.message)
          : (typeof body === 'string' && body.trim() ? body : `HTTP ${res.status}`);
      throw new Error(`${options.method || 'GET'} ${url} -> ${res.status} - ${msg}`);
    }

    return body;
  }

  window.initHistorialCaja = async function initHistorialCaja() {
    if (__initedHistorialCaja) return;
    __initedHistorialCaja = true;

    // ===============================
    // Rutas backend
    // ===============================
    const URL_TURNOS = '/api/caja/turnos';
    const URL_RESUMEN_TURNO = (id) => `/api/caja/resumen/${id}`;

    // ===============================
    // Botón volver
    // ===============================
    function configurarVolver() {
      const btnVolver = $('btnVolver');
      if (!btnVolver) return;

      // onclick para evitar duplicar listeners
      btnVolver.onclick = () => {
        window.location.href = './dashboard.html';
      };
    }

    // ===============================
    // Render helpers: detalle
    // ===============================
    function renderTotalesPorMedio(totales) {
      if (!Array.isArray(totales) || totales.length === 0) {
        return `<div class="small" style="opacity:.85;">Sin totales por medio.</div>`;
      }

      const rows = totales.map(t => {
        const medio = esc(String(t.medio_pago || '').toUpperCase() || '-');
        const total = money(t.total);
        return `
          <div class="line">
            <span>${medio}</span>
            <span>$${total}</span>
          </div>
        `;
      }).join('');

      return `
        <div class="card" style="margin-top:10px;">
          <h2 style="margin:0 0 10px;">Totales por medio</h2>
          ${rows}
        </div>
      `;
    }

    function renderVentasDetalle(ventas) {
      if (!Array.isArray(ventas) || ventas.length === 0) {
        return `
          <div class="card" style="margin-top:10px;">
            <h2 style="margin:0 0 10px;">Ventas</h2>
            <div class="small" style="opacity:.85;">No hay ventas en este turno.</div>
          </div>
        `;
      }

      const rows = ventas.slice(0, 50).map(v => `
        <tr>
          <td>${fmtDate(v.fecha)}</td>
          <td>${esc(v.cliente_nombre || '-')}</td>
          <td style="text-align:right;">$${money(v.total)}</td>
        </tr>
      `).join('');

      const extra = ventas.length > 50
        ? `<div class="small" style="margin-top:8px; opacity:.75;">Mostrando 50 de ${ventas.length} ventas.</div>`
        : '';

      return `
        <div class="card" style="margin-top:10px;">
          <h2 style="margin:0 0 10px;">Ventas</h2>
          <table class="table">
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Cliente</th>
                <th style="text-align:right;">Total</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
          ${extra}
        </div>
      `;
    }

    function renderEgresosDetalle(movimientos) {
      const movs = Array.isArray(movimientos) ? movimientos : [];
      const egresos = movs.filter(m => m && m.tipo === 'EGRESO');

      if (egresos.length === 0) {
        return `
          <div class="card" style="margin-top:10px;">
            <h2 style="margin:0 0 10px;">Egresos</h2>
            <div class="small" style="opacity:.85;">No hay egresos en este turno.</div>
          </div>
        `;
      }

      const rows = egresos.slice(0, 80).map(e => `
        <tr>
          <td>${fmtDate(e.fecha)}</td>
          <td>${esc(e.motivo || '-')}</td>
          <td style="text-align:right;">$${money(e.monto)}</td>
        </tr>
      `).join('');

      const extra = egresos.length > 80
        ? `<div class="small" style="margin-top:8px; opacity:.75;">Mostrando 80 de ${egresos.length} egresos.</div>`
        : '';

      return `
        <div class="card" style="margin-top:10px;">
          <h2 style="margin:0 0 10px;">Egresos</h2>
          <table class="table">
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Motivo</th>
                <th style="text-align:right;">Monto</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
          ${extra}
        </div>
      `;
    }

    // ===============================
    // Detalle de turno
    // ===============================
    async function verDetalleTurno(id) {
      const box = $('detalleTurno');
      if (!box) return;

      box.innerHTML = `<div class="small">Cargando detalle...</div>`;

      try {
        const data = await apiJSON(URL_RESUMEN_TURNO(id), { method: 'GET' });
        const turno = data && data.turno;

        if (!turno) {
          box.innerHTML = `<div class="small" style="color:rgba(248,113,113,0.95);">Respuesta inválida: falta "turno".</div>`;
          return;
        }

        const estado = turno.estado || (turno.fecha_cierre ? 'CERRADO' : 'ABIERTO');

        const header = `
          <div class="card">
            <div class="small">
              <strong>Turno #${turno.id}</strong> — ${esc(turno.tipo_turno || '-') } — <strong>${esc(estado)}</strong>
            </div>

            <div class="small" style="margin-top:8px;">
              <div class="line"><span>Apertura</span><span>${fmtDate(turno.fecha_apertura)}</span></div>
              <div class="line"><span>Cierre</span><span>${fmtDate(turno.fecha_cierre)}</span></div>
              <div class="line"><span>Inicial</span><span>$${money(turno.monto_inicial)}</span></div>
              ${typeof data.total_egresos !== 'undefined'
                ? `<div class="line"><span>Total egresos</span><span>$${money(data.total_egresos)}</span></div>`
                : ''}
            </div>
          </div>
        `;

        const totales = renderTotalesPorMedio(data.totales_por_medio);
        const ventas = renderVentasDetalle(data.ventas);
        const egresos = renderEgresosDetalle(data.movimientos);

        box.innerHTML = `
          ${header}
          ${totales}
          ${ventas}
          ${egresos}
        `;
      } catch (e) {
        box.innerHTML = `<div class="small" style="color:rgba(248,113,113,0.95);">${esc(e.message)}</div>`;
      }
    }

    // ===============================
    // Tabla de turnos
    // ===============================
    async function cargarTurnos() {
      const tbody = $('tablaTurnos');
      if (!tbody) throw new Error('No existe #tablaTurnos (HTML no inyectado o IDs cambiados).');

      tbody.innerHTML = `<tr><td colspan="7" class="small">Cargando...</td></tr>`;

      const turnos = await apiJSON(URL_TURNOS, { method: 'GET' });

      if (!Array.isArray(turnos) || turnos.length === 0) {
        tbody.innerHTML = `<tr><td colspan="7" class="small">No hay turnos.</td></tr>`;
        return;
      }

      tbody.innerHTML = '';

      for (const t of turnos) {
        const estado = t.estado || (t.fecha_cierre ? 'CERRADO' : 'ABIERTO');

        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td>${t.id}</td>
          <td>${esc(t.tipo_turno || '-')}</td>
          <td>${fmtDate(t.fecha_apertura)}</td>
          <td>${fmtDate(t.fecha_cierre)}</td>
          <td>${esc(estado)}</td>
          <td style="text-align:right;">$${money(t.monto_inicial)}</td>
          <td style="text-align:right;">
            <button class="btn" type="button" data-id="${t.id}">Ver</button>
          </td>
        `;

        const btnVer = tr.querySelector('button[data-id]');
        if (btnVer) {
          btnVer.addEventListener('click', () => verDetalleTurno(t.id));
        }

        tbody.appendChild(tr);
      }
    }

    // ===============================
    // Arranque
    // ===============================
    configurarVolver();

    try {
      await cargarTurnos();
    } catch (e) {
      const tbody = $('tablaTurnos');
      if (tbody) {
        tbody.innerHTML = `
          <tr>
            <td colspan="7" class="small" style="color:rgba(248,113,113,0.95);">
              ${esc(e.message)}
            </td>
          </tr>
        `;
      } else {
        console.error(e);
      }
    }
  };
})();
