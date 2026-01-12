// backend/controllers/productos.controller.js
const db = require('../database');
const {
  parseIdParam,
  requireNonEmptyString,
  optionalNumber
} = require('../utils/validators');

// ===============================
// GET /api/productos
// ===============================
function listProductos(req, res) {
  db.all(
    `SELECT * FROM productos ORDER BY id DESC`,
    [],
    (err, rows) => {
      if (err) return res.status(500).json({ error: 'Error al listar productos', detail: err.message });
      res.json(rows || []);
    }
  );
}

// ===============================
// GET /api/productos/:id
// ===============================
function getProductoById(req, res) {
  const idRes = parseIdParam(req, 'id');
  if (!idRes.ok) return res.status(400).json({ error: idRes.error });

  db.get(
    `SELECT * FROM productos WHERE id = ?`,
    [idRes.value],
    (err, row) => {
      if (err) return res.status(500).json({ error: 'Error al obtener producto', detail: err.message });
      if (!row) return res.status(404).json({ error: 'Producto no encontrado' });
      res.json(row);
    }
  );
}

// ===============================
// POST /api/productos
// body: { nombre, categoria, precio, stock }
// ===============================
function createProducto(req, res) {
  const nombreRes = requireNonEmptyString(req.body?.nombre, 'nombre');
  if (!nombreRes.ok) return res.status(400).json({ error: nombreRes.error });

  const categoria = (req.body?.categoria ?? null);
  const precioNum = optionalNumber(req.body?.precio, 0);
  const stockNum = optionalNumber(req.body?.stock, 0);

  db.run(
    `INSERT INTO productos (nombre, categoria, precio, stock)
     VALUES (?, ?, ?, ?)`,
    [nombreRes.value, categoria, precioNum, stockNum],
    function (err) {
      if (err) return res.status(500).json({ error: 'Error al crear producto', detail: err.message });
      res.status(201).json({ id: this.lastID });
    }
  );
}

// ===============================
// PUT /api/productos/:id
// body: { nombre, categoria, precio, stock }
// ===============================
function updateProducto(req, res) {
  const idRes = parseIdParam(req, 'id');
  if (!idRes.ok) return res.status(400).json({ error: idRes.error });

  const nombreRes = requireNonEmptyString(req.body?.nombre, 'nombre');
  if (!nombreRes.ok) return res.status(400).json({ error: nombreRes.error });

  const categoria = (req.body?.categoria ?? null);
  const precioNum = optionalNumber(req.body?.precio, 0);
  const stockNum = optionalNumber(req.body?.stock, 0);

  db.run(
    `UPDATE productos
     SET nombre = ?,
         categoria = ?,
         precio = ?,
         stock = ?,
         updated_at = CURRENT_TIMESTAMP
     WHERE id = ?`,
    [nombreRes.value, categoria, precioNum, stockNum, idRes.value],
    function (err) {
      if (err) return res.status(500).json({ error: 'Error al actualizar producto', detail: err.message });
      if (this.changes === 0) return res.status(404).json({ error: 'Producto no encontrado' });
      res.json({ ok: true });
    }
  );
}

// ===============================
// DELETE /api/productos/:id
// ===============================
function deleteProducto(req, res) {
  const idRes = parseIdParam(req, 'id');
  if (!idRes.ok) return res.status(400).json({ error: idRes.error });

  db.run(
    `DELETE FROM productos WHERE id = ?`,
    [idRes.value],
    function (err) {
      if (err) return res.status(500).json({ error: 'Error al borrar producto', detail: err.message });
      if (this.changes === 0) return res.status(404).json({ error: 'Producto no encontrado' });
      res.json({ ok: true });
    }
  );
}

module.exports = {
  listProductos,
  getProductoById,
  createProducto,
  updateProducto,
  deleteProducto
};
