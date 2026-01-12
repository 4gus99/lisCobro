// backend/utils/clientes.utils.js

function normalizeTipo(tipo) {
  const t = String(tipo || '').trim();
  return t ? t : 'CONSUMIDOR_FINAL';
}

function validateIdParam(req, res) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'ID inválido' });
    return null;
  }
  return id;
}

function validateNombre(nombre, res) {
  if (!nombre || String(nombre).trim() === '') {
    res.status(400).json({ error: 'El nombre es obligatorio' });
    return null;
  }
  return String(nombre).trim();
}

module.exports = {
  normalizeTipo,
  validateIdParam,
  validateNombre
};
