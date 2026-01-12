// backend/utils/caja.utils.js

function toNumber(n, def = 0) {
  const x = Number(n);
  return Number.isFinite(x) ? x : def;
}

function isNonEmptyString(s) {
  return typeof s === 'string' && s.trim().length > 0;
}

function validateTipoTurno(tipo_turno) {
  const t = String(tipo_turno || '').trim().toUpperCase();
  if (!t || !['TARDE', 'NOCHE'].includes(t)) {
    return { ok: false, error: 'tipo_turno debe ser TARDE o NOCHE' };
  }
  return { ok: true, value: t };
}

function validateEgresoBody({ monto, motivo }) {
  const montoNum = toNumber(monto, NaN);
  if (!Number.isFinite(montoNum) || montoNum <= 0) {
    return { ok: false, error: 'El monto debe ser mayor a 0' };
  }
  if (!isNonEmptyString(motivo)) {
    return { ok: false, error: 'El motivo es obligatorio' };
  }
  return { ok: true, value: { monto: montoNum, motivo: motivo.trim() } };
}

module.exports = {
  toNumber,
  validateTipoTurno,
  validateEgresoBody,
};
