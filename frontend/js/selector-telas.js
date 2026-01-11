// frontend/js/selector-telas.js
// Selector visual de telas (familias -> variantes -> metros -> agregar)
// NO usa DOMContentLoaded
// Requiere: window.agregarTelaAlPos({ nombre, ancho, precio, cantidad })
// Expone: window.initSelectorTelas()

(function () {
  // Si se carga doble, no pisar ni duplicar listeners
  if (typeof window.initSelectorTelas === 'function') return;

  let __inited = false;

  const $ = (id) => document.getElementById(id);

  // ===============================
  // DATA BASE (hardcodeada por ahora)
  // ===============================
  const TELAS = {
    Friselina: [
      { nombre: 'Friselina Fina', ancho: 1.5, precio: 500 },
      { nombre: 'Friselina Gruesa', ancho: 1.5, precio: 1000 },
      { nombre: 'Friselina Mega', ancho: 1.5, precio: 1300 }
    ],
    Tusor: [
      { nombre: 'Tusor Liso', ancho: 1.4, precio: 8800 },
      { nombre: 'Tusor Rayas', ancho: 1.5, precio: 10400 },
      { nombre: 'Tusor Gasa', ancho: 2.8, precio: 11400 }
    ],
    Cristal: [
      { nombre: 'Cristal Fino', ancho: 1.8, precio: 4400 },
      { nombre: 'Cristal Grueso', ancho: 1.8, precio: 6900 },
      { nombre: 'Cristal Estampado', ancho: 1.8, precio: 4400 }
    ],
    Polar: [
      { nombre: 'Polar Liso', ancho: 1.6, precio: 10700 },
      { nombre: 'Polar Estampado', ancho: 1.6, precio: 12200 },
      { nombre: 'Polar Pesado', ancho: 1.6, precio: 12500 }
    ],
    Gabardina: [
      { nombre: 'Gabardina Liviana', ancho: 1.5, precio: 15500 },
      { nombre: 'Gabardina Pesada', ancho: 1.5, precio: 18600 },
      { nombre: 'Gabardina Elastizada', ancho: 1.5, precio: 15500 }
    ],
    Tul: [
      { nombre: 'Tul Liso', ancho: 3.0, precio: 2000 },
      { nombre: 'Tul Bordado', ancho: 3.0, precio: 47500 },
      { nombre: 'Tul con Brillo', ancho: 3.0, precio: 4400 }
    ]
  };

  // ===============================
  // Estado del selector
  // ===============================
  const state = {
    familia: null,
    variante: null, // { nombre, ancho, precio }
    metros: 0.3
  };

  // ===============================
  // Utils
  // ===============================
  function moneyARS(n) {
    return Number(n || 0).toLocaleString('es-AR', { maximumFractionDigits: 0 });
  }

  // regla: mínimo 0.3m, step 0.1
  function clampMetros(raw) {
    let v = Number(raw);
    if (!Number.isFinite(v)) v = 0.3;

    v = Math.max(0.3, v);
    v = Math.round(v * 10) / 10; // 0.1
    return Number(v.toFixed(1));
  }

  function setMetros(next) {
    state.metros = clampMetros(next);
    const input = $('inputMetros');
    if (input) input.value = String(state.metros);
    syncPresetActive();
    renderPreview();
  }

  function safeOpenDialog(dlg) {
    try {
      if (dlg && typeof dlg.showModal === 'function') {
        dlg.showModal();
        return;
      }
      if (dlg) dlg.setAttribute('open', 'open');
    } catch (e) {
      console.error('[selector-telas] No pude abrir el dialog:', e);
    }
  }

  function safeCloseDialog(dlg) {
    try {
      if (dlg && typeof dlg.close === 'function') {
        dlg.close();
        return;
      }
      if (dlg) dlg.removeAttribute('open');
    } catch (e) {
      console.error('[selector-telas] No pude cerrar el dialog:', e);
    }
  }

  function setAddEnabled(enabled) {
    const btn = $('btnAgregarTela');
    if (!btn) return;
    btn.disabled = !enabled;
    btn.style.opacity = enabled ? '' : '0.6';
    btn.style.cursor = enabled ? '' : 'not-allowed';
  }

  function renderPreview() {
    const preview = $('previewTela');
    if (!preview) return;

    if (!state.variante) {
      preview.textContent = 'Seleccioná una variante.';
      setAddEnabled(false);
      return;
    }

    const total = Number(state.variante.precio) * Number(state.metros);
    preview.textContent =
      `${state.variante.nombre} · ${state.metros.toFixed(1)} m · $${moneyARS(total)}`;

    setAddEnabled(true);
  }

  function syncPresetActive() {
    const wrap = $('presetsMetros');
    if (!wrap) return;

    const m = Number(state.metros);
    wrap.querySelectorAll('[data-metros]').forEach(btn => {
      const val = Number(btn.getAttribute('data-metros'));
      const active = Math.abs(val - m) < 0.0001;
      btn.classList.toggle('is-active', active);
    });
  }

  function resetVarianteUI() {
    const lista = $('listaVariantes');
    if (!lista) return;
    lista.querySelectorAll('.varianteBtn.is-selected')
      .forEach(el => el.classList.remove('is-selected'));
  }

  // ===============================
  // Render variantes
  // ===============================
  function renderVariantes(familia) {
    const dlg = $('dlgTelaVariantes');
    const titulo = $('tituloTela');
    const subtitulo = $('subtituloTela');
    const hintVar = $('hintVariante');
    const lista = $('listaVariantes');

    if (!dlg || !titulo || !lista) {
      console.error('[selector-telas] Faltan elementos del modal. Revisá IDs:', {
        dlg: !!dlg,
        titulo: !!titulo,
        lista: !!lista
      });
      return;
    }

    state.familia = familia;
    state.variante = null;

    titulo.textContent = familia;
    if (subtitulo) subtitulo.textContent = 'Seleccioná la variante y los metros.';
    if (hintVar) hintVar.style.display = 'block';

    lista.innerHTML = '';

    const variantes = TELAS[familia] || [];

    if (variantes.length === 0) {
      lista.innerHTML = `<div class="emptybox">No hay variantes para ${familia}</div>`;
      setMetros(0.3);
      renderPreview();
      safeOpenDialog(dlg);
      return;
    }

    for (const v of variantes) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'varianteBtn';
      btn.dataset.nombre = v.nombre;
      btn.dataset.ancho = String(v.ancho);
      btn.dataset.precio = String(v.precio);

      btn.innerHTML = `
        <div class="varianteInfo">
          <strong>${v.nombre}</strong>
          <div class="small">
            Ancho ${v.ancho} m · $${moneyARS(v.precio)} / m
          </div>
        </div>
      `;

      lista.appendChild(btn);
    }

    // defaults al abrir
    setMetros(0.3);
    setAddEnabled(false);
    renderPreview();

    safeOpenDialog(dlg);

    // foco a metros para carga rápida (mobile/teclado)
    setTimeout(() => {
      const input = $('inputMetros');
      if (input) {
        try { input.focus(); input.select?.(); } catch {}
      }
    }, 50);
  }

  // ===============================
  // Bind (delegación) - una sola vez
  // ===============================
  function bindOnce() {
    // 1) Click en familias
    document.addEventListener('click', (e) => {
      const card = e.target && e.target.closest ? e.target.closest('.telaCard') : null;
      if (!card) return;

      const fam = card.dataset ? card.dataset.familia : null;
      if (!fam) return;

      renderVariantes(fam);
    });

    // 2) Click en variantes (delegado)
    document.addEventListener('click', (e) => {
      const btn = e.target && e.target.closest ? e.target.closest('.varianteBtn') : null;
      if (!btn) return;

      const nombre = btn.dataset.nombre;
      const ancho = Number(btn.dataset.ancho);
      const precio = Number(btn.dataset.precio);

      if (!nombre || !Number.isFinite(ancho) || !Number.isFinite(precio)) return;

      // marcar visualmente selección
      const lista = $('listaVariantes');
      if (lista) {
        lista.querySelectorAll('.varianteBtn.is-selected')
          .forEach(el => el.classList.remove('is-selected'));
      }
      btn.classList.add('is-selected');

      state.variante = { nombre, ancho, precio };

      // UX
      const hintVar = $('hintVariante');
      if (hintVar) hintVar.style.display = 'none';

      renderPreview();
    });

    // 3) Cerrar modal
    document.addEventListener('click', (e) => {
      const closeBtn = e.target && e.target.closest ? e.target.closest('#btnCerrarTela') : null;
      if (!closeBtn) return;

      const dlg = $('dlgTelaVariantes');
      safeCloseDialog(dlg);

      // reset liviano (no necesario, pero mantiene limpio)
      resetVarianteUI();
      state.variante = null;
      renderPreview();
    });

    // 4) Input metros (en vivo + clamp al blur)
    document.addEventListener('input', (e) => {
      const input = e.target;
      if (!(input instanceof HTMLInputElement)) return;
      if (input.id !== 'inputMetros') return;

      // mantenemos preview “en vivo” sin clamp agresivo
      const v = Number(input.value);
      if (Number.isFinite(v)) {
        state.metros = v;
        syncPresetActive();
        renderPreview();
      }
    });

    document.addEventListener('blur', (e) => {
      const input = e.target;
      if (!(input instanceof HTMLInputElement)) return;
      if (input.id !== 'inputMetros') return;

      setMetros(input.value);
    }, true);

    // 5) Menos / Más
    document.addEventListener('click', (e) => {
      const menos = e.target && e.target.closest ? e.target.closest('#btnMenos') : null;
      if (menos) {
        setMetros(state.metros - 0.1);
        return;
      }

      const mas = e.target && e.target.closest ? e.target.closest('#btnMas') : null;
      if (mas) {
        setMetros(state.metros + 0.1);
        return;
      }
    });

    // 6) Presets (data-metros) + estado activo
    document.addEventListener('click', (e) => {
      const btn = e.target && e.target.closest ? e.target.closest('#presetsMetros [data-metros]') : null;
      if (!btn) return;

      setMetros(btn.getAttribute('data-metros'));
    });

    // 7) Agregar al POS (CLAVE)
    document.addEventListener('click', (e) => {
      const addBtn = e.target && e.target.closest ? e.target.closest('#btnAgregarTela') : null;
      if (!addBtn) return;

      if (!state.variante) {
        alert('Seleccioná una variante.');
        return;
      }

      if (typeof window.agregarTelaAlPos !== 'function') {
        console.error('[selector-telas] agregarTelaAlPos no existe (pos.js no cargado o no expone la función).');
        alert('No se pudo agregar: falta POS.');
        return;
      }

      const metros = clampMetros(state.metros);

      window.agregarTelaAlPos({
        nombre: state.variante.nombre,
        ancho: state.variante.ancho,
        precio: state.variante.precio,
        cantidad: metros
      });

      const dlg = $('dlgTelaVariantes');
      safeCloseDialog(dlg);

      // preparación para próxima carga rápida
      state.variante = null;
      setMetros(0.3);
      renderPreview();
      resetVarianteUI();
    });

    // 8) Teclas rápidas dentro del dialog (Enter para agregar)
    document.addEventListener('keydown', (e) => {
      const dlg = $('dlgTelaVariantes');
      const isOpen = dlg && (dlg.open === true || dlg.hasAttribute('open'));
      if (!isOpen) return;

      if (e.key === 'Enter') {
        // evitar submit raro
        e.preventDefault?.();
        const btn = $('btnAgregarTela');
        if (btn && !btn.disabled) btn.click();
      }

      if (e.key === 'Escape') {
        e.preventDefault?.();
        safeCloseDialog(dlg);
      }
    });
  }

  // ===============================
  // Init público
  // ===============================
  window.initSelectorTelas = function initSelectorTelas() {
    if (__inited) return;
    __inited = true;

    // Delegación: queda listo aunque el HTML sea inyectado
    bindOnce();

    // Default metros si existe
    setMetros(0.3);
    renderPreview();
    setAddEnabled(false);
  };
})();
