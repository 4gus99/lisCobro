const express = require('express');
const router = express.Router();
const db = require('../database');

// GET /api/productos -> listar
router.get('/', (req, res) => {
  db.all('SELECT * FROM productos ORDER BY id DESC', [], (err, rows) => {
    if (err) return res.status(500).json({ error: 'Error al listar productos', detail: err.message });
    res.json(rows);
  });
});

// POST /api/productos -> crear
router.post('/', (req, res) => {
  const { nombre, categoria, precio, stock } = req.body;

  if (!nombre || String(nombre).trim() === '') {
    return res.status(400).json({ error: 'El nombre es obligatorio' });
  }

  const precioNum = Number(precio ?? 0);
  const stockNum = Number(stock ?? 0);

  db.run(
    'INSERT INTO productos (nombre, categoria, precio, stock) VALUES (?, ?, ?, ?)',
    [String(nombre).trim(), categoria ?? null, precioNum, stockNum],
    function (err) {
      if (err) return res.status(500).json({ error: 'Error al crear producto', detail: err.message });
      res.status(201).json({ id: this.lastID });
    }
  );
});

module.exports = router;
