// frontend/js/devoluciones.js
// Se inicializa llamando: window.initDevoluciones()
// No usamos DOMContentLoaded porque el HTML se inyecta dinámicamente.

(function () {
  let __initedDevoluciones = false;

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
    return num.toLocaleString('es-AR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  }

  function fmtDate(value) {
    if (typeof __App.formatFechaHoraAR === 'function') return __App.formatFechaHoraAR(value);
    if (!value) return '-';
    const d = new Date(String(value).replace(' ', 'T'));
    if (isNaN(d.getTime())) return String(value);
    return d.toLocaleString('es-AR');
  }

  function fmtDateShort(value) {
    if (!value) return '-';
    const d = new Date(String(value).replace(' ', 'T'));
    if (isNaN(d.getTime())) return String(value);
    return d.toLocaleDateString('es-AR', {
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    });
  }

  async function apiJSON(pathOrUrl, options = {}) {
    if (typeof __App.fetchJSON === 'function') {
      return __App.fetchJSON(pathOrUrl, options);
    }

    const url = String(pathOrUrl).startsWith('http')
      ? String(pathOrUrl)
      : (String(pathOrUrl).startsWith('/api')
        ? String(pathOrUrl)
        : (API_BASE + (String(pathOrUrl).startsWith('/') ? '' : '/') + String(pathOrUrl)));

    const res = await fetch(url, {
      headers: {
        Accept: 'application/json',
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(options.headers || {})
      },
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

  function normalizeItem(raw, fallbackId) {
    const cantidad = Number(raw?.cantidad || raw?.qty || 0);
    const precioUnitario = Number(
      raw?.precio_unitario ??
      raw?.precioUnitario ??
      raw?.precio ??
      0
    );
    const subtotal = Number(
      raw?.subtotal ??
      raw?.total ??
      (cantidad * precioUnitario)
    );

    return {
      id: raw?.id || fallbackId,
      producto_id: raw?.producto_id || null,
      producto_nombre:
        raw?.producto_nombre ||
        raw?.descripcion ||
        raw?.nombre ||
        raw?.producto ||
        'Producto',
      cantidad,
      precio_unitario: precioUnitario,
      subtotal
    };
  }

  function extractItemsFromVentaPayload(payload, ventaId) {
    if (!payload) return [];

    const candidates = [
      payload?.items,
      payload?.detalle,
      payload?.productos,
      payload?.venta?.items,
      payload?.venta?.detalle,
      payload?.venta?.productos
    ];

    for (const arr of candidates) {
      if (Array.isArray(arr) && arr.length) {
        return arr.map((it, idx) => normalizeItem(it, `${ventaId}-${idx + 1}`));
      }
    }

    return [];
  }

  window.initDevoluciones = async function initDevoluciones() {
    if (__initedDevoluciones) return;
    __initedDevoluciones = true;

    const state = {
      devoluciones: [],
      ventas: [],
      ventaSeleccionada: null,
      itemsSeleccionados: new Set()
    };

    const ventasMock = [
      {
        id: 101,
        cliente_nombre: 'Consumidor final',
        fecha: '2026-03-05 22:44:00',
        total: 3996,
        items: [
          { id: '101-1', producto_id: null, producto_nombre: 'Hilo de seda rojo', cantidad: 1, precio_unitario: 680, subtotal: 680 },
          { id: '101-2', producto_id: null, producto_nombre: 'Hilo de algodón blanco', cantidad: 2, precio_unitario: 450, subtotal: 900 },
          { id: '101-3', producto_id: null, producto_nombre: 'Tela de lino natural', cantidad: 1, precio_unitario: 2500, subtotal: 2500 },
          { id: '101-4', producto_id: null, producto_nombre: 'Elástico plano 3cm', cantidad: 3, precio_unitario: 120, subtotal: 360 }
        ]
      }
    ];

    function motivoLabel(code) {
      const map = {
        ERROR_EN_PEDIDO: 'Error en pedido',
        PRODUCTO_DEFECTUOSO: 'Producto defectuoso',
        CAMBIO_CLIENTE: 'Cambio solicitado por cliente',
        OTRO: 'Otro'
      };
      return map[code] || code || '-';
    }

    function tipoDevolucionLabel(code) {
      const map = {
        REEMBOLSO_EFECTIVO: 'Reembolso efectivo',
        NOTA_CREDITO: 'Nota de crédito',
        CAMBIO_PRODUCTO: 'Cambio de producto'
      };
      return map[code] || code || '-';
    }

    const dom = {
      btnVolver: $('btnVolver'),
      btnNuevaDevolucion: $('btnNuevaDevolucion'),
      btnVolverHistorialDevoluciones: $('btnVolverHistorialDevoluciones'),
      btnCancelarNuevaDevolucion: $('btnCancelarNuevaDevolucion'),
      btnRegistrarDevolucion: $('btnRegistrarDevolucion'),
      btnCambiarVenta: $('btnCambiarVenta'),

      vistaHistorial: $('vistaHistorialDevoluciones'),
      vistaNueva: $('vistaNuevaDevolucion'),

      totalResumen: $('totalDevueltoResumen'),
      cantidadResumen: $('cantidadDevolucionesResumen'),
      listaDevoluciones: $('listaDevoluciones'),

      buscarVentaOriginal: $('buscarVentaOriginal'),
      listaVentasOriginales: $('listaVentasOriginales'),
      ventaSeleccionadaInfo: $('ventaSeleccionadaInfo'),
      productosVentaSeleccionada: $('productosVentaSeleccionada'),

      motivoDevolucion: $('motivoDevolucion'),
      tipoDevolucion: $('tipoDevolucion'),
      notasDevolucion: $('notasDevolucion'),

      dlgDetalle: $('dlgDetalleDevolucion'),
      detalleContenido: $('detalleDevolucionContenido'),
      btnCerrarDetalle: $('btnCerrarDetalleDevolucion')
    };

    const nuevaCards = dom.vistaNueva ? dom.vistaNueva.querySelectorAll(':scope > .card') : [];
    const bloqueSelectorVenta = nuevaCards[0] || null;
    const bloqueVentaSeleccionada = nuevaCards[1] || null;
    const bloqueFormulario = nuevaCards[2] || null;
    const bloqueAcciones = dom.btnCancelarNuevaDevolucion
      ? dom.btnCancelarNuevaDevolucion.closest('div')
      : null;

    let bloqueResumenNueva = $('resumenNuevaDevolucionCard');

    function ensureResumenNuevaDevolucion() {
      if (bloqueResumenNueva) return bloqueResumenNueva;
      if (!dom.vistaNueva || !bloqueFormulario) return null;

      const wrap = document.createElement('div');
      wrap.id = 'resumenNuevaDevolucionCard';
      wrap.className = 'card';
      wrap.style.marginTop = '16px';
      wrap.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:stretch; gap:18px; flex-wrap:wrap;">
          <div style="flex:1; min-width:240px;">
            <div style="display:flex; align-items:center; gap:10px; margin-bottom:10px;">
              <span style="font-size:18px;">ⓘ</span>
              <strong style="font-size:20px;">Resumen de la Devolución</strong>
            </div>

            <div class="small" style="margin-bottom:6px;">Monto a devolver</div>
            <div id="resumenNuevaMonto" style="font-size:40px; font-weight:800; line-height:1.1;">
              $0,00
            </div>
          </div>

          <div style="min-width:140px; text-align:right; display:flex; flex-direction:column; justify-content:flex-end;">
            <div class="small" style="margin-bottom:6px;">Productos</div>
            <div id="resumenNuevaCantidad" style="font-size:34px; font-weight:800; line-height:1.1;">
              0
            </div>
          </div>
        </div>
      `;

      bloqueFormulario.insertAdjacentElement('afterend', wrap);
      bloqueResumenNueva = wrap;
      return bloqueResumenNueva;
    }

    function renderResumenHistorial(lista) {
      const items = Array.isArray(lista) ? lista : [];
      const total = items.reduce((acc, d) => acc + Number(d.monto_devuelto || 0), 0);

      if (dom.totalResumen) dom.totalResumen.textContent = `-$${money(total)}`;
      if (dom.cantidadResumen) dom.cantidadResumen.textContent = String(items.length);
    }

    function renderBadgeMotivo(label) {
      return `
        <span style="
          display:inline-flex;
          align-items:center;
          padding:6px 12px;
          border-radius:10px;
          font-size:13px;
          font-weight:700;
          background:#fff3d6;
          color:#c77700;
          line-height:1;
        ">
          ${esc(label)}
        </span>
      `;
    }

    function renderListaDevoluciones() {
      if (!dom.listaDevoluciones) return;

      const lista = state.devoluciones.slice();
      renderResumenHistorial(lista);

      if (!lista.length) {
        dom.listaDevoluciones.innerHTML = `
          <div class="card">
            <div class="small">No hay devoluciones para mostrar.</div>
          </div>
        `;
        return;
      }

      dom.listaDevoluciones.innerHTML = lista.map(d => `
        <div class="card" style="margin-bottom:14px;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:16px; flex-wrap:wrap;">
            <div style="min-width:260px; flex:1;">
              <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap; margin-bottom:8px;">
                <strong style="font-size:18px;">${esc(d.cliente_nombre || 'Consumidor final')}</strong>
                ${renderBadgeMotivo(motivoLabel(d.motivo))}
              </div>

              <div class="small">
                ${esc(fmtDate(d.fecha || d.created_at))} &nbsp; • &nbsp; ${esc(tipoDevolucionLabel(d.tipo_devolucion))}
              </div>
            </div>

            <div style="display:flex; align-items:center; gap:12px;">
              <div style="font-size:20px; font-weight:800; color:#dc2626;">
                -$${money(d.monto_devuelto)}
              </div>

              <button
                class="btn"
                type="button"
                data-action="ver-detalle"
                data-id="${d.id}"
                title="Ver detalle"
                aria-label="Ver detalle"
              >
                👁
              </button>
            </div>
          </div>
        </div>
      `).join('');
    }

    function renderDetalleDevolucion(d) {
      if (!dom.detalleContenido) return;

      const items = Array.isArray(d.items) ? d.items : [];

      dom.detalleContenido.innerHTML = `
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:18px; margin-bottom:18px;">
          <div>
            <div class="small" style="margin-bottom:6px;">Cliente</div>
            <div style="font-size:16px; font-weight:800;">${esc(d.cliente_nombre || 'Consumidor final')}</div>
          </div>

          <div>
            <div class="small" style="margin-bottom:6px;">Fecha</div>
            <div style="font-size:16px; font-weight:800;">${esc(fmtDateShort(d.fecha || d.created_at))}</div>
          </div>

          <div>
            <div class="small" style="margin-bottom:6px;">Motivo</div>
            <div>${renderBadgeMotivo(motivoLabel(d.motivo))}</div>
          </div>

          <div>
            <div class="small" style="margin-bottom:6px;">Tipo de devolución</div>
            <div style="font-size:16px; font-weight:800;">${esc(tipoDevolucionLabel(d.tipo_devolucion))}</div>
          </div>
        </div>

        <div style="margin-bottom:18px;">
          <div class="small" style="margin-bottom:8px;">Productos devueltos</div>
          <div>
            ${items.map(item => `
              <div style="
                display:flex;
                justify-content:space-between;
                align-items:center;
                gap:12px;
                padding:14px 16px;
                border-radius:12px;
                background:rgba(148,163,184,0.08);
                margin-bottom:8px;
              ">
                <div>${esc(item.producto_nombre)} x${Number(item.cantidad || 0)}</div>
                <div style="font-weight:700;">$${money(item.subtotal)}</div>
              </div>
            `).join('')}
          </div>
        </div>

        <div style="
          display:flex;
          justify-content:space-between;
          align-items:center;
          gap:12px;
          padding:18px 18px;
          border-radius:16px;
          background:rgba(239,68,68,0.08);
          margin-bottom:18px;
        ">
          <div style="font-size:18px; font-weight:700; color:#b91c1c;">Monto devuelto</div>
          <div style="font-size:22px; font-weight:800; color:#dc2626;">-$${money(d.monto_devuelto)}</div>
        </div>

        <div>
          <div class="small" style="margin-bottom:8px;">Notas</div>
          <div style="
            padding:14px 16px;
            border-radius:12px;
            background:rgba(148,163,184,0.08);
            min-height:54px;
          ">
            ${esc(d.notas || 'Sin notas.')}
          </div>
        </div>
      `;
    }

    async function abrirDetalleDevolucion(id) {
      if (!dom.dlgDetalle) return;

      try {
        const dev = await apiJSON(`/api/devoluciones/${id}`, { method: 'GET' });
        renderDetalleDevolucion(dev);

        if (typeof dom.dlgDetalle.showModal === 'function') {
          dom.dlgDetalle.showModal();
        } else {
          dom.dlgDetalle.setAttribute('open', 'open');
        }
      } catch (e) {
        alert(`No se pudo abrir el detalle: ${e.message}`);
      }
    }

    function cerrarDetalleDevolucion() {
      if (!dom.dlgDetalle) return;
      if (typeof dom.dlgDetalle.close === 'function') {
        dom.dlgDetalle.close();
      } else {
        dom.dlgDetalle.removeAttribute('open');
      }
    }

    function getItemsSeleccionados() {
      if (!state.ventaSeleccionada) return [];
      const ids = [...state.itemsSeleccionados];
      return (state.ventaSeleccionada.items || []).filter(item => ids.includes(String(item.id)));
    }

    function renderResumenNuevaDevolucion() {
      const bloque = ensureResumenNuevaDevolucion();
      if (!bloque) return;

      const items = getItemsSeleccionados();
      const monto = items.reduce((acc, item) => acc + Number(item.subtotal || 0), 0);

      const elMonto = bloque.querySelector('#resumenNuevaMonto');
      const elCantidad = bloque.querySelector('#resumenNuevaCantidad');

      if (elMonto) elMonto.textContent = `$${money(monto)}`;
      if (elCantidad) elCantidad.textContent = String(items.length);
    }

    function mostrarEtapaSelectorVenta() {
      if (bloqueSelectorVenta) bloqueSelectorVenta.style.display = '';
      if (bloqueVentaSeleccionada) bloqueVentaSeleccionada.style.display = 'none';
      if (bloqueFormulario) bloqueFormulario.style.display = 'none';
      if (bloqueAcciones) bloqueAcciones.style.display = 'none';

      const bloque = ensureResumenNuevaDevolucion();
      if (bloque) bloque.style.display = 'none';

      renderListaVentasOriginales();
    }

    function mostrarEtapaFormularioVenta() {
      if (bloqueSelectorVenta) bloqueSelectorVenta.style.display = 'none';
      if (bloqueVentaSeleccionada) bloqueVentaSeleccionada.style.display = '';
      if (bloqueFormulario) bloqueFormulario.style.display = '';
      if (bloqueAcciones) bloqueAcciones.style.display = '';

      const bloque = ensureResumenNuevaDevolucion();
      if (bloque) bloque.style.display = '';

      renderVentaSeleccionada();
      renderResumenNuevaDevolucion();
    }

    function mostrarVistaHistorial() {
      if (dom.vistaHistorial) dom.vistaHistorial.style.display = '';
      if (dom.vistaNueva) dom.vistaNueva.style.display = 'none';
    }

    function limpiarFormularioNuevaDevolucion() {
      state.ventaSeleccionada = null;
      state.itemsSeleccionados = new Set();

      if (dom.buscarVentaOriginal) dom.buscarVentaOriginal.value = '';
      if (dom.motivoDevolucion) dom.motivoDevolucion.value = '';
      if (dom.tipoDevolucion) dom.tipoDevolucion.value = 'REEMBOLSO_EFECTIVO';
      if (dom.notasDevolucion) dom.notasDevolucion.value = '';
    }

    function mostrarVistaNueva() {
      if (dom.vistaHistorial) dom.vistaHistorial.style.display = 'none';
      if (dom.vistaNueva) dom.vistaNueva.style.display = '';

      limpiarFormularioNuevaDevolucion();
      renderVentaSeleccionada();
      renderListaVentasOriginales();
      mostrarEtapaSelectorVenta();
    }

    window.volverAHistorialDevoluciones = function volverAHistorialDevoluciones() {
      mostrarVistaHistorial();
    };

    async function cargarDevoluciones() {
      try {
        const data = await apiJSON('/api/devoluciones', { method: 'GET' });
        state.devoluciones = Array.isArray(data) ? data : [];
      } catch (e) {
        console.warn('[devoluciones] No se pudieron cargar devoluciones reales:', e.message);
        state.devoluciones = [];
      }
    }

    async function cargarVentas() {
      try {
        const data = await apiJSON('/api/ventas', { method: 'GET' });

        if (Array.isArray(data) && data.length) {
          state.ventas = data.map((v, idx) => ({
            id: v.id,
            cliente_id: v.cliente_id ?? null,
            cliente_nombre: v.cliente_nombre || 'Consumidor final',
            fecha: v.fecha || v.created_at || '',
            total: Number(v.total || 0),
            items: extractItemsFromVentaPayload(v, v.id || idx + 1)
          }));
          return;
        }

        state.ventas = ventasMock;
      } catch (e) {
        console.warn('[devoluciones] No se pudo cargar /api/ventas, usando mock:', e.message);
        state.ventas = ventasMock;
      }
    }

    async function cargarDetalleVentaSiHaceFalta(venta) {
      if (!venta || !venta.id) return venta;
      if (Array.isArray(venta.items) && venta.items.length) return venta;

      try {
        const detail = await apiJSON(`/api/ventas/${venta.id}`, { method: 'GET' });
        const items = extractItemsFromVentaPayload(detail, venta.id);

        if (items.length) {
          venta.items = items;
          return venta;
        }
      } catch (e) {
        console.warn(`[devoluciones] No se pudo cargar detalle de venta ${venta.id}:`, e.message);
      }

      return venta;
    }

    function getVentasFiltradas() {
      const q = String(dom.buscarVentaOriginal?.value || '').trim().toLowerCase();

      if (!q) return state.ventas.slice(0, 20);

      return state.ventas.filter(v => {
        const cliente = String(v.cliente_nombre || '').toLowerCase();
        return cliente.includes(q);
      }).slice(0, 20);
    }

    function renderListaVentasOriginales() {
      if (!dom.listaVentasOriginales) return;

      const ventas = getVentasFiltradas();

      if (!ventas.length) {
        dom.listaVentasOriginales.innerHTML = `<div class="small">No se encontraron ventas.</div>`;
        return;
      }

      dom.listaVentasOriginales.innerHTML = ventas.map(v => `
        <div
          data-action="seleccionar-venta"
          data-id="${v.id}"
          style="
            border:1px solid rgba(148,163,184,0.20);
            border-radius:14px;
            padding:16px 18px;
            margin-bottom:10px;
            cursor:pointer;
            transition:.18s ease;
          "
        >
          <div style="display:flex; justify-content:space-between; align-items:center; gap:16px; flex-wrap:wrap;">
            <div>
              <div style="font-size:18px; font-weight:800; margin-bottom:6px;">
                ${esc(v.cliente_nombre || 'Consumidor final')}
              </div>
              <div class="small">
                ${esc(fmtDateShort(v.fecha))} &nbsp; • &nbsp; ${Array.isArray(v.items) ? v.items.length : 0} productos
              </div>
            </div>

            <div style="font-size:18px; font-weight:800;">
              $${money(v.total)}
            </div>
          </div>
        </div>
      `).join('');
    }

    function renderVentaSeleccionada() {
      if (!dom.ventaSeleccionadaInfo || !dom.productosVentaSeleccionada || !dom.btnCambiarVenta) return;

      if (!state.ventaSeleccionada) {
        dom.ventaSeleccionadaInfo.textContent = 'Todavía no seleccionaste ninguna venta.';
        dom.productosVentaSeleccionada.innerHTML = `<div class="small">Primero seleccioná una venta.</div>`;
        dom.btnCambiarVenta.style.display = 'none';
        renderResumenNuevaDevolucion();
        return;
      }

      const venta = state.ventaSeleccionada;
      dom.ventaSeleccionadaInfo.textContent = `${venta.cliente_nombre} - ${fmtDateShort(venta.fecha)}`;
      dom.btnCambiarVenta.style.display = '';

      const items = Array.isArray(venta.items) ? venta.items : [];
      if (!items.length) {
        dom.productosVentaSeleccionada.innerHTML = `<div class="small">La venta no tiene productos cargados.</div>`;
        renderResumenNuevaDevolucion();
        return;
      }

      dom.productosVentaSeleccionada.innerHTML = items.map(item => {
        const checked = state.itemsSeleccionados.has(String(item.id));

        return `
          <label style="
            display:flex;
            align-items:flex-start;
            gap:14px;
            border:1px solid rgba(148,163,184,0.20);
            border-radius:14px;
            padding:16px;
            margin-bottom:10px;
            cursor:pointer;
          ">
            <input
              type="checkbox"
              data-action="toggle-item"
              data-id="${esc(String(item.id))}"
              ${checked ? 'checked' : ''}
              style="margin-top:4px;"
            />

            <div style="flex:1;">
              <div style="font-size:18px; font-weight:700;">
                ${esc(item.producto_nombre)}
              </div>

              <div class="small" style="margin-top:4px;">
                $${money(item.precio_unitario)} x ${Number(item.cantidad || 0)} = $${money(item.subtotal)}
              </div>
            </div>
          </label>
        `;
      }).join('');

      renderResumenNuevaDevolucion();
    }

    async function seleccionarVenta(id) {
      const venta = state.ventas.find(v => Number(v.id) === Number(id));
      if (!venta) return;

      state.ventaSeleccionada = venta;
      state.itemsSeleccionados = new Set();

      if (dom.productosVentaSeleccionada) {
        dom.productosVentaSeleccionada.innerHTML = `<div class="small">Cargando productos...</div>`;
      }

      mostrarEtapaFormularioVenta();

      await cargarDetalleVentaSiHaceFalta(state.ventaSeleccionada);
      renderVentaSeleccionada();
    }

    async function registrarDevolucionReal() {
      if (!state.ventaSeleccionada) {
        alert('Primero tenés que seleccionar una venta.');
        return;
      }

      const items = getItemsSeleccionados();
      if (!items.length) {
        alert('Seleccioná al menos un producto para devolver.');
        return;
      }

      const motivo = String(dom.motivoDevolucion?.value || '').trim();
      const tipo = String(dom.tipoDevolucion?.value || '').trim();
      const notas = String(dom.notasDevolucion?.value || '').trim();

      if (!motivo) {
        alert('Seleccioná un motivo de devolución.');
        return;
      }

      const payload = {
        venta_id: state.ventaSeleccionada.id,
        cliente_id: state.ventaSeleccionada.cliente_id ?? null,
        cliente_nombre: state.ventaSeleccionada.cliente_nombre || 'Consumidor final',
        motivo,
        tipo_devolucion: tipo || 'REEMBOLSO_EFECTIVO',
        notas,
        items: items.map(item => ({
          venta_item_id: item.id || null,
          producto_id: item.producto_id || null,
          producto_nombre: item.producto_nombre,
          cantidad: Number(item.cantidad || 0),
          precio_unitario: Number(item.precio_unitario || 0),
          subtotal: Number(item.subtotal || 0)
        }))
      };

      await apiJSON('/api/devoluciones', {
        method: 'POST',
        body: JSON.stringify(payload)
      });

      limpiarFormularioNuevaDevolucion();
      await cargarDevoluciones();
      renderListaDevoluciones();
      renderVentaSeleccionada();
      renderListaVentasOriginales();
      mostrarVistaHistorial();

      alert('Devolución registrada correctamente.');
    }

    function bindEvents() {
      if (dom.btnVolver) {
        dom.btnVolver.onclick = () => {
          window.location.href = './dashboard.html';
        };
      }

      if (dom.btnNuevaDevolucion) {
        dom.btnNuevaDevolucion.onclick = () => {
          mostrarVistaNueva();
        };
      }

      if (dom.btnVolverHistorialDevoluciones) {
        dom.btnVolverHistorialDevoluciones.onclick = () => {
          mostrarVistaHistorial();
        };
      }

      if (dom.btnCancelarNuevaDevolucion) {
        dom.btnCancelarNuevaDevolucion.onclick = () => {
          mostrarVistaHistorial();
        };
      }

      if (dom.btnCambiarVenta) {
        dom.btnCambiarVenta.onclick = () => {
          state.ventaSeleccionada = null;
          state.itemsSeleccionados = new Set();
          renderVentaSeleccionada();
          renderListaVentasOriginales();
          mostrarEtapaSelectorVenta();
        };
      }

      if (dom.btnRegistrarDevolucion) {
        dom.btnRegistrarDevolucion.onclick = async () => {
          try {
            await registrarDevolucionReal();
          } catch (e) {
            alert(`No se pudo registrar la devolución: ${e.message}`);
          }
        };
      }

      if (dom.buscarVentaOriginal) {
        dom.buscarVentaOriginal.addEventListener('input', () => {
          renderListaVentasOriginales();
        });
      }

      if (dom.listaDevoluciones) {
        dom.listaDevoluciones.addEventListener('click', async (e) => {
          const btn = e.target.closest('[data-action="ver-detalle"]');
          if (!btn) return;
          await abrirDetalleDevolucion(btn.dataset.id);
        });
      }

      if (dom.listaVentasOriginales) {
        dom.listaVentasOriginales.addEventListener('click', async (e) => {
          const item = e.target.closest('[data-action="seleccionar-venta"]');
          if (!item) return;
          await seleccionarVenta(item.dataset.id);
        });
      }

      if (dom.productosVentaSeleccionada) {
        dom.productosVentaSeleccionada.addEventListener('change', (e) => {
          const chk = e.target.closest('[data-action="toggle-item"]');
          if (!chk) return;

          const id = String(chk.dataset.id);
          if (chk.checked) {
            state.itemsSeleccionados.add(id);
          } else {
            state.itemsSeleccionados.delete(id);
          }

          renderResumenNuevaDevolucion();
        });
      }

      if (dom.btnCerrarDetalle) {
        dom.btnCerrarDetalle.addEventListener('click', cerrarDetalleDevolucion);
      }

      if (dom.dlgDetalle) {
        dom.dlgDetalle.addEventListener('click', (e) => {
          const card = dom.dlgDetalle.querySelector('.card');
          if (!card) return;

          const rect = card.getBoundingClientRect();
          const inside =
            e.clientX >= rect.left &&
            e.clientX <= rect.right &&
            e.clientY >= rect.top &&
            e.clientY <= rect.bottom;

          if (!inside) cerrarDetalleDevolucion();
        });
      }
    }

    async function cargarInicial() {
      await Promise.all([
        cargarDevoluciones(),
        cargarVentas()
      ]);

      renderListaDevoluciones();
      renderListaVentasOriginales();
      renderVentaSeleccionada();
      ensureResumenNuevaDevolucion();
      mostrarVistaHistorial();
      mostrarEtapaSelectorVenta();
    }

    bindEvents();

    try {
      await cargarInicial();
    } catch (e) {
      console.error('[devoluciones] Error inicial:', e);

      if (dom.listaDevoluciones) {
        dom.listaDevoluciones.innerHTML = `
          <div class="card">
            <div class="small" style="color:rgba(248,113,113,0.95);">
              ${esc(e.message || 'Error al cargar devoluciones')}
            </div>
          </div>
        `;
      }
    }
  };
})();