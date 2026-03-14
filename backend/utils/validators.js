// backend/utils/validators.js

function parseIdParam(req, paramName) {
  const raw = req.params?.[paramName];
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) {
    return { ok: false, error: `${paramName} inválido` };
  }
  return { ok: true, value: n };
}

function requireTipoTurno(value) {
  const v = String(value || '').trim().toUpperCase();

  if (!v) {
    return { ok: false, error: 'El tipo de turno es obligatorio' };
  }

  if (!['MAÑANA', 'TARDE'].includes(v)) {
    return { ok: false, error: 'El tipo de turno debe ser MAÑANA o TARDE' };
  }

  return { ok: true, value: v };
}

function requirePositiveNumber(value, fieldName = 'valor') {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) {
    return { ok: false, error: `${fieldName} debe ser mayor a 0` };
  }
  return { ok: true, value: n };
}

function optionalNumber(value, defaultValue = 0) {
  const n = Number(value);
  if (!Number.isFinite(n)) return defaultValue;
  return n;
}

function requireNonEmptyString(value, fieldName = 'valor') {
  const s = String(value ?? '').trim();
  if (!s) {
    return { ok: false, error: `${fieldName} es obligatorio` };
  }
  return { ok: true, value: s };
}

module.exports = {
  parseIdParam,
  requireTipoTurno,
  requirePositiveNumber,
  optionalNumber,
  requireNonEmptyString
};
