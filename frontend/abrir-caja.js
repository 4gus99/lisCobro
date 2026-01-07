// frontend/abrir-caja.js

const API_TURNO_ABIERTO = 'http://localhost:3000/api/caja/turno-abierto';
const API_ABRIR_CAJA = 'http://localhost:3000/api/caja/abrir';

const $ = (id) => document.getElementById(id);

document.addEventListener('DOMContentLoaded', () => {
  // ===== Cachear DOM =====
  const estadoTurno = $('estadoTurno');
  const turnoPills = $('turnoPills');
  const montoInicial = $('montoInicial');
  const btnAbrirCaja = $('btnAbrirCaja');
  const msg = $('msg');

  const turnoActualBox = $('turnoActualBox');
  const btnIrResumen = $('btnIrResumen');
  const btnVolver = $('btnVolver');

  // ===== Validación fuerte (esto te salva de errores invisibles) =====
  const required = {
    estadoTurno,
    turnoPills,
    montoInicial,
    btnAbrirCaja,
    msg,
    turnoActualBox,
    btnIrResumen,
    btnVolver
  };

  const faltan = Object.entries(required)
    .filter(([, el]) => !el)
    .map(([k]) => k);

  if (faltan.length) {
    console.error('❌ Faltan elementos en abrir-caja.html:', faltan);
    return;
  }

  let tipoTurno = 'TARDE';

  function setMsg(t = '', type = '') {
    msg.className = `notice ${type}`.trim();
    msg.textContent = t;
  }

  async function cargarTurnoAbierto() {
    estadoTurno.textContent = 'Cargando...';
    btnIrResumen.style.display = 'none';

    try {
      const r = await fetch(API_TURNO_ABIERTO);
      const data = await r.json();

      if (!data) {
        estadoTurno.textContent = 'No hay turno abierto.';
        turnoActualBox.textContent = 'Podés abrir un turno nuevo.';
        return;
      }

      estadoTurno.textContent = `Turno ${data.tipo_turno} ABIERTO`;
      turnoActualBox.innerHTML = `
        <div class="line"><span>ID</span><span>${data.id}</span></div>
        <div class="line"><span>Turno</span><span>${data.tipo_turno}</span></div>
        <div class="line"><span>Apertura</span><span>${data.fecha_apertura}</span></div>
        <div class="line"><span>Inicial</span><span>${Number(data.monto_inicial || 0).toLocaleString('es-AR')}</span></div>
      `;
      btnIrResumen.style.display = 'inline-block';
    } catch (e) {
      estadoTurno.textContent = 'Error al cargar estado.';
    }
  }

  // ===== Eventos =====
  turnoPills.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-tipo]');
    if (!b) return;

    [...turnoPills.querySelectorAll('button')].forEach(x =>
      x.classList.remove('active')
    );
    b.classList.add('active');
    tipoTurno = b.dataset.tipo;
  });

  btnAbrirCaja.addEventListener('click', async () => {
    setMsg('', '');

    const monto = Number(montoInicial.value || 0);
    if (monto < 0) {
      setMsg('El monto inicial no puede ser negativo.', 'error');
      return;
    }

    btnAbrirCaja.disabled = true;

    try {
      const r = await fetch(API_ABRIR_CAJA, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tipo_turno: tipoTurno,
          monto_inicial: monto
        })
      });

      const data = await r.json();

      if (!r.ok) {
        setMsg(data.error || 'No se pudo abrir la caja.', 'error');
        return;
      }

      setMsg('Caja abierta correctamente.', 'ok');
      montoInicial.value = '';
      await cargarTurnoAbierto();
    } catch (e) {
      setMsg('Error de conexión con el backend.', 'error');
    } finally {
      btnAbrirCaja.disabled = false;
    }
  });

  btnIrResumen.addEventListener('click', () => {
    window.location.href = './caja.html';
  });

  btnVolver.addEventListener('click', () => {
    window.location.href = './index.html';
  });

  // ===== Inicio =====
  cargarTurnoAbierto();
});
