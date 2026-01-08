// frontend/js/historial-caja.js
// Se inicializa llamando: window.initHistorialCaja()
// (No usamos DOMContentLoaded acá porque el HTML se inyecta dinámicamente)

window.initHistorialCaja = async function initHistorialCaja() {
  // ===============================
  // Helpers
  // ===============================
  const $ = (id) => document.getElementById(id);

  function money(n) {
    const num = Number(n || 0);
    return num.toLocaleString('es-AR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  }

  function fmtDate(s) {
    if (!s) return '-';
    const d = new Date(s);
    if (isNaN(d.getTime())) return String(s);
    return d.toLocaleString('es-AR');
  }

  async function apiGet(url) {
    const res = await fetch(url);
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(`HTTP ${res.status} ${url} ${txt}`);
    }
    return res.json();
  }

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

    // Evita duplicar listeners si init se llama 2 veces por error
    btnVolver.onclick = () => {
      window.location.href = 'index.html';
    };
  }

  // ===============================
  // Detalle de turno
  // ===============================
  async function verDetalleTurno(id) {
    const box = $('detalleTurno');
    if (!box) return;

    box.innerHTML = `<div class="small">Cargando detalle...</div>`;

    try {
      const data = await apiGet(URL_RESUMEN_TURNO(id));
      const turno = data.turno;

      box.innerHTML = `
        <div class="small">
          <strong>Turno #${turno.id}</strong> — ${turno.tipo_turno}
        </div>

        <div class="small" style="margin-top:6px;">
          <strong>Apertura:</strong> ${fmtDate(turno.fecha_apertura)}<br>
          <strong>Cierre:</strong> ${fmtDate(turno.fecha_cierre)}<br>
          <strong>Inicial:</strong> ${money(turno.monto_inicial)}
        </div>
      `;
    } catch (e) {
      box.innerHTML = `<div class="small" style="color:#f87171;">${e.message}</div>`;
    }
  }

  // ===============================
  // Tabla de turnos
  // ===============================
  async function cargarTurnos() {
    const tbody = $('tablaTurnos');
    if (!tbody) throw new Error('No existe #tablaTurnos (HTML no inyectado o IDs cambiados).');

    tbody.innerHTML = `<tr><td colspan="7" class="small">Cargando...</td></tr>`;

    const turnos = await apiGet(URL_TURNOS);

    if (!Array.isArray(turnos) || turnos.length === 0) {
      tbody.innerHTML = `<tr><td colspan="7" class="small">No hay turnos.</td></tr>`;
      return;
    }

    tbody.innerHTML = '';

    for (const t of turnos) {
      const tr = document.createElement('tr');

      tr.innerHTML = `
        <td>${t.id}</td>
        <td>${t.tipo_turno || '-'}</td>
        <td>${fmtDate(t.fecha_apertura)}</td>
        <td>${fmtDate(t.fecha_cierre)}</td>
        <td>${t.estado || (t.fecha_cierre ? 'CERRADO' : 'ABIERTO')}</td>
        <td style="text-align:right;">${money(t.monto_inicial)}</td>
        <td style="text-align:right;">
          <button class="btn" type="button">Ver</button>
        </td>
      `;

      const btnVer = tr.querySelector('button');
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
          <td colspan="7" class="small" style="color:#f87171;">
            ${e.message}
          </td>
        </tr>
      `;
    } else {
      console.error(e);
    }
  }
};
