// frontend/caja.js

// Helpers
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

async function apiPost(url, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {})
  });
  const dataTxt = await res.text().catch(() => '');
  let data;
  try { data = dataTxt ? JSON.parse(dataTxt) : null; } catch { data = dataTxt; }

  if (!res.ok) {
    const msg = (data && data.error) ? data.error : `HTTP ${res.status}`;
    throw new Error(msg);
  }
  return data;
}

// Endpoints (tuyos)
const URL_RESUMEN = '/api/caja/resumen';
const URL_MOVS_ACTIVO = '/api/caja/movimientos/activo';
const URL_EGRESO = '/api/caja/egreso';

function renderTotalesPagos(pagos, totalEgresos = 0) {
  const box = $('totalesPagos');

  let efectivoVentas = 0;
  let html = '';

  // Procesar pagos si existen
  if (pagos && pagos.length > 0) {
    pagos.forEach(p => {
      const medio = (p.medio_pago || '').toUpperCase();
      const total = Number(p.total || 0);

      if (medio === 'EFECTIVO') {
        efectivoVentas = total;
      } else {
        html += `
          <div class="line">
            <span>${medio}</span>
            <span>${money(total)}</span>
          </div>
        `;
      }
    });
  }

  // Calcular efectivo neto (aunque no haya ventas)
  const efectivoNeto = efectivoVentas - Number(totalEgresos || 0);

  html += `
    <div class="line">
      <span>EFECTIVO (neto)</span>
      <span>${money(efectivoNeto)}</span>
    </div>
  `;

  // Mostrar egresos si hay
  if (totalEgresos > 0) {
    html += `
      <div class="line small">
        <span>Egresos</span>
        <span>− ${money(totalEgresos)}</span>
      </div>
    `;
  }

  // Si no hubo ni pagos ni egresos
  if ((!pagos || pagos.length === 0) && totalEgresos === 0) {
    html = `<div class="small">Sin movimientos en el turno.</div>`;
  }

  box.innerHTML = html;
}

function renderVentas(ventas) {
  const tbody = $('tablaVentas');

  if (!ventas || ventas.length === 0) {
    tbody.innerHTML = `<tr><td colspan="3" class="small">No hay ventas en este turno.</td></tr>`;
    return;
  }

  tbody.innerHTML = ventas.map(v => `
    <tr>
      <td>${fmtDate(v.fecha)}</td>
      <td>${v.cliente_nombre || '-'}</td>
      <td style="text-align:right;">${money(v.total)}</td>
    </tr>
  `).join('');
}

function renderEgresos(movs) {
  const tbody = $('tablaEgresos');

  if (!movs || movs.length === 0) {
    tbody.innerHTML = `<tr><td colspan="3" class="small">No hay egresos registrados.</td></tr>`;
    return;
  }

  // Por ahora solo EGRESO, pero filtramos igual por seguridad
  const egresos = movs.filter(m => m.tipo === 'EGRESO');

  if (egresos.length === 0) {
    tbody.innerHTML = `<tr><td colspan="3" class="small">No hay egresos registrados.</td></tr>`;
    return;
  }

  tbody.innerHTML = egresos.map(e => `
    <tr>
      <td>${fmtDate(e.fecha)}</td>
      <td>${e.motivo || '-'}</td>
      <td style="text-align:right;">${money(e.monto)}</td>
    </tr>
  `).join('');
}

async function cargarResumen() {
  const data = await apiGet(URL_RESUMEN);

  const t = data.turno;

  $('turnoInfo').textContent = `Turno #${t.id} — ${t.tipo_turno} — ABIERTO`;
  $('turnoTipo').textContent = t.tipo_turno || '–';
  $('turnoApertura').textContent = fmtDate(t.fecha_apertura);
  $('turnoInicial').textContent = money(t.monto_inicial);

  renderTotalesPagos(data.totales_por_medio || [], data.total_egresos || 0);
  renderVentas(data.ventas || []);
}

async function cargarEgresos() {
  const data = await apiGet(URL_MOVS_ACTIVO);
  renderEgresos(data.movimientos || []);
}

function setMsg(text, isError = false) {
  const el = $('egresoMsg');
  if (!el) return;
  el.textContent = text || '';
  el.style.color = isError ? '#ff6a3d' : '';
}

async function registrarEgreso() {
  const montoRaw = $('egresoMonto').value;
  const motivoRaw = $('egresoMotivo').value;

  const monto = Number(montoRaw);
  const motivo = (motivoRaw || '').trim();

  if (!monto || monto <= 0) {
    setMsg('El monto debe ser mayor a 0.', true);
    return;
  }
  if (!motivo) {
    setMsg('El motivo es obligatorio.', true);
    return;
  }

  setMsg('Registrando egreso...', false);

  await apiPost(URL_EGRESO, { monto, motivo });

  // limpiar
  $('egresoMonto').value = '';
  $('egresoMotivo').value = '';

  setMsg('Egreso registrado.', false);

  // refrescar paneles
  await cargarEgresos();
  await cargarResumen();
}

function configurarVolver() {
  const btn = $('btnVolver');
  if (!btn) return;
  btn.addEventListener('click', () => {
    window.location.href = 'index.html';
  });
}

function configurarBtnEgreso() {
  const btn = $('btnRegistrarEgreso');
  if (!btn) return;

  btn.addEventListener('click', async () => {
    try {
      await registrarEgreso();
    } catch (err) {
      setMsg(err.message || 'Error registrando egreso', true);
    }
  });
}

// INIT
document.addEventListener('DOMContentLoaded', async () => {
  configurarVolver();
  configurarBtnEgreso();

  try {
    await cargarResumen();
    await cargarEgresos();
    setMsg('', false);
  } catch (err) {
    // si no hay turno abierto, mostrar mensaje claro y enviar a abrir caja
    alert('No hay turno de caja abierto. Primero abrí la caja.');
    window.location.href = 'abrir-caja.html';
  }
});
