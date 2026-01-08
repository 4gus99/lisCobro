// frontend/caja.js

window.initCaja = async function initCaja() {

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
    if (!box) return;

    let efectivoVentas = 0;
    let html = '';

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

    const efectivoNeto = efectivoVentas - Number(totalEgresos || 0);

    html += `
      <div class="line">
        <span>EFECTIVO (neto)</span>
        <span>${money(efectivoNeto)}</span>
      </div>
    `;

    if (totalEgresos > 0) {
      html += `
        <div class="line small">
          <span>Egresos</span>
          <span>− ${money(totalEgresos)}</span>
        </div>
      `;
    }

    if ((!pagos || pagos.length === 0) && totalEgresos === 0) {
      html = `<div class="small">Sin movimientos en el turno.</div>`;
    }

    box.innerHTML = html;
  }

  function renderVentas(ventas) {
    const tbody = $('tablaVentas');
    if (!tbody) return;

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
    if (!tbody) return;

    if (!movs || movs.length === 0) {
      tbody.innerHTML = `<tr><td colspan="3" class="small">No hay egresos registrados.</td></tr>`;
      return;
    }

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

    const turnoInfo = $('turnoInfo');
    if (turnoInfo) turnoInfo.textContent = `Turno #${t.id} — ${t.tipo_turno} — ABIERTO`;

    if ($('turnoTipo')) $('turnoTipo').textContent = t.tipo_turno || '–';
    if ($('turnoApertura')) $('turnoApertura').textContent = fmtDate(t.fecha_apertura);
    if ($('turnoInicial')) $('turnoInicial').textContent = money(t.monto_inicial);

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
    const montoRaw = $('egresoMonto')?.value;
    const motivoRaw = $('egresoMotivo')?.value;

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

    if ($('egresoMonto')) $('egresoMonto').value = '';
    if ($('egresoMotivo')) $('egresoMotivo').value = '';

    setMsg('Egreso registrado.', false);

    await cargarEgresos();
    await cargarResumen();
  }

  function configurarVolver() {
    const btn = $('btnVolver');
    if (!btn) return;
    btn.addEventListener('click', () => {
      window.location.href = 'dashboard.html'; // o index.html si todavía lo usás como inicio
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

  // Arranque real
  try {
    configurarVolver();
    configurarBtnEgreso();
    await cargarResumen();
    await cargarEgresos();
    setMsg('', false);
  } catch (err) {
    alert('No hay turno de caja abierto. Primero abrí la caja.');
    window.location.href = 'abrir-caja.html';
  }
};
