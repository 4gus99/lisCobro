// frontend/abrir-caja.js
// Regla CLAVE: este archivo NO usa DOMContentLoaded.
// Se inicializa llamando window.initAbrirCaja() DESPUÉS de inyectar el HTML.

(function () {
  let __initedAbrirCaja = false;

  window.initAbrirCaja = function initAbrirCaja() {
    if (__initedAbrirCaja) return;
    __initedAbrirCaja = true;

    // Endpoints (relativos)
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
      msg.textContent = t || '';
      msg.style.display = t ? 'block' : 'none';
    }

    function fmtMoney(n) {
      return Number(n || 0).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    function fmtFecha(s) {
      if (!s) return '-';
      const d = new Date(s);
      return isNaN(d.getTime()) ? String(s) : d.toLocaleString('es-AR');
    }

    /**
     * Normaliza respuesta del backend.
     * Soporta:
     *  - objeto turno: {id, tipo_turno, fecha_apertura, monto_inicial, ...}
     *  - wrapper: {abierto: true/false, turno: {...}}
     *  - boolean: true/false
     */
    function normalizeTurno(data) {
      if (!data) return null;

      // boolean
      if (typeof data === 'boolean') return data ? { tipo_turno: '(activo)' } : null;

      // wrapper {abierto, turno}
      if (typeof data === 'object' && 'abierto' in data) {
        if (data.abierto === true) {
          if (data.turno && typeof data.turno === 'object') return data.turno;
          // si no vino turno, devolvemos algo mínimo
          return { tipo_turno: '(activo)' };
        }
        return null;
      }

      // objeto turno “directo”
      if (typeof data === 'object' && (data.id || data.tipo_turno || data.fecha_apertura)) {
        return data;
      }

      return null;
    }

    async function cargarTurnoAbierto() {
      if (estadoTurno) estadoTurno.textContent = 'Cargando...';
      if (btnIrResumen) btnIrResumen.style.display = 'none';
      if (turnoActualBox) turnoActualBox.textContent = 'Cargando...';

      try {
        const r = await fetch(API_TURNO_ABIERTO, { method: 'GET' });
        const data = await r.json().catch(() => null);

        const turno = normalizeTurno(data);

        if (!turno) {
          if (estadoTurno) estadoTurno.textContent = 'No hay turno abierto.';
          if (turnoActualBox) turnoActualBox.textContent = 'Podés abrir un turno nuevo.';
          return;
        }

        const tipo = turno.tipo_turno || '(turno)';
        if (estadoTurno) estadoTurno.textContent = `Turno ${tipo} ABIERTO`;

        if (turnoActualBox) {
          turnoActualBox.innerHTML = `
            <div class="line"><span>ID</span><span>${turno.id ?? '-'}</span></div>
            <div class="line"><span>Turno</span><span>${tipo}</span></div>
            <div class="line"><span>Apertura</span><span>${fmtFecha(turno.fecha_apertura)}</span></div>
            <div class="line"><span>Inicial</span><span>$${fmtMoney(turno.monto_inicial)}</span></div>
          `;
        }

        if (btnIrResumen) btnIrResumen.style.display = 'inline-block';
      } catch (e) {
        if (estadoTurno) estadoTurno.textContent = 'Error cargando estado.';
        if (turnoActualBox) turnoActualBox.textContent = 'Error de conexión.';
      }
    }

    // --- Binds
    if (turnoPills) {
      turnoPills.addEventListener('click', (e) => {
        const b = e.target?.closest?.('button[data-tipo]');
        if (!b) return;

        [...turnoPills.querySelectorAll('button')].forEach(x => x.classList.remove('active'));
        b.classList.add('active');
        tipoTurno = b.dataset.tipo || 'TARDE';
      });
    }

    if (btnAbrirCaja) {
      btnAbrirCaja.addEventListener('click', async () => {
        setMsg('', '');

        const monto = Number(montoInicial?.value || 0);
        if (!isFinite(monto)) {
          setMsg('El monto inicial es inválido.', 'error');
          return;
        }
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
        window.location.href = './dashboard.html';
      });
    }

    // Arranque
    cargarTurnoAbierto();
  };
})();
