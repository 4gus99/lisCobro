// frontend/js/historial-ventas.js
// Historial de Ventas agrupado por día
// Reutiliza GET /api/ventas y GET /api/ventas/:id/pagos
// Compatible con layout.js + app.js + pos.css actuales

(function () {
  let __inited = false;

  const __App = window.App || {};
  const API = __App.API_BASE || 'http://localhost:3000/api';

  const $ = (id) => document.getElementById(id);

  async function apiJSON(pathOrUrl, options = {}) {
    if (typeof __App.fetchJSON === 'function') {
      return __App.fetchJSON(pathOrUrl, options);
    }

    const url = String(pathOrUrl).startsWith('http')
      ? String(pathOrUrl)
      : (String(pathOrUrl).startsWith('/api')
        ? String(pathOrUrl)
        : (API + (String(pathOrUrl).startsWith('/') ? '' : '/') + String(pathOrUrl))
      );

    const res = await fetch(url, {
      headers: { Accept: 'application/json', ...(options.headers || {}) },
      ...options
    });

    const ct = (res.headers.get('content-type') || '').toLowerCase();
    const isJson = ct.includes('application/json');

    if (!res.ok) {
      const body = isJson ? await res.json().catch(() => ({})) : await res.text().catch(() => '');
      const msg =
        body?.error ||
        body?.message ||
        (typeof body === 'string' ? body : '') ||
        `HTTP ${res.status}`;
      throw new Error(msg);
    }

    return isJson ? res.json() : res.text();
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
    const num = Number(n || 0);
    return num.toLocaleString('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
  }

  function parseMoneyInput(raw) {
    const s = String(raw ?? '').trim();
    if (!s) return 0;

    let x = s.replace(/\s+/g, '');

    if (x.includes(',')) {
      x = x.replace(/\./g, '').replace(',', '.');
    }

    const dots = (x.match(/\./g) || []).length;
    if (dots > 1) x = x.replace(/\./g, '');

    x = x.replace(/[^0-9.\-]/g, '');

    const n = Number(x);
    if (!Number.isFinite(n)) return 0;

    return Math.max(0, Math.round(n));
  }

  function normalizeMetodo(m) {
    return String(m || '').trim().toUpperCase();
  }

  function formatFecha(fechaRaw) {
    if (!fechaRaw) return '—';

    const d = new Date(fechaRaw);
    if (Number.isNaN(d.getTime())) return String(fechaRaw);

    return d.toLocaleString('es-AR', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  function formatSoloHora(fechaRaw) {
    if (!fechaRaw) return '—';

    const d = new Date(fechaRaw);
    if (Number.isNaN(d.getTime())) {
      return String(fechaRaw).slice(11, 16) || '—';
    }

    return d.toLocaleTimeString('es-AR', {
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  function getDateKey(fechaRaw) {
    if (!fechaRaw) return 'sin-fecha';

    const d = new Date(fechaRaw);
    if (Number.isNaN(d.getTime())) {
      return String(fechaRaw).slice(0, 10) || 'sin-fecha';
    }

    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');

    return `${yyyy}-${mm}-${dd}`;
  }

  function formatDiaLabel(dateKey) {
    if (!dateKey || dateKey === 'sin-fecha') return 'Fecha no disponible';

    const d = new Date(`${dateKey}T00:00:00`);
    if (Number.isNaN(d.getTime())) return dateKey;

    return d.toLocaleDateString('es-AR', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    });
  }

  function isDevuelta(v) {
    const estado = String(v?.estado || '').trim().toUpperCase();
    if (estado === 'DEVUELTA') return true;
    if (estado === 'DEVUELTO') return true;
    if (estado === 'ANULADA') return true;
    if (estado === 'CANCELADA') return true;

    if (Number(v?.total || 0) < 0) return true;

    return false;
  }

  function getEstadoVenta(v) {
    return isDevuelta(v) ? 'DEVUELTA' : 'COMPLETADA';
  }

  function getClienteVenta(v) {
    return v?.cliente_nombre || 'Consumidor final';
  }

  function setMsg(text, type = 'info') {
    const el = $('hvMsg');
    if (!el) return;

    el.textContent = text || '';
    el.style.display = text ? 'block' : 'none';
    el.className = `notice ${type}`.trim();
  }

  let ventas = [];
  let filtroTexto = '';
  let filtroEstado = 'TODOS';
  let filtroMedio = 'TODOS';
  const pagosCache = new Map();

  async function getPagosVenta(ventaId) {
    const id = Number(ventaId);
    if (!Number.isFinite(id) || id <= 0) return [];

    if (pagosCache.has(id)) return pagosCache.get(id) || [];

    const pagos = await apiJSON(`${API}/ventas/${id}/pagos`).catch(() => []);
    const arr = Array.isArray(pagos) ? pagos : [];
    pagosCache.set(id, arr);
    return arr;
  }

  async function ventaMatchMedioAsync(v) {
    const f = normalizeMetodo(filtroMedio);
    if (!f || f === 'TODOS') return true;

    const metodo = normalizeMetodo(v.metodo_pago);

    if (f === 'MIXTO') return metodo === 'MIXTO';

    if (metodo !== 'MIXTO') return metodo === f;

    const pagos = await getPagosVenta(v.id);
    return (pagos || []).some(p => {
      const medio = normalizeMetodo(p.medio_pago);
      const monto = parseMoneyInput(p.monto || 0);
      return monto > 0 && medio === f;
    });
  }

  function ventaMatchTexto(v) {
    const q = String(filtroTexto || '').trim().toLowerCase();
    if (!q) return true;

    const id = String(v?.id || '').toLowerCase();
    const cliente = String(getClienteVenta(v) || '').toLowerCase();
    const metodo = String(v?.metodo_pago || '').toLowerCase();
    const estado = String(getEstadoVenta(v) || '').toLowerCase();
    const total = String(parseMoneyInput(v?.total || 0)).toLowerCase();
    const fecha = String(formatFecha(v?.fecha || '')).toLowerCase();

    return (
      id.includes(q) ||
      cliente.includes(q) ||
      metodo.includes(q) ||
      estado.includes(q) ||
      total.includes(q) ||
      fecha.includes(q)
    );
  }

  function ventaMatchEstado(v) {
    const f = String(filtroEstado || 'TODOS').toUpperCase();
    if (f === 'TODOS') return true;
    return getEstadoVenta(v) === f;
  }

  async function getVentasFiltradas() {
    const out = [];

    for (const v of ventas) {
      if (!ventaMatchTexto(v)) continue;
      if (!ventaMatchEstado(v)) continue;

      // eslint-disable-next-line no-await-in-loop
      const okMedio = await ventaMatchMedioAsync(v);
      if (!okMedio) continue;

      out.push(v);
    }

    return out;
  }

  function renderStats(lista) {
    const total = lista.reduce((acc, v) => acc + parseMoneyInput(v.total || 0), 0);
    const cantidad = lista.length;
    const devueltas = lista.filter(isDevuelta).length;

    const hvStatTotal = $('hvStatTotal');
    const hvStatTotalSub = $('hvStatTotalSub');
    const hvStatCantidad = $('hvStatCantidad');
    const hvStatCantidadSub = $('hvStatCantidadSub');
    const hvStatDevueltas = $('hvStatDevueltas');
    const hvStatDevueltasSub = $('hvStatDevueltasSub');

    if (hvStatTotal) hvStatTotal.textContent = `$${money(total)}`;
    if (hvStatTotalSub) hvStatTotalSub.textContent = cantidad === 1 ? 'Suma de 1 venta visible' : `Suma de ${cantidad} ventas visibles`;

    if (hvStatCantidad) hvStatCantidad.textContent = String(cantidad);
    if (hvStatCantidadSub) hvStatCantidadSub.textContent = cantidad === 1 ? 'venta encontrada' : 'ventas encontradas';

    if (hvStatDevueltas) hvStatDevueltas.textContent = String(devueltas);
    if (hvStatDevueltasSub) hvStatDevueltasSub.textContent = devueltas === 1 ? 'venta marcada como devuelta' : 'ventas marcadas como devueltas';
  }

  function renderResumenFiltros(lista) {
    const el = $('hvResumenFiltros');
    if (!el) return;

    const partes = [];

    if (filtroTexto) partes.push(`búsqueda: "${filtroTexto}"`);
    if (filtroEstado !== 'TODOS') partes.push(`estado: ${filtroEstado.toLowerCase()}`);
    if (filtroMedio !== 'TODOS') partes.push(`método: ${filtroMedio.toLowerCase()}`);

    if (partes.length === 0) {
      el.textContent = `Mostrando ${lista.length} ventas agrupadas por día.`;
      return;
    }

    el.textContent = `Mostrando ${lista.length} ventas agrupadas por día con ${partes.join(' • ')}.`;
  }

  function buildEstadoBadge(v) {
    const estado = getEstadoVenta(v);

    if (estado === 'DEVUELTA') {
      return `
        <span
          style="
            display:inline-flex;
            align-items:center;
            justify-content:center;
            min-height:28px;
            padding:0 12px;
            border-radius:999px;
            font-size:12px;
            font-weight:800;
            background: rgba(168,85,247,0.16);
            color: rgba(233,213,255,0.95);
            border: 1px solid rgba(192,132,252,0.24);
          "
        >
          devuelta
        </span>
      `;
    }

    return `
      <span
        style="
          display:inline-flex;
          align-items:center;
          justify-content:center;
          min-height:28px;
          padding:0 12px;
          border-radius:999px;
          font-size:12px;
          font-weight:800;
          background: rgba(34,197,94,0.16);
          color: rgba(220,255,230,0.95);
          border: 1px solid rgba(34,197,94,0.24);
        "
      >
        completada
      </span>
    `;
  }

  function buildVentaCard(v) {
    const cliente = getClienteVenta(v);
    const metodo = normalizeMetodo(v.metodo_pago || '—');
    const total = parseMoneyInput(v.total || 0);
    const hora = formatSoloHora(v.fecha);
    const devuelta = isDevuelta(v);

    return `
      <div
        class="card"
        data-venta-id="${v.id}"
        style="padding:12px 14px;"
      >
        <div
          class="row"
          style="justify-content:space-between; align-items:center; gap:14px; flex-wrap:wrap;"
        >
          <div style="min-width:0; flex:1 1 520px;">
            <div
              class="row"
              style="gap:10px; align-items:center; flex-wrap:wrap; margin-bottom:8px;"
            >
              <div style="font-size:16px; font-weight:850; min-width:0;">
                ${esc(cliente)}
              </div>
              ${buildEstadoBadge(v)}
            </div>

            <div
              class="row"
              style="gap:10px; flex-wrap:wrap; color: var(--muted); font-size:13px;"
            >
              <span>${esc(hora)}</span>
              <span>•</span>
              <span>${esc(metodo)}</span>
              <span>•</span>
              <span>Venta #${esc(v.id)}</span>
              ${devuelta ? '<span>•</span><span>Movimiento devuelto</span>' : ''}
            </div>
          </div>

          <div
            class="row"
            style="gap:10px; align-items:center; margin-left:auto; flex-wrap:wrap;"
          >
            <div
              style="
                font-size:18px;
                font-weight:900;
                font-variant-numeric: tabular-nums;
                white-space:nowrap;
              "
            >
              $${money(total)}
            </div>

            <button class="btn" type="button" data-action="verVenta" data-id="${v.id}">
              Ver
            </button>
          </div>
        </div>
      </div>
    `;
  }

  function agruparVentasPorDia(lista) {
    const map = new Map();

    for (const venta of lista) {
      const key = getDateKey(venta.fecha);

      if (!map.has(key)) {
        map.set(key, {
          key,
          label: formatDiaLabel(key),
          ventas: [],
          total: 0,
          cantidad: 0
        });
      }

      const grupo = map.get(key);
      grupo.ventas.push(venta);
      grupo.cantidad += 1;
      grupo.total += parseMoneyInput(venta.total || 0);
    }

    const grupos = Array.from(map.values());

    grupos.sort((a, b) => {
      if (a.key < b.key) return 1;
      if (a.key > b.key) return -1;
      return 0;
    });

    for (const grupo of grupos) {
      grupo.ventas.sort((a, b) => {
        const fa = new Date(a?.fecha || 0).getTime();
        const fb = new Date(b?.fecha || 0).getTime();
        return fb - fa;
      });
    }

    return grupos;
  }

  function buildGrupoDiaCard(grupo) {
    return `
      <section class="card" style="padding:16px;">
        <div
          class="row"
          style="justify-content:space-between; align-items:flex-start; gap:12px; flex-wrap:wrap; margin-bottom:12px;"
        >
          <div>
            <h2 style="margin:0 0 6px; font-size:18px; text-transform:capitalize;">
              ${esc(grupo.label)}
            </h2>
            <div class="small">
              ${grupo.cantidad} ${grupo.cantidad === 1 ? 'venta' : 'ventas'} registradas
            </div>
          </div>

          <div style="text-align:right;">
            <div class="small">Total del día</div>
            <div
              style="
                font-size:22px;
                font-weight:900;
                color: var(--accent);
                font-variant-numeric: tabular-nums;
                line-height:1.1;
                margin-top:4px;
              "
            >
              $${money(grupo.total)}
            </div>
          </div>
        </div>

        <div style="display:flex; flex-direction:column; gap:10px;">
          ${grupo.ventas.map(buildVentaCard).join('')}
        </div>
      </section>
    `;
  }

  async function renderLista() {
    const empty = $('hvEmpty');
    const listaEl = $('hvLista');
    if (!listaEl) return;

    const lista = await getVentasFiltradas();

    renderStats(lista);
    renderResumenFiltros(lista);

    if (lista.length === 0) {
      if (empty) empty.style.display = 'flex';
      listaEl.style.display = 'none';
      listaEl.innerHTML = '';
      return;
    }

    const grupos = agruparVentasPorDia(lista);

    if (empty) empty.style.display = 'none';
    listaEl.style.display = 'flex';
    listaEl.style.flexDirection = 'column';
    listaEl.style.gap = '14px';

    listaEl.innerHTML = grupos.map(buildGrupoDiaCard).join('');
  }

  async function loadVentas() {
    setMsg('', 'info');

    try {
      const data = await apiJSON(`${API}/ventas`);
      ventas = Array.isArray(data) ? data : [];

      ventas.sort((a, b) => {
        const fa = new Date(a?.fecha || 0).getTime();
        const fb = new Date(b?.fecha || 0).getTime();
        return fb - fa;
      });

      await renderLista();
    } catch (e) {
      ventas = [];
      await renderLista();
      setMsg(`No pude cargar ventas: ${e.message}`, 'error');
    }
  }

  function bindFiltros() {
    $('hvBuscar')?.addEventListener('input', async (e) => {
      filtroTexto = String(e.target?.value || '').trim();
      await renderLista();
    });

    $('hvFiltroEstado')?.addEventListener('change', async (e) => {
      filtroEstado = String(e.target?.value || 'TODOS').toUpperCase();
      await renderLista();
    });

    $('hvFiltroMedio')?.addEventListener('change', async (e) => {
      filtroMedio = normalizeMetodo(e.target?.value || 'TODOS') || 'TODOS';
      await renderLista();
    });

    $('hvBtnLimpiarFiltros')?.addEventListener('click', async () => {
      filtroTexto = '';
      filtroEstado = 'TODOS';
      filtroMedio = 'TODOS';

      if ($('hvBuscar')) $('hvBuscar').value = '';
      if ($('hvFiltroEstado')) $('hvFiltroEstado').value = 'TODOS';
      if ($('hvFiltroMedio')) $('hvFiltroMedio').value = 'TODOS';

      await renderLista();
    });
  }

  function bindAccionesTop() {
    $('goVolverHistorialVentas')?.addEventListener('click', () => {
      window.location.assign('./dashboard.html');
    });

    $('goNuevaVentaHistorialVentas')?.addEventListener('click', async () => {
      try {
        const abierto = await apiJSON(`${API}/caja/turno-abierto`).catch(() => null);
        window.location.assign(abierto ? './nueva-venta.html' : './abrir-caja.html');
      } catch {
        window.location.assign('./abrir-caja.html');
      }
    });
  }

  function bindListaAcciones() {
    $('hvLista')?.addEventListener('click', (e) => {
      const btn = e.target?.closest?.('button[data-action="verVenta"]');
      if (!btn) return;

      const id = Number(btn.dataset.id || 0);
      if (!Number.isFinite(id) || id <= 0) return;

      setMsg(`Vista de detalle todavía no implementada para la venta #${id}.`, 'info');
    });
  }

  window.initHistorialVentas = async function initHistorialVentas() {
    if (__inited) return;
    __inited = true;

    bindAccionesTop();
    bindFiltros();
    bindListaAcciones();

    await loadVentas();
  };
})();