// frontend/js/layout.js
// Layout Base44-like (Sidebar + Content)
// Uso: renderLayout({ containerId: 'app', active: 'dashboard', title: '...', subtitle: '...' })

(function () {
  function renderLayout({ containerId = 'app', active = '', title = '', subtitle = '' } = {}) {
    const root = document.getElementById(containerId);
    if (!root) return;

    root.innerHTML = `
      <div class="appShell">
        <aside class="sidebar">
          <div class="sidebarBrand">
            <div class="brandTitle">Lis Sederia</div>
            <div class="brandSub">Pagina de cobro</div>
          </div>

          <nav class="sidebarNav">
            <button class="sideItem ${active === 'dashboard' ? 'active' : ''}" data-go="dashboard" type="button">
              <span class="ico">🏠</span><span>Inicio</span>
            </button>

            <button class="sideItem ${active === 'venta' ? 'active' : ''}" data-go="venta" type="button">
              <span class="ico">➕</span><span>Nueva Venta</span>
            </button>

            <button class="sideItem ${active === 'caja' ? 'active' : ''}" data-go="caja" type="button">
              <span class="ico">💰</span><span>Caja</span>
            </button>

            <button class="sideItem ${active === 'historial' ? 'active' : ''}" data-go="historial" type="button">
              <span class="ico">📚</span><span>Historial</span>
            </button>
          </nav>

        </aside>

        <main class="mainArea">
          <header class="topbar">
            <div class="topbarTitles">
              <h1 class="topbarTitle">${escapeHtml(title)}</h1>
              <div class="topbarSub">${escapeHtml(subtitle)}</div>
            </div>
          </header>

          <section class="mainContent">
            <div id="pageContent"></div>
          </section>
        </main>
      </div>
    `;

    // --------------------------------------------
    // Navegación (delegación: 1 listener total)
    // --------------------------------------------
    const nav = root.querySelector('.sidebarNav');
    if (!nav) return;

    nav.onclick = async (e) => {
      const btn = e.target?.closest?.('[data-go]');
      if (!btn) return;

      // Evita doble click mientras resuelve las validaciones async
      if (btn.dataset.busy === '1') return;
      btn.dataset.busy = '1';

      try {
        const go = btn.getAttribute('data-go');

        switch (go) {
          case 'dashboard':
            safeNavigate('./dashboard.html');
            return;

          case 'venta': {
            // Regla: no vender sin turno abierto
            const abierto = await safeHayTurnoAbierto();
            safeNavigate(abierto ? './nueva-venta.html' : './abrir-caja.html');
            return;
          }

          case 'caja': {
            // Regla: si hay turno abierto/activo, ir a caja; si no, abrir caja
            const hayTurno = await safeHayTurnoAbierto(); // preferimos el mismo criterio
            if (hayTurno) safeNavigate('./caja.html');
            else safeNavigate('./abrir-caja.html');
            return;
          }

          case 'historial':
            safeNavigate('./historial-caja.html');
            return;

          default:
            return;
        }
      } finally {
        btn.dataset.busy = '0';
      }
    };
  }

  // Exponer global (tu HTML la usa)
  window.renderLayout = renderLayout;

  // -------------------------
  // Helpers internos
  // -------------------------

  // util local (evita XSS en títulos)
  function escapeHtml(s) {
    return String(s || '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#039;');
  }

  // Navegación segura
  function safeNavigate(url) {
    window.location.assign(url);
  }

  // Fetch helper
  async function apiGet(url) {
    const res = await fetch(url, { method: 'GET' });
    const contentType = (res.headers.get('content-type') || '').toLowerCase();

    if (!res.ok) {
      let extra = '';
      try {
        if (contentType.includes('application/json')) {
          const j = await res.json();
          extra = j && (j.error || j.message) ? ` - ${j.error || j.message}` : '';
        } else {
          const t = await res.text();
          extra = t ? ` - ${t}` : '';
        }
      } catch (_) {}
      throw new Error(`GET ${url} -> ${res.status}${extra}`);
    }

    if (contentType.includes('application/json')) return res.json();
    return res.text();
  }

  // Normaliza cualquier “respuesta” a boolean “hay turno”
  function normalizeHayTurno(data) {
    if (!data) return false;

    if (typeof data === 'boolean') return data;

    // wrapper: {abierto: true/false}
    if (typeof data === 'object' && typeof data.abierto === 'boolean') return data.abierto;

    // wrapper: {turno: {...}}
    if (typeof data === 'object' && data.turno && typeof data.turno === 'object') return true;

    // objeto turno directo (id/tipo_turno/fecha_apertura/etc.)
    if (typeof data === 'object' && (data.id || data.tipo_turno || data.fecha_apertura)) return true;

    return false;
  }

  /**
   * Turno abierto: intenta usar función global si existe.
   * Si no existe, consulta endpoint directamente.
   *
   * Nota: soporta distintas formas de respuesta del backend.
   */
  async function safeHayTurnoAbierto() {
    try {
      if (typeof window.hayTurnoAbierto === 'function') {
        const r = await window.hayTurnoAbierto();
        return normalizeHayTurno(r);
      }

      // Endpoint típico
      const data = await apiGet('/api/caja/turno-abierto');
      return normalizeHayTurno(data);
    } catch (e) {
      // Ante error de red/API, lo más seguro es bloquear venta/caja
      console.error('[layout] safeHayTurnoAbierto error:', e);
      return false;
    }
  }

  /**
   * Turno activo: se mantiene por compatibilidad por si lo usás en otros lugares.
   * No lo usamos para navegación principal de "Caja" para evitar depender de otro endpoint.
   */
  async function safeGetTurnoActivo() {
    try {
      if (typeof window.getTurnoActivo === 'function') {
        return await window.getTurnoActivo();
      }

      const data = await apiGet('/api/caja/turno-activo');
      if (!data) return null;
      if (typeof data === 'object') return data;
      if (typeof data === 'boolean') return data ? { activo: true } : null;
      return null;
    } catch (e) {
      console.error('[layout] safeGetTurnoActivo error:', e);
      return null;
    }
  }

  // Si querés seguir usándolo desde otros scripts
  window.safeGetTurnoActivo = safeGetTurnoActivo;
  window.safeHayTurnoAbierto = safeHayTurnoAbierto;
})();
