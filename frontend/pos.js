// frontend/pos.js
// POS - Nueva Venta (compatible con nueva-venta.html inyectado)
// - NO usa DOMContentLoaded
// - Se inicializa llamando: window.initPos() después de inyectar HTML

(function () {
  let __initedPos = false;

  const API = 'http://localhost:3000/api';

  // -------------------------
  // Helpers
  // -------------------------
  const $ = (id) => document.getElementById(id);

  function money(n) {
    const num = Number(n || 0);
    return num.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  async function fetchJSON(url, options = {}) {
    const res = await fetch(url, options);
    const contentType = res.headers.get('content-type') || '';
    const isJson = contentType.includes('application/json');

    if (!res.ok) {
      const body = isJson ? await res.json().catch(() => ({})) : await res.text().catch(() => '');
      const msg = body?.error || body?.message || (typeof body === 'string' ? body : '') || `HTTP ${res.status}`;
      throw new Error(msg);
    }
    return isJson ? res.json() : res.text();
  }

  function showMsg(text, type = 'info') {
    const el = $('msg');
    if (!el) return;
    el.textContent = text || '';
    el.style.display = text ? 'block' : 'none';
    el.dataset.type = type;
    el.className = `notice ${type}`.trim();
  }

  function escapeHtml(s) {
    return String(s || '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#039;');
  }

  function isTelaItem(it) {
    return it?.tipo === 'TELA' || String(it?.producto_id || '').startsWith('TELA_');
  }

  // -------------------------
  // Estado
  // -------------------------
  let clientes = [];
  let productos = [];

  let items = []; // { producto_id, producto_nombre, precio_unitario, cantidad, tipo?, meta? }

  let descuentoTipo = 'ninguno'; // ninguno | porcentaje | fijo
  let descuentoValor = 0;

  let metodoPago = 'EFECTIVO'; // EFECTIVO|DEBITO|CREDITO|TRANSFERENCIA|MERCADO_PAGO|MIXTO
  let pagosMixtos = {
    EFECTIVO: 0,
    DEBITO: 0,
    CREDITO: 0,
    TRANSFERENCIA: 0,
    MERCADO_PAGO: 0
  };
  let modoMixto = false;

  // -------------------------
  // Cliente Combobox state
  // -------------------------
  let clientePopoverOpen = false;
  let clienteFiltrados = [];
  let clienteActiveIndex = -1;

  // MAX items visibles en el dropdown TOTAL (incluye "Venta sin cliente")
  const CLIENTE_MAX_VISIBLE_TOTAL = 3;

  // ===============================
  // API pública para selector de telas (USA ID REAL DE PRODUCTO)
  // ===============================
  window.agregarTelaAlPos = function agregarTelaAlPos(tela) {
    const prod = productos.find(p => String(p?.nombre || '').trim() === String(tela?.nombre || '').trim());

    if (!prod || !prod.id) {
      alert(`Esta tela no existe como producto en la DB: "${tela?.nombre}".\n\nSolución: crearla en /api/productos con ese mismo nombre.`);
      console.error('Tela sin producto real en DB:', tela);
      return;
    }

    const pid = Number(prod.id);
    const existing = items.find(it => Number(it.producto_id) === pid);

    if (existing) {
      existing.cantidad = Number(existing.cantidad) + Number(tela.cantidad || 0.3);
      existing.tipo = 'TELA';
      existing.meta = { ancho: tela.ancho };
    } else {
      items.push({
        producto_id: pid,
        producto_nombre: prod.nombre,
        precio_unitario: Number(prod.precio || tela.precio || 0),
        cantidad: Number(tela.cantidad || 0.3),
        tipo: 'TELA',
        meta: { ancho: tela.ancho }
      });
    }

    renderItems();
  };

  // -------------------------
  // Cálculos
  // -------------------------
  function calcSubtotal() {
    return items.reduce((acc, it) => acc + Number(it.precio_unitario) * Number(it.cantidad), 0);
  }

  function calcDescuentoMonto(subtotal) {
    const v = Number(descuentoValor || 0);
    if (descuentoTipo === 'porcentaje') return Math.max(0, subtotal * (v / 100));
    if (descuentoTipo === 'fijo') return Math.max(0, Math.min(subtotal, v));
    return 0;
  }

  function calcTotal() {
    const sub = calcSubtotal();
    const desc = calcDescuentoMonto(sub);
    return Math.max(0, sub - desc);
  }

  // -------------------------
  // Render UI: resumen + items
  // -------------------------
  function renderResumen() {
    const sub = calcSubtotal();
    const desc = calcDescuentoMonto(sub);
    const total = calcTotal();

    if ($('subTotalTxt')) $('subTotalTxt').textContent = `$${money(sub)}`;
    if ($('descuentoTxt')) $('descuentoTxt').textContent = `$${money(desc)}`;
    if ($('totalTxt')) $('totalTxt').textContent = `$${money(total)}`;

    renderPagoModal();
  }

  function renderItems() {
    const empty = $('productosEmpty');
    const wrap = $('productosTablaWrap');
    const tbody = $('tbodyItems');
    if (!tbody) return;

    tbody.innerHTML = '';

    if (items.length === 0) {
      if (empty) empty.style.display = 'block';
      if (wrap) wrap.style.display = 'none';
      renderResumen();
      return;
    }

    if (empty) empty.style.display = 'none';
    if (wrap) wrap.style.display = 'block';

    for (const it of items) {
      const tr = document.createElement('tr');
      const subtotal = Number(it.precio_unitario) * Number(it.cantidad);

      const esTela = isTelaItem(it);
      const min = esTela ? '0.3' : '1';
      const step = esTela ? '0.1' : '1';

      tr.innerHTML = `
        <td>
          ${escapeHtml(it.producto_nombre)}
          ${esTela
            ? `<div class="small">Tela · Ancho ${escapeHtml(it?.meta?.ancho ?? '-')} m</div>`
            : ''
          }
        </td>

        <td style="text-align:right;">$${money(it.precio_unitario)}</td>

        <td style="text-align:right;">
          <input
            class="input"
            data-id="${escapeHtml(String(it.producto_id))}"
            data-field="cantidad"
            type="number"
            min="${min}"
            step="${step}"
            value="${escapeHtml(String(it.cantidad))}"
            style="max-width:80px;"
          />
        </td>

        <td style="text-align:right;">$${money(subtotal)}</td>

        <td style="text-align:right;">
          <button class="btn" data-id="${escapeHtml(String(it.producto_id))}" data-action="remove" type="button">✕</button>
        </td>
      `;

      tbody.appendChild(tr);
    }

    tbody.oninput = (e) => {
      const t = e.target;
      if (!(t instanceof HTMLInputElement)) return;
      const id = String(t.dataset.id || '');
      if (!id) return;
      if (t.dataset.field !== 'cantidad') return;

      const item = items.find(x => String(x.producto_id) === id);
      if (!item) return;

      const esTela = isTelaItem(item);
      const min = esTela ? 0.3 : 1;

      const val = Number(t.value);
      item.cantidad = isFinite(val) ? Math.max(min, val) : min;
      renderItems();
    };

    tbody.onclick = (e) => {
      const btn = e.target?.closest?.('button[data-action="remove"]');
      if (!btn) return;

      const id = String(btn.dataset.id || '');
      if (!id) return;

      items = items.filter(x => String(x.producto_id) !== id);
      renderItems();
    };

    renderResumen();
  }

  // -------------------------
  // Pago pills (simple)
  // -------------------------
  function renderPagoPills() {
    const cont = $('pagoPills');
    if (!cont) return;

    const medios = [
      { key: 'EFECTIVO', label: 'Efectivo' },
      { key: 'DEBITO', label: 'Débito' },
      { key: 'CREDITO', label: 'Crédito' },
      { key: 'TRANSFERENCIA', label: 'Transferencia' },
      { key: 'MERCADO_PAGO', label: 'Mercado Pago' }
    ];

    cont.innerHTML = '';

    for (const m of medios) {
      const b = document.createElement('button');
      b.className = 'pill';
      b.type = 'button';
      b.textContent = m.label;
      b.dataset.key = m.key;

      if (!modoMixto && metodoPago === m.key) b.classList.add('active');

      b.addEventListener('click', () => {
        modoMixto = false;
        metodoPago = m.key;
        cont.querySelectorAll('.pill').forEach(x => x.classList.remove('active'));
        b.classList.add('active');
        showMsg('', 'info');
      });

      cont.appendChild(b);
    }
  }

  // -------------------------
  // Productos: modal (Base44-like)
  // -------------------------
  function openDlgProductos() {
    const dlg = $('dlgProductos');
    if (dlg && typeof dlg.showModal === 'function') dlg.showModal();
  }

  function closeDlgProductos() {
    const dlg = $('dlgProductos');
    if (dlg && typeof dlg.close === 'function') dlg.close();
  }

  function getCategoriasFromProductos() {
    const set = new Set();
    for (const p of productos) {
      const c = (p && p.categoria) ? String(p.categoria) : '';
      if (c) set.add(c);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'es'));
  }

  function renderCategoriasSelect() {
    const sel = $('filtroCategoria');
    if (!sel) return;

    const current = sel.value || 'todas';
    const cats = getCategoriasFromProductos();

    sel.innerHTML = `<option value="todas">Todas</option>`;
    for (const c of cats) {
      const opt = document.createElement('option');
      opt.value = c;
      opt.textContent = c;
      sel.appendChild(opt);
    }

    sel.value = cats.includes(current) ? current : 'todas';
  }

  function addItem(prod, cantidad) {
    const pid = String(prod.id);
    if (!pid) return;

    const existing = items.find(x => String(x.producto_id) === pid);
    if (existing) {
      existing.cantidad = Number(existing.cantidad) + Number(cantidad);
    } else {
      items.push({
        producto_id: pid,
        producto_nombre: prod.nombre,
        precio_unitario: Number(prod.precio || 0),
        cantidad: Number(cantidad || 1),
        tipo: 'PRODUCTO'
      });
    }
    renderItems();
  }

  function productoMatches(p, q, cat) {
    const nombre = String(p?.nombre || '').toLowerCase();
    const matchSearch = !q || nombre.includes(q);
    const matchCategoria = (cat === 'todas') || (String(p?.categoria || '') === cat);
    return matchSearch && matchCategoria;
  }

  function renderProductosGrid() {
    const grid = $('productosGrid');
    const empty = $('productosEmpty2');
    const count = $('productosCount');
    if (!grid) return;

    const q = String($('buscarProducto')?.value || '').trim().toLowerCase();
    const cat = String($('filtroCategoria')?.value || 'todas');

    const list = productos
      .filter(p => productoMatches(p, q, cat))
      .slice(0, 200);

    if (count) {
      const total = productos.length;
      const mostrando = list.length;
      count.textContent = total === 0
        ? 'Sin productos cargados.'
        : `Mostrando ${mostrando} de ${total}${(q || cat !== 'todas') ? ' (filtrado)' : ''}.`;
    }

    if (list.length === 0) {
      grid.innerHTML = '';
      if (empty) empty.style.display = 'block';
      return;
    }

    if (empty) empty.style.display = 'none';

    grid.innerHTML = list.map(p => {
      const activo = (p.activo !== false);
      const categoria = p.categoria ? `<div class="small" style="opacity:.9;">${escapeHtml(p.categoria)}</div>` : '';
      const stock = (p.stock !== null && p.stock !== undefined) ? `<div class="small">Stock: ${escapeHtml(p.stock)}</div>` : '';
      const badgeInactivo = !activo
        ? `<div class="small" style="color: rgba(248,113,113,0.95); font-weight:700;">Inactivo</div>`
        : '';

      return `
        <div class="card" style="padding:12px; border-radius:16px;">
          <div style="display:flex; justify-content:space-between; gap:10px;">
            <div style="min-width:0;">
              <div style="font-weight:850; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
                ${escapeHtml(p.nombre)}
              </div>
              ${categoria}
            </div>
            <div style="text-align:right;">
              <div style="font-size:18px; font-weight:900; color: var(--accent);">
                $${money(p.precio)}
              </div>
              ${badgeInactivo}
            </div>
          </div>

          <div style="display:flex; justify-content:space-between; align-items:flex-end; margin-top:10px; gap:10px;">
            <div>
              ${stock}
            </div>

            <button class="btn" type="button"
              data-action="add"
              data-id="${escapeHtml(p.id)}"
              ${activo ? '' : 'disabled'}
              style="${activo ? '' : 'opacity:.55; cursor:not-allowed;'}"
            >
              Agregar
            </button>
          </div>
        </div>
      `;
    }).join('');

    grid.onclick = (e) => {
      const btn = e.target?.closest?.('button[data-action="add"]');
      if (!btn) return;

      const id = String(btn.dataset.id || '');
      const p = productos.find(x => String(x.id) === id);
      if (!p) return;

      if (p.activo === false) return;

      const cant = Number($('cantProducto')?.value || 1) || 1;
      addItem(p, cant);
    };
  }

  // -------------------------
  // Clientes: helpers
  // -------------------------
  function setMsgCliente(text) {
    const el = $('msgCliente');
    if (!el) return;
    el.textContent = text || '';
    el.style.display = text ? 'block' : 'none';
  }

  function tipoLabel(tipo) {
    switch (tipo) {
      case 'HABITUAL': return 'Habitual';
      case 'TAPICERO': return 'Tapicero';
      default: return 'Consumidor final';
    }
  }

    // -------------------------
  // Anti-duplicados (Base44-like): buscar y sugerir similares
  // -------------------------
  function norm(s) {
    return String(s || '').trim().toLowerCase();
  }

  function onlyDigits(s) {
    return String(s || '').replace(/\D/g, '');
  }

  // score simple para ordenar sugerencias (más alto = más parecido)
  function scoreSimilar(c, qNombre, qTel, qDni) {
    let score = 0;

    const cn = norm(c?.nombre);
    const ct = onlyDigits(c?.telefono);
    const cd = onlyDigits(c?.dni);

    if (qNombre && cn.includes(qNombre)) score += 3;
    if (qTel && ct && ct.includes(qTel)) score += 4;
    if (qDni && cd && cd.includes(qDni)) score += 5;

    // bonus si coincide “mucho” en nombre (prefijo)
    if (qNombre && cn.startsWith(qNombre)) score += 2;

    return score;
  }

  function buscarClientesSimilares(nombre, telefono, dni) {
    const qNombre = norm(nombre);
    const qTel = onlyDigits(telefono);
    const qDni = onlyDigits(dni);

    // si no hay nada escrito, no mostrar nada
    if (!qNombre && !qTel && !qDni) return [];

    // reglas: match por nombre (contains), tel, dni
    const similares = clientes
      .map(c => ({ c, score: scoreSimilar(c, qNombre, qTel, qDni) }))
      .filter(x => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 3) // max 3 sugerencias
      .map(x => x.c);

    return similares;
  }

  function renderClientesSimilaresEnModal() {
    const wrap = $('cliSimilaresWrap');
    const cont = $('cliSimilares');
    if (!wrap || !cont) return;

    const nombre = $('cliNombre')?.value || '';
    const tel = $('cliTel')?.value || '';
    const dni = $('cliDni')?.value || '';

    const similares = buscarClientesSimilares(nombre, tel, dni);

    if (similares.length === 0) {
      wrap.style.display = 'none';
      cont.innerHTML = '';
      return;
    }

    wrap.style.display = 'block';

    cont.innerHTML = similares.map((c) => {
      const telTxt = c.telefono ? ` • ${escapeHtml(c.telefono)}` : '';
      const dniTxt = c.dni ? ` • DNI ${escapeHtml(c.dni)}` : '';
      const tipo = tipoLabel(c.tipo);

      // badges por qué matcheó (info útil)
      const badges = [];
      if (nombre && norm(c.nombre).includes(norm(nombre))) badges.push('Nombre');
      if (tel && onlyDigits(c.telefono).includes(onlyDigits(tel))) badges.push('Tel');
      if (dni && onlyDigits(c.dni).includes(onlyDigits(dni))) badges.push('DNI');

      const badgesHtml = badges.length
        ? ` <span class="cliSimBadge">${escapeHtml(badges.join(' + '))}</span>`
        : '';

      return `
        <div class="cliSimItem" data-id="${escapeHtml(c.id)}">
          <div class="nombre">${escapeHtml(c.nombre)}${badgesHtml}</div>
          <div class="sub">${escapeHtml(tipo)}${telTxt}${dniTxt}</div>
        </div>
      `;
    }).join('');

    // click: seleccionar cliente existente y cerrar modal
    cont.onclick = (e) => {
      const item = e.target?.closest?.('.cliSimItem');
      if (!item) return;
      const id = item.dataset.id;
      if (!id) return;

      setClienteSeleccionado(Number(id));

      // cerrar modal
      const dlg = $('dlgCliente');
      if (dlg && typeof dlg.close === 'function') dlg.close();

      // limpiar sugerencias/inputs (opcional)
      if ($('cliNombre')) $('cliNombre').value = '';
      if ($('cliTel')) $('cliTel').value = '';
      if ($('cliDni')) $('cliDni').value = '';
      if ($('cliEmail')) $('cliEmail').value = '';
      if ($('cliNotas')) $('cliNotas').value = '';

      // ocultar wrap
      const wrap = $('cliSimilaresWrap');
      const cont = $('cliSimilares');
      if (wrap) wrap.style.display = 'none';
      if (cont) cont.innerHTML = '';
    };
  }


  function actualizarHintClienteSeleccionado() {
    const sel = $('clienteSelect');
    const hint = $('clienteHint');
    const txt = $('clienteComboTxt');
    if (!sel || !hint || !txt) return;

    if (!sel.value) {
      txt.textContent = 'Consumidor final';
      hint.textContent = 'Consumidor final (sin cliente).';
      return;
    }

    const c = clientes.find(x => Number(x.id) === Number(sel.value));
    if (c) {
      txt.textContent = c.nombre;
      hint.textContent = `${c.nombre} • ${c.telefono || 'sin tel'} • ${tipoLabel(c.tipo)}`;
    } else {
      txt.textContent = 'Cliente';
      hint.textContent = 'Cliente seleccionado.';
    }
  }

  function setClienteSeleccionado(id) {
    const sel = $('clienteSelect');
    if (!sel) return;
    sel.value = id ? String(id) : '';
    actualizarHintClienteSeleccionado();
  }

  function renderClientesSelect() {
    const sel = $('clienteSelect');
    if (!sel) return;

    const current = sel.value;

    sel.innerHTML = `<option value="">Consumidor final</option>`;
    for (const c of clientes) {
      const opt = document.createElement('option');
      opt.value = String(c.id);
      opt.textContent = c.nombre;
      sel.appendChild(opt);
    }

    if (current) sel.value = current;
    actualizarHintClienteSeleccionado();
  }

  // -------------------------
  // Cliente Popover (Base44-like)
  // -------------------------
  function posicionarPopover() {
    const btn = $('clienteComboBtn');
    const pop = $('clientePopover');
    if (!btn || !pop) return;

    const r = btn.getBoundingClientRect();

    const top = window.scrollY + r.bottom + 10;
    const left = window.scrollX + r.left;

    pop.style.top = `${top}px`;
    pop.style.left = `${left}px`;
    pop.style.width = `${Math.max(360, r.width)}px`;
  }

  function openClientePopover() {
    const pop = $('clientePopover');
    if (!pop) return;

    posicionarPopover();
    pop.style.display = 'block';
    clientePopoverOpen = true;

    // default activo: "venta sin cliente"
    clienteActiveIndex = -1;

    renderClienteResultados();
    highlightActiveCliente();

    setTimeout(() => {
      $('clienteBuscar')?.focus();
      $('clienteBuscar')?.select?.();
    }, 0);
  }

  function closeClientePopover() {
    const pop = $('clientePopover');
    if (!pop) return;
    pop.style.display = 'none';
    clientePopoverOpen = false;
    clienteActiveIndex = -1;
  }

  function toggleClientePopover() {
    if (clientePopoverOpen) closeClientePopover();
    else openClientePopover();
  }

  function getClienteFiltroQuery() {
    return String($('clienteBuscar')?.value || '').trim().toLowerCase();
  }

  function clienteMatches(c, q) {
    if (!q) return true;
    const nombre = String(c?.nombre || '').toLowerCase();
    const tel = String(c?.telefono || '').toLowerCase();
    const dni = String(c?.dni || '').toLowerCase();
    return nombre.includes(q) || tel.includes(q) || dni.includes(q);
  }

  function renderClienteResultados() {
    const cont = $('clienteResultados');
    if (!cont) return;

    const q = getClienteFiltroQuery();

    // Querés 2 visibles total => 1 es "Venta sin cliente", quedan (2-1)=1 cliente real
    const maxClientesReales = Math.max(0, CLIENTE_MAX_VISIBLE_TOTAL - 1);

    clienteFiltrados = clientes
      .filter(c => clienteMatches(c, q))
      .slice(0, maxClientesReales);

    let html = `
      <div class="clienteItem" data-action="none" data-index="-1">
        <div class="nombre">Venta sin cliente</div>
        <div class="sub">Consumidor final</div>
      </div>
    `;

    if (clienteFiltrados.length === 0) {
      html += `
        <div class="clienteItem is-disabled" style="cursor:default;">
          <div class="nombre">Sin resultados</div>
          <div class="sub">Probá con otro nombre/teléfono/DNI.</div>
        </div>
      `;
      cont.innerHTML = html;
      return;
    }

    html += clienteFiltrados.map((c, idx) => {
      const tel = c.telefono ? ` • ${escapeHtml(c.telefono)}` : '';
      const dni = c.dni ? ` • DNI ${escapeHtml(c.dni)}` : '';
      const tipo = tipoLabel(c.tipo);
      return `
        <div class="clienteItem" data-action="pick" data-id="${escapeHtml(c.id)}" data-index="${idx}">
          <div class="nombre">${escapeHtml(c.nombre)}</div>
          <div class="sub">${escapeHtml(tipo)}${tel}${dni}</div>
        </div>
      `;
    }).join('');

    cont.innerHTML = html;

    // click select
    cont.onclick = (e) => {
      const item = e.target?.closest?.('.clienteItem');
      if (!item) return;

      const action = item.dataset.action;

      if (action === 'none') {
        setClienteSeleccionado(null);
        closeClientePopover();
        return;
      }

      if (action === 'pick') {
        const id = item.dataset.id;
        if (id) setClienteSeleccionado(Number(id));
        closeClientePopover();
        return;
      }
    };
  }

  function highlightActiveCliente() {
    const cont = $('clienteResultados');
    if (!cont) return;

    // ✅ limpiar highlights (ACÁ estaba el bug)
    cont.querySelectorAll('.clienteItem').forEach(el => {
      el.classList.remove('is-active');
    });

    const el =
      clienteActiveIndex === -1
        ? cont.querySelector('.clienteItem[data-action="none"]')
        : cont.querySelector(`.clienteItem[data-index="${clienteActiveIndex}"]`);

    if (!el) return;

    // ✅ marcar SOLO el activo con clase (sin inline styles)
    el.classList.add('is-active');

    try {
      el.scrollIntoView({ block: 'nearest' });
    } catch (_) {}
  }

  function clienteMove(delta) {
    const max = clienteFiltrados.length - 1;

    if (clienteActiveIndex === -1 && delta < 0) {
      clienteActiveIndex = max;
    } else if (clienteActiveIndex === max && delta > 0) {
      clienteActiveIndex = -1;
    } else {
      clienteActiveIndex = Math.max(-1, Math.min(max, clienteActiveIndex + delta));
    }

    highlightActiveCliente();
  }

  function clienteSelectActive() {
    if (!clientePopoverOpen) return;

    if (clienteActiveIndex === -1) {
      setClienteSeleccionado(null);
      closeClientePopover();
      return;
    }

    const c = clienteFiltrados[clienteActiveIndex];
    if (c?.id) {
      setClienteSeleccionado(Number(c.id));
      closeClientePopover();
    }
  }

  // -------------------------
  // Descuento
  // -------------------------
  function bindDescuento() {
    const pills = $('descuentoPills');
    const input = $('descuentoValor');
    if (!pills || !input) return;

    pills.addEventListener('click', (e) => {
      const btn = e.target;
      if (!(btn instanceof HTMLElement)) return;
      if (!btn.classList.contains('pill')) return;

      const tipo = btn.dataset.tipo;
      if (!tipo) return;

      pills.querySelectorAll('.pill').forEach(x => x.classList.remove('active'));
      btn.classList.add('active');

      descuentoTipo = tipo;

      if (descuentoTipo === 'ninguno') {
        descuentoValor = 0;
        input.value = '';
        input.disabled = true;
      } else {
        input.disabled = false;
        if (!input.value) input.value = '0';
      }

      renderResumen();
    });

    input.addEventListener('input', () => {
      descuentoValor = Number(input.value || 0);
      renderResumen();
    });
  }

  // -------------------------
  // Pago mixto
  // -------------------------
  function openDlgPagos() {
    const dlg = $('dlgPagos');
    if (dlg && typeof dlg.showModal === 'function') dlg.showModal();
    modoMixto = true;
    metodoPago = 'MIXTO';
    showMsg('', 'info');
    renderPagoModal();
  }

  function closeDlgPagos() {
    const dlg = $('dlgPagos');
    if (dlg && typeof dlg.close === 'function') dlg.close();
  }

  function sumPagosMixtos() {
    return (
      Number(pagosMixtos.EFECTIVO || 0) +
      Number(pagosMixtos.DEBITO || 0) +
      Number(pagosMixtos.CREDITO || 0) +
      Number(pagosMixtos.TRANSFERENCIA || 0) +
      Number(pagosMixtos.MERCADO_PAGO || 0)
    );
  }

  function renderPagoModal() {
    const total = calcTotal();

    if ($('pagoTotalTxt')) $('pagoTotalTxt').textContent = `$${money(total)}`;
    if ($('pagoPagadoTxt')) $('pagoPagadoTxt').textContent = `$${money(sumPagosMixtos())}`;
    if ($('pagoRestanteTxt')) $('pagoRestanteTxt').textContent = `$${money(Math.max(0, total - sumPagosMixtos()))}`;

    const msgEl = $('pagoMsg');
    if (msgEl) {
      const diff = Math.abs(total - sumPagosMixtos());
      msgEl.textContent = diff < 0.01 ? 'OK: la suma coincide con el total.' : 'La suma debe coincidir con el total.';
    }
  }

  function bindPagoModalInputs() {
    const map = [
      ['pagoEfectivo', 'EFECTIVO'],
      ['pagoDebito', 'DEBITO'],
      ['pagoCredito', 'CREDITO'],
      ['pagoTransferencia', 'TRANSFERENCIA'],
      ['pagoMP', 'MERCADO_PAGO']
    ];

    for (const [id, key] of map) {
      const el = $(id);
      if (!el) continue;
      el.addEventListener('input', () => {
        pagosMixtos[key] = Number(el.value || 0);
        renderPagoModal();
      });
    }
  }

  // -------------------------
  // Registrar venta
  // -------------------------
  async function registrarVenta() {
    showMsg('', 'info');

    const turno = await fetchJSON(`${API}/caja/turno-abierto`).catch(() => null);
    if (!turno) {
      showMsg('No hay turno de caja abierto. Abrí caja primero.', 'error');
      return;
    }

    if (items.length === 0) {
      showMsg('Agregá al menos un producto.', 'error');
      return;
    }

    const subtotal = calcSubtotal();
    const descuento_monto = calcDescuentoMonto(subtotal);
    const total = calcTotal();

    if (!isFinite(subtotal) || subtotal <= 0) {
      showMsg('El subtotal es inválido. Revisá cantidades/precios.', 'error');
      return;
    }

    if (!isFinite(total) || total <= 0) {
      showMsg('El total quedó en $0. Revisá el descuento.', 'error');
      return;
    }

    if (descuento_monto > subtotal + 0.01) {
      showMsg('El descuento no puede ser mayor al subtotal.', 'error');
      return;
    }

    let metodo_pago = metodoPago;
    let pagos = [];

    if (modoMixto) {
      const suma = sumPagosMixtos();
      if (Math.abs(suma - total) > 0.01) {
        showMsg('Pago mixto inválido: la suma de pagos debe coincidir con el total.', 'error');
        return;
      }

      pagos = Object.entries(pagosMixtos)
        .filter(([, v]) => Number(v) > 0)
        .map(([medio_pago, monto]) => ({ medio_pago, monto: Number(monto) }));

      metodo_pago = 'MIXTO';
    } else {
      pagos = [{ medio_pago: metodo_pago, monto: Number(total) }];
    }

    const notas = $('notas')?.value || '';

    const sel = $('clienteSelect');
    const clienteId = sel && sel.value ? Number(sel.value) : null;

    const clienteNombre = sel && sel.value
      ? (clientes.find(c => Number(c.id) === Number(sel.value))?.nombre || 'Cliente')
      : 'Consumidor final';

    const itemsParaBackend = items.map(it => {
      const pidNum = Number(it.producto_id);
      const producto_id = Number.isFinite(pidNum) ? pidNum : String(it.producto_id || '');

      return {
        producto_id,
        producto_nombre: String(it.producto_nombre || '').trim(),
        cantidad: Number(it.cantidad),
        precio_unitario: Number(it.precio_unitario),
        subtotal: Number(it.cantidad) * Number(it.precio_unitario),
        tipo: it.tipo || (isTelaItem(it) ? 'TELA' : 'PRODUCTO'),
        meta: isTelaItem(it) ? (it.meta || {}) : undefined
      };
    });

    const payload = {
      cliente_id: clienteId,
      cliente_nombre: clienteNombre,
      items: itemsParaBackend,
      subtotal: Number(subtotal),
      descuento_tipo: descuentoTipo,
      descuento_valor: Number(descuentoValor || 0),
      descuento_monto: Number(descuento_monto),
      total: Number(total),
      metodo_pago,
      pagos,
      notas
    };

    try {
      const data = await fetchJSON(`${API}/ventas`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      showMsg('Venta registrada correctamente.', 'ok');

      items = [];
      descuentoTipo = 'ninguno';
      descuentoValor = 0;
      modoMixto = false;
      metodoPago = 'EFECTIVO';
      pagosMixtos = { EFECTIVO: 0, DEBITO: 0, CREDITO: 0, TRANSFERENCIA: 0, MERCADO_PAGO: 0 };

      const dv = $('descuentoValor');
      if (dv) { dv.value = ''; dv.disabled = true; }

      const dp = $('descuentoPills');
      dp?.querySelectorAll('.pill').forEach(x => x.classList.remove('active'));
      dp?.querySelector('.pill[data-tipo="ninguno"]')?.classList.add('active');

      renderPagoPills();

      ['pagoEfectivo', 'pagoDebito', 'pagoCredito', 'pagoTransferencia', 'pagoMP'].forEach(id => {
        const el = $(id);
        if (el) el.value = 0;
      });

      renderPagoModal();
      renderItems();

      console.log('Venta OK:', data);
    } catch (e) {
      showMsg(`Error al registrar venta: ${e.message}`, 'error');
      console.error(e);
    }
  }

  // -------------------------
  // Init
  // -------------------------
  async function init() {
    $('btnVolver')?.addEventListener('click', () => {
      window.location.href = './dashboard.html';
    });

    // ---------------------------------------------------
    // Cliente Combobox: binds
    // ---------------------------------------------------
    $('clienteComboBtn')?.addEventListener('click', (e) => {
      e.preventDefault?.();
      toggleClientePopover();
    });

    $('clienteCerrarPopover')?.addEventListener('click', (e) => {
      e.preventDefault?.();
      closeClientePopover();
    });

    $('clienteBuscar')?.addEventListener('input', () => {
      clienteActiveIndex = -1;
      renderClienteResultados();
      highlightActiveCliente();
    });

    $('clienteBuscar')?.addEventListener('keydown', (e) => {
      if (!clientePopoverOpen) return;

      if (e.key === 'Escape') {
        e.preventDefault();
        closeClientePopover();
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        clienteMove(+1);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        clienteMove(-1);
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        clienteSelectActive();
        return;
      }
    });

    document.addEventListener('keydown', (e) => {
      if (!clientePopoverOpen) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        closeClientePopover();
      }
    });

    document.addEventListener('mousedown', (e) => {
      if (!clientePopoverOpen) return;

      const pop = $('clientePopover');
      const btn = $('clienteComboBtn');
      if (!pop || !btn) return;

      const target = e.target;
      const clickInside = pop.contains(target) || btn.contains(target);
      if (!clickInside) closeClientePopover();
    });

    window.addEventListener('resize', () => {
      if (clientePopoverOpen) posicionarPopover();
    });
    window.addEventListener('scroll', () => {
      if (clientePopoverOpen) posicionarPopover();
    }, true);

    // Clientes modal
    $('btnNuevoCliente')?.addEventListener('click', (e) => {
  e.preventDefault?.();
  const dlg = $('dlgCliente');
  if (dlg && typeof dlg.showModal === 'function') dlg.showModal();
  setTimeout(() => renderClientesSimilaresEnModal(), 0);
});


    $('btnCerrarClienteDlg')?.addEventListener('click', (e) => {
      e.preventDefault?.();
      const dlg = $('dlgCliente');
      if (dlg && typeof dlg.close === 'function') dlg.close();
    });

        // Anti-duplicados: actualizar sugerencias al tipear
    ['cliNombre', 'cliTel', 'cliDni'].forEach((id) => {
      $(id)?.addEventListener('input', () => {
        renderClientesSimilaresEnModal();
      });
    });


    $('btnGuardarCliente')?.addEventListener('click', async (e) => {
      e.preventDefault?.();
      setMsgCliente('');

      const nombre = ($('cliNombre')?.value || '').trim();
      const telefono = ($('cliTel')?.value || '').trim();
      const dni = ($('cliDni')?.value || '').trim();
      const email = ($('cliEmail')?.value || '').trim();
      const tipo = ($('cliTipo')?.value || 'CONSUMIDOR_FINAL');
      const notasCli = ($('cliNotas')?.value || '').trim();

      if (!nombre) {
        setMsgCliente('El nombre es obligatorio.');
        return;
      }

            // Si hay posibles duplicados, pedir confirmación antes de crear
      const similares = buscarClientesSimilares(nombre, telefono, dni);
      if (similares.length > 0) {
        const top = similares[0];
        const ok = confirm(
          `Posible cliente duplicado.\n\n` +
          `Ejemplo: ${top.nombre}${top.telefono ? ' - ' + top.telefono : ''}${top.dni ? ' - DNI ' + top.dni : ''}\n\n` +
          `¿Querés CREAR igual un nuevo cliente? (Cancelar para seleccionar uno de la lista)`
        );
        if (!ok) {
          renderClientesSimilaresEnModal();
          return;
        }
      }


      try {
        const nuevo = await fetchJSON(`${API}/clientes`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            nombre,
            telefono: telefono || null,
            dni: dni || null,
            email: email || null,
            tipo,
            notas: notasCli || null
          })
        });

        clientes = await fetchJSON(`${API}/clientes`);
        renderClientesSelect();

        if (nuevo?.id) {
          setClienteSeleccionado(nuevo.id);
        }

        if ($('cliNombre')) $('cliNombre').value = '';
        if ($('cliTel')) $('cliTel').value = '';
        if ($('cliDni')) $('cliDni').value = '';
        if ($('cliEmail')) $('cliEmail').value = '';
        if ($('cliTipo')) $('cliTipo').value = 'CONSUMIDOR_FINAL';
        if ($('cliNotas')) $('cliNotas').value = '';

        const dlg = $('dlgCliente');
        if (dlg && typeof dlg.close === 'function') dlg.close();

        if (clientePopoverOpen) {
          renderClienteResultados();
          highlightActiveCliente();
        }
      } catch (err) {
        setMsgCliente(`Error: ${err.message}`);
      }
    });

    // Productos modal binds
    $('btnAgregarProducto')?.addEventListener('click', () => {
      openDlgProductos();
      renderCategoriasSelect();
      renderProductosGrid();
    });

    $('btnCerrarDlg')?.addEventListener('click', closeDlgProductos);
    $('btnCerrarDlg2')?.addEventListener('click', closeDlgProductos);

    $('buscarProducto')?.addEventListener('input', renderProductosGrid);
    $('filtroCategoria')?.addEventListener('change', renderProductosGrid);

    // Descuento
    bindDescuento();

    // Pago
    renderPagoPills();

    // Pago mixto
    $('btnDividirPago')?.addEventListener('click', openDlgPagos);
    $('btnCerrarPagos')?.addEventListener('click', closeDlgPagos);
    bindPagoModalInputs();

    $('btnAutoCompletarEfectivo')?.addEventListener('click', () => {
      const total = calcTotal();
      const otros =
        Number(pagosMixtos.DEBITO) +
        Number(pagosMixtos.CREDITO) +
        Number(pagosMixtos.TRANSFERENCIA) +
        Number(pagosMixtos.MERCADO_PAGO);

      const ef = Math.max(0, total - otros);
      pagosMixtos.EFECTIVO = ef;

      const el = $('pagoEfectivo');
      if (el) el.value = ef;

      renderPagoModal();
    });

    $('btnConfirmarPagos')?.addEventListener('click', () => {
      const total = calcTotal();
      const suma = sumPagosMixtos();

      const pm = $('pagoMsg');
      if (Math.abs(suma - total) > 0.01) {
        if (pm) pm.textContent = 'La suma NO coincide con el total.';
        return;
      }

      closeDlgPagos();
      showMsg('Pago mixto configurado.', 'ok');

      const cont = $('pagoPills');
      cont?.querySelectorAll('.pill').forEach(x => x.classList.remove('active'));
    });

    // Registrar
    $('btnRegistrar')?.addEventListener('click', registrarVenta);

    // Cargar datos
    try {
      clientes = await fetchJSON(`${API}/clientes`);
      renderClientesSelect();
      setClienteSeleccionado(null);
    } catch (e) {
      console.warn('No pude cargar clientes:', e.message);
    }

    try {
      productos = await fetchJSON(`${API}/productos`);
      renderCategoriasSelect();
      renderProductosGrid();
    } catch (e) {
      console.warn('No pude cargar productos:', e.message);
    }

    renderItems();
    renderResumen();
  }

  // Exponer init (para tu loader dinámico)
  window.initPos = async function initPos() {
    if (__initedPos) return;
    __initedPos = true;
    await init();
  };
})();
