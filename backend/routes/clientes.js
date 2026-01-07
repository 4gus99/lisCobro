const express = require('express');
const router = express.Router();
const db = require('../database');

// GET /api/clientes -> lista de clientes
router.get('/', (req, res) => {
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
});

// POST /api/clientes -> crear cliente
router.post('/', (req, res) => {
  const { nombre, telefono, dni, email, notas, tipo } = req.body;

  if (!nombre || String(nombre).trim() === '') {
    return res.status(400).json({ error: 'El nombre es obligatorio' });
  }

  const tipoFinal = (tipo && String(tipo).trim()) ? String(tipo).trim() : 'CONSUMIDOR_FINAL';

  db.run(
    `INSERT INTO clientes (nombre, telefono, dni, email, notas, tipo)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      String(nombre).trim(),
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
});


// PUT /api/clientes/:id -> actualizar cliente
router.put('/:id', (req, res) => {
  const id = Number(req.params.id);
  const { nombre, telefono, dni, email, notas, tipo } = req.body;

  if (!Number.isInteger(id)) {
    return res.status(400).json({ error: 'ID inválido' });
  }

  if (!nombre || String(nombre).trim() === '') {
    return res.status(400).json({ error: 'El nombre es obligatorio' });
  }

  const tipoFinal = (tipo && String(tipo).trim()) ? String(tipo).trim() : 'CONSUMIDOR_FINAL';

  db.run(
    `UPDATE clientes
     SET nombre = ?,
         telefono = ?,
         dni = ?,
         email = ?,
         notas = ?,
         tipo = ?,
         updated_at = CURRENT_TIMESTAMP
     WHERE id = ?`,
    [
      String(nombre).trim(),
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
});


// DELETE /api/clientes/:id -> borrar cliente
router.delete('/:id', (req, res) => {
  const id = Number(req.params.id);

  if (!Number.isInteger(id)) {
    return res.status(400).json({ error: 'ID inválido' });
  }

  db.run('DELETE FROM clientes WHERE id = ?', [id], function (err) {
    if (err) {
      return res.status(500).json({ error: 'Error al borrar cliente', detail: err.message });
    }
    if (this.changes === 0) {
      return res.status(404).json({ error: 'Cliente no encontrado' });
    }
    res.json({ ok: true });
  });
});

module.exports = router;
