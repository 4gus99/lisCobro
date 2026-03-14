// frontend/js/pedidos-senados.js
// Pedidos Señados - listado + buscar + detalle + cambiar estado
// Requiere backend:
//   GET    /api/pedidos-senados?q=&estado=
//   GET    /api/pedidos-senados/:id
//   PATCH  /api/pedidos-senados/:id/estado
// Navega a: nuevo-pedido-senado.html

(function () {
  let __inited = false;

  const API = 'http://localhost:3000/api';
  const $ = (id) => document.getElementById(id);

  function money(n) {
    const num = Number(n || 0);
    return num.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function escapeHtml(s) {
    return String(s || '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#039;');
  }

  function setMsg(text, type = 'info') {
    const el = $('pedidosMsg');
    if (!el) return;
    el.textContent = text || '';
    el.style.display = text ? 'block' : 'none';
    el.className = `notice ${type}`.trim();
  }

  function setModalMsg(text, type = 'info') {
    const el = $('mMsg');
    if (!el) return;
    el.textContent = text || '';
    el.style.display = text ? 'block' : 'none';
    el.className = `notice ${type}`.trim();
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

  function fmtFecha(s) {
    const raw = String(s || '').trim();
    if (!raw) return '—';
    // Si viene "YYYY-MM-DD HH:MM:SS"
    if (raw.length >= 16) return raw.slice(0, 16).replace('T', ' ');
    return raw;
  }

  function badgeEstado(estado) {
    const e = String(estado || '').toLowerCase();
    // Usamos la clase "badgeMetodo" que ya existe (look pill),
    // y diferenciamos con un data-attr por si más adelante querés CSS específico.
    return `<span class="badgeMetodo" data-estado="${escapeHtml(e)}">${escapeHtml(e || 'pendiente').toUpperCase()}</span>`;
  }

  let pedidos = [];
  let modalPedidoId = null;

  async function loadPedidos() {
    const q = String($('qPedidos')?.value || '').trim();
    const estado = String($('estadoPedidos')?.value || 'TODOS').trim();

    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (estado && estado !== 'TODOS') params.set('estado', estado);

    const url = `${API}/pedidos-senados${params.toString() ? `?${params.toString()}` : ''}`;
    const data = await fetchJSON(url).catch(() => []);
    pedidos = Array.isArray(data) ? data : [];
  }

  function renderTable() {
    const tbody = $('pedidosTbody');
    if (!tbody) return;

    if (!pedidos.length) {
      tbody.innerHTML = `<tr><td colspan="7" style="padding:14px; opacity:.85;">No hay pedidos para mostrar.</td></tr>`;
      return;
    }

    tbody.innerHTML = pedidos.map(p => {
      const id = Number(p.id || 0);
      const cliente = p.cliente_nombre || 'Consumidor final';
      const fecha = fmtFecha(p.fecha);
      const total = Number(p.total || 0);
      const sena = Number(p.sena || 0);
      const saldo = Number(p.saldo || 0);
      const estado = String(p.estado || 'pendiente');

      return `
        <tr data-row="${id}" style="border-top:1px solid rgba(255,255,255,0.06);">
          <td style="padding:12px 14px; opacity:.9;">${escapeHtml(fecha)}</td>
          <td style="padding:12px 14px; font-weight:800; max-width:360px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">
            ${escapeHtml(cliente)}
          </td>
          <td style="padding:12px 14px; font-weight:900;">$${money(total)}</td>
          <td style="padding:12px 14px;">$${money(sena)}</td>
          <td style="padding:12px 14px; font-weight:900;">$${money(saldo)}</td>
          <td style="padding:12px 14px;">${badgeEstado(estado)}</td>
          <td style="padding:12px 14px;">
            <div class="row" style="gap:10px; justify-content:flex-end;">
              <button class="btn" type="button" data-action="ver" data-id="${id}">Ver</button>
            </div>
          </td>
        </tr>
      `;
    }).join('');

    tbody.onclick = (e) => {
      const btn = e.target?.closest?.('button[data-action]');
      if (!btn) return;
      const action = btn.getAttribute('data-action');
      const id = Number(btn.getAttribute('data-id') || 0);
      if (!id) return;

      if (action === 'ver') openModal(id);
    };
  }

  function openModalUI() {
    const m = $('pedidoModal');
    if (m) m.style.display = 'flex';
  }

  function closeModalUI() {
    const m = $('pedidoModal');
    if (m) m.style.display = 'none';
  }

  async function openModal(pedidoId) {
    modalPedidoId = Number(pedidoId);
    setModalMsg('', 'info');

    openModalUI();

    try {
      const pedido = await fetchJSON(`${API}/pedidos-senados/${modalPedidoId}`);
      const cliente = pedido?.cliente_nombre || 'Consumidor final';

      $('mTitle').textContent = `Pedido #${modalPedidoId} • ${cliente}`;
      $('mSub').textContent = `Fecha: ${fmtFecha(pedido?.fecha)}${pedido?.fecha_retiro ? ` • Retiro: ${pedido.fecha_retiro}` : ''}`;

      $('mTotal').textContent = `$${money(pedido?.total || 0)}`;
      $('mSaldo').textContent = `$${money(pedido?.saldo || 0)}`;

      const items = Array.isArray(pedido?.items) ? pedido.items : [];
      if (!items.length) {
        $('mItems').innerHTML = '<div style="opacity:.85;">Sin items.</div>';
      } else {
        $('mItems').innerHTML = items.map(it => {
          const nom = it.producto_nombre || `#${it.producto_id || ''}`;
          const cant = Number(it.cantidad || 0);
          const unit = Number(it.precio_unit || 0);
          const tot = Number(it.total || 0);
          return `
            <div class="row" style="justify-content:space-between; gap:12px; border-top:1px solid rgba(255,255,255,0.06); padding:8px 0;">
              <div style="min-width:0;">
                <div style="font-weight:800;">${escapeHtml(nom)}</div>
                <div class="small" style="opacity:.85;">${money(cant)} × $${money(unit)}</div>
              </div>
              <div style="font-weight:900;">$${money(tot)}</div>
            </div>
          `;
        }).join('');
      }

      $('mEstado').value = String(pedido?.estado || 'pendiente').toLowerCase();
      setModalMsg('', 'info');
    } catch (err) {
      setModalMsg(`No pude cargar el pedido: ${err.message}`, 'error');
    }
  }

  async function guardarEstado() {
    if (!modalPedidoId) return;

    const estado = String($('mEstado')?.value || '').trim().toLowerCase();
    if (!estado) return;

    try {
      setModalMsg('Guardando estado...', 'info');

      await fetchJSON(`${API}/pedidos-senados/${modalPedidoId}/estado`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ estado })
      });

      setModalMsg('Estado actualizado.', 'ok');

      await loadAndRender(); // refresca lista
      // reabrir modal con datos frescos
      await openModal(modalPedidoId);
    } catch (err) {
      setModalMsg(`Error al guardar: ${err.message}`, 'error');
    }
  }

  async function loadAndRender() {
    setMsg('', 'info');
    try {
      await loadPedidos();
      renderTable();
    } catch (e) {
      setMsg(`No pude cargar pedidos: ${e.message}`, 'error');
      pedidos = [];
      renderTable();
    }
  }

  function bindUI() {
    $('btnNuevoPedido')?.addEventListener('click', () => {
      window.location.assign('./nuevo-pedido-senado.html');
    });

    $('btnRefrescar')?.addEventListener('click', loadAndRender);

    $('btnBuscar')?.addEventListener('click', loadAndRender);

    $('btnLimpiar')?.addEventListener('click', () => {
      const q = $('qPedidos');
      const e = $('estadoPedidos');
      if (q) q.value = '';
      if (e) e.value = 'TODOS';
      loadAndRender();
    });

    $('qPedidos')?.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') loadAndRender();
    });

    $('mClose')?.addEventListener('click', closeModalUI);
    $('pedidoModal')?.addEventListener('click', (ev) => {
      if (ev.target && ev.target.id === 'pedidoModal') closeModalUI();
    });

    $('mGuardarEstado')?.addEventListener('click', guardarEstado);
  }

  window.initPedidosSenados = async function initPedidosSenados() {
    if (__inited) return;
    __inited = true;

    bindUI();
    await loadAndRender();
  };
})();
