// backend/controllers/productos.controller.js
const db = require('../database');
const {
  parseIdParam,
  requireNonEmptyString,
  optionalNumber
} = require('../utils/validators');

const DEFAULT_CATEGORIA = null;

// ===============================
// GET /api/productos
// ===============================
function listProductos(req, res) {
  db.all(
    `SELECT id, nombre, precio, stock, created_at, updated_at FROM productos ORDER BY id DESC`,
    [],
    (err, rows) => {
      if (err) return res.status(500).json({ error: 'Error al listar productos', detail: err.message });

      // mantenemos contrato: agregar categoria
      const out = (rows || []).map(r => ({
        ...r,
        categoria: DEFAULT_CATEGORIA
      }));

      res.json(out);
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
    `SELECT id, nombre, precio, stock, created_at, updated_at FROM productos WHERE id = ?`,
    [idRes.value],
    (err, row) => {
      if (err) return res.status(500).json({ error: 'Error al obtener producto', detail: err.message });
      if (!row) return res.status(404).json({ error: 'Producto no encontrado' });

      res.json({
        ...row,
        categoria: DEFAULT_CATEGORIA
      });
    }
  );
}

// ===============================
// POST /api/productos
// body: { nombre, precio, stock, categoria? }
// Nota: schema real NO tiene categoria
// ===============================
function createProducto(req, res) {
  const nombreRes = requireNonEmptyString(req.body?.nombre, 'nombre');
  if (!nombreRes.ok) return res.status(400).json({ error: nombreRes.error });

  const precioNum = optionalNumber(req.body?.precio, 0);
  const stockNum = optionalNumber(req.body?.stock, 0);

  db.run(
    `INSERT INTO productos (nombre, precio, stock)
     VALUES (?, ?, ?)`,
    [nombreRes.value, precioNum, stockNum],
    function (err) {
      if (err) return res.status(500).json({ error: 'Error al crear producto', detail: err.message });
      res.status(201).json({ id: this.lastID, categoria: DEFAULT_CATEGORIA });
    }
  );
}

// ===============================
// PUT /api/productos/:id
// body: { nombre, precio, stock, categoria? }
// Nota: schema real NO tiene categoria
// ===============================
function updateProducto(req, res) {
  const idRes = parseIdParam(req, 'id');
  if (!idRes.ok) return res.status(400).json({ error: idRes.error });

  const nombreRes = requireNonEmptyString(req.body?.nombre, 'nombre');
  if (!nombreRes.ok) return res.status(400).json({ error: nombreRes.error });

  const precioNum = optionalNumber(req.body?.precio, 0);
  const stockNum = optionalNumber(req.body?.stock, 0);

  db.run(
    `UPDATE productos
     SET nombre = ?,
         precio = ?,
         stock = ?,
         updated_at = CURRENT_TIMESTAMP
     WHERE id = ?`,
    [nombreRes.value, precioNum, stockNum, idRes.value],
    function (err) {
      if (err) return res.status(500).json({ error: 'Error al actualizar producto', detail: err.message });
      if (this.changes === 0) return res.status(404).json({ error: 'Producto no encontrado' });
      res.json({ ok: true, categoria: DEFAULT_CATEGORIA });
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