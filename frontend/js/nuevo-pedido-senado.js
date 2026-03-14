// frontend/js/nuevo-pedido-senado.js
// Nuevo Pedido Señado - crear pedido con seña
// Requiere backend:
//   GET  /api/clientes
//   GET  /api/productos
//   POST /api/pedidos-senados
// Se inicializa con window.initNuevoPedidoSenado()

(function () {
  let __inited = false;

  const API = 'http://localhost:3000/api';
  const rootId = 'pedidoSenadoRoot';

  const $ = (id) => document.getElementById(id);

  function money(n) {
    const num = Number(n || 0);
    return num.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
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
    return Math.max(0, n);
  }

  function red(n) {
    return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
  }

  async function fetchJSON(url, options = {}) {
    const res = await fetch(url, options);
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    const isJson = ct.includes('application/json');

    if (!res.ok) {
      const body = isJson ? await res.json().catch(() => ({})) : await res.text().catch(() => '');
      const msg = body?.error || body?.message || (typeof body === 'string' ? body : '') || `HTTP ${res.status}`;
      throw new Error(msg);
    }
    return isJson ? res.json() : res.text();
  }

  function setMsg(text, type = 'info') {
    const el = $('psMsg');
    if (!el) return;
    el.textContent = text || '';
    el.style.display = text ? 'block' : 'none';
    el.className = `notice ${type}`.trim();
  }

  // -------------------------
  // Estado
  // -------------------------
  let clientes = [];
  let productos = [];

  const pedido = {
    cliente_id: null,
    cliente_nombre: 'Consumidor final',
    items: [],
    descuento_tipo: 'NINGUNO',
    descuento_valor: 0,
    sena: 0,
    fecha_retiro: '',
    notas: ''
  };

  // -------------------------
  // UI base
  // -------------------------
  function mountBaseUI() {
    const root = $(rootId);
    if (!root) return;

    root.innerHTML = `
      <div class="row" style="justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap;">
        <div>
          <div class="small" style="opacity:.9;">Completá cliente, productos, descuento y seña.</div>
        </div>
        <div class="row" style="gap:10px;">
          <button class="btn" id="btnVolverPedidos" type="button">Volver</button>
        </div>
      </div>

      <div style="height:14px;"></div>

      <div class="grid" style="grid-template-columns: 1.4fr 0.9fr; gap:14px; align-items:start;">
        <!-- Col izquierda -->
        <div class="col">

          <!-- Cliente -->
          <div class="card" style="padding:14px;">
            <div style="font-weight:900; margin-bottom:10px;">Cliente</div>
            <div class="row" style="gap:10px; align-items:center;">
              <select class="input" id="psCliente" style="flex:1;">
                <option value="">Consumidor final</option>
              </select>
              <button class="btn" type="button" id="psClearCliente">Limpiar</button>
            </div>
            <div class="small" style="margin-top:8px; opacity:.85;">
              Seleccionado: <span style="font-weight:900;" id="psClienteSel">Consumidor final</span>
            </div>
          </div>

          <div style="height:14px;"></div>

          <!-- Productos -->
          <div class="card" style="padding:14px;">
            <div class="row" style="justify-content:space-between; align-items:center;">
              <div style="font-weight:900;">Productos</div>
              <button class="btn" id="psAddItem" type="button">+ Agregar</button>
            </div>

            <div style="height:10px;"></div>

            <div id="psItemsEmpty" class="card" style="padding:14px; opacity:.85; border-style:dashed;">
              Agregá productos al pedido.
            </div>

            <div id="psItemsList" style="display:none;"></div>
          </div>

          <div style="height:14px;"></div>

          <!-- Descuento -->
          <div class="card" style="padding:14px;">
            <div style="font-weight:900; margin-bottom:10px;">Descuento</div>

            <div class="row" style="gap:10px; flex-wrap:wrap;">
              <button class="pill" type="button" id="psDescNone">Sin descuento</button>
              <button class="pill" type="button" id="psDescPercent">% Aplicar descuento</button>
              <button class="pill" type="button" id="psDescFixed">$ Fijo</button>
            </div>

            <div style="height:10px;"></div>

            <div class="grid" style="grid-template-columns:1fr 1fr; gap:10px;">
              <div>
                <div class="small" style="margin-bottom:6px;">Valor</div>
                <input class="input" id="psDescVal" type="text" inputmode="decimal" value="0" />
                <div class="small" style="opacity:.8; margin-top:6px;" id="psDescHint">Tipo: ninguno</div>
              </div>

              <div>
                <div class="small" style="margin-bottom:6px;">Notas (opcional)</div>
                <input class="input" id="psNotas" type="text" placeholder="Notas o comentarios..." />
              </div>
            </div>
          </div>

          <div style="height:14px;"></div>

          <!-- Seña / retiro -->
          <div class="card" style="padding:14px;">
            <div style="font-weight:900; margin-bottom:10px;">Seña / Retiro</div>

            <div class="grid" style="grid-template-columns:1fr 1fr; gap:10px;">
              <div>
                <div class="small" style="margin-bottom:6px;">Monto de la seña *</div>
                <input class="input" id="psSena" type="text" inputmode="decimal" value="0" />
              </div>

              <div>
                <div class="small" style="margin-bottom:6px;">Fecha estimada de retiro</div>
                <input class="input" id="psFechaRetiro" type="date" />
              </div>
            </div>
          </div>

          <div class="notice info" id="psMsg" style="display:none; margin-top:12px;"></div>
        </div>

        <!-- Col derecha -->
        <div class="col">
          <div class="card" style="padding:14px;">
            <div style="font-weight:900; margin-bottom:10px;">Resumen del Pedido</div>

            <div class="row" style="justify-content:space-between; opacity:.9;">
              <div>Subtotal</div>
              <div style="font-weight:900;" id="psSubtotal">$0,00</div>
            </div>

            <div class="row" style="justify-content:space-between; opacity:.9; margin-top:8px;">
              <div>Total del pedido</div>
              <div style="font-weight:900;" id="psTotal">$0,00</div>
            </div>

            <div class="row" style="justify-content:space-between; opacity:.9; margin-top:8px;">
              <div>Seña</div>
              <div style="font-weight:900;" id="psSenaOut">$0,00</div>
            </div>

            <div style="height:10px;"></div>
            <div style="height:1px; background:rgba(255,255,255,0.08);"></div>
            <div style="height:10px;"></div>

            <div class="row" style="justify-content:space-between;">
              <div style="font-weight:900;">Saldo pendiente</div>
              <div style="font-weight:900; font-size:20px; color:var(--accent);" id="psSaldo">$0,00</div>
            </div>
          </div>

          <div style="height:14px;"></div>

          <button class="cta" id="psGuardarPedido" type="button" style="width:100%; padding:14px;">
            Registrar Pedido
          </button>
        </div>
      </div>

      <!-- Modal agregar item -->
      <div class="modal" id="psItemModal" style="display:none;">
        <div class="modal-card">
          <div class="card" style="padding:14px;">
            <div class="row" style="justify-content:space-between; align-items:flex-start;">
              <div style="font-weight:900;">Agregar producto</div>
              <button class="btn" id="psItemClose" type="button">Cerrar</button>
            </div>

            <div style="height:12px;"></div>

            <div class="grid" style="grid-template-columns:1fr 1fr; gap:10px;">
              <div style="grid-column:1 / -1;">
                <div class="small" style="margin-bottom:6px;">Producto</div>
                <select class="input" id="psProducto"></select>
              </div>

              <div>
                <div class="small" style="margin-bottom:6px;">Cantidad</div>
                <input class="input" id="psCantidad" type="text" inputmode="decimal" value="1" />
              </div>

              <div>
                <div class="small" style="margin-bottom:6px;">Precio unitario</div>
                <input class="input" id="psPrecio" type="text" inputmode="decimal" value="0" />
              </div>
            </div>

            <div class="notice info" id="psItemMsg" style="display:none; margin-top:12px;"></div>

            <div class="row" style="justify-content:flex-end; gap:10px; margin-top:12px;">
              <button class="cta" id="psItemAdd" type="button">Agregar</button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  // -------------------------
  // Carga data
  // -------------------------
  async function loadData() {
    clientes = await fetchJSON(`${API}/clientes`).catch(() => []);
    productos = await fetchJSON(`${API}/productos`).catch(() => []);
    if (!Array.isArray(clientes)) clientes = [];
    if (!Array.isArray(productos)) productos = [];
  }

  function bindClienteUI() {
    const sel = $('psCliente');
    if (!sel) return;

    // llenar options
    sel.innerHTML = `<option value="">Consumidor final</option>` + clientes.map(c => {
      const id = Number(c.id || 0);
      const nom = String(c.nombre || '').trim() || `Cliente #${id}`;
      return `<option value="${id}">${nom}</option>`;
    }).join('');

    sel.addEventListener('change', () => {
      const id = Number(sel.value || 0);
      if (id > 0) {
        const c = clientes.find(x => Number(x.id) === id);
        pedido.cliente_id = id;
        pedido.cliente_nombre = c?.nombre || 'Consumidor final';
      } else {
        pedido.cliente_id = null;
        pedido.cliente_nombre = 'Consumidor final';
      }
      $('psClienteSel').textContent = pedido.cliente_nombre;
    });

    $('psClearCliente')?.addEventListener('click', () => {
      sel.value = '';
      pedido.cliente_id = null;
      pedido.cliente_nombre = 'Consumidor final';
      $('psClienteSel').textContent = pedido.cliente_nombre;
    });
  }

  function openItemModal() {
    const m = $('psItemModal');
    if (!m) return;
    m.style.display = 'flex';

    const sel = $('psProducto');
    if (sel) {
      sel.innerHTML = productos.map(p => {
        const id = Number(p.id || 0);
        const nom = String(p.nombre || '').trim() || `Producto #${id}`;
        return `<option value="${id}">${nom}</option>`;
      }).join('');
    }

    $('psCantidad').value = '1';
    $('psPrecio').value = '0';
    setItemMsg('', 'info');

    // UX: focus sin seleccionar todo
    setTimeout(() => {
      try { $('psCantidad')?.focus(); } catch (_) {}
    }, 30);
  }

  function closeItemModal() {
    const m = $('psItemModal');
    if (m) m.style.display = 'none';
  }

  function setItemMsg(text, type = 'info') {
    const el = $('psItemMsg');
    if (!el) return;
    el.textContent = text || '';
    el.style.display = text ? 'block' : 'none';
    el.className = `notice ${type}`.trim();
  }

  function addItemFromModal() {
    const prodId = Number($('psProducto')?.value || 0);
    const prod = productos.find(p => Number(p.id) === prodId);

    if (!prodId || !prod) {
      setItemMsg('Seleccioná un producto válido.', 'error');
      return;
    }

    const cantidad = red(parseMoneyInput($('psCantidad')?.value || 0));
    const precio = red(parseMoneyInput($('psPrecio')?.value || 0));

    if (cantidad <= 0) {
      setItemMsg('Cantidad inválida.', 'error');
      return;
    }
    if (precio <= 0) {
      setItemMsg('Precio inválido.', 'error');
      return;
    }

    const total = red(cantidad * precio);

    pedido.items.push({
      producto_id: prodId,
      producto_nombre: prod.nombre,
      cantidad,
      precio_unit: precio,
      total
    });

    closeItemModal();
    renderItems();
    renderResumen();
  }

  function renderItems() {
    const empty = $('psItemsEmpty');
    const list = $('psItemsList');

    if (!list || !empty) return;

    if (!pedido.items.length) {
      empty.style.display = 'block';
      list.style.display = 'none';
      list.innerHTML = '';
      return;
    }

    empty.style.display = 'none';
    list.style.display = 'block';

    list.innerHTML = pedido.items.map((it, idx) => {
      return `
        <div class="row" style="justify-content:space-between; gap:12px; border-top:1px solid rgba(255,255,255,0.06); padding:10px 0;">
          <div style="min-width:0;">
            <div style="font-weight:900;">${it.producto_nombre}</div>
            <div class="small" style="opacity:.85;">
              ${money(it.cantidad)} × $${money(it.precio_unit)}
            </div>
          </div>

          <div class="row" style="gap:10px; align-items:center;">
            <div style="font-weight:900;">$${money(it.total)}</div>
            <button class="btn" type="button" data-del="${idx}">🗑</button>
          </div>
        </div>
      `;
    }).join('');

    list.onclick = (e) => {
      const btn = e.target?.closest?.('[data-del]');
      if (!btn) return;
      const idx = Number(btn.getAttribute('data-del'));
      if (!Number.isFinite(idx)) return;

      pedido.items.splice(idx, 1);
      renderItems();
      renderResumen();
    };
  }

  function applyDescButtonsUI() {
    const bNone = $('psDescNone');
    const bPct = $('psDescPercent');
    const bFix = $('psDescFixed');

    function sync() {
      const t = pedido.descuento_tipo;
      [bNone, bPct, bFix].forEach(b => b?.classList.remove('active'));

      if (t === 'NINGUNO') bNone?.classList.add('active');
      else if (t === 'PERCENT') bPct?.classList.add('active');
      else if (t === 'FIJO') bFix?.classList.add('active');

      $('psDescHint').textContent =
        t === 'NINGUNO' ? 'Tipo: ninguno' : t === 'PERCENT' ? 'Tipo: porcentaje' : 'Tipo: fijo';
    }

    bNone?.addEventListener('click', () => {
      pedido.descuento_tipo = 'NINGUNO';
      pedido.descuento_valor = 0;
      $('psDescVal').value = '0';
      sync();
      renderResumen();
    });

    bPct?.addEventListener('click', () => {
      pedido.descuento_tipo = 'PERCENT';
      sync();
      renderResumen();
    });

    bFix?.addEventListener('click', () => {
      pedido.descuento_tipo = 'FIJO';
      sync();
      renderResumen();
    });

    $('psDescVal')?.addEventListener('input', () => {
      pedido.descuento_valor = red(parseMoneyInput($('psDescVal')?.value || 0));
      renderResumen();
    });

    $('psNotas')?.addEventListener('input', () => {
      pedido.notas = String($('psNotas')?.value || '').trim();
    });

    sync();
  }

  function renderResumen() {
    const subtotal = red(pedido.items.reduce((acc, it) => acc + Number(it.total || 0), 0));

    let descMonto = 0;
    const val = Number(pedido.descuento_valor || 0);

    if (pedido.descuento_tipo === 'PERCENT') {
      const pct = Math.max(0, Math.min(100, val));
      descMonto = red(subtotal * (pct / 100));
    } else if (pedido.descuento_tipo === 'FIJO') {
      descMonto = red(Math.max(0, val));
    }

    const total = red(Math.max(0, subtotal - descMonto));
    const sena = red(parseMoneyInput($('psSena')?.value || 0));
    const saldo = red(Math.max(0, total - sena));

    $('psSubtotal').textContent = `$${money(subtotal)}`;
    $('psTotal').textContent = `$${money(total)}`;
    $('psSenaOut').textContent = `-$${money(sena)}`;
    $('psSaldo').textContent = `$${money(saldo)}`;

    pedido.sena = sena;
    pedido.fecha_retiro = String($('psFechaRetiro')?.value || '').trim();
  }

  async function registrarPedido() {
    setMsg('', 'info');

    if (!pedido.items.length) {
      setMsg('Agregá al menos un producto.', 'error');
      return;
    }

    // Seña puede ser 0, pero en tu UI aparece como requerido:
    // si querés forzarlo, dejalo así:
    if (red(Number(pedido.sena || 0)) <= 0) {
      setMsg('La seña debe ser mayor a 0.', 'error');
      return;
    }

    const payload = {
      cliente_id: pedido.cliente_id,
      cliente_nombre: pedido.cliente_nombre,
      fecha_retiro: pedido.fecha_retiro || null,
      notas: pedido.notas || null,
      descuento_tipo: pedido.descuento_tipo,
      descuento_valor: red(Number(pedido.descuento_valor || 0)),
      sena: red(Number(pedido.sena || 0)),
      items: pedido.items.map(it => ({
        producto_id: it.producto_id,
        producto_nombre: it.producto_nombre,
        cantidad: red(Number(it.cantidad || 0)),
        precio_unit: red(Number(it.precio_unit || 0)),
        total: red(Number(it.total || 0))
      }))
    };

    try {
      setMsg('Registrando...', 'info');

      const r = await fetchJSON(`${API}/pedidos-senados`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      setMsg(`Pedido registrado OK. ID: ${r?.id || r?.lastID || '—'}`, 'ok');

      // volver a lista
      setTimeout(() => {
        window.location.assign('./pedidos-senados.html');
      }, 450);
    } catch (err) {
      setMsg(`Error al registrar: ${err.message}`, 'error');
    }
  }

  function bindUI() {
    $('btnVolverPedidos')?.addEventListener('click', () => {
      window.location.assign('./pedidos-senados.html');
    });

    $('psAddItem')?.addEventListener('click', openItemModal);
    $('psItemClose')?.addEventListener('click', closeItemModal);
    $('psItemModal')?.addEventListener('click', (ev) => {
      if (ev.target && ev.target.id === 'psItemModal') closeItemModal();
    });
    $('psItemAdd')?.addEventListener('click', addItemFromModal);

    $('psSena')?.addEventListener('input', renderResumen);
    $('psFechaRetiro')?.addEventListener('change', renderResumen);

    $('psGuardarPedido')?.addEventListener('click', registrarPedido);
  }

  window.initNuevoPedidoSenado = async function initNuevoPedidoSenado() {
    if (__inited) return;
    __inited = true;

    mountBaseUI();
    bindUI();

    try {
      await loadData();
      bindClienteUI();
      applyDescButtonsUI();
      renderItems();
      renderResumen();
    } catch (e) {
      setMsg(`No se pudo cargar data: ${e.message}`, 'error');
    }
  };
})();
 