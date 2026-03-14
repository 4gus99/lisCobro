// frontend/js/clientes.js
// Clientes - listado + buscar + modal crear/editar + borrar
// Se inicializa con window.initClientes()

(function () {
  let __inited = false;

  // ===============================
  // Bridge a App (helpers globales)
  // ===============================
  const __App = window.App || {};
  const API_BASE = __App.API_BASE || 'http://localhost:3000/api';

  function apiJSON(pathOrUrl, options = {}) {
    if (typeof __App.fetchJSON === 'function') {
      return __App.fetchJSON(pathOrUrl, options);
    }

    const url = String(pathOrUrl).startsWith('http')
      ? String(pathOrUrl)
      : (String(pathOrUrl).startsWith('/api')
        ? String(pathOrUrl)
        : (API_BASE + (String(pathOrUrl).startsWith('/') ? '' : '/') + String(pathOrUrl))
      );

    return fetch(url, {
      headers: { 'Accept': 'application/json', ...(options.headers || {}) },
      ...options
    }).then(async (res) => {
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      const isJson = ct.includes('application/json');
      const body = isJson ? await res.json().catch(() => ({})) : await res.text().catch(() => '');

      if (!res.ok) {
        const msg =
          (body && typeof body === 'object' && (body.error || body.message))
            ? (body.error || body.message)
            : (typeof body === 'string' && body.trim() ? body : `HTTP ${res.status}`);
        throw new Error(msg);
      }
      return body;
    });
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

  const rootId = 'clientesRoot';

  const TIPOS = [
    { key: 'PARTICULAR', label: 'Particular' },
    { key: 'HABITUAL', label: 'Cliente Habitual (-5%)' },
    { key: 'TAPICERO', label: 'Tapicero (-10%)' },
    { key: 'MODISTA', label: 'Modista (-15%)' }
  ];

  const $ = (id) => document.getElementById(id);

  // -------------------------
  // Estado
  // -------------------------
  let clientes = [];
  let query = '';
  let modalMode = 'create';
  let editingId = null;

  // -------------------------
  // UI base (SIN CAMBIOS)
  // -------------------------
  function mountBaseUI() {
    const root = $(rootId);
    if (!root) return;

    root.innerHTML = `
      <div class="card" style="padding:18px; border-radius:18px;">
        <div class="row" style="justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap;">
          <div>
            <div style="font-size:26px; font-weight:950;">Clientes</div>
            <div class="small" style="opacity:.85;">Gestionar clientes registrados</div>
          </div>

          <div class="row" style="gap:10px; flex-wrap:wrap;">
            <button class="btn" id="btnClientesVolver" type="button">Volver</button>
            <button class="cta" id="btnClientesNuevo" type="button">＋ Nuevo Cliente</button>
          </div>
        </div>

        <div style="height:14px;"></div>

        <div class="card" style="padding:12px; border-radius:16px;">
          <div class="row" style="gap:10px; align-items:center;">
            <div style="opacity:.8;">🔎</div>
            <input id="clientesBuscar" class="input" type="text"
              placeholder="Buscar por nombre, teléfono o DNI..."
              autocomplete="off"
            />
          </div>
        </div>

        <div style="height:14px;"></div>

        <div id="clientesMsg" class="notice info" style="display:none;"></div>

        <div class="card" style="padding:0; overflow:hidden; border-radius:18px;">
          <div style="overflow:auto;">
            <table style="width:100%; border-collapse:collapse;">
              <thead>
                <tr style="background: rgba(255,255,255,.06);">
                  <th style="text-align:left; padding:14px;">Nombre</th>
                  <th style="text-align:left; padding:14px;">Tipo</th>
                  <th style="text-align:left; padding:14px;">Teléfono</th>
                  <th style="text-align:left; padding:14px;">DNI</th>
                  <th style="text-align:left; padding:14px;">Email</th>
                  <th style="text-align:left; padding:14px; width:120px;">Acciones</th>
                </tr>
              </thead>
              <tbody id="clientesTbody"></tbody>
            </table>
          </div>
        </div>
      </div>

      <!-- Modal -->
      <div id="clienteModal" class="modal" style="display:none;">
        <div class="modal-card card" style="max-width:760px; width:92vw; padding:18px; border-radius:18px;">
          <div class="row" style="justify-content:space-between; align-items:center;">
            <div id="clienteModalTitle" style="font-size:22px; font-weight:950;">Nuevo Cliente</div>
            <button class="btn" type="button" id="btnModalClose">✕</button>
          </div>

          <div style="height:14px;"></div>

          <div class="grid" style="grid-template-columns: 1fr; gap:12px;">
            <div>
              <div class="small" style="margin-bottom:6px;">Nombre *</div>
              <input id="cNombre" class="input" type="text" placeholder="Nombre completo"/>
            </div>

            <div class="grid" style="grid-template-columns:1fr 1fr; gap:12px;">
              <div>
                <div class="small" style="margin-bottom:6px;">Teléfono</div>
                <input id="cTelefono" class="input" type="text"/>
              </div>

              <div>
                <div class="small" style="margin-bottom:6px;">DNI</div>
                <input id="cDni" class="input" type="text"/>
              </div>
            </div>

            <div>
              <div class="small" style="margin-bottom:6px;">Email</div>
              <input id="cEmail" class="input" type="text"/>
            </div>

            <div>
              <div class="small" style="margin-bottom:6px;">Tipo de cliente</div>
              <select id="cTipo" class="input">
                ${TIPOS.map(t => `<option value="${t.key}">${esc(t.label)}</option>`).join('')}
              </select>
            </div>

            <div>
              <div class="small" style="margin-bottom:6px;">Notas</div>
              <textarea id="cNotas" class="input" rows="3"></textarea>
            </div>

            <div id="clienteModalMsg" class="notice error" style="display:none;"></div>

            <button class="cta" id="btnModalSave" type="button" style="width:100%; height:52px; border-radius:14px;">
              Crear Cliente
            </button>
          </div>
        </div>
      </div>
    `;
  }

  // -------------------------
  // Mensajes
  // -------------------------
  function setMsg(text, type = 'info') {
    const el = $('clientesMsg');
    if (!el) return;
    el.textContent = text || '';
    el.style.display = text ? 'block' : 'none';
    el.className = `notice ${type}`.trim();
  }

  function setModalMsg(text, type = 'error') {
    const el = $('clienteModalMsg');
    if (!el) return;
    el.textContent = text || '';
    el.style.display = text ? 'block' : 'none';
    el.className = `notice ${type}`.trim();
  }

  function tipoLabel(key) {
    const k = String(key || '').toUpperCase();
    const t = TIPOS.find(x => x.key === k);
    return t ? t.label : (key || '—');
  }

  // -------------------------
  // Modal
  // -------------------------
  function openModal(mode, cliente = null) {
    modalMode = mode;
    editingId = cliente ? Number(cliente.id) : null;

    $('clienteModalTitle').textContent = mode === 'edit' ? 'Editar Cliente' : 'Nuevo Cliente';
    $('btnModalSave').textContent = mode === 'edit' ? 'Actualizar' : 'Crear Cliente';

    $('cNombre').value = cliente?.nombre || '';
    $('cTelefono').value = cliente?.telefono || '';
    $('cDni').value = cliente?.dni || '';
    $('cEmail').value = cliente?.email || '';
    $('cTipo').value = String(cliente?.tipo || 'PARTICULAR').toUpperCase();
    $('cNotas').value = cliente?.notas || '';

    setModalMsg('', 'error');
    $('clienteModal').style.display = 'flex';

    setTimeout(() => { try { $('cNombre')?.focus(); } catch (_) {} }, 30);
  }

  function closeModal() {
    const m = $('clienteModal');
    if (m) m.style.display = 'none';
  }

  // -------------------------
  // Data
  // -------------------------
  async function loadClientes() {
    const data = await apiJSON('/api/clientes', { method: 'GET' });
    clientes = Array.isArray(data) ? data : [];
  }

  function getFiltered() {
    const q = String(query || '').trim().toLowerCase();
    if (!q) return clientes;

    return clientes.filter(c => {
      const nombre = String(c.nombre || '').toLowerCase();
      const tel = String(c.telefono || '').toLowerCase();
      const dni = String(c.dni || '').toLowerCase();
      return nombre.includes(q) || tel.includes(q) || dni.includes(q);
    });
  }

  function renderTable() {
    const tbody = $('clientesTbody');
    if (!tbody) return;

    const arr = getFiltered();

    tbody.innerHTML = arr.map(c => `
      <tr style="border-top: 1px solid rgba(255,255,255,.08);">
        <td style="padding:14px; font-weight:900;">${esc(c.nombre || '—')}</td>
        <td style="padding:14px;"><span class="badgeMetodo">${esc(tipoLabel(c.tipo))}</span></td>
        <td style="padding:14px;">${esc(c.telefono || '')}</td>
        <td style="padding:14px;">${esc(c.dni || '')}</td>
        <td style="padding:14px;">${esc(c.email || '')}</td>
        <td style="padding:14px;">
          <div class="row" style="gap:10px;">
            <button class="btn" type="button" data-action="edit" data-id="${c.id}">✎</button>
            <button class="btn" type="button" data-action="del" data-id="${c.id}" style="border-color: rgba(225,29,72,.45);">🗑</button>
          </div>
        </td>
      </tr>
    `).join('');

    if (arr.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="6" style="padding:18px; opacity:.85;">
            No hay clientes para mostrar.
          </td>
        </tr>
      `;
    }
  }

  function buildPayloadFromModal() {
    return {
      nombre: String($('cNombre').value || '').trim(),
      telefono: String($('cTelefono').value || '').trim(),
      dni: String($('cDni').value || '').trim(),
      email: String($('cEmail').value || '').trim(),
      tipo: String($('cTipo').value || 'PARTICULAR').trim().toUpperCase(),
      notas: String($('cNotas').value || '').trim()
    };
  }

  async function createCliente(payload) {
    return apiJSON('/api/clientes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
  }

  async function updateCliente(id, payload) {
    try {
      return await apiJSON(`/api/clientes/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
    } catch {
      return apiJSON(`/api/clientes/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
    }
  }

  async function deleteCliente(id) {
    return apiJSON(`/api/clientes/${id}`, { method: 'DELETE' });
  }

  // -------------------------
  // Bindings
  // -------------------------
  function bindUI() {
    $('btnClientesVolver')?.addEventListener('click', () => window.location.assign('./dashboard.html'));
    $('btnClientesNuevo')?.addEventListener('click', () => openModal('create'));

    $('btnModalClose')?.addEventListener('click', closeModal);
    $('clienteModal')?.addEventListener('click', (e) => {
      if (e.target && e.target.id === 'clienteModal') closeModal();
    });

    $('clientesBuscar')?.addEventListener('input', (e) => {
      query = e.target.value || '';
      renderTable();
    });

    $('clientesTbody')?.addEventListener('click', (e) => {
      const btn = e.target?.closest?.('button[data-action]');
      if (!btn) return;

      const action = btn.getAttribute('data-action');
      const id = Number(btn.getAttribute('data-id') || 0);
      const c = clientes.find(x => Number(x.id) === id);
      if (!c) return;

      if (action === 'edit') openModal('edit', c);

      if (action === 'del') {
        if (!window.confirm(`¿Eliminar cliente "${c.nombre}"?`)) return;

        (async () => {
          try {
            setMsg('Eliminando...', 'info');
            await deleteCliente(id);
            await loadClientes();
            renderTable();
            setMsg('Cliente eliminado.', 'ok');
          } catch (err) {
            setMsg(`Error al eliminar: ${err.message}`, 'error');
          }
        })();
      }
    });

    $('btnModalSave')?.addEventListener('click', async () => {
      try {
        setModalMsg('', 'error');

        const payload = buildPayloadFromModal();
        if (!payload.nombre) {
          setModalMsg('El nombre es obligatorio.');
          return;
        }

        if (modalMode === 'create') {
          await createCliente(payload);
          closeModal();
          await loadClientes();
          renderTable();
          setMsg('Cliente creado.', 'ok');
          return;
        }

        if (modalMode === 'edit') {
          if (!editingId) {
            setModalMsg('No se pudo determinar el ID del cliente.');
            return;
          }
          await updateCliente(editingId, payload);
          closeModal();
          await loadClientes();
          renderTable();
          setMsg('Cliente actualizado.', 'ok');
        }
      } catch (err) {
        setModalMsg(`Error: ${err.message}`);
      }
    });
  }

  async function init() {
    mountBaseUI();
    bindUI();

    try {
      setMsg('Cargando clientes...', 'info');
      await loadClientes();
      renderTable();
      setMsg('', 'info');
    } catch (e) {
      setMsg(`No pude cargar clientes: ${e.message}`, 'error');
    }
  }

  window.initClientes = async function initClientes() {
    if (__inited) return;
    __inited = true;
    await init();
  };
})();
