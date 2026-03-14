// frontend/js/layout.js
// Compatible con el pos.css actual
// USO:
// renderLayout({ containerId: 'app', active: 'dashboard', title: '...', subtitle: '...' })

(function () {
  if (window.__LAYOUT_READY__) return;
  window.__LAYOUT_READY__ = true;

  const ROUTES = {
    dashboard: './dashboard.html',
    venta: './nueva-venta.html',
    caja: './caja.html',
    historial: './historial-ventas.html',
    clientes: './clientes.html',
    productos: './productos.html',
    pedidos: './pedidos-senados.html',
    devoluciones: './devoluciones.html',
    integrations: './integrations.html'
  };

  const SIDEBAR_STORAGE_KEY = 'lis_sidebar_mode';
  const SIDEBAR_LEGACY_STORAGE_KEY = 'lis_sidebar_collapsed';
  const DESKTOP_MEDIA = '(min-width: 901px)';

  function getApp() {
    return window.App || {};
  }

  function escapeHtml(s) {
    const App = getApp();
    if (typeof App.escapeHtml === 'function') return App.escapeHtml(s);

    return String(s ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#039;');
  }

  function isDesktop() {
    try {
      return !!window.matchMedia(DESKTOP_MEDIA).matches;
    } catch {
      return true;
    }
  }

  function getSidebarMode() {
    try {
      const saved = localStorage.getItem(SIDEBAR_STORAGE_KEY);
      if (saved === 'pinned' || saved === 'auto') return saved;

      const legacy = localStorage.getItem(SIDEBAR_LEGACY_STORAGE_KEY);
      if (legacy === '1') return 'auto';
      if (legacy === '0') return 'pinned';
    } catch {
      // no-op
    }

    return 'auto';
  }

  function setSidebarMode(mode) {
    try {
      localStorage.setItem(SIDEBAR_STORAGE_KEY, mode === 'pinned' ? 'pinned' : 'auto');
      localStorage.removeItem(SIDEBAR_LEGACY_STORAGE_KEY);
    } catch {
      // no-op
    }
  }

  function getSidebarExpanded(mode, hoverExpanded) {
    if (!isDesktop()) return true;
    if (mode === 'pinned') return true;
    return !!hoverExpanded;
  }

  function icon(name) {
    const icons = {
      dashboard: `
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M3 11.5 12 4l9 7.5"></path>
          <path d="M5 10.5V20h14v-9.5"></path>
        </svg>
      `,
      venta: `
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 5v14"></path>
          <path d="M5 12h14"></path>
        </svg>
      `,
      caja: `
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <rect x="3" y="5" width="18" height="14" rx="2"></rect>
          <path d="M3 10h18"></path>
          <path d="M16 15h2"></path>
        </svg>
      `,
      historial: `
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 8v5l3 2"></path>
          <path d="M3.5 12a8.5 8.5 0 1 0 2.5-6"></path>
          <path d="M3 4v4h4"></path>
        </svg>
      `,
      clientes: `
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M16 21v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1"></path>
          <circle cx="9.5" cy="8" r="4"></circle>
          <path d="M20 21v-1a4 4 0 0 0-3-3.87"></path>
          <path d="M16 4.13a4 4 0 0 1 0 7.75"></path>
        </svg>
      `,
      productos: `
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 3 4 7l8 4 8-4-8-4Z"></path>
          <path d="M4 7v10l8 4 8-4V7"></path>
          <path d="M12 11v10"></path>
        </svg>
      `,
      pedidos: `
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M8 6h11"></path>
          <path d="M8 12h11"></path>
          <path d="M8 18h11"></path>
          <path d="M3 6h.01"></path>
          <path d="M3 12h.01"></path>
          <path d="M3 18h.01"></path>
        </svg>
      `,
      devoluciones: `
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M3 7v6h6"></path>
          <path d="M21 17v-6h-6"></path>
          <path d="M20 11a8 8 0 0 0-14-3L3 13"></path>
          <path d="M4 13a8 8 0 0 0 14 3l3-5"></path>
        </svg>
      `,
      integrations: `
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M8.5 8.5a3.5 3.5 0 0 1 5 0l2 2a3.5 3.5 0 0 1 0 5"></path>
          <path d="M15.5 15.5a3.5 3.5 0 0 1-5 0l-2-2a3.5 3.5 0 0 1 0-5"></path>
        </svg>
      `,
      volver: `
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M9 14 4 9l5-5"></path>
          <path d="M20 20v-2a4 4 0 0 0-4-4H4"></path>
        </svg>
      `,
      pin: `
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 17v5"></path>
          <path d="M8 3h8"></path>
          <path d="M9 3v5l-3 4v1h12v-1l-3-4V3"></path>
        </svg>
      `,
      unpin: `
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 17v5"></path>
          <path d="M8 3h8"></path>
          <path d="M9 3v5l-3 4v1h12v-1l-3-4V3"></path>
          <path d="M4 4l16 16"></path>
        </svg>
      `
    };

    return icons[name] || '';
  }

  function navButton({ active, key, label, title }) {
    return `
      <button class="sideItem ${active ? 'active' : ''}" data-go="${key}" type="button" title="${escapeHtml(title || label)}">
        <span class="ico" aria-hidden="true">${icon(key)}</span>
        <span class="sideLabel">${escapeHtml(label)}</span>
      </button>
    `;
  }

  function applySidebarState(root, state) {
    if (!root) return;

    const mode = state && state.mode === 'pinned' ? 'pinned' : 'auto';
    const hoverExpanded = !!(state && state.hoverExpanded);
    const desktop = isDesktop();
    const expanded = getSidebarExpanded(mode, hoverExpanded);
    const collapsed = desktop ? !expanded : false;

    root.classList.toggle('sidebarPinned', mode === 'pinned');
    root.classList.toggle('sidebarHoverExpanded', desktop && mode === 'auto' && hoverExpanded);
    root.classList.toggle('sidebarIsCollapsed', collapsed);

    root.dataset.sidebarMode = mode;
    root.dataset.sidebarExpanded = expanded ? '1' : '0';

    const toggleBtn = root.querySelector('#sidebarToggleBtn');
    const toggleIcon = root.querySelector('#sidebarToggleIcon');
    const toggleText = root.querySelector('#sidebarToggleText');

    if (toggleBtn) {
      toggleBtn.setAttribute('aria-pressed', String(mode === 'pinned'));
      toggleBtn.setAttribute(
        'title',
        mode === 'pinned'
          ? 'Desfijar menú'
          : 'Fijar menú'
      );
    }

    if (toggleIcon) {
      toggleIcon.innerHTML = mode === 'pinned' ? icon('unpin') : icon('pin');
    }

    if (toggleText) {
      toggleText.textContent = mode === 'pinned' ? 'Desfijar menú' : 'Fijar menú';
    }
  }

  function renderLayout({
    containerId = 'app',
    active = '',
    title = '',
    subtitle = ''
  } = {}) {
    const root = document.getElementById(containerId);
    if (!root) {
      console.warn('[layout] container no encontrado:', containerId);
      return;
    }

    const sidebarState = {
      mode: getSidebarMode(),
      hoverExpanded: false
    };

    const isPinnedInitially = sidebarState.mode === 'pinned';

    root.innerHTML = `
      <div class="appShell ${isPinnedInitially ? 'sidebarPinned' : 'sidebarIsCollapsed'}">
        <aside class="sidebar">
          <div class="sidebarTop">
            <div
              class="sidebarBrand"
              data-go="dashboard"
              role="button"
              tabindex="0"
              title="Ir al inicio"
            >
              <div class="sidebarBrandExpanded">
                <div class="brandTitle">Pandora</div>
                <div class="brandSub">Enterprise Management System</div>
              </div>

              <div class="sidebarBrandCollapsed" aria-hidden="true">
                <img
                  class="sidebarBrandLogo"
                  src="./assets/pandora-logo.png"
                  alt="Pandora"
                  onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';"
                />
                <div class="sidebarBrandFallback" style="display:none;">P</div>
              </div>
            </div>

            <button
              class="sideItem sidebarToggleBtn"
              id="sidebarToggleBtn"
              type="button"
              aria-pressed="${isPinnedInitially ? 'true' : 'false'}"
              title="${isPinnedInitially ? 'Desfijar menú' : 'Fijar menú'}"
            >
              <span class="ico" id="sidebarToggleIcon" aria-hidden="true">
                ${isPinnedInitially ? icon('unpin') : icon('pin')}
              </span>
              <span class="sideLabel" id="sidebarToggleText">
                ${isPinnedInitially ? 'Desfijar menú' : 'Fijar menú'}
              </span>
            </button>
          </div>

          <nav class="sidebarNav">
            ${navButton({ active: active === 'dashboard', key: 'dashboard', label: 'Inicio' })}
            ${navButton({ active: active === 'venta', key: 'venta', label: 'Nueva Venta' })}
            ${navButton({ active: active === 'caja', key: 'caja', label: 'Caja' })}
            ${navButton({ active: active === 'historial', key: 'historial', label: 'Historial' })}
            ${navButton({ active: active === 'clientes', key: 'clientes', label: 'Clientes' })}
            ${navButton({ active: active === 'productos', key: 'productos', label: 'Productos' })}
            ${navButton({ active: active === 'pedidos', key: 'pedidos', label: 'Pedidos / Señas' })}
            ${navButton({ active: active === 'devoluciones', key: 'devoluciones', label: 'Devoluciones' })}
            ${navButton({ active: active === 'integrations', key: 'integrations', label: 'Integrations' })}
          </nav>

          <div class="sidebarFooter">
            <button class="sideItem" data-go="dashboard" type="button" title="Volver">
              <span class="ico" aria-hidden="true">${icon('volver')}</span>
              <span class="sideLabel">Volver</span>
            </button>
          </div>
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

    const appShell = root.querySelector('.appShell');
    const sidebar = root.querySelector('.sidebar');
    const nav = root.querySelector('.sidebarNav');
    const brand = root.querySelector('.sidebarBrand[data-go]');
    const footer = root.querySelector('.sidebarFooter');
    const toggleBtn = root.querySelector('#sidebarToggleBtn');

    applySidebarState(appShell, sidebarState);

    if (toggleBtn) {
      toggleBtn.addEventListener('click', () => {
        sidebarState.mode = sidebarState.mode === 'pinned' ? 'auto' : 'pinned';
        sidebarState.hoverExpanded = false;
        setSidebarMode(sidebarState.mode);
        applySidebarState(appShell, sidebarState);
      });
    }

    if (sidebar) {
      sidebar.addEventListener('mouseenter', () => {
        if (!isDesktop()) return;
        if (sidebarState.mode === 'pinned') return;
        sidebarState.hoverExpanded = true;
        applySidebarState(appShell, sidebarState);
      });

      sidebar.addEventListener('mouseleave', () => {
        if (!isDesktop()) return;
        if (sidebarState.mode === 'pinned') return;
        sidebarState.hoverExpanded = false;
        applySidebarState(appShell, sidebarState);
      });
    }

    try {
      const media = window.matchMedia(DESKTOP_MEDIA);
      const onMediaChange = () => {
        sidebarState.hoverExpanded = false;
        applySidebarState(appShell, sidebarState);
      };

      if (typeof media.addEventListener === 'function') {
        media.addEventListener('change', onMediaChange);
      } else if (typeof media.addListener === 'function') {
        media.addListener(onMediaChange);
      }
    } catch {
      // no-op
    }

    if (nav) {
      nav.onclick = (e) => {
        const btn = e.target && e.target.closest ? e.target.closest('[data-go]') : null;
        if (!btn) return;

        const go = btn.dataset.go;
        if (ROUTES[go]) {
          location.href = ROUTES[go];
        }
      };
    }

    if (brand) {
      brand.addEventListener('click', () => {
        location.href = ROUTES.dashboard;
      });

      brand.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          location.href = ROUTES.dashboard;
        }
      });
    }

    if (footer) {
      footer.onclick = (e) => {
        const btn = e.target && e.target.closest ? e.target.closest('[data-go]') : null;
        if (!btn) return;

        const go = btn.dataset.go;
        if (ROUTES[go]) {
          location.href = ROUTES[go];
        }
      };
    }
  }

  window.renderLayout = renderLayout;
  window.LAYOUT_ROUTES = ROUTES;
})();