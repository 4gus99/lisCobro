// frontend/caja.js
// Regla CLAVE: este archivo NO usa DOMContentLoaded.
// Se inicializa llamando window.initCaja() DESPUÉS de inyectar el HTML.

(function () {
  let __initedCaja = false;

  window.initCaja = async function initCaja() {
    if (__initedCaja) return;
    __initedCaja = true;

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
      const res = await fetch(url, { method: 'GET' });
      const contentType = (res.headers.get('content-type') || '').toLowerCase();

      if (!res.ok) {
        let extra = '';
        try {
          if (contentType.includes('application/json')) {
            const j = await res.json().catch(() => ({}));
            extra = j && (j.error || j.message) ? ` - ${j.error || j.message}` : '';
          } else {
            const t = await res.text().catch(() => '');
            extra = t ? ` - ${t}` : '';
          }
        } catch (_) {}
        throw new Error(`GET ${url} -> ${res.status}${extra}`);
      }

      if (contentType.includes('application/json')) return res.json();
      return res.text();
    }

    async function apiPost(url, body) {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body || {})
      });

      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      let data = null;

      try {
        if (contentType.includes('application/json')) data = await res.json();
        else data = await res.text();
      } catch (_) {
        data = null;
      }

      if (!res.ok) {
        const msg =
          (data && typeof data === 'object' && (data.error || data.message))
            ? (data.error || data.message)
            : `HTTP ${res.status}`;
        throw new Error(msg);
      }

      return data;
    }

    // Endpoints
    const URL_RESUMEN = '/api/caja/resumen';
    const URL_MOVS_ACTIVO = '/api/caja/movimientos/activo';
    const URL_EGRESO = '/api/caja/egreso';

    // UI helpers
    function setMsg(text, isError = false) {
      const el = $('egresoMsg');
      if (!el) return;
      el.textContent = text || '';
      el.style.color = isError ? 'rgba(248,113,113,0.95)' : '';
    }

    function renderTotalesPagos(pagos, totalEgresos = 0) {
      const box = $('totalesPagos');
      if (!box) return;

      let efectivoVentas = 0;
      let html = '';

      if (Array.isArray(pagos) && pagos.length > 0) {
        for (const p of pagos) {
          const medio = String(p.medio_pago || '').toUpperCase();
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
        }
      }

      const efectivoNeto = Number(efectivoVentas) - Number(totalEgresos || 0);

      html += `
        <div class="line">
          <span>EFECTIVO (neto)</span>
          <span>${money(efectivoNeto)}</span>
        </div>
      `;

      if (Number(totalEgresos) > 0) {
        html += `
          <div class="line small">
            <span>Egresos</span>
            <span>− ${money(totalEgresos)}</span>
          </div>
        `;
      }

      if ((!Array.isArray(pagos) || pagos.length === 0) && Number(totalEgresos) === 0) {
        html = `<div class="small">Sin movimientos en el turno.</div>`;
      }

      box.innerHTML = html;
    }

    function renderVentas(ventas) {
      const tbody = $('tablaVentas');
      if (!tbody) return;

      if (!Array.isArray(ventas) || ventas.length === 0) {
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

      if (!Array.isArray(movs) || movs.length === 0) {
        tbody.innerHTML = `<tr><td colspan="3" class="small">No hay egresos registrados.</td></tr>`;
        return;
      }

      const egresos = movs.filter(m => m && m.tipo === 'EGRESO');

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

      // Esperado: { turno, totales_por_medio, total_egresos, ventas }
      const t = data && data.turno;
      if (!t) throw new Error('No hay turno abierto.');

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
      // Esperado: { movimientos: [...] }
      renderEgresos((data && data.movimientos) || []);
    }

    async function registrarEgreso() {
      const montoRaw = $('egresoMonto')?.value;
      const motivoRaw = $('egresoMotivo')?.value;

      const monto = Number(montoRaw);
      const motivo = String(motivoRaw || '').trim();

      if (!isFinite(monto) || monto <= 0) {
        setMsg('El monto debe ser mayor a 0.', true);
        return;
      }
      if (!motivo) {
        setMsg('El motivo es obligatorio.', true);
        return;
      }

      setMsg('Registrando egreso...', false);

      await apiPost(URL_EGRESO, { monto, motivo });

      const inMonto = $('egresoMonto');
      const inMotivo = $('egresoMotivo');
      if (inMonto) inMonto.value = '';
      if (inMotivo) inMotivo.value = '';

      setMsg('Egreso registrado.', false);

      await cargarEgresos();
      await cargarResumen();
    }

    function configurarVolver() {
      const btn = $('btnVolver');
      if (!btn) return;
      btn.onclick = () => {
        window.location.href = './dashboard.html';
      };
    }

    function configurarBtnEgreso() {
      const btn = $('btnRegistrarEgreso');
      if (!btn) return;

      btn.onclick = async () => {
        try {
          await registrarEgreso();
        } catch (err) {
          setMsg(err.message || 'Error registrando egreso', true);
        }
      };
    }

    // Arranque
    try {
      configurarVolver();
      configurarBtnEgreso();

      // Primer load
      await cargarResumen();
      await cargarEgresos();
      setMsg('', false);
    } catch (err) {
      // Si no hay turno abierto, respetamos tu UX: mandar a abrir caja.
      alert('No hay turno de caja abierto. Primero abrí la caja.');
      window.location.href = './abrir-caja.html';
    }
  };
})();
