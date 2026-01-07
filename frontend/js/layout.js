// frontend/js/layout.js
// Layout Base44-like (Sidebar + Content)
// Uso: renderLayout({ containerId: 'app', active: 'dashboard', title: '...', subtitle: '...' })

function renderLayout({ containerId = 'app', active = '', title = '', subtitle = '' } = {}) {
  const root = document.getElementById(containerId);
  if (!root) return;

  root.innerHTML = `
    <div class="appShell">
      <aside class="sidebar">
        <div class="sidebarBrand">
          <div class="brandTitle">PROYECTO_SEDERIA</div>
          <div class="brandSub">POS Web</div>
        </div>

        <nav class="sidebarNav">
          <button class="sideItem ${active === 'dashboard' ? 'active' : ''}" data-go="dashboard">
            <span class="ico">🏠</span><span>Inicio</span>
          </button>

          <button class="sideItem ${active === 'venta' ? 'active' : ''}" data-go="venta">
            <span class="ico">➕</span><span>Nueva Venta</span>
          </button>

          <button class="sideItem ${active === 'caja' ? 'active' : ''}" data-go="caja">
            <span class="ico">💰</span><span>Caja</span>
          </button>

          <button class="sideItem ${active === 'historial' ? 'active' : ''}" data-go="historial">
            <span class="ico">📚</span><span>Historial</span>
          </button>
        </nav>

        <div class="sidebarFooter small">
          v1 • Base44-like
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

  // Navegación
  root.querySelectorAll('[data-go]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const go = btn.getAttribute('data-go');

      if (go === 'dashboard') window.location.href = './dashboard.html';

      if (go === 'venta') {
        // Reglas: no vender sin turno abierto
        if (typeof hayTurnoAbierto === 'function') {
          const abierto = await hayTurnoAbierto();
          window.location.href = abierto ? './nueva-venta.html' : './abrir-caja.html';
        } else {
          window.location.href = './nueva-venta.html';
        }
      }

      if (go === 'caja') {
        // Caja: si hay turno, ir a caja; si no, abrir caja
        if (typeof getTurnoActivo === 'function') {
          const turno = await getTurnoActivo();
          window.location.href = turno ? './caja.html' : './abrir-caja.html';
        } else {
          window.location.href = './abrir-caja.html';
        }
      }

      if (go === 'historial') window.location.href = './historial-caja.html';
    });
  });
}

// util local (evita XSS en títulos)
function escapeHtml(s) {
  return String(s || '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}
