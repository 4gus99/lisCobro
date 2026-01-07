// frontend/pos.js
// POS - Nueva Venta (compatible con tu nueva-venta.html)
// - Carga clientes/productos desde API
// - Agrega items a la venta
// - Descuento (ninguno/porcentaje/fijo)
// - Pago simple + pago mixto (Dividir pago)
// - Registra venta contra backend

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
}

function escapeHtml(s) {
  return String(s || '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

// -------------------------
// Estado
// -------------------------
let clientes = [];
let productos = [];
let items = []; // { producto_id, producto_nombre, precio_unitario, cantidad }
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

  // Si estamos en modo mixto, actualiza modal también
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

    tr.innerHTML = `
      <td>${escapeHtml(it.producto_nombre)}</td>
      <td style="text-align:right;">$${money(it.precio_unitario)}</td>
      <td style="text-align:right;">
        <input class="input" data-id="${it.producto_id}" data-field="cantidad"
               type="number" min="0.01" step="0.01" value="${it.cantidad}"
               style="max-width:80px;">
      </td>
      <td style="text-align:right;">$${money(subtotal)}</td>
      <td style="text-align:right;">
        <button class="btn" data-id="${it.producto_id}" data-action="remove" type="button">✕</button>
      </td>
    `;
    tbody.appendChild(tr);
  }

  // listeners cantidad / remove (delegación)
  tbody.oninput = (e) => {
    const t = e.target;
    if (!(t instanceof HTMLInputElement)) return;
    const id = Number(t.dataset.id);
    if (!id) return;
    if (t.dataset.field !== 'cantidad') return;

    const val = Number(t.value);
    const item = items.find(x => Number(x.producto_id) === id);
    if (!item) return;

    item.cantidad = val > 0 ? val : 0.01;
    renderItems();
  };

  tbody.onclick = (e) => {
    const btn = e.target;
    if (!(btn instanceof HTMLElement)) return;
    if (btn.dataset.action !== 'remove') return;

    const id = Number(btn.dataset.id);
    items = items.filter(x => Number(x.producto_id) !== id);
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
// Productos: modal
// -------------------------
function openDlgProductos() {
  const dlg = $('dlgProductos');
  if (dlg && typeof dlg.showModal === 'function') dlg.showModal();
}

function closeDlgProductos() {
  const dlg = $('dlgProductos');
  if (dlg && typeof dlg.close === 'function') dlg.close();
}

function renderListaProductos(filterText = '') {
  const lista = $('listaProductos');
  if (!lista) return;

  const f = String(filterText || '').trim().toLowerCase();

  const list = productos
    .filter(p => !f || String(p.nombre || '').toLowerCase().includes(f))
    .slice(0, 200);

  if (list.length === 0) {
    lista.innerHTML = `<div class="small">No hay productos para mostrar.</div>`;
    return;
  }

  lista.innerHTML = '';

  for (const p of list) {
    const row = document.createElement('div');
    row.className = 'row';
    row.style.justifyContent = 'space-between';
    row.style.marginBottom = '8px';

    row.innerHTML = `
      <div>
        <div style="font-weight:700;">${escapeHtml(p.nombre)}</div>
        <div class="small">$${money(p.precio)} • stock: ${money(p.stock)}</div>
      </div>
      <button class="btn" type="button" data-id="${p.id}">Agregar</button>
    `;

    row.querySelector('button')?.addEventListener('click', () => {
      const cantEl = $('cantProducto');
      const cant = Number(cantEl?.value || 1) || 1;
      addItem(p, cant);
    });

    lista.appendChild(row);
  }
}

function addItem(prod, cantidad) {
  const pid = Number(prod.id);
  if (!pid) return;

  const existing = items.find(x => Number(x.producto_id) === pid);
  if (existing) {
    existing.cantidad = Number(existing.cantidad) + Number(cantidad);
  } else {
    items.push({
      producto_id: pid,
      producto_nombre: prod.nombre,
      precio_unitario: Number(prod.precio || 0),
      cantidad: Number(cantidad || 1)
    });
  }
  renderItems();
}

// -------------------------
// Clientes: modal + select + panel
// -------------------------
function openDlgCliente() {
  const dlg = $('dlgCliente');
  if (dlg && typeof dlg.showModal === 'function') dlg.showModal();
}

function closeDlgCliente() {
  const dlg = $('dlgCliente');
  if (dlg && typeof dlg.close === 'function') dlg.close();
}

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

function actualizarHintClienteSeleccionado() {
  const sel = $('clienteSelect');
  const hint = $('clienteHint');
  if (!sel || !hint) return;

  if (!sel.value) {
    hint.textContent = 'Consumidor final (sin cliente).';
    return;
  }

  const c = clientes.find(x => Number(x.id) === Number(sel.value));
  if (!c) {
    hint.textContent = 'Cliente seleccionado.';
    return;
  }

  hint.textContent = `${c.nombre} • ${c.telefono || 'sin tel'} • ${tipoLabel(c.tipo)}`;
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

  // Si existe el panel nuevo, lo renderizamos también
  renderClientesPanel($('clienteBuscar')?.value || '');
}

function renderClientesPanel(filterText = '') {
  const cont = $('clienteResultados');
  if (!cont) return;

  const q = String(filterText || '').trim().toLowerCase();

  const filtrados = !q
    ? clientes
    : clientes.filter(c => {
        const n = String(c.nombre || '').toLowerCase();
        const t = String(c.telefono || '').toLowerCase();
        return n.includes(q) || t.includes(q);
      });

  cont.innerHTML = '';

  // Consumidor final
  const cf = document.createElement('div');
  cf.className = 'clienteItem';
  cf.innerHTML = `<div class="nombre">Consumidor final</div><div class="sub">Sin cliente</div>`;
  cf.addEventListener('click', () => setClienteSeleccionado(''));
  cont.appendChild(cf);

  const sep = document.createElement('div');
  sep.style.height = '1px';
  sep.style.background = 'rgba(255,255,255,0.10)';
  cont.appendChild(sep);

  for (const c of filtrados) {
    const item = document.createElement('div');
    item.className = 'clienteItem';
    item.innerHTML = `
      <div class="nombre">${escapeHtml(c.nombre)}</div>
      <div class="sub">${escapeHtml(c.telefono || '')} • ${escapeHtml(tipoLabel(c.tipo))}</div>
    `;
    item.addEventListener('click', () => setClienteSeleccionado(c.id));
    cont.appendChild(item);
  }

  if (filtrados.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'clienteItem';
    empty.style.opacity = '0.8';
    empty.textContent = 'No se encontraron clientes.';
    cont.appendChild(empty);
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
// Pago mixto (modal dividir pago)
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

  // 1) Debe haber turno abierto
  const turno = await fetchJSON(`${API}/caja/turno-abierto`).catch(() => null);
  if (!turno) {
    showMsg('No hay turno de caja abierto. Abrí caja primero.', 'error');
    return;
  }

  // 2) Debe haber items
  if (items.length === 0) {
    showMsg('Agregá al menos un producto.', 'error');
    return;
  }

  // 3) Totales válidos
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

  // 4) No permitir descuento mayor al subtotal
  if (descuento_monto > subtotal + 0.01) {
    showMsg('El descuento no puede ser mayor al subtotal.', 'error');
    return;
  }

  // 5) Pago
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

  // Cliente
  const sel = $('clienteSelect');
  const clienteId = sel && sel.value ? Number(sel.value) : null;

  const clienteNombre = sel && sel.value
    ? (clientes.find(c => Number(c.id) === Number(sel.value))?.nombre || 'Cliente')
    : 'Consumidor final';

  const payload = {
    cliente_id: clienteId,
    cliente_nombre: clienteNombre,
    items: items.map(it => ({
      producto_id: it.producto_id,
      producto_nombre: it.producto_nombre,
      cantidad: Number(it.cantidad),
      precio_unitario: Number(it.precio_unitario),
      subtotal: Number(it.cantidad) * Number(it.precio_unitario)
    })),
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

    // reset UI
    items = [];
    descuentoTipo = 'ninguno';
    descuentoValor = 0;
    modoMixto = false;
    metodoPago = 'EFECTIVO';
    pagosMixtos = { EFECTIVO: 0, DEBITO: 0, CREDITO: 0, TRANSFERENCIA: 0, MERCADO_PAGO: 0 };

    

    // reset descuento UI
    const dv = $('descuentoValor');
    if (dv) { dv.value = ''; dv.disabled = true; }
    const dp = $('descuentoPills');
    dp?.querySelectorAll('.pill').forEach(x => x.classList.remove('active'));
    dp?.querySelector('.pill[data-tipo="ninguno"]')?.classList.add('active');

    // reset pago pills
    renderPagoPills();
    

    // reset modal inputs
    ['pagoEfectivo','pagoDebito','pagoCredito','pagoTransferencia','pagoMP'].forEach(id => {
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
  // Navegación
  $('btnVolver')?.addEventListener('click', () => {
    window.location.href = './index.html';
  });

  // Clientes
  $('btnNuevoCliente')?.addEventListener('click', (e) => {
    e.preventDefault?.();
    openDlgCliente();
  });

  $('btnCerrarClienteDlg')?.addEventListener('click', (e) => {
    e.preventDefault?.();
    closeDlgCliente();
  });

  // Si el usuario cambia el select, actualizamos el hint
  $('clienteSelect')?.addEventListener('change', actualizarHintClienteSeleccionado);

  // Buscador panel Base44 (si existe en el HTML)
  $('clienteBuscar')?.addEventListener('input', (e) => {
    renderClientesPanel(e.target.value);
  });

  $('btnClienteLimpiar')?.addEventListener('click', () => {
    const inp = $('clienteBuscar');
    if (inp) inp.value = '';
    renderClientesPanel('');
  });

  // Guardar cliente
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

      // Recargar clientes y seleccionar el nuevo
      clientes = await fetchJSON(`${API}/clientes`);
      renderClientesSelect();
      if (nuevo?.id) setClienteSeleccionado(nuevo.id);

      // Limpiar modal
      if ($('cliNombre')) $('cliNombre').value = '';
      if ($('cliTel')) $('cliTel').value = '';
      if ($('cliDni')) $('cliDni').value = '';
      if ($('cliEmail')) $('cliEmail').value = '';
      if ($('cliTipo')) $('cliTipo').value = 'CONSUMIDOR_FINAL';
      if ($('cliNotas')) $('cliNotas').value = '';

      closeDlgCliente();
    } catch (err) {
      setMsgCliente(`Error: ${err.message}`);
    }
  });

  // Productos modal
  $('btnAgregarProducto')?.addEventListener('click', () => {
    openDlgProductos();
    renderListaProductos($('buscarProducto')?.value || '');
  });

  $('btnCerrarDlg')?.addEventListener('click', closeDlgProductos);
  $('btnCerrarDlg2')?.addEventListener('click', closeDlgProductos);

  $('buscarProducto')?.addEventListener('input', (e) => {
    renderListaProductos(e.target.value);
  });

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
  $('btnRegistrar')?.addEventListener('click', () => {
    registrarVenta();
  });

  // Cargar datos iniciales
  try {
    clientes = await fetchJSON(`${API}/clientes`);
    renderClientesSelect();
  } catch (e) {
    console.warn('No pude cargar clientes:', e.message);
  }

  try {
    productos = await fetchJSON(`${API}/productos`);
    renderListaProductos('');
  } catch (e) {
    console.warn('No pude cargar productos:', e.message);
  }

  renderItems();
  renderResumen();
}

document.addEventListener('DOMContentLoaded', () => {
  init().catch(err => console.error('Init error:', err));
});
