// frontend/js/nav.js
async function getTurnoActivo() {
  try {
    const res = await fetch('/api/caja/turno-activo');
    if (!res.ok) return null;
    const data = await res.json();
    return data && (data.turno || data.turno_activo || data)
      ? (data.turno || data.turno_activo || data)
      : null;
  } catch (e) {
    return null;
  }
}

function renderNav(containerId = 'app-nav') {
  const el = document.getElementById(containerId);
  if (!el) return;

  el.innerHTML = `
    <div class="nav-bar">
      <div class="nav-left">
        <strong>PROYECTO_SEDERIA</strong>
      </div>
      <div class="nav-right">
        <button type="button" id="nav-pos">POS</button>
        <button type="button" id="nav-caja">Caja</button>
        <button type="button" id="nav-abrir">Abrir caja</button>
        <button type="button" id="nav-historial">Historial</button>
      </div>
    </div>
  `;

  document.getElementById('nav-pos').addEventListener('click', () => {
    window.location.href = 'index.html';
  });

  document.getElementById('nav-historial').addEventListener('click', () => {
    window.location.href = 'historial-caja.html';
  });

  document.getElementById('nav-caja').addEventListener('click', async () => {
    const turno = await getTurnoActivo();
    window.location.href = turno ? 'caja.html' : 'abrir-caja.html';
  });

  document.getElementById('nav-abrir').addEventListener('click', async () => {
    const turno = await getTurnoActivo();
    window.location.href = turno ? 'caja.html' : 'abrir-caja.html';
  });
}

// ===============================
// Chequeo de turno abierto (frontend)
// ===============================
async function hayTurnoAbierto() {
  try {
    const res = await fetch('/api/caja/turno-abierto');
    if (!res.ok) return false;
    const data = await res.json();
    return !!data; // true si hay turno, false si es null
  } catch (e) {
    return false;
  }
}
