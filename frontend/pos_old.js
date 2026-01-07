/***********************
 * CONFIG
 ***********************/
const API_CLIENTES = 'http://localhost:3000/api/clientes';
const API_PRODUCTOS = 'http://localhost:3000/api/productos';
const API_VENTAS = 'http://localhost:3000/api/ventas';

const $ = (id) => document.getElementById(id);

/***********************
 * UI REFS
 ***********************/
const clienteSelect = $('clienteSelect');
const btnNuevoCliente = $('btnNuevoCliente');
const btnAgregarProducto = $('btnAgregarProducto');
const productosEmpty = $('productosEmpty');
const productosTablaWrap = $('productosTablaWrap');
const tbodyItems = $('tbodyItems');

const descuentoPills = $('descuentoPills');
const descuentoValor = $('descuentoValor');

const pagoPills = $('pagoPills');
const btnDividirPago = $('btnDividirPago');

const notas = $('notas');

const subTotalTxt = $('subTotalTxt');
const descuentoTxt = $('descuentoTxt');
const totalTxt = $('totalTxt');

const btnRegistrar = $('btnRegistrar');
const msg = $('msg');
const btnVolver = $('btnVolver');

/***********************
 * MODAL PAGOS
 ***********************/
const dlgPagos = $('dlgPagos');
const btnCerrarPagos = $('btnCerrarPagos');
const btnConfirmarPagos = $('btnConfirmarPagos');
const btnAutoCompletarEfectivo = $('btnAutoCompletarEfectivo');

const pagoEfectivo = $('pagoEfectivo');
const pagoDebito = $('pagoDebito');
const pagoCredito = $('pagoCredito');
const pagoTransferencia = $('pagoTransferencia');
const pagoMP = $('pagoMP');

const pagoTotalTxt = $('pagoTotalTxt');
const pagoPagadoTxt = $('pagoPagadoTxt');
const pagoRestanteTxt = $('pagoRestanteTxt');
const pagoMsg = $('pagoMsg');

let pagosSeleccionados = null;

/***********************
 * DIALOGS
 ***********************/
const dlgProductos = $('dlgProductos');
const btnCerrarDlg = $('btnCerrarDlg');
const btnCerrarDlg2 = $('btnCerrarDlg2');
const buscarProducto = $('buscarProducto');
const cantProducto = $('cantProducto');
const listaProductos = $('listaProductos');

const dlgCliente = $('dlgCliente');
const btnCerrarClienteDlg = $('btnCerrarClienteDlg');
const cliNombre = $('cliNombre');
const cliTel = $('cliTel');
const cliEmail = $('cliEmail');
const btnGuardarCliente = $('btnGuardarCliente');
const msgCliente = $('msgCliente');

/***********************
 * STATE
 ***********************/
let state = {
  selectedCliente: null,
  clientes: [],
  productos: [],
  items: [],
  descuentoTipo: 'ninguno',
  descuentoValor: 0,
  metodoPago: 'Efectivo'
};

const metodosPago = [
  { value: 'Efectivo', label: 'Efectivo' },
  { value: 'Tarjeta Débito', label: 'Débito' },
  { value: 'Tarjeta Crédito', label: 'Crédito' },
  { value: 'Transferencia', label: 'Transferencia' },
  { value: 'Mercado Pago', label: 'Mercado Pago' }
];

/***********************
 * UTILS
 ***********************/
const money = (n) =>
  Number(n || 0).toLocaleString('es-AR', { style: 'currency', currency: 'ARS' });

const num = (v) => Number(v || 0);

function subtotal() {
  return state.items.reduce((s, it) => s + it.subtotal, 0);
}

function descuentoMonto() {
  const sub = subtotal();
  const v = num(state.descuentoValor);
  if (state.descuentoTipo === 'ninguno' || !v) return 0;
  if (state.descuentoTipo === 'porcentaje') return sub * (v / 100);
  return Math.min(v, sub);
}

function total() {
  return Math.max(0, subtotal() - descuentoMonto());
}

function getTotalActual() {
  return total();
}

function setMsg(t = '', type = '') {
  msg.className = `notice ${type}`.trim();
  msg.textContent = t;
}

function setMsgCliente(t = '', type = '') {
  msgCliente.className = `notice ${type}`.trim();
  msgCliente.textContent = t;
}

/***********************
 * RENDER
 ***********************/
function renderResumen() {
  subTotalTxt.textContent = money(subtotal());
  descuentoTxt.textContent = money(descuentoMonto());
  totalTxt.textContent = money(total());
}

function renderPagoPills() {
  pagoPills.innerHTML = '';
  metodosPago.forEach(m => {
    const b = document.createElement('button');
    b.className = 'pill' + (state.metodoPago === m.value ? ' active' : '');
    b.textContent = m.label;
    b.type = 'button';
    b.onclick = () => {
      state.metodoPago = m.value;
      pagosSeleccionados = null;
      renderPagoPills();
    };
    pagoPills.appendChild(b);
  });
}

function renderItems() {
  if (!state.items.length) {
    productosEmpty.style.display = 'flex';
    productosTablaWrap.style.display = 'none';
  } else {
    productosEmpty.style.display = 'none';
    productosTablaWrap.style.display = 'block';
    tbodyItems.innerHTML = '';

    state.items.forEach((it, idx) => {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>${it.producto_nombre}</td>
        <td>${money(it.precio_unitario)}</td>
        <td><input class="input" data-idx="${idx}" type="number" min="1" value="${it.cantidad}"></td>
        <td>${money(it.subtotal)}</td>
        <td><button class="btn" data-del="${idx}">X</button></td>
      `;
      tbodyItems.appendChild(tr);
    });
  }
  renderResumen();
}

/***********************
 * PAGOS MIXTOS
 ***********************/
function calcPagosUI(t) {
  const pagado =
    num(pagoEfectivo.value) +
    num(pagoDebito.value) +
    num(pagoCredito.value) +
    num(pagoTransferencia.value) +
    num(pagoMP.value);

  const restante = t - pagado;

  pagoTotalTxt.textContent = money(t);
  pagoPagadoTxt.textContent = money(pagado);
  pagoRestanteTxt.textContent = money(restante);

  pagoMsg.textContent =
    Math.abs(restante) < 0.01
      ? 'OK: pagos completos'
      : restante > 0
      ? `Faltan ${money(restante)}`
      : `Exceso ${money(Math.abs(restante))}`;
}

function buildPagos() {
  const p = [];
  if (num(pagoEfectivo.value)) p.push({ medio_pago: 'EFECTIVO', monto: num(pagoEfectivo.value) });
  if (num(pagoDebito.value)) p.push({ medio_pago: 'TARJETA_DEBITO', monto: num(pagoDebito.value) });
  if (num(pagoCredito.value)) p.push({ medio_pago: 'TARJETA_CREDITO', monto: num(pagoCredito.value) });
  if (num(pagoTransferencia.value)) p.push({ medio_pago: 'TRANSFERENCIA', monto: num(pagoTransferencia.value) });
  if (num(pagoMP.value)) p.push({ medio_pago: 'MERCADO_PAGO', monto: num(pagoMP.value) });
  return p;
}

/***********************
 * EVENTOS PAGOS
 ***********************/
btnDividirPago.onclick = () => {
  [pagoEfectivo, pagoDebito, pagoCredito, pagoTransferencia, pagoMP].forEach(i => i.value = 0);
  calcPagosUI(getTotalActual());
  dlgPagos.showModal();
};

btnCerrarPagos.onclick = () => dlgPagos.close();

[pagoEfectivo, pagoDebito, pagoCredito, pagoTransferencia, pagoMP]
  .forEach(i => i.oninput = () => calcPagosUI(getTotalActual()));

btnAutoCompletarEfectivo.onclick = () => {
  pagoEfectivo.value = getTotalActual();
  [pagoDebito, pagoCredito, pagoTransferencia, pagoMP].forEach(i => i.value = 0);
  calcPagosUI(getTotalActual());
};

btnConfirmarPagos.onclick = () => {
  const r = getTotalActual() - (
    num(pagoEfectivo.value) +
    num(pagoDebito.value) +
    num(pagoCredito.value) +
    num(pagoTransferencia.value) +
    num(pagoMP.value)
  );
  if (Math.abs(r) > 0.01) return alert('Los pagos no coinciden');
  pagosSeleccionados = buildPagos();
  dlgPagos.close();
};

/***********************
 * REGISTRAR VENTA
 ***********************/
btnRegistrar.onclick = async () => {
  if (!state.items.length) return setMsg('Agregá productos', 'error');

  const pagosFinales =
    pagosSeleccionados ??
    [{ medio_pago: state.metodoPago.toUpperCase().replace(' ', '_'), monto: total() }];

  const venta = {
    cliente_id: state.selectedCliente?.id ?? null,
    cliente_nombre: state.selectedCliente?.nombre ?? 'Consumidor final',
    items: state.items,
    subtotal: subtotal(),
    descuento_tipo: state.descuentoTipo,
    descuento_valor: num(state.descuentoValor),
    descuento_monto: descuentoMonto(),
    total: total(),
    pagos: pagosFinales,
    metodo_pago: state.metodoPago,
    estado: 'completada',
    notas: notas.value || ''
  };

  const r = await fetch(API_VENTAS, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(venta)
  });

  if (!r.ok) {
    const e = await r.json();
    return setMsg(e.error || 'Error', 'error');
  }

  setMsg('Venta registrada', 'ok');
  state.items = [];
  pagosSeleccionados = null;
  renderItems();
};

/***********************
 * LOADERS
 ***********************/
async function loadClientes() {
  const r = await fetch(API_CLIENTES);
  state.clientes = await r.json();
  clienteSelect.innerHTML = `<option value="">Consumidor final</option>`;
  state.clientes.forEach(c => {
    const o = document.createElement('option');
    o.value = c.id;
    o.textContent = c.nombre;
    clienteSelect.appendChild(o);
  });
}

async function loadProductos() {
  try {
    const r = await fetch(API_PRODUCTOS);
    state.productos = r.ok ? await r.json() : [];
  } catch {
    state.productos = [];
  }
}

/***********************
 * INIT
 ***********************/
renderPagoPills();
renderItems();
loadClientes();
loadProductos();

btnVolver.onclick = () => (window.location.href = './index.html');
