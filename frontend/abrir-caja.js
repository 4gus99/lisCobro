// frontend/abrir-caja.js

window.initAbrirCaja = function initAbrirCaja() {
  // Endpoints (recomendado: relativos, como el resto de tu app)
  const API_TURNO_ABIERTO = '/api/caja/turno-abierto';
  const API_ABRIR_CAJA = '/api/caja/abrir';

  const $ = (id) => document.getElementById(id);

  const estadoTurno = $('estadoTurno');
  const turnoPills = $('turnoPills');
  const montoInicial = $('montoInicial');
  const btnAbrirCaja = $('btnAbrirCaja');
  const msg = $('msg');

  const turnoActualBox = $('turnoActualBox');
  const btnIrResumen = $('btnIrResumen');

  const btnVolver = $('btnVolver');

  let tipoTurno = 'TARDE';

  function setMsg(t = '', type = '') {
    if (!msg) return;
    msg.className = `notice ${type}`.trim();
    msg.textContent = t;
  }

  async function cargarTurnoAbierto() {
    if (estadoTurno) estadoTurno.textContent = 'Cargando...';
    if (btnIrResumen) btnIrResumen.style.display = 'none';

    const r = await fetch(API_TURNO_ABIERTO);
    const data = await r.json().catch(() => null);

    if (!data) {
      if (estadoTurno) estadoTurno.textContent = 'No hay turno abierto.';
      if (turnoActualBox) turnoActualBox.textContent = 'Podés abrir un turno nuevo.';
      return;
    }

    if (estadoTurno) estadoTurno.textContent = `Turno ${data.tipo_turno} ABIERTO`;

    if (turnoActualBox) {
      turnoActualBox.innerHTML = `
        <div class="line"><span>ID</span><span>${data.id}</span></div>
        <div class="line"><span>Turno</span><span>${data.tipo_turno}</span></div>
        <div class="line"><span>Apertura</span><span>${data.fecha_apertura}</span></div>
        <div class="line"><span>Inicial</span><span>${Number(data.monto_inicial || 0).toLocaleString('es-AR')}</span></div>
      `;
    }

    if (btnIrResumen) btnIrResumen.style.display = 'inline-block';
  }

  // --- Binds
  if (turnoPills) {
    turnoPills.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-tipo]');
      if (!b) return;

      [...turnoPills.querySelectorAll('button')].forEach(x => x.classList.remove('active'));
      b.classList.add('active');
      tipoTurno = b.dataset.tipo;
    });
  }

  if (btnAbrirCaja) {
    btnAbrirCaja.addEventListener('click', async () => {
      setMsg('', '');

      const monto = Number(montoInicial?.value || 0);
      if (monto < 0) {
        setMsg('El monto inicial no puede ser negativo.', 'error');
        return;
      }

      btnAbrirCaja.disabled = true;

      try {
        const r = await fetch(API_ABRIR_CAJA, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ tipo_turno: tipoTurno, monto_inicial: monto })
        });

        const data = await r.json().catch(() => ({}));

        if (!r.ok) {
          setMsg(data.error || 'No se pudo abrir la caja.', 'error');
          return;
        }

        setMsg('Caja abierta correctamente.', 'ok');
        if (montoInicial) montoInicial.value = '';
        await cargarTurnoAbierto();

      } catch (e) {
        setMsg('Error de conexión con el backend.', 'error');
      } finally {
        btnAbrirCaja.disabled = false;
      }
    });
  }

  if (btnIrResumen) {
    btnIrResumen.addEventListener('click', () => {
      window.location.href = './caja.html';
    });
  }

  if (btnVolver) {
    btnVolver.addEventListener('click', () => {
      window.location.href = './dashboard.html'; // tu nuevo inicio
    });
  }

  // Arranque
  cargarTurnoAbierto().catch(() => {
    if (estadoTurno) estadoTurno.textContent = 'Error cargando estado.';
  });
};

