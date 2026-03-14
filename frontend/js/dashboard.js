// frontend/js/dashboard.js
// Dashboard - Últimas ventas + edición inline de pagos
// + Filtro por medio de pago (incluye MIXTO mirando ventas_pagos)
// Requiere backend:
//   GET    /api/ventas
//   GET    /api/ventas/:id/pagos
//   PATCH  /api/ventas/:id/pagos
// Se inicializa con window.initDashboard()

(function () {
  let __inited = false;

  // ===============================
  // Bridge a App (helpers globales)
  // - Si App existe, lo usa (timeout + errores normalizados)
  // - Si no existe, fallback local
  // ===============================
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
      headers: { 'Accept': 'application/json', ...(options.headers || {}) },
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

  // ===============================
  // Pesos enteros (SIN decimales)
  // ===============================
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

  function caretToEnd(inputEl) {
    if (!inputEl) return;
    const v = String(inputEl.value ?? '');
    const len = v.length;
    try {
      inputEl.setSelectionRange(len, len);
    } catch (_) {
      // no-op
    }
  }

  function setDashMsg(text, type = 'info') {
    const el = $('dashMsg');
    if (!el) return;
    el.textContent = text || '';
    el.style.display = text ? 'block' : 'none';
    el.className = `notice ${type}`.trim();
  }

  function normalizeMetodo(m) {
    return String(m || '').trim().toUpperCase();
  }

  const MEDIOS = [
    { key: 'EFECTIVO', label: 'Efectivo' },
    { key: 'DEBITO', label: 'Débito' },
    { key: 'CREDITO', label: 'Crédito' },
    { key: 'TRANSFERENCIA', label: 'Transferencia' },
    { key: 'QR', label: 'QR' }
  ];

  // -------------------------
  // Estado
  // -------------------------
  let ventas = [];
  let editorOpenVentaId = null;

  // Filtro
  let filtroMedio = 'TODOS';
  const pagosCache = new Map();

  // -------------------------
  // Stats
  // -------------------------
  function renderStats() {
    const statCaja = $('statCaja');
    const statCajaSub = $('statCajaSub');

    const statVentasHoy = $('statVentasHoy');
    const statVentasHoySub = $('statVentasHoySub');

    const statTotalHoy = $('statTotalHoy');
    const statTotalHoySub = $('statTotalHoySub');

    (async () => {
      try {
        const t = await apiJSON(`${API}/caja/turno-abierto`).catch(() => null);
        if (t) {
          if (statCaja) statCaja.textContent = 'ABIERTA';
          if (statCajaSub) statCajaSub.textContent = 'Hay un turno en curso.';
        } else {
          if (statCaja) statCaja.textContent = 'CERRADA';
          if (statCajaSub) statCajaSub.textContent = 'No hay turno abierto.';
        }
      } catch (_) {
        if (statCaja) statCaja.textContent = '—';
        if (statCajaSub) statCajaSub.textContent = 'No se pudo leer estado.';
      }
    })();

    const today = new Date();
    const yyyy = today.getFullYear();
    const mm = String(today.getMonth() + 1).padStart(2, '0');
    const dd = String(today.getDate()).padStart(2, '0');
    const hoy = `${yyyy}-${mm}-${dd}`;

    const ventasHoy = ventas.filter(v => String(v.fecha || '').startsWith(hoy));
    const cant = ventasHoy.length;
    const total = ventasHoy.reduce((acc, v) => acc + parseMoneyInput(v.total || 0), 0);

    if (statVentasHoy) statVentasHoy.textContent = String(cant);
    if (statVentasHoySub) statVentasHoySub.textContent = cant === 1 ? 'venta registrada' : 'ventas registradas';

    if (statTotalHoy) statTotalHoy.textContent = `$${money(total)}`;
    if (statTotalHoySub) statTotalHoySub.textContent = `Fecha: ${hoy}`;
  }

  // -------------------------
  // Filtro
  // -------------------------
  function bindFiltroMedioPago() {
    const sel = $('filtroMedioPago');
    if (!sel) {
      console.warn('[dashboard] No existe #filtroMedioPago en el HTML.');
      return;
    }

    filtroMedio = normalizeMetodo(sel.value || 'TODOS') || 'TODOS';

    sel.addEventListener('change', async () => {
      filtroMedio = normalizeMetodo(sel.value || 'TODOS') || 'TODOS';
      await renderUltimasVentas();
    });
  }

  async function getPagosVenta(ventaId) {
    const id = Number(ventaId);
    if (!Number.isFinite(id) || id <= 0) return [];

    if (pagosCache.has(id)) return pagosCache.get(id) || [];

    const pagos = await apiJSON(`${API}/ventas/${id}/pagos`).catch(() => []);
    const arr = Array.isArray(pagos) ? pagos : [];
    pagosCache.set(id, arr);
    return arr;
  }

  async function ventaMatchFiltroAsync(v) {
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

  // -------------------------
  // Editor inline
  // -------------------------
  function buildEditorHTML(venta) {
    const total = parseMoneyInput(venta.total || 0);

    const pills = MEDIOS.map(m => `
      <button class="pill" type="button" data-medio="${m.key}">
        ${m.label}
      </button>
    `).join('');

    const inputs = MEDIOS.map(m => `
      <div style="min-width:0;">
        <div class="small" style="margin-bottom:6px;">${m.label}</div>
        <input class="input"
          type="text"
          inputmode="numeric"
          autocomplete="off"
          data-medio-input="${m.key}"
          value="0"
          placeholder="0"
        />
      </div>
    `).join('');

    return `
      <tr class="ventaEditorRow" data-editor-for="${venta.id}">
        <td colspan="5">
          <div class="card" style="padding:12px; border-radius:16px;">
            <div class="row" style="justify-content:space-between; align-items:flex-start;">
              <div>
                <div style="font-weight:900;">Editar pagos • Venta #${venta.id}</div>
                <div class="small" style="margin-top:2px; opacity:.85;">
                  Total: <span style="font-weight:900; color: var(--accent);">$${money(total)}</span>
                </div>
              </div>
              <button class="btn" type="button" data-action="cerrarEditor" data-id="${venta.id}">Cerrar</button>
            </div>

            <div style="height:10px;"></div>

            <div class="small" style="margin-bottom:6px;">Medios (podés escribir directo sin activar nada)</div>
            <div class="pillbar" data-editor-pills="${venta.id}">
              ${pills}
            </div>

            <div style="height:10px;"></div>

            <div class="grid" style="grid-template-columns:1fr 1fr; gap:10px;">
              ${inputs}
            </div>

            <div style="height:10px;"></div>

            <div class="row" style="justify-content:space-between;">
              <div class="small">Pagado</div>
              <div style="font-weight:900;" data-pagado="${venta.id}">$0</div>
            </div>
            <div class="row" style="justify-content:space-between;">
              <div class="small">Restante</div>
              <div style="font-weight:900;" data-restante="${venta.id}">$${money(total)}</div>
            </div>

            <div class="notice info" data-msg="${venta.id}" style="margin-top:10px; display:none;"></div>

            <div class="row" style="justify-content:flex-end; gap:10px; margin-top:12px;">
              <button class="btn" type="button" data-action="autoEfectivo" data-id="${venta.id}">
                Auto completar Efectivo
              </button>
              <button class="cta" type="button" data-action="guardarPagos" data-id="${venta.id}">
                Guardar pagos
              </button>
            </div>
          </div>
        </td>
      </tr>
    `;
  }

  function setEditorMsg(ventaId, text, type = 'info') {
    const el = document.querySelector(`[data-msg="${ventaId}"]`);
    if (!el) return;
    el.textContent = text || '';
    el.style.display = text ? 'block' : 'none';
    el.className = `notice ${type}`.trim();
  }

  function getEditorInputs(ventaId) {
    const row = document.querySelector(`tr[data-editor-for="${ventaId}"]`);
    if (!row) return null;

    const inputs = {};
    row.querySelectorAll('[data-medio-input]').forEach(inp => {
      const medio = inp.getAttribute('data-medio-input');
      inputs[medio] = inp;
    });

    const pillsWrap = row.querySelector(`[data-editor-pills="${ventaId}"]`);
    const pills = pillsWrap ? Array.from(pillsWrap.querySelectorAll('.pill')) : [];

    return { row, inputs, pills };
  }

  function sumEditor(ventaId) {
    const ui = getEditorInputs(ventaId);
    if (!ui) return 0;
    let s = 0;
    for (const inp of Object.values(ui.inputs)) s += parseMoneyInput(inp.value);
    return s;
  }

  function syncPillsFromInputs(ventaId) {
    const ui = getEditorInputs(ventaId);
    if (!ui) return;

    for (const m of MEDIOS) {
      const inp = ui.inputs[m.key];
      const pill = ui.pills.find(b => b.getAttribute('data-medio') === m.key);
      if (!inp || !pill) continue;

      const val = parseMoneyInput(inp.value);
      if (val > 0) pill.classList.add('active');
      else pill.classList.remove('active');
    }
  }

  function renderEditorResumen(venta) {
    const ventaId = venta.id;

    const total = parseMoneyInput(venta.total || 0);
    const pagado = sumEditor(ventaId);
    const restante = Math.max(0, total - pagado);

    const p = document.querySelector(`[data-pagado="${ventaId}"]`);
    const r = document.querySelector(`[data-restante="${ventaId}"]`);
    if (p) p.textContent = `$${money(pagado)}`;
    if (r) r.textContent = `$${money(restante)}`;

    if (pagado === total) setEditorMsg(ventaId, 'OK: la suma coincide con el total.', 'ok');
    else setEditorMsg(ventaId, 'La suma debe coincidir con el total para guardar.', 'error');
  }

  function getPagosPayloadFromEditor(ventaId) {
    const ui = getEditorInputs(ventaId);
    if (!ui) return [];

    const arr = [];
    for (const m of MEDIOS) {
      const inp = ui.inputs[m.key];
      if (!inp) continue;

      const monto = parseMoneyInput(inp.value);
      if (monto > 0) arr.push({ medio_pago: m.key, monto });
    }
    return arr;
  }

  async function openEditorForVenta(venta) {
    const tbody = $('ultimasVentasTbody');
    if (!tbody) return;

    if (editorOpenVentaId && editorOpenVentaId !== venta.id) closeEditor(editorOpenVentaId);

    if (editorOpenVentaId === venta.id) {
      closeEditor(venta.id);
      return;
    }

    const rowVenta = tbody.querySelector(`tr[data-venta-row="${venta.id}"]`);
    if (!rowVenta) return;

    rowVenta.insertAdjacentHTML('afterend', buildEditorHTML(venta));
    editorOpenVentaId = venta.id;

    try {
      setEditorMsg(venta.id, 'Cargando pagos...', 'info');

      const pagos = await apiJSON(`${API}/ventas/${venta.id}/pagos`);
      pagosCache.set(Number(venta.id), Array.isArray(pagos) ? pagos : []);

      const ui = getEditorInputs(venta.id);
      if (!ui) return;

      for (const m of MEDIOS) {
        if (ui.inputs[m.key]) ui.inputs[m.key].value = '0';
      }

      for (const p of (pagos || [])) {
        const medio = normalizeMetodo(p.medio_pago);
        const monto = parseMoneyInput(p.monto || 0);
        if (ui.inputs[medio]) ui.inputs[medio].value = String(monto);
      }

      const suma = sumEditor(venta.id);
      if (suma <= 0) {
        const metodo = normalizeMetodo(venta.metodo_pago);
        const medioDefault = MEDIOS.some(x => x.key === metodo) ? metodo : 'EFECTIVO';
        if (ui.inputs[medioDefault]) ui.inputs[medioDefault].value = String(parseMoneyInput(venta.total || 0));
      }

      bindEditorUI(venta);

      setEditorMsg(venta.id, '', 'info');
      syncPillsFromInputs(venta.id);
      renderEditorResumen(venta);
    } catch (e) {
      setEditorMsg(venta.id, `No pude cargar pagos: ${e.message}`, 'error');
    }
  }

  function closeEditor(ventaId) {
    const row = document.querySelector(`tr[data-editor-for="${ventaId}"]`);
    if (row) row.remove();
    if (editorOpenVentaId === ventaId) editorOpenVentaId = null;
  }

  function smartActivateMedio(ventaId, nuevoMedio, venta) {
    const ui = getEditorInputs(ventaId);
    if (!ui) return;

    const total = parseMoneyInput(venta.total || 0);

    for (const pill of ui.pills) pill.classList.remove('active');

    for (const m of MEDIOS) {
      if (ui.inputs[m.key]) ui.inputs[m.key].value = '0';
    }

    if (ui.inputs[nuevoMedio]) {
      ui.inputs[nuevoMedio].value = String(total);
      ui.inputs[nuevoMedio].focus();
      caretToEnd(ui.inputs[nuevoMedio]);
    }

    const pillNuevo = ui.pills.find(b => b.getAttribute('data-medio') === nuevoMedio);
    if (pillNuevo) pillNuevo.classList.add('active');

    syncPillsFromInputs(ventaId);
    renderEditorResumen(venta);
  }

  function bindEditorUI(venta) {
    const ventaId = venta.id;
    const ui = getEditorInputs(ventaId);
    if (!ui) return;

    ui.pills.forEach(pill => {
      pill.onclick = () => {
        const medioKey = pill.getAttribute('data-medio');
        const inp = ui.inputs[medioKey];
        if (!inp) return;

        const isActive = parseMoneyInput(inp.value) > 0;

        if (!isActive) {
          smartActivateMedio(ventaId, medioKey, venta);
        } else {
          inp.value = '0';
          syncPillsFromInputs(ventaId);
          renderEditorResumen(venta);
        }
      };
    });

    for (const inp of Object.values(ui.inputs)) {
      inp.addEventListener('focus', () => {
        const v = String(inp.value ?? '').trim();

        if (v === '0' || parseMoneyInput(v) === 0) {
          inp.value = '';
          return;
        }

        caretToEnd(inp);
      });

      inp.addEventListener('blur', () => {
        const v = String(inp.value ?? '').trim();

        if (!v) inp.value = '0';
        else inp.value = String(parseMoneyInput(v));

        syncPillsFromInputs(ventaId);
        renderEditorResumen(venta);
      });

      inp.addEventListener('input', () => {
        syncPillsFromInputs(ventaId);
        renderEditorResumen(venta);
      });
    }

    ui.row.addEventListener('click', async (e) => {
      const btn = e.target?.closest?.('button[data-action]');
      if (!btn) return;

      const action = btn.getAttribute('data-action');

      if (action === 'cerrarEditor') {
        closeEditor(ventaId);
        return;
      }

      if (action === 'autoEfectivo') {
        const total = parseMoneyInput(venta.total || 0);
        const otros =
          parseMoneyInput(ui.inputs.DEBITO?.value || 0) +
          parseMoneyInput(ui.inputs.CREDITO?.value || 0) +
          parseMoneyInput(ui.inputs.TRANSFERENCIA?.value || 0) +
          parseMoneyInput(ui.inputs.QR?.value || 0);

        if (ui.inputs.EFECTIVO) ui.inputs.EFECTIVO.value = String(Math.max(0, total - otros));

        syncPillsFromInputs(ventaId);
        renderEditorResumen(venta);
        return;
      }

      if (action === 'guardarPagos') {
        const total = parseMoneyInput(venta.total || 0);
        const pagado = sumEditor(ventaId);

        if (pagado !== total) {
          setEditorMsg(ventaId, 'No se puede guardar: la suma NO coincide con el total.', 'error');
          return;
        }

        const payloadPagos = getPagosPayloadFromEditor(ventaId);
        if (payloadPagos.length === 0) {
          setEditorMsg(ventaId, 'Debe haber al menos un pago.', 'error');
          return;
        }

        try {
          setEditorMsg(ventaId, 'Guardando...', 'info');

          await apiJSON(`${API}/ventas/${ventaId}/pagos`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ pagos: payloadPagos })
          });

          pagosCache.delete(Number(ventaId));

          setEditorMsg(ventaId, 'Guardado OK.', 'ok');

          await loadAndRender();
          closeEditor(ventaId);
          setDashMsg('Pagos actualizados.', 'ok');
        } catch (err) {
          setEditorMsg(ventaId, `Error al guardar: ${err.message}`, 'error');
        }
      }
    });
  }

  // -------------------------
  // Últimas ventas (CON FILTRO)
  // -------------------------
  async function renderUltimasVentas() {
    const empty = $('ultimasVentasEmpty');
    const tabla = $('ultimasVentasTabla');
    const tbody = $('ultimasVentasTbody');
    if (!tbody) return;

    editorOpenVentaId = null;

    const filtradas = [];
    for (const v of ventas) {
      if (filtradas.length >= 5) break;
      // eslint-disable-next-line no-await-in-loop
      const ok = await ventaMatchFiltroAsync(v);
      if (ok) filtradas.push(v);
    }

    if (filtradas.length === 0) {
      if (empty) empty.style.display = 'block';
      if (tabla) tabla.style.display = 'none';
      tbody.innerHTML = '';
      return;
    }

    if (empty) empty.style.display = 'none';
    if (tabla) tabla.style.display = 'table';

    tbody.innerHTML = filtradas.map(v => {
      const metodo = normalizeMetodo(v.metodo_pago);
      const cliente = v.cliente_nombre || 'Consumidor final';
      const hora = String(v.fecha || '').slice(11, 16) || '—';
      const total = parseMoneyInput(v.total || 0);

      return `
        <tr data-venta-row="${v.id}">
          <td class="col-hora">${hora}</td>
          <td class="col-cliente">
            <span>${esc(cliente)}</span>
          </td>
          <td class="col-total" style="font-weight:850;">$${money(total)}</td>
          <td class="col-metodo">
            <span class="badgeMetodo">${esc(metodo)}</span>
          </td>
          <td class="col-acciones">
            <button class="btn" data-action="editInline" data-id="${v.id}" type="button">
              Editar pago
            </button>
          </td>
        </tr>
      `;
    }).join('');

    tbody.onclick = (e) => {
      const btn = e.target?.closest?.('button[data-action="editInline"]');
      if (!btn) return;

      const id = Number(btn.dataset.id || 0);
      const venta = ventas.find(x => Number(x.id) === id);
      if (!venta) return;

      openEditorForVenta(venta);
    };
  }

  async function loadAndRender() {
    setDashMsg('', 'info');
    try {
      ventas = await apiJSON(`${API}/ventas`);
      await renderUltimasVentas();
      renderStats();
    } catch (e) {
      setDashMsg(`No pude cargar ventas: ${e.message}`, 'error');
      ventas = [];
      await renderUltimasVentas();
      renderStats();
    }
  }

  async function bindDashboardActions() {
    $('btnRefrescar')?.addEventListener('click', loadAndRender);

    $('goNuevaVenta')?.addEventListener('click', async () => {
      try {
        const abierto = await apiJSON(`${API}/caja/turno-abierto`).catch(() => null);
        window.location.assign(abierto ? './nueva-venta.html' : './abrir-caja.html');
      } catch {
        window.location.assign('./abrir-caja.html');
      }
    });

    $('goCaja')?.addEventListener('click', async () => {
      try {
        const abierto = await apiJSON(`${API}/caja/turno-abierto`).catch(() => null);
        window.location.assign(abierto ? './caja.html' : './abrir-caja.html');
      } catch {
        window.location.assign('./abrir-caja.html');
      }
    });

    $('goHistorial')?.addEventListener('click', () => {
      window.location.assign('./historial-caja.html');
    });
  }

  window.initDashboard = async function initDashboard() {
    if (__inited) return;
    __inited = true;

    await bindDashboardActions();
    bindFiltroMedioPago();
    await loadAndRender();
  };
})();