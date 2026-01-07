window.initHistorialCaja = function initHistorialCaja() {


// ===============================
// Helpers
// ===============================
const $ = (id) => document.getElementById(id);

function money(n) {
  const num = Number(n || 0);
  return num.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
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
// Rutas reales de TU backend
// ===============================
const URL_TURNOS = '/api/caja/turnos';
const URL_RESUMEN_TURNO = (turnoId) => `/api/caja/resumen/${turnoId}`;

// ===============================
// Render tabla turnos
// ===============================
async function cargarTurnos() {
  const tbody = $('tablaTurnos');
  tbody.innerHTML = `<tr><td colspan="7" class="small">Cargando...</td></tr>`;

  const turnos = await apiGet(URL_TURNOS);

  if (!Array.isArray(turnos) || turnos.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" class="small">No hay turnos para mostrar.</td></tr>`;
    return;
  }

  tbody.innerHTML = '';

  for (const t of turnos) {
    const id = t.id;
    const tipo_turno = t.tipo_turno || '-';
    const apertura = fmtDate(t.fecha_apertura);
    const cierre = fmtDate(t.fecha_cierre);
    const estado = t.estado || (t.fecha_cierre ? 'CERRADO' : 'ABIERTO');
    const inicial = money(t.monto_inicial);

    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${id}</td>
      <td>${tipo_turno}</td>
      <td>${apertura}</td>
      <td>${cierre}</td>
      <td>${estado}</td>
      <td style="text-align:right;">${inicial}</td>
      <td style="text-align:right;">
        <button class="btn" data-turno-id="${id}">Ver</button>
      </td>
    `;

    tr.querySelector('button').addEventListener('click', () => verDetalleTurno(id));
    tbody.appendChild(tr);
  }
}

// ===============================
// Detalle de turno
// ===============================
function renderTotalesPorMedio(totales) {
  if (!totales || totales.length === 0) {
    return `<div class="small">Sin pagos registrados en este turno.</div>`;
  }

  const rows = totales.map(x => {
    const medio = x.medio_pago || '-';
    const total = money(x.total || 0);
    return `<tr><td>${medio}</td><td style="text-align:right;">${total}</td></tr>`;
  }).join('');

  return `
    <table class="table" style="margin-top:10px;">
      <thead>
        <tr>
          <th>Medio</th>
          <th style="text-align:right;">Total</th>
        </tr>
      </thead>
      <tbody>
        ${rows}
      </tbody>
    </table>
  `;
}

function renderVentas(ventas) {
  if (!ventas || ventas.length === 0) {
    return `<div class="small">Sin ventas registradas en este turno.</div>`;
  }

  const rows = ventas.map(v => {
    const id = v.id;
    const fecha = fmtDate(v.fecha);
    const cliente = v.cliente_nombre || '-';
    const total = money(v.total);
    return `
      <tr>
        <td>${id}</td>
        <td>${fecha}</td>
        <td>${cliente}</td>
        <td style="text-align:right;">${total}</td>
      </tr>
    `;
  }).join('');

  return `
    <table class="table" style="margin-top:10px;">
      <thead>
        <tr>
          <th>Venta</th>
          <th>Fecha</th>
          <th>Cliente</th>
          <th style="text-align:right;">Total</th>
        </tr>
      </thead>
      <tbody>
        ${rows}
      </tbody>
    </table>
  `;
}

async function verDetalleTurno(turnoId) {
  const box = $('detalleTurno');
  box.innerHTML = `<div class="small">Cargando detalle del turno ${turnoId}...</div>`;

  try {
    const data = await apiGet(URL_RESUMEN_TURNO(turnoId));
    const turno = data.turno;
    const totales = data.totales_por_medio || [];
    const ventas = data.ventas || [];

    const html = `
      <div class="small">
        <strong>Turno #${turno.id}</strong> — <strong>${turno.tipo_turno}</strong> — <strong>${turno.estado}</strong>
      </div>

      <div class="small" style="margin-top:8px;">
        <strong>Apertura:</strong> ${fmtDate(turno.fecha_apertura)}<br/>
        <strong>Cierre:</strong> ${fmtDate(turno.fecha_cierre)}<br/>
        <strong>Inicial:</strong> ${money(turno.monto_inicial)}
      </div>

      <div style="margin-top:12px;">
        <h3 style="margin:10px 0 6px;">Totales por medio</h3>
        ${renderTotalesPorMedio(totales)}
      </div>

      <div style="margin-top:12px;">
        <h3 style="margin:10px 0 6px;">Ventas del turno</h3>
        ${renderVentas(ventas)}
      </div>
    `;

    box.innerHTML = html;
  } catch (err) {
    box.innerHTML = `<div class="small" style="color:#ff6a3d;">Error cargando detalle: ${err.message}</div>`;
  }
}

// ===============================
// Botón volver
// ===============================
function configurarVolver() {
  const btn = $('btnVolver');
  if (!btn) return;
  btn.addEventListener('click', () => {
    window.location.href = 'index.html';
  });
}

// ===============================
// Init
// ===============================
document.addEventListener('DOMContentLoaded', async () => {
  configurarVolver();

  try {
    await cargarTurnos();
  } catch (err) {
    $('tablaTurnos').innerHTML = `
      <tr>
        <td colspan="7" class="small" style="color:#ff6a3d;">
          Error cargando turnos: ${err.message}
        </td>
      </tr>
    `;
  }
});


};