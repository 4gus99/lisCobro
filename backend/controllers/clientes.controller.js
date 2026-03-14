// backend/controllers/clientes.controller.js
const db = require('../database');

// Contrato actual: si DB no tiene "tipo", devolvemos default fijo
const DEFAULT_TIPO = 'CONSUMIDOR_FINAL';

// ===============================
// GET /api/clientes
// ===============================
function listClientes(req, res) {
  db.all(
    `SELECT 
       id, nombre, telefono, dni, email, notas,
       created_at, updated_at
     FROM clientes
     ORDER BY nombre COLLATE NOCASE`,
    [],
    (err, rows) => {
      if (err) {
        return res.status(500).json({ error: 'Error al listar clientes', detail: err.message });
      }

      // Mantenemos contrato: incluir "tipo"
      const out = (rows || []).map(r => ({
        ...r,
        tipo: DEFAULT_TIPO
      }));

      res.json(out);
    }
  );
}

// ===============================
// GET /api/clientes/:id
// ===============================
function getClienteById(req, res) {
  const id = Number(req.params.id);

  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'ID inválido' });
  }

  db.get(
    `SELECT 
       id, nombre, telefono, dni, email, notas,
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

      res.json({
        ...row,
        tipo: DEFAULT_TIPO
      });
    }
  );
}

// ===============================
// POST /api/clientes
// ===============================
function createCliente(req, res) {
  const { nombre, telefono, dni, email, notas } = req.body;

  if (!nombre || String(nombre).trim() === '') {
    return res.status(400).json({ error: 'El nombre es obligatorio' });
  }

  db.run(
    `INSERT INTO clientes (nombre, telefono, dni, email, notas)
     VALUES (?, ?, ?, ?, ?)`,
    [
      String(nombre).trim(),
      telefono ?? null,
      dni ?? null,
      email ?? null,
      notas ?? null
    ],
    function (err) {
      if (err) {
        return res.status(500).json({ error: 'Error al crear cliente', detail: err.message });
      }
      res.status(201).json({ id: this.lastID, tipo: DEFAULT_TIPO });
    }
  );
}

// ===============================
// PUT /api/clientes/:id
// ===============================
function updateCliente(req, res) {
  const id = Number(req.params.id);
  const { nombre, telefono, dni, email, notas } = req.body;

  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'ID inválido' });
  }

  if (!nombre || String(nombre).trim() === '') {
    return res.status(400).json({ error: 'El nombre es obligatorio' });
  }

  db.run(
    `UPDATE clientes
     SET nombre = ?, telefono = ?, dni = ?, email = ?, notas = ?, updated_at = CURRENT_TIMESTAMP
     WHERE id = ?`,
    [
      String(nombre).trim(),
      telefono ?? null,
      dni ?? null,
      email ?? null,
      notas ?? null,
      id
    ],
    function (err) {
      if (err) {
        return res.status(500).json({ error: 'Error al actualizar cliente', detail: err.message });
      }
      if (this.changes === 0) {
        return res.status(404).json({ error: 'Cliente no encontrado' });
      }
      res.json({ ok: true, tipo: DEFAULT_TIPO });
    }
  );
}

// ===============================
// DELETE /api/clientes/:id
// ===============================
function deleteCliente(req, res) {
  const id = Number(req.params.id);

  if (!Number.isInteger(id) || id <= 0) {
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