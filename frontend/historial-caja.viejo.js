const API_TURNOS = 'http://localhost:3000/api/caja/turnos';
const API_RESUMEN_TURNO = (id) => `http://localhost:3000/api/caja/resumen/${id}`;

const $ = (id) => document.getElementById(id);

const tablaTurnos = $('tablaTurnos');
const detalleTurno = $('detalleTurno');
const btnVolver = $('btnVolver');

const money = (n) =>
  Number(n || 0).toLocaleString('es-AR', { style: 'currency', currency: 'ARS' });

function totalGeneral(totales) {
  return totales.reduce((acc, t) => acc + Number(t.total || 0), 0);
}

async function cargarTurnos() {
  const r = await fetch(API_TURNOS);
  const turnos = await r.json();

  tablaTurnos.innerHTML = '';

  if (!Array.isArray(turnos) || turnos.length === 0) {
    tablaTurnos.innerHTML = `<tr><td colspan="7" class="small">No hay turnos registrados</td></tr>`;
    return;
  }

  turnos.forEach(t => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${t.id}</td>
      <td>${t.tipo_turno}</td>
      <td>${t.fecha_apertura || '-'}</td>
      <td>${t.fecha_cierre || '-'}</td>
      <td>${t.estado}</td>
      <td style="text-align:right;">${money(t.monto_inicial)}</td>
      <td style="text-align:right;">
        <button class="btn" data-id="${t.id}" type="button">Ver</button>
      </td>
    `;
    tablaTurnos.appendChild(tr);
  });

  tablaTurnos.querySelectorAll('button[data-id]').forEach(b => {
    b.addEventListener('click', () => verDetalleTurno(b.dataset.id));
  });
}

async function verDetalleTurno(id) {
  detalleTurno.textContent = 'Cargando detalle...';

  try {
    const r = await fetch(API_RESUMEN_TURNO(id));
    const data = await r.json();

    if (!r.ok) {
      detalleTurno.textContent = data.error || 'No se pudo cargar el detalle.';
      return;
    }

    const tg = totalGeneral(data.totales_por_medio);

    const totalesHtml = (data.totales_por_medio || [])
      .map(x => `<div class="line"><span>${x.medio_pago}</span><span style="font-weight:700">${money(x.total)}</span></div>`)
      .join('') || `<div class="small">Sin pagos</div>`;

    const ventasHtml = (data.ventas || [])
      .map(v => `<tr><td>${v.fecha}</td><td>${v.cliente_nombre}</td><td style="text-align:right">${money(v.total)}</td></tr>`)
      .join('') || `<tr><td colspan="3" class="small">Sin ventas</td></tr>`;

    detalleTurno.innerHTML = `
      <div class="card" style="margin-bottom:12px;">
        <div class="line"><span>ID</span><span>${data.turno.id}</span></div>
        <div class="line"><span>Turno</span><span>${data.turno.tipo_turno}</span></div>
        <div class="line"><span>Estado</span><span>${data.turno.estado}</span></div>
        <div class="line"><span>Apertura</span><span>${data.turno.fecha_apertura || '-'}</span></div>
        <div class="line"><span>Cierre</span><span>${data.turno.fecha_cierre || '-'}</span></div>
        <div class="line"><span>Monto inicial</span><span>${money(data.turno.monto_inicial)}</span></div>
        <div class="line"><span>Total ingresos</span><span style="font-weight:800;">${money(tg)}</span></div>
      </div>

      <div class="grid" style="grid-template-columns:1fr 1fr; gap:12px;">
        <div class="card">
          <h2>Totales por medio</h2>
          ${totalesHtml}
        </div>

        <div class="card">
          <h2>Ventas</h2>
          <table class="table">
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Cliente</th>
                <th style="text-align:right;">Total</th>
              </tr>
            </thead>
            <tbody>
              ${ventasHtml}
            </tbody>
          </table>
        </div>
      </div>
    `;

  } catch (e) {
    detalleTurno.textContent = 'Error de conexión con el backend.';
  }
}

btnVolver.addEventListener('click', () => {
  window.location.href = './index.html';
});

cargarTurnos();

