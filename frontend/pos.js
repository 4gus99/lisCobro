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

  // Telas deshabilitadas: mantenemos la función por compatibilidad, pero siempre false.
  function isTelaItem(_) {
    return false;
  }

  // -------------------------
  // Estado
  // -------------------------
  let clientes = [];
  let productos = [];

  let items = []; // { producto_id, producto_nombre, precio_unitario, cantidad, tipo?, meta? }

  // Descuento (backend-compatible)
  let descuentoTipo = 'ninguno'; // ninguno | porcentaje | fijo
  let descuentoValor = 0;

  // Descuento wizard (UI/UX)
  let descWizardEnabled = false;
  let descMotivo = null; // EFECTIVO | CANTIDAD | CANT_EFECTIVO | OTROS
  let descNotas = '';
  let descDefaultPct = 0;

  const DESC_MOTIVOS = {
    EFECTIVO: { label: 'Pago en efectivo', preset: 5 },
    CANTIDAD: { label: 'Por cantidad', preset: 5 },
    CANT_EFECTIVO: { label: 'Cantidad + Efectivo', preset: 10 },
    OTROS: { label: 'Otros', preset: 0 }
  };

  // Pago
  let metodoPago = 'EFECTIVO'; // EFECTIVO|DEBITO|CREDITO|TRANSFERENCIA|QR|MIXTO
  let pagosMixtos = {
    EFECTIVO: 0,
    DEBITO: 0,
    CREDITO: 0,
    TRANSFERENCIA: 0,
    QR: 0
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
  // Telas deshabilitadas: stub para no romper si algún script viejo intenta llamar esto.
  // ===============================
  window.agregarTelaAlPos = function agregarTelaAlPos(_) {
    console.warn('[pos] agregarTelaAlPos llamado pero TELAS está deshabilitado.');
    showMsg('Selector de telas deshabilitado.', 'info');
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

      const min = '1';
      const step = '1';

      tr.innerHTML = `
        <td>
          ${escapeHtml(it.producto_nombre)}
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

      const min = 1;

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
      { key: 'QR', label: 'QR' }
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

  function getCategoriasFromProductos() {
    const set = new Set();
    for (const p of productos) {
      const c = (p && p.categoria) ? String(p.categoria) : '';
      if (c) set.add(c);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'es'));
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

  // ===============================
  // Catálogo con fotos (flujo principal)
  // Usa IDs: #catalogBuscar, #catalogPills, #catalogGrid, #catalogEmpty
  // ===============================
  let catalogCategoria = 'todas';

  function normalizeCatKey(s) {
    return String(s || '').trim();
  }

  function getProductImageUrl(p) {
    const raw =
      p?.imagen_url ??
      p?.image_url ??
      p?.foto_url ??
      p?.imagen ??
      p?.image ??
      p?.imagen_path ??
      p?.image_path ??
      null;

    if (!raw) return null;

    const url = String(raw).trim();
    if (!url) return null;

    if (url.startsWith('http://') || url.startsWith('https://')) return url;
    if (url.startsWith('/')) return url;

    return `/${url}`;
  }

  function renderCatalogPills() {
    const cont = $('catalogPills');
    if (!cont) return;

    const cats = getCategoriasFromProductos();
    cont.innerHTML = '';

    const bAll = document.createElement('button');
    bAll.className = 'pill';
    bAll.type = 'button';
    bAll.textContent = 'Todos';
    bAll.dataset.cat = 'todas';
    if (catalogCategoria === 'todas') bAll.classList.add('active');
    bAll.addEventListener('click', () => {
      catalogCategoria = 'todas';
      cont.querySelectorAll('.pill').forEach(x => x.classList.remove('active'));
      bAll.classList.add('active');
      renderCatalogGrid();
    });
    cont.appendChild(bAll);

    for (const c of cats) {
      const b = document.createElement('button');
      b.className = 'pill';
      b.type = 'button';
      b.textContent = c;
      b.dataset.cat = c;
      if (catalogCategoria === c) b.classList.add('active');

      b.addEventListener('click', () => {
        catalogCategoria = c;
        cont.querySelectorAll('.pill').forEach(x => x.classList.remove('active'));
        b.classList.add('active');
        renderCatalogGrid();
      });

      cont.appendChild(b);
    }
  }

  function catalogMatches(p, q, cat) {
    const nombre = String(p?.nombre || '').toLowerCase();
    const categoria = normalizeCatKey(p?.categoria);
    const matchSearch = !q || nombre.includes(q);
    const matchCategoria = (cat === 'todas') || (categoria === cat);
    return matchSearch && matchCategoria && (p?.activo !== false);
  }

  function renderCatalogGrid() {
    const grid = $('catalogGrid');
    const empty = $('catalogEmpty');
    if (!grid || !empty) return;

    const q = String($('catalogBuscar')?.value || '').trim().toLowerCase();
    const cat = String(catalogCategoria || 'todas');

    const list = productos
      .filter(p => catalogMatches(p, q, cat))
      .slice(0, 120);

    if (list.length === 0) {
      grid.innerHTML = '';
      grid.style.display = 'none';
      empty.style.display = 'block';
      empty.textContent = 'No se encontraron productos en el catálogo.';
      return;
    }

    empty.style.display = 'none';
    grid.style.display = 'grid';

    grid.innerHTML = list.map(p => {
      const img = getProductImageUrl(p);
      const stockTxt = (p.stock !== null && p.stock !== undefined) ? `Stock: ${escapeHtml(p.stock)}` : '';
      const catTxt = p.categoria ? escapeHtml(p.categoria) : '';

      const imgHtml = img
        ? `<img src="${escapeHtml(img)}" alt="${escapeHtml(p.nombre)}"
             style="width:100%; height:140px; object-fit:cover; border-radius:14px; background: rgba(255,255,255,0.04);"
           />`
        : `<div style="width:100%; height:140px; border-radius:14px; display:flex; align-items:center; justify-content:center; background: rgba(255,255,255,0.04);">
             <div style="opacity:.7; font-weight:800;">Sin foto</div>
           </div>`;

      return `
        <div class="card" data-action="pick" data-id="${escapeHtml(p.id)}"
             style="padding:12px; border-radius:16px; cursor:pointer; position:relative;">
          ${imgHtml}

          <button class="btn" type="button"
            data-action="add"
            data-id="${escapeHtml(p.id)}"
            style="position:absolute; top:12px; right:12px; width:44px; height:44px; border-radius:999px; font-size:22px; line-height:1;"
            aria-label="Agregar"
          >+</button>

          <div style="margin-top:10px; display:flex; justify-content:space-between; gap:10px;">
            <div style="min-width:0;">
              <div style="font-weight:900; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
                ${escapeHtml(p.nombre)}
              </div>
              <div class="small" style="opacity:.9;">${catTxt}</div>
            </div>
            <div style="text-align:right;">
              <div style="font-size:18px; font-weight:950; color: var(--accent);">$${money(p.precio)}</div>
              <div class="small" style="opacity:.85;">${stockTxt}</div>
            </div>
          </div>
        </div>
      `;
    }).join('');

    grid.onclick = (e) => {
      const addBtn = e.target?.closest?.('button[data-action="add"]');
      const card = e.target?.closest?.('[data-action="pick"]');

      const id =
        (addBtn?.dataset?.id) ||
        (card?.dataset?.id) ||
        '';

      if (!id) return;

      const p = productos.find(x => String(x.id) === String(id));
      if (!p) return;

      addItem(p, 1);
    };
  }

  function bindCatalogUI() {
    const buscador = $('catalogBuscar');
    const pills = $('catalogPills');
    const grid = $('catalogGrid');
    const empty = $('catalogEmpty');
    if (!buscador || !pills || !grid || !empty) return;

    buscador.addEventListener('input', () => renderCatalogGrid());

    renderCatalogPills();
    renderCatalogGrid();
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

  function tipoLabel(tipoRaw) {
    const tipo = String(tipoRaw || 'PARTICULAR').toUpperCase();
    switch (tipo) {
      case 'HABITUAL': return 'Cliente Habitual (-5%)';
      case 'TAPICERO': return 'Tapicero (-10%)';
      case 'MODISTA': return 'Modista (-15%)';
      case 'PARTICULAR':
      default: return 'Particular';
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

  function scoreSimilar(c, qNombre, qTel, qDni) {
    let score = 0;

    const cn = norm(c?.nombre);
    const ct = onlyDigits(c?.telefono);
    const cd = onlyDigits(c?.dni);

    if (qNombre && cn.includes(qNombre)) score += 3;
    if (qTel && ct && ct.includes(qTel)) score += 4;
    if (qDni && cd && cd.includes(qDni)) score += 5;

    if (qNombre && cn.startsWith(qNombre)) score += 2;

    return score;
  }

  function buscarClientesSimilares(nombre, telefono, dni) {
    const qNombre = norm(nombre);
    const qTel = onlyDigits(telefono);
    const qDni = onlyDigits(dni);

    if (!qNombre && !qTel && !qDni) return [];

    const similares = clientes
      .map(c => ({ c, score: scoreSimilar(c, qNombre, qTel, qDni) }))
      .filter(x => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 3)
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

    cont.onclick = (e) => {
      const item = e.target?.closest?.('.cliSimItem');
      if (!item) return;
      const id = item.dataset.id;
      if (!id) return;

      setClienteSeleccionado(Number(id));

      const dlg = $('dlgCliente');
      if (dlg && typeof dlg.close === 'function') dlg.close();

      if ($('cliNombre')) $('cliNombre').value = '';
      if ($('cliTel')) $('cliTel').value = '';
      if ($('cliDni')) $('cliDni').value = '';
      if ($('cliEmail')) $('cliEmail').value = '';
      if ($('cliNotas')) $('cliNotas').value = '';

      const wrap2 = $('cliSimilaresWrap');
      const cont2 = $('cliSimilares');
      if (wrap2) wrap2.style.display = 'none';
      if (cont2) cont2.innerHTML = '';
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
    const email = String(c?.email || '').toLowerCase();
    return nombre.includes(q) || tel.includes(q) || dni.includes(q) || email.includes(q);
  }

  function renderClienteResultados() {
    const cont = $('clienteResultados');
    if (!cont) return;

    const q = getClienteFiltroQuery();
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
      }
    };
  }

  function highlightActiveCliente() {
    const cont = $('clienteResultados');
    if (!cont) return;

    cont.querySelectorAll('.clienteItem').forEach(el => el.classList.remove('is-active'));

    const el =
      clienteActiveIndex === -1
        ? cont.querySelector('.clienteItem[data-action="none"]')
        : cont.querySelector(`.clienteItem[data-index="${clienteActiveIndex}"]`);

    if (!el) return;

    el.classList.add('is-active');

    try { el.scrollIntoView({ block: 'nearest' }); } catch (_) {}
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
  // Descuento Wizard (Base44-like)
  // -------------------------
  function setDescMsg(text, type = 'info') {
    const el = $('descMsg');
    if (!el) return;
    el.textContent = text || '';
    el.style.display = text ? 'block' : 'none';
    el.className = `notice ${type}`.trim();
  }

  function setWizardEnabled(on) {
    descWizardEnabled = !!on;

    if (!descWizardEnabled) {
      descMotivo = null;
      descNotas = '';
      descDefaultPct = 0;

      descuentoTipo = 'ninguno';
      descuentoValor = 0;

      if ($('descuentoValor')) $('descuentoValor').value = '';
      if ($('descuentoNotas')) $('descuentoNotas').value = '';
      setDescMsg('', 'info');
    } else {
      descuentoTipo = 'ninguno';
      descuentoValor = 0;
    }

    renderDescuentoWizard();
    renderResumen();
  }

  function setMotivo(motivoKey) {
    const m = DESC_MOTIVOS[motivoKey];
    if (!m) return;

    descMotivo = motivoKey;
    descDefaultPct = Number(m.preset || 0);

    descuentoTipo = 'porcentaje';
    descuentoValor = Number(descDefaultPct);

    const inpPct = $('descuentoValor');
    if (inpPct) inpPct.value = String(descDefaultPct);

    setDescMsg('', 'info');
    renderDescuentoWizard();
    renderResumen();
  }

  function renderDescuentoWizard() {
    const btnSin = $('btnDescSin');
    const btnAplicar = $('btnDescAplicar');

    const stepMot = $('descStepMotivos');
    const stepDet = $('descStepDetalles');

    const help = $('descuentoHelp');
    const inpPct = $('descuentoValor');
    const notasEl = $('descuentoNotas');
    const btnVolver = $('btnDescVolver');
    const btnConfirmar = $('btnDescConfirmar');

    const reqStar = $('descNotaObligatoria');
    const reqTxt = $('descNotaReqTxt');

    if (btnSin && btnAplicar) {
      btnSin.classList.toggle('active', !descWizardEnabled);
      btnAplicar.classList.toggle('active', descWizardEnabled);
    }

    if (stepMot) stepMot.style.display = descWizardEnabled ? 'block' : 'none';
    if (stepDet) stepDet.style.display = (descWizardEnabled && !!descMotivo) ? 'block' : 'none';

    if (stepMot) {
      stepMot.querySelectorAll('button[data-desc-motivo]').forEach((b) => {
        const k = b.getAttribute('data-desc-motivo');
        const active = !!descMotivo && k === descMotivo;
        b.style.outline = active ? `2px solid rgba(225,29,72,0.45)` : 'none';
      });
    }

    const isOtros = descMotivo === 'OTROS';
    if (reqStar) reqStar.style.display = isOtros ? 'inline' : 'none';
    if (reqTxt) reqTxt.style.display = isOtros ? 'inline' : 'none';

    if (help) {
      if (!descWizardEnabled) help.textContent = 'Sin descuento aplicado.';
      else if (!descMotivo) help.textContent = 'Seleccioná un motivo para continuar.';
      else {
        const m = DESC_MOTIVOS[descMotivo];
        const pct = Number(descuentoValor || 0);
        help.textContent = `${m?.label || 'Descuento'} • ${pct}%`;
      }
    }

    if (btnVolver) btnVolver.disabled = !descWizardEnabled;
    if (btnConfirmar) btnConfirmar.disabled = !(descWizardEnabled && descMotivo);

    if (notasEl) {
      notasEl.placeholder = isOtros
        ? 'Explicá el motivo del descuento...'
        : 'Detalles opcionales (rollo completo, bulto, etc.)';
    }

    if (inpPct) {
      if (!descMotivo) inpPct.value = '';
    }
  }

  function bindDescuentoWizard() {
    const btnSin = $('btnDescSin');
    const btnAplicar = $('btnDescAplicar');

    const stepMot = $('descStepMotivos');
    const inpPct = $('descuentoValor');
    const notasEl = $('descuentoNotas');

    const btnVolver = $('btnDescVolver');
    const btnConfirmar = $('btnDescConfirmar');

    if (!btnSin || !btnAplicar) return;

    btnSin.addEventListener('click', () => setWizardEnabled(false));
    btnAplicar.addEventListener('click', () => setWizardEnabled(true));

    if (stepMot) {
      stepMot.addEventListener('click', (e) => {
        const b = e.target?.closest?.('button[data-desc-motivo]');
        if (!b) return;
        const k = b.getAttribute('data-desc-motivo');
        if (!k) return;
        setMotivo(k);
      });
    }

    if (inpPct) {
      inpPct.addEventListener('focus', () => {
        const v = String(inpPct.value || '').trim();
        if (v === '0' || v === '0.0' || v === '0.00') inpPct.value = '';
      });

      inpPct.addEventListener('blur', () => {
        if (!descWizardEnabled || !descMotivo) return;
        const raw = String(inpPct.value || '').trim();
        if (!raw) {
          inpPct.value = String(descDefaultPct || 0);
          descuentoTipo = 'porcentaje';
          descuentoValor = Number(descDefaultPct || 0);
          renderResumen();
        }
      });

      inpPct.addEventListener('input', () => {
        if (!descWizardEnabled || !descMotivo) return;
        const v = Number(inpPct.value || 0);
        descuentoTipo = 'porcentaje';
        descuentoValor = isFinite(v) ? Math.max(0, v) : 0;
        setDescMsg('', 'info');
        renderDescuentoWizard();
        renderResumen();
      });
    }

    if (notasEl) {
      notasEl.addEventListener('input', () => {
        descNotas = String(notasEl.value || '');
        if (descMotivo === 'OTROS') {
          if (descNotas.trim().length > 0) setDescMsg('', 'info');
        }
      });
    }

    if (btnVolver) {
      btnVolver.addEventListener('click', () => {
        descMotivo = null;
        descDefaultPct = 0;
        descNotas = '';
        descuentoTipo = 'ninguno';
        descuentoValor = 0;
        if (inpPct) inpPct.value = '';
        if (notasEl) notasEl.value = '';
        setDescMsg('', 'info');
        renderDescuentoWizard();
        renderResumen();
      });
    }

    if (btnConfirmar) {
      btnConfirmar.addEventListener('click', () => {
        if (!descWizardEnabled || !descMotivo) {
          setDescMsg('Seleccioná un motivo.', 'error');
          return;
        }

        const pct = Number(descuentoValor || 0);
        if (!isFinite(pct) || pct < 0) {
          setDescMsg('El porcentaje es inválido.', 'error');
          return;
        }

        if (descMotivo === 'OTROS') {
          const txt = String($('descuentoNotas')?.value || '').trim();
          if (!txt) {
            setDescMsg('En "Otros" el motivo es obligatorio.', 'error');
            return;
          }
        }

        const m = DESC_MOTIVOS[descMotivo];
        const motivoTxt = m?.label || 'Descuento';

        const notasDescuento = String($('descuentoNotas')?.value || '').trim();
        if (notasDescuento) {
          const notasBox = $('notas');
          if (notasBox) {
            const prev = String(notasBox.value || '').trim();
            const tag = `[DESCUENTO: ${motivoTxt} ${Number(pct)}%] ${notasDescuento}`;
            notasBox.value = prev ? `${prev}\n${tag}` : tag;
          }
        }

        setDescMsg('Descuento aplicado.', 'ok');
        renderDescuentoWizard();
        renderResumen();
      });
    }

    renderDescuentoWizard();
  }

  function resetDescuentoWizard() {
    descWizardEnabled = false;
    descMotivo = null;
    descNotas = '';
    descDefaultPct = 0;
    descuentoTipo = 'ninguno';
    descuentoValor = 0;

    if ($('descuentoValor')) $('descuentoValor').value = '';
    if ($('descuentoNotas')) $('descuentoNotas').value = '';

    setDescMsg('', 'info');
    renderDescuentoWizard();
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
      Number(pagosMixtos.QR || 0)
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
      ['pagoQR', 'QR'],
      ['pagoMP', 'QR']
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
        tipo: 'PRODUCTO'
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
      resetDescuentoWizard();

      modoMixto = false;
      metodoPago = 'EFECTIVO';
      pagosMixtos = { EFECTIVO: 0, DEBITO: 0, CREDITO: 0, TRANSFERENCIA: 0, QR: 0 };

      renderPagoPills();

      ['pagoEfectivo', 'pagoDebito', 'pagoCredito', 'pagoTransferencia', 'pagoQR', 'pagoMP'].forEach(id => {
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

    // Clientes modal (crear)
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

    ['cliNombre', 'cliTel', 'cliDni'].forEach((id) => {
      $(id)?.addEventListener('input', () => renderClientesSimilaresEnModal());
    });

    $('btnGuardarCliente')?.addEventListener('click', async (e) => {
      e.preventDefault?.();
      setMsgCliente('');

      const nombre = ($('cliNombre')?.value || '').trim();
      const telefono = ($('cliTel')?.value || '').trim();
      const dni = ($('cliDni')?.value || '').trim();
      const email = ($('cliEmail')?.value || '').trim();
      const tipo = String($('cliTipo')?.value || 'PARTICULAR').toUpperCase();
      const notasCli = ($('cliNotas')?.value || '').trim();

      if (!nombre) {
        setMsgCliente('El nombre es obligatorio.');
        return;
      }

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

        if (nuevo?.id) setClienteSeleccionado(nuevo.id);

        if ($('cliNombre')) $('cliNombre').value = '';
        if ($('cliTel')) $('cliTel').value = '';
        if ($('cliDni')) $('cliDni').value = '';
        if ($('cliEmail')) $('cliEmail').value = '';
        if ($('cliTipo')) $('cliTipo').value = 'PARTICULAR';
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

    // Productos: ahora NO abrimos modal.
    // El botón solo lleva el foco al buscador del catálogo.
    $('btnAgregarProducto')?.addEventListener('click', () => {
      const input = $('catalogBuscar');
      if (input) {
        input.focus();
        input.select?.();
      }
    });

    // Descuento (Wizard)
    bindDescuentoWizard();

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
        Number(pagosMixtos.QR);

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
      bindCatalogUI();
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