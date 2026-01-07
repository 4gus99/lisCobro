const express = require('express');
const router = express.Router();
const db = require('../database');

// ===============================
// LISTAR VENTAS
// ===============================
router.get('/', (req, res) => {
  db.all(
    `SELECT * FROM ventas ORDER BY id DESC`,
    [],
    (err, rows) => {
      if (err) return res.status(500).json({ error: 'Error al listar ventas', detail: err.message });
      res.json(rows);
    }
  );
});

// ===============================
// CREAR VENTA (con pagos)
// ===============================
router.post('/', (req, res) => {
  const {
    cliente_id,
    cliente_nombre,
    items,
    subtotal,
    descuento_tipo,
    descuento_valor,
    descuento_monto,
    total,
    pagos,
    metodo_pago,
    estado,
    notas
  } = req.body;

  // -----------------------------
  // VALIDACIONES BÁSICAS
  // -----------------------------
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'Agregá al menos un producto' });
  }

  if (!Array.isArray(pagos) || pagos.length === 0) {
    return res.status(400).json({ error: 'Debe indicar al menos un pago' });
  }

  // Validar items (mínimo)
  for (const it of items) {
    const cantidad = Number(it.cantidad ?? 0);
    const precio = Number(it.precio_unitario ?? 0);
    if (!it.producto_id || cantidad <= 0 || precio < 0) {
      return res.status(400).json({
        error: 'Item inválido',
        detail: { producto_id: it.producto_id, cantidad, precio_unitario: precio }
      });
    }
  }

  // Validar pagos (mínimo)
  for (const p of pagos) {
    const montoPago = Number(p.monto ?? 0);
    const medio = String(p.medio_pago || '').trim();
    if (!medio || montoPago <= 0) {
      return res.status(400).json({
        error: 'Pago inválido',
        detail: { medio_pago: p.medio_pago, monto: p.monto }
      });
    }
  }

  // Validar suma pagos == total (con tolerancia 0.01 por decimales)
  const totalNum = Number(total ?? 0);
  const sumaPagos = pagos.reduce((acc, p) => acc + Number(p.monto || 0), 0);

  const red = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

  if (red(sumaPagos) !== red(totalNum)) {
    return res.status(400).json({
      error: 'La suma de los pagos no coincide con el total',
      total: red(totalNum),
      sumaPagos: red(sumaPagos)
    });
  }

  // Normalizar método de pago
  // - si hay 2+ pagos => MIXTO
  // - si no => el medio del único pago (por consistencia)
  const metodoPagoFinal =
    pagos.length > 1 ? 'MIXTO' : String(pagos[0].medio_pago || metodo_pago || '').trim();

  // -----------------------------
  // 1) OBTENER TURNO ABIERTO
  // -----------------------------
  db.get(
    `SELECT id FROM caja_turnos WHERE estado = 'ABIERTO' LIMIT 1`,
    [],
    (err, turno) => {
      if (err) return res.status(500).json({ error: 'Error al obtener turno de caja', detail: err.message });
      if (!turno) return res.status(400).json({ error: 'No hay un turno de caja abierto' });

      const turnoId = turno.id;

      // -----------------------------
      // 2) TRANSACCIÓN: TODO O NADA
      // -----------------------------
      db.serialize(() => {
        db.run('BEGIN TRANSACTION');

        // 2.1 Insert venta
        db.run(
          `
          INSERT INTO ventas
            (cliente_id, cliente_nombre, subtotal, descuento_tipo, descuento_valor, descuento_monto, total, metodo_pago, estado, notas)
          VALUES
            (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `,
          [
            (cliente_id === null || cliente_id === undefined || cliente_id === '') ? null : Number(cliente_id),
            String(cliente_nombre || 'Consumidor final'),
            Number(subtotal ?? 0),
            String(descuento_tipo || 'ninguno'),
            Number(descuento_valor ?? 0),
            Number(descuento_monto ?? 0),
            Number(totalNum ?? 0),
            String(metodoPagoFinal || 'EFECTIVO'),
            String(estado || 'completada'),
            notas ?? null
          ],
          function (err) {
            if (err) {
              db.run('ROLLBACK');
              return res.status(500).json({ error: 'Error al guardar venta', detail: err.message });
            }

            const ventaId = this.lastID;

            // 2.2 Insert detalle
            const stmtDetalle = db.prepare(`
              INSERT INTO ventas_detalle
                (venta_id, producto_id, producto_nombre, cantidad, precio_unitario, subtotal)
              VALUES (?, ?, ?, ?, ?, ?)
            `);

            for (const item of items) {
              stmtDetalle.run([
                ventaId,
                Number(item.producto_id),
                String(item.producto_nombre || ''),
                Number(item.cantidad ?? 1),
                Number(item.precio_unitario ?? 0),
                Number(item.subtotal ?? 0)
              ]);
            }

            stmtDetalle.finalize((err) => {
              if (err) {
                db.run('ROLLBACK');
                return res.status(500).json({ error: 'Error al guardar detalle', detail: err.message });
              }

              // 2.3 Insert pagos
              const stmtPagos = db.prepare(`
                INSERT INTO ventas_pagos (venta_id, turno_id, medio_pago, monto)
                VALUES (?, ?, ?, ?)
              `);

              for (const pago of pagos) {
                stmtPagos.run([
                  ventaId,
                  turnoId,
                  String(pago.medio_pago),
                  Number(pago.monto)
                ]);
              }

              stmtPagos.finalize((err) => {
                if (err) {
                  db.run('ROLLBACK');
                  return res.status(500).json({ error: 'Error al registrar pagos', detail: err.message });
                }

                // 2.4 Commit
                db.run('COMMIT', (err) => {
                  if (err) {
                    db.run('ROLLBACK');
                    return res.status(500).json({ error: 'Error al confirmar transacción', detail: err.message });
                  }

                  return res.status(201).json({
                    id: ventaId,
                    turno_id: turnoId,
                    metodo_pago: metodoPagoFinal,
                    total: totalNum
                  });
                });
              });
            });
          }
        );
      });
    }
  );
});

module.exports = router;
