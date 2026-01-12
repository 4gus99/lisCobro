// backend/controllers/ventas.controller.js
const db = require('../database');

const {
  red,
  normalizeMedio,
  MEDIOS_ALLOWED,
  validatePagosArray,
  metodoFromPagos
} = require('../utils/ventas.validators');

// ===============================
// GET /api/ventas
// ===============================
function listVentas(req, res) {
  db.all(`SELECT * FROM ventas ORDER BY id DESC`, [], (err, rows) => {
    if (err) return res.status(500).json({ error: 'Error al listar ventas', detail: err.message });
    res.json(rows || []);
  });
}

// ===============================
// GET /api/ventas/:id/pagos
// ===============================
function getPagosVenta(req, res) {
  const ventaId = Number(req.params.id);
  if (!Number.isFinite(ventaId) || ventaId <= 0) {
    return res.status(400).json({ error: 'ID de venta inválido' });
  }

  db.all(
    `SELECT id, venta_id, turno_id, medio_pago, monto
     FROM ventas_pagos
     WHERE venta_id = ?
     ORDER BY id ASC`,
    [ventaId],
    (err, rows) => {
      if (err) return res.status(500).json({ error: 'Error al obtener pagos', detail: err.message });
      res.json(rows || []);
    }
  );
}

// ===============================
// POST /api/ventas  (crear venta + detalle + pagos)
// ===============================
function createVenta(req, res) {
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

  // Validación items
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'Agregá al menos un producto' });
  }

  // Validación pagos (consolida y valida contra allowed set)
  const vr = validatePagosArray(pagos, MEDIOS_ALLOWED);
  if (!vr.ok) return res.status(400).json({ error: vr.error, detail: vr.detail });

  const pagosClean = vr.pagos;

  const isTelaItem = (it) => {
    const tipo = String(it?.tipo || '').toUpperCase();
    const pid = String(it?.producto_id || '');
    return tipo === 'TELA' || pid.startsWith('TELA_');
  };

  // Validar items (mínimo)
  for (const it of items) {
    const cantidad = Number(it.cantidad ?? 0);
    const precio = Number(it.precio_unitario ?? 0);

    const tela = isTelaItem(it);

    if (cantidad <= 0 || precio < 0) {
      return res.status(400).json({
        error: 'Item inválido',
        detail: { producto_id: it.producto_id, tipo: it.tipo, cantidad, precio_unitario: precio }
      });
    }

    if (tela) {
      const nombre = String(it.producto_nombre || '').trim();
      if (!nombre) {
        return res.status(400).json({
          error: 'Item inválido',
          detail: { motivo: 'Tela sin producto_nombre', producto_id: it.producto_id, tipo: it.tipo }
        });
      }
    } else {
      const pidNum = Number(it.producto_id);
      if (!Number.isFinite(pidNum) || pidNum <= 0) {
        return res.status(400).json({
          error: 'Item inválido',
          detail: { motivo: 'producto_id inválido', producto_id: it.producto_id, tipo: it.tipo }
        });
      }
    }
  }

  // Validar suma pagos == total (tolerancia por redondeo)
  const totalNum = Number(total ?? 0);
  const sumaPagos = pagosClean.reduce((acc, p) => acc + Number(p.monto || 0), 0);

  if (red(sumaPagos) !== red(totalNum)) {
    return res.status(400).json({
      error: 'La suma de los pagos no coincide con el total',
      total: red(totalNum),
      sumaPagos: red(sumaPagos)
    });
  }

  // Método final
  const metodoPagoFinal =
    pagosClean.length > 1 ? 'MIXTO' : normalizeMedio(pagosClean[0].medio_pago || metodo_pago || 'EFECTIVO');

  // 1) Turno abierto
  db.get(`SELECT id FROM caja_turnos WHERE estado = 'ABIERTO' LIMIT 1`, [], (err, turno) => {
    if (err) return res.status(500).json({ error: 'Error al obtener turno de caja', detail: err.message });
    if (!turno) return res.status(400).json({ error: 'No hay un turno de caja abierto' });

    const turnoId = turno.id;

    // 2) Transacción
    db.serialize(() => {
      db.run('BEGIN TRANSACTION');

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

          // Detalle
          const stmtDetalle = db.prepare(`
            INSERT INTO ventas_detalle
              (venta_id, producto_id, producto_nombre, cantidad, precio_unitario, subtotal)
            VALUES (?, ?, ?, ?, ?, ?)
          `);

          for (const item of items) {
            const tela = isTelaItem(item);
            const productoIdDB = tela ? 0 : Number(item.producto_id);

            const cantidad = Number(item.cantidad ?? 1);
            const precio = Number(item.precio_unitario ?? 0);

            const subtotalCalc = Number.isFinite(Number(item.subtotal))
              ? Number(item.subtotal)
              : Number((cantidad * precio).toFixed(2));

            stmtDetalle.run([
              ventaId,
              productoIdDB,
              String(item.producto_nombre || ''),
              cantidad,
              precio,
              subtotalCalc
            ]);
          }

          stmtDetalle.finalize((err) => {
            if (err) {
              db.run('ROLLBACK');
              return res.status(500).json({ error: 'Error al guardar detalle', detail: err.message });
            }

            // Pagos
            const stmtPagos = db.prepare(`
              INSERT INTO ventas_pagos (venta_id, turno_id, medio_pago, monto)
              VALUES (?, ?, ?, ?)
            `);

            for (const pago of pagosClean) {
              stmtPagos.run([
                ventaId,
                turnoId,
                normalizeMedio(pago.medio_pago),
                Number(pago.monto)
              ]);
            }

            stmtPagos.finalize((err) => {
              if (err) {
                db.run('ROLLBACK');
                return res.status(500).json({ error: 'Error al registrar pagos', detail: err.message });
              }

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
  });
}

// ===============================
// PATCH /api/ventas/:id
// - cambia ventas.metodo_pago
// - reemplaza ventas_pagos por 1 pago con total completo
// ===============================
function patchVentaMetodo(req, res) {
  const ventaId = Number(req.params.id);

  if (!Number.isFinite(ventaId) || ventaId <= 0) {
    return res.status(400).json({ error: 'ID de venta inválido' });
  }

  const nuevoMetodo = normalizeMedio(req.body?.metodo_pago);
  if (!nuevoMetodo) {
    return res.status(400).json({ error: 'metodo_pago es obligatorio' });
  }
  if (!MEDIOS_ALLOWED.has(nuevoMetodo)) {
    return res.status(400).json({
      error: 'metodo_pago inválido',
      allowed: Array.from(MEDIOS_ALLOWED)
    });
  }

  db.get(`SELECT id, total FROM ventas WHERE id = ?`, [ventaId], (err, venta) => {
    if (err) return res.status(500).json({ error: 'Error al buscar venta', detail: err.message });
    if (!venta) return res.status(404).json({ error: 'Venta no encontrada' });

    const totalNum = Number(venta.total ?? 0);

    db.get(
      `SELECT turno_id FROM ventas_pagos WHERE venta_id = ? ORDER BY id DESC LIMIT 1`,
      [ventaId],
      (err, rowTurno) => {
        if (err) return res.status(500).json({ error: 'Error al buscar turno de la venta', detail: err.message });

        const turnoIdFromVenta = rowTurno?.turno_id;

        const continuarConTurno = (turnoIdFinal) => {
          if (!turnoIdFinal) {
            return res.status(400).json({
              error: 'No pude determinar turno_id para reescribir pagos de la venta'
            });
          }

          db.serialize(() => {
            db.run('BEGIN TRANSACTION');

            db.run(`UPDATE ventas SET metodo_pago = ? WHERE id = ?`, [nuevoMetodo, ventaId], (err) => {
              if (err) {
                db.run('ROLLBACK');
                return res.status(500).json({ error: 'Error al actualizar venta', detail: err.message });
              }

              db.run(`DELETE FROM ventas_pagos WHERE venta_id = ?`, [ventaId], (err) => {
                if (err) {
                  db.run('ROLLBACK');
                  return res.status(500).json({ error: 'Error al borrar pagos anteriores', detail: err.message });
                }

                db.run(
                  `INSERT INTO ventas_pagos (venta_id, turno_id, medio_pago, monto) VALUES (?, ?, ?, ?)`,
                  [ventaId, turnoIdFinal, nuevoMetodo, totalNum],
                  (err) => {
                    if (err) {
                      db.run('ROLLBACK');
                      return res.status(500).json({ error: 'Error al insertar pago nuevo', detail: err.message });
                    }

                    db.run('COMMIT', (err) => {
                      if (err) {
                        db.run('ROLLBACK');
                        return res.status(500).json({ error: 'Error al confirmar transacción', detail: err.message });
                      }

                      db.get(`SELECT * FROM ventas WHERE id = ?`, [ventaId], (err, updated) => {
                        if (err) {
                          return res.status(500).json({ error: 'Error al leer venta actualizada', detail: err.message });
                        }
                        return res.json(updated || { id: ventaId, metodo_pago: nuevoMetodo });
                      });
                    });
                  }
                );
              });
            });
          });
        };

        if (turnoIdFromVenta) return continuarConTurno(turnoIdFromVenta);

        db.get(`SELECT id FROM caja_turnos WHERE estado = 'ABIERTO' LIMIT 1`, [], (err, turno) => {
          if (err) return res.status(500).json({ error: 'Error al obtener turno abierto', detail: err.message });
          return continuarConTurno(turno?.id);
        });
      }
    );
  });
}

// ===============================
// PATCH /api/ventas/:id/pagos
// - valida pagos > 0
// - valida suma(pagos) == ventas.total
// - reescribe ventas_pagos (DELETE+INSERT)
// - actualiza ventas.metodo_pago (MIXTO si pagos>1, sino medio)
// ===============================
function patchVentaPagos(req, res) {
  const ventaId = Number(req.params.id);

  if (!Number.isFinite(ventaId) || ventaId <= 0) {
    return res.status(400).json({ error: 'ID de venta inválido' });
  }

  const vr = validatePagosArray(req.body?.pagos, MEDIOS_ALLOWED);
  if (!vr.ok) return res.status(400).json({ error: vr.error, detail: vr.detail });

  const pagosClean = vr.pagos;
  const metodoPagoFinal = metodoFromPagos(pagosClean);

  db.get(`SELECT id, total FROM ventas WHERE id = ?`, [ventaId], (err, venta) => {
    if (err) return res.status(500).json({ error: 'Error al buscar venta', detail: err.message });
    if (!venta) return res.status(404).json({ error: 'Venta no encontrada' });

    const totalNum = red(venta.total ?? 0);
    const sumaPagos = red(pagosClean.reduce((acc, p) => acc + Number(p.monto || 0), 0));

    if (sumaPagos !== totalNum) {
      return res.status(400).json({
        error: 'La suma de los pagos no coincide con el total de la venta',
        total: totalNum,
        sumaPagos
      });
    }

    db.get(
      `SELECT turno_id FROM ventas_pagos WHERE venta_id = ? ORDER BY id DESC LIMIT 1`,
      [ventaId],
      (err, rowTurno) => {
        if (err) return res.status(500).json({ error: 'Error al buscar turno de la venta', detail: err.message });

        const turnoIdFromVenta = rowTurno?.turno_id;

        const continuarConTurno = (turnoIdFinal) => {
          if (!turnoIdFinal) {
            return res.status(400).json({
              error: 'No pude determinar turno_id para actualizar pagos',
              detail: 'No hay pagos previos y no hay turno abierto'
            });
          }

          db.serialize(() => {
            db.run('BEGIN TRANSACTION');

            db.run(`DELETE FROM ventas_pagos WHERE venta_id = ?`, [ventaId], (err) => {
              if (err) {
                db.run('ROLLBACK');
                return res.status(500).json({ error: 'Error al borrar pagos anteriores', detail: err.message });
              }

              const stmt = db.prepare(`
                INSERT INTO ventas_pagos (venta_id, turno_id, medio_pago, monto)
                VALUES (?, ?, ?, ?)
              `);

              let insertErrors = 0;

              for (const p of pagosClean) {
                stmt.run(
                  [ventaId, turnoIdFinal, normalizeMedio(p.medio_pago), Number(p.monto)],
                  (err) => {
                    if (err) insertErrors++;
                  }
                );
              }

              stmt.finalize((err) => {
                if (err || insertErrors > 0) {
                  db.run('ROLLBACK');
                  return res.status(500).json({
                    error: 'Error al insertar pagos nuevos',
                    detail: err?.message || `Fallaron ${insertErrors} inserts`
                  });
                }

                db.run(
                  `UPDATE ventas SET metodo_pago = ? WHERE id = ?`,
                  [metodoPagoFinal, ventaId],
                  (err) => {
                    if (err) {
                      db.run('ROLLBACK');
                      return res.status(500).json({ error: 'Error al actualizar método de pago', detail: err.message });
                    }

                    db.run('COMMIT', (err) => {
                      if (err) {
                        db.run('ROLLBACK');
                        return res.status(500).json({ error: 'Error al confirmar transacción', detail: err.message });
                      }

                      db.get(`SELECT * FROM ventas WHERE id = ?`, [ventaId], (err, v) => {
                        if (err) return res.status(500).json({ error: 'Error al leer venta', detail: err.message });

                        db.all(
                          `SELECT id, venta_id, turno_id, medio_pago, monto
                           FROM ventas_pagos
                           WHERE venta_id = ?
                           ORDER BY id ASC`,
                          [ventaId],
                          (err, pagosRows) => {
                            if (err) return res.status(500).json({ error: 'Error al leer pagos', detail: err.message });
                            return res.json({ venta: v, pagos: pagosRows || [] });
                          }
                        );
                      });
                    });
                  }
                );
              });
            });
          });
        };

        if (turnoIdFromVenta) return continuarConTurno(turnoIdFromVenta);

        db.get(`SELECT id FROM caja_turnos WHERE estado = 'ABIERTO' LIMIT 1`, [], (err, turno) => {
          if (err) return res.status(500).json({ error: 'Error al obtener turno abierto', detail: err.message });
          return continuarConTurno(turno?.id);
        });
      }
    );
  });
}

module.exports = {
  listVentas,
  getPagosVenta,
  createVenta,
  patchVentaMetodo,
  patchVentaPagos
};
