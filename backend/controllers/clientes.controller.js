// backend/controllers/clientes.controller.js
const db = require('../database');

// ===============================
// GET /api/clientes
// ===============================
function listClientes(req, res) {
  db.all(
    `SELECT 
       id, nombre, telefono, dni, email, notas,
       COALESCE(tipo,'CONSUMIDOR_FINAL') AS tipo,
       created_at, updated_at
     FROM clientes
     ORDER BY nombre COLLATE NOCASE`,
    [],
    (err, rows) => {
      if (err) {
        return res.status(500).json({ error: 'Error al listar clientes', detail: err.message });
      }
      res.json(rows);
    }
  );
}

// ===============================
// GET /api/clientes/:id
// ===============================
function getClienteById(req, res) {
  const id = Number(req.params.id);

  if (!Number.isInteger(id)) {
    return res.status(400).json({ error: 'ID inválido' });
  }

  db.get(
    `SELECT 
       id, nombre, telefono, dni, email, notas,
       COALESCE(tipo,'CONSUMIDOR_FINAL') AS tipo,
       created_at, updated_at
     FROM clientes
     WHERE id = ?`,
    [id],
    (err, row) => {
      if (err) {
        return res.status(500).json({ error: 'Error al obtener cliente', detail: err.message });
      }
      if (!row) {
        return res.status(404).json({ error: 'Cliente no encontrado' });
      }
      res.json(row);
    }
  );
}

// ===============================
// POST /api/clientes
// ===============================
function createCliente(req, res) {
  const { nombre, telefono, dni, email, notas, tipo } = req.body;

  if (!nombre || String(nombre).trim() === '') {
    return res.status(400).json({ error: 'El nombre es obligatorio' });
  }

  const tipoFinal = tipo?.trim() || 'CONSUMIDOR_FINAL';

  db.run(
    `INSERT INTO clientes (nombre, telefono, dni, email, notas, tipo)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      nombre.trim(),
      telefono ?? null,
      dni ?? null,
      email ?? null,
      notas ?? null,
      tipoFinal
    ],
    function (err) {
      if (err) {
        return res.status(500).json({ error: 'Error al crear cliente', detail: err.message });
      }
      res.status(201).json({ id: this.lastID });
    }
  );
}

// ===============================
// PUT /api/clientes/:id
// ===============================
function updateCliente(req, res) {
  const id = Number(req.params.id);
  const { nombre, telefono, dni, email, notas, tipo } = req.body;

  if (!Number.isInteger(id)) {
    return res.status(400).json({ error: 'ID inválido' });
  }

  if (!nombre || nombre.trim() === '') {
    return res.status(400).json({ error: 'El nombre es obligatorio' });
  }

  const tipoFinal = tipo?.trim() || 'CONSUMIDOR_FINAL';

  db.run(
    `UPDATE clientes
     SET nombre = ?, telefono = ?, dni = ?, email = ?, notas = ?, tipo = ?, updated_at = CURRENT_TIMESTAMP
     WHERE id = ?`,
    [
      nombre.trim(),
      telefono ?? null,
      dni ?? null,
      email ?? null,
      notas ?? null,
      tipoFinal,
      id
    ],
    function (err) {
      if (err) {
        return res.status(500).json({ error: 'Error al actualizar cliente', detail: err.message });
      }
      if (this.changes === 0) {
        return res.status(404).json({ error: 'Cliente no encontrado' });
      }
      res.json({ ok: true });
    }
  );
}

// ===============================
// DELETE /api/clientes/:id
// ===============================
function deleteCliente(req, res) {
  const id = Number(req.params.id);

  if (!Number.isInteger(id)) {
    return res.status(400).json({ error: 'ID inválido' });
  }

  db.run(`DELETE FROM clientes WHERE id = ?`, [id], function (err) {
    if (err) {
      return res.status(500).json({ error: 'Error al borrar cliente', detail: err.message });
    }
    if (this.changes === 0) {
      return res.status(404).json({ error: 'Cliente no encontrado' });
    }
    res.json({ ok: true });
  });
}

module.exports = {
  listClientes,
  getClienteById,
  createCliente,
  updateCliente,
  deleteCliente
};

