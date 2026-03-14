// frontend/js/app.js
// Helpers globales (SIN lógica de páginas, SIN tocar DOM específico)

(function () {
  if (window.App && window.App.__ready) return;

  const App = {};

  // =========================
  // Config
  // =========================
  // Base para API:
  // - En local: /api (recomendado) si frontend y backend van en mismo host/puerto
  // - Si alguna vez usás distinto host, podés setear window.API_BASE antes
  App.API_BASE = window.API_BASE || '/api';

  // Timeout por defecto de requests
  App.DEFAULT_TIMEOUT_MS = 8000;

  // =========================
  // DOM helpers (genéricos)
  // =========================
  App.qs = (sel, root = document) => root.querySelector(sel);
  App.qsa = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  App.escapeHtml = function escapeHtml(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  };

  // =========================
  // Formato de dinero (AR)
  // =========================
  App.red = function red(n) {
    return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
  };

  // Convierte inputs tipo "63.000,50" o "$ 63.000" a número
  App.parseMoney = function parseMoney(v) {
    if (v === null || v === undefined) return 0;
    const raw = String(v).trim();
    if (!raw) return 0;

    // quitar moneda y espacios
    let s = raw.replace(/\$/g, '').replace(/\s/g, '');

    // si tiene coma, asumir decimal con coma y miles con punto
    // ej: 63.000,50 -> 63000.50
    if (s.includes(',')) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else {
      // si no tiene coma, permitir 63.000 -> 63000
      s = s.replace(/\./g, '');
    }

    const n = Number(s);
    return Number.isFinite(n) ? n : 0;
  };

  App.formatMoney = function formatMoney(n) {
    const x = Number(n);
    const v = Number.isFinite(x) ? x : 0;
    // Formato simple AR: separador miles "." sin símbolo
    // (si querés símbolo $ lo agregás en UI)
    return v.toLocaleString('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  };

  // =========================
  // Fechas (AR)
  // =========================
  App.formatFechaHoraAR = function formatFechaHoraAR(value) {
    if (!value) return '—';
    // soporta "YYYY-MM-DD HH:mm:ss" -> Date
    const d = new Date(String(value).replace(' ', 'T'));
    if (isNaN(d.getTime())) return String(value);

    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    const hh = String(d.getHours()).padStart(2, '0');
    const min = String(d.getMinutes()).padStart(2, '0');
    return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
  };

  // =========================
  // HTTP helpers (fetch)
  // =========================
  App.fetchJSON = async function fetchJSON(path, options = {}) {
    const url = path.startsWith('http')
      ? path
      : (path.startsWith('/api') ? path : `${App.API_BASE}${path.startsWith('/') ? '' : '/'}${path}`);

    const timeoutMs = Number.isFinite(Number(options.timeoutMs))
      ? Number(options.timeoutMs)
      : App.DEFAULT_TIMEOUT_MS;

    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), timeoutMs);

    let res;
    try {
      res = await fetch(url, {
        ...options,
        headers: {
          'Content-Type': 'application/json',
          ...(options.headers || {})
        },
        signal: controller.signal
      });
    } catch (e) {
      clearTimeout(t);
      const msg = String(e?.message || e);
      const isTimeout = msg.toLowerCase().includes('aborted');
      throw new Error(isTimeout ? `Timeout (${timeoutMs}ms)` : msg);
    } finally {
      clearTimeout(t);
    }

    const contentType = (res.headers.get('content-type') || '').toLowerCase();

    // Intentar parsear json si corresponde
    let body;
    if (contentType.includes('application/json')) {
      try {
        body = await res.json();
      } catch {
        body = null;
      }
    } else {
      // fallback texto (útil para errores HTML)
      try {
        body = await res.text();
      } catch {
        body = null;
      }
    }

    if (!res.ok) {
      // Normalizar error
      const detail =
        (body && typeof body === 'object' && (body.detail || body.error)) ? (body.detail || body.error)
        : (typeof body === 'string' ? body.slice(0, 300) : null);

      const err = new Error(`HTTP ${res.status} ${res.statusText}`);
      err.status = res.status;
      err.body = body;
      err.detail = detail;
      throw err;
    }

    return body;
  };

  // =========================
  // UI helpers mínimos
  // =========================
  // Toast simple no invasivo (si lo querés usar)
  App.toast = function toast(msg, type = 'info') {
    // no dependemos de CSS; si querés lo estilizás en pos.css luego
    console[type === 'error' ? 'error' : type === 'ok' ? 'log' : 'log']('[toast]', msg);

    // Si existe un contenedor global opcional:
    const el = document.getElementById('globalToast');
    if (!el) return;

    el.textContent = String(msg ?? '');
    el.dataset.type = type;
    el.style.display = 'block';

    clearTimeout(App.__toastTimer);
    App.__toastTimer = setTimeout(() => {
      el.style.display = 'none';
      el.textContent = '';
    }, 2500);
  };

  App.__ready = true;
  window.App = App;
})();
