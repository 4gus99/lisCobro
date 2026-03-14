// backend/controllers/devoluciones.controller.js
const db = require('../database');

function parseId(value) {
  const id = Number(value);
  return Number.isFinite(id) && id > 0 ? id : null;
}

function normalizeText(value, fallback = '') {
  return String(value ?? fallback).trim();
}

function normalizeNumber(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function listDevoluciones(req, res) {
  db.all(
    `
    SELECT
      d.id,
      d.venta_id,
      d.cliente_id,
      d.cliente_nombre,
      d.motivo,
      d.tipo_devolucion,
      d.notas,
      d.monto_total,
      d.estado,
      d.created_at,
      d.updated_at
    FROM devoluciones d
    ORDER BY d.id DESC
    `,
    [],
    (err, rows) => {
      if (err) {
        return res.status(500).json({
          error: 'Error al listar devoluciones',
          detail: err.message
        });
      }

      const devoluciones = (rows || []).map((row) => ({
        id: row.id,
        venta_id: row.venta_id,
        cliente_id: row.cliente_id,
        cliente_nombre: row.cliente_nombre || 'Consumidor final',
        motivo: row.motivo,
        tipo_devolucion: row.tipo_devolucion,
        notas: row.notas,
        monto_devuelto: Number(row.monto_total || 0),
        estado: row.estado,
        fecha: row.created_at,
        created_at: row.created_at,
        updated_at: row.updated_at
      }));

      return res.json(devoluciones);
    }
  );
}

function getDevolucionById(req, res) {
  const devolucionId = parseId(req.params.id);
  if (!devolucionId) {
    return res.status(400).json({ error: 'ID de devolución inválido' });
  }

  db.get(
    `
    SELECT
      d.id,
      d.venta_id,
      d.cliente_id,
      d.cliente_nombre,
      d.motivo,
      d.tipo_devolucion,
      d.notas,
      d.monto_total,
      d.estado,
      d.created_at,
      d.updated_at
    FROM devoluciones d
    WHERE d.id = ?
    `,
    [devolucionId],
    (err, devolucion) => {
      if (err) {
        return res.status(500).json({
          error: 'Error al obtener devolución',
          detail: err.message
        });
      }

      if (!devolucion) {
        return res.status(404).json({ error: 'Devolución no encontrada' });
      }

      db.all(
        `
        SELECT
          di.id,
          di.devolucion_id,
          di.venta_item_id,
          di.producto_id,
          di.producto_nombre,
          di.cantidad,
          di.precio_unitario,
          di.subtotal,
          di.created_at
        FROM devoluciones_items di
        WHERE di.devolucion_id = ?
        ORDER BY di.id ASC
        `,
        [devolucionId],
        (errItems, itemsRows) => {
          if (errItems) {
            return res.status(500).json({
              error: 'Error al obtener items de la devolución',
              detail: errItems.message
            });
          }

          const items = (itemsRows || []).map((it) => ({
            id: it.id,
            devolucion_id: it.devolucion_id,
            venta_item_id: it.venta_item_id,
            producto_id: it.producto_id,
            producto_nombre: it.producto_nombre,
            cantidad: Number(it.cantidad || 0),
            precio_unitario: Number(it.precio_unitario || 0),
            subtotal: Number(it.subtotal || 0),
            created_at: it.created_at
          }));

          return res.json({
            id: devolucion.id,
            venta_id: devolucion.venta_id,
            cliente_id: devolucion.cliente_id,
            cliente_nombre: devolucion.cliente_nombre || 'Consumidor final',
            motivo: devolucion.motivo,
            tipo_devolucion: devolucion.tipo_devolucion,
            notas: devolucion.notas,
            monto_devuelto: Number(devolucion.monto_total || 0),
            estado: devolucion.estado,
            fecha: devolucion.created_at,
            created_at: devolucion.created_at,
            updated_at: devolucion.updated_at,
            items
          });
        }
      );
    }
  );
}

function createDevolucion(req, res) {
  const ventaId = parseId(req.body?.venta_id);
  const clienteId = req.body?.cliente_id === null || req.body?.cliente_id === undefined || req.body?.cliente_id === ''
    ? null
    : parseId(req.body?.cliente_id);

  const clienteNombre = normalizeText(req.body?.cliente_nombre, 'Consumidor final');
  const motivo = normalizeText(req.body?.motivo);
  const tipoDevolucion = normalizeText(req.body?.tipo_devolucion, 'REEMBOLSO_EFECTIVO');
  const notas = normalizeText(req.body?.notas, '');
  const items = Array.isArray(req.body?.items) ? req.body.items : [];

  if (!ventaId) {
    return res.status(400).json({ error: 'venta_id es obligatorio' });
  }

  if (!motivo) {
    return res.status(400).json({ error: 'motivo es obligatorio' });
  }

  if (!items.length) {
    return res.status(400).json({ error: 'Debés enviar al menos un item de devolución' });
  }

  const itemsNormalizados = items.map((item, idx) => ({
    venta_item_id: item?.venta_item_id ? parseId(item.venta_item_id) : null,
    producto_id: item?.producto_id ? parseId(item.producto_id) : null,
    producto_nombre: normalizeText(item?.producto_nombre, 'Producto'),
    cantidad: normalizeNumber(item?.cantidad, 0),
    precio_unitario: normalizeNumber(item?.precio_unitario, 0),
    subtotal: normalizeNumber(item?.subtotal, 0),
    _idx: idx
  }));

  for (const item of itemsNormalizados) {
    if (!item.producto_nombre) {
      return res.status(400).json({
        error: 'Item inválido',
        detail: { idx: item._idx, motivo: 'producto_nombre obligatorio' }
      });
    }

    if (item.cantidad <= 0) {
      return res.status(400).json({
        error: 'Item inválido',
        detail: { idx: item._idx, motivo: 'cantidad inválida' }
      });
    }

    if (item.precio_unitario < 0) {
      return res.status(400).json({
        error: 'Item inválido',
        detail: { idx: item._idx, motivo: 'precio_unitario inválido' }
      });
    }

    if (item.subtotal < 0) {
      return res.status(400).json({
        error: 'Item inválido',
        detail: { idx: item._idx, motivo: 'subtotal inválido' }
      });
    }
  }

  const montoTotal = itemsNormalizados.reduce((acc, item) => acc + Number(item.subtotal || 0), 0);

  db.get(`SELECT id FROM ventas WHERE id = ?`, [ventaId], (errVenta, venta) => {
    if (errVenta) {
      return res.status(500).json({
        error: 'Error al validar venta',
        detail: errVenta.message
      });
    }

    if (!venta) {
      return res.status(404).json({ error: 'La venta indicada no existe' });
    }

    db.serialize(() => {
      db.run('BEGIN TRANSACTION');

      db.run(
        `
        INSERT INTO devoluciones
          (venta_id, cliente_id, cliente_nombre, motivo, tipo_devolucion, notas, monto_total, estado)
        VALUES
          (?, ?, ?, ?, ?, ?, ?, ?)
        `,
        [
          ventaId,
          clienteId,
          clienteNombre || 'Consumidor final',
          motivo,
          tipoDevolucion,
          notas || null,
          montoTotal,
          'realizada'
        ],
        function (errInsertDev) {
          if (errInsertDev) {
            db.run('ROLLBACK');
            return res.status(500).json({
              error: 'Error al crear devolución',
              detail: errInsertDev.message
            });
          }

          const devolucionId = this.lastID;

          const stmtItems = db.prepare(`
            INSERT INTO devoluciones_items
              (devolucion_id, venta_item_id, producto_id, producto_nombre, cantidad, precio_unitario, subtotal)
            VALUES (?, ?, ?, ?, ?, ?, ?)
          `);

          let insertErrors = 0;
          let firstErr = null;

          for (const item of itemsNormalizados) {
            stmtItems.run(
              [
                devolucionId,
                item.venta_item_id,
                item.producto_id,
                item.producto_nombre,
                item.cantidad,
                item.precio_unitario,
                item.subtotal
              ],
              (e) => {
                if (e) {
                  insertErrors++;
                  if (!firstErr) firstErr = e.message;
                }
              }
            );
          }

          stmtItems.finalize((errFinalize) => {
            if (errFinalize || insertErrors > 0) {
              db.run('ROLLBACK');
              return res.status(500).json({
                error: 'Error al guardar items de la devolución',
                detail: errFinalize?.message || firstErr || `Fallaron ${insertErrors} inserts`
              });
            }

            db.run('COMMIT', (errCommit) => {
              if (errCommit) {
                db.run('ROLLBACK');
                return res.status(500).json({
                  error: 'Error al confirmar devolución',
                  detail: errCommit.message
                });
              }

              return res.status(201).json({
                id: devolucionId,
                venta_id: ventaId,
                cliente_id: clienteId,
                cliente_nombre: clienteNombre || 'Consumidor final',
                motivo,
                tipo_devolucion: tipoDevolucion,
                notas,
                monto_devuelto: montoTotal,
                items: itemsNormalizados.map((item) => ({
                  venta_item_id: item.venta_item_id,
                  producto_id: item.producto_id,
                  producto_nombre: item.producto_nombre,
                  cantidad: item.cantidad,
                  precio_unitario: item.precio_unitario,
                  subtotal: item.subtotal
                }))
              });
            });
          });
        }
      );
    });
  });
}

module.exports = {
  listDevoluciones,
  getDevolucionById,
  createDevolucion
};