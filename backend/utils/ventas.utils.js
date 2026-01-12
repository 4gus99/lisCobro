// backend/utils/ventas.utils.js

// ===============================
// Helpers comunes para Ventas
// ===============================
function red(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

function normalizeMedio(m) {
  return String(m || '').trim().toUpperCase();
}

// SOLO QR (no Mercado Pago)
const MEDIOS_ALLOWED = new Set(['EFECTIVO', 'DEBITO', 'CREDITO', 'TRANSFERENCIA', 'QR']);

function validatePagosArray(pagos) {
  if (!Array.isArray(pagos) || pagos.length === 0) {
    return { ok: false, error: 'Debe indicar al menos un pago' };
  }

  const clean = [];
  for (const p of pagos) {
    const medio_pago = normalizeMedio(p?.medio_pago);
    const monto = Number(p?.monto ?? 0);

    if (!medio_pago || !MEDIOS_ALLOWED.has(medio_pago)) {
      return {
        ok: false,
        error: 'Pago inválido',
        detail: { medio_pago, allowed: Array.from(MEDIOS_ALLOWED) }
      };
    }
    if (!Number.isFinite(monto) || monto <= 0) {
      return { ok: false, error: 'Pago inválido', detail: { medio_pago, monto } };
    }

    clean.push({ medio_pago, monto: red(monto) });
  }

  // Consolidar por medio (si llegan repetidos)
  const map = new Map();
  for (const p of clean) {
    map.set(p.medio_pago, red((map.get(p.medio_pago) || 0) + p.monto));
  }

  const consolidated = Array.from(map.entries())
    .map(([medio_pago, monto]) => ({ medio_pago, monto }))
    .filter(x => x.monto > 0);

  return { ok: true, pagos: consolidated };
}

function metodoFromPagos(pagos) {
  if (!Array.isArray(pagos) || pagos.length === 0) return 'EFECTIVO';
  return pagos.length > 1 ? 'MIXTO' : normalizeMedio(pagos[0].medio_pago);
}

module.exports = {
  red,
  normalizeMedio,
  MEDIOS_ALLOWED,
  validatePagosArray,
  metodoFromPagos
};
