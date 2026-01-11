// backend/routes/ventas.js
const express = require('express');
const router = express.Router();
const db = require('../database');

// ===============================
// Helpers
// ===============================
function red(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

// Normaliza y también convierte legacy:
// - MERCADO_PAGO => QR
function normalizeMedio(m) {
  const x = String(m || '').trim().toUpperCase();
  if (x === 'MERCADO_PAGO') return 'QR';
  return x;
}

// SOLO QR (no Mercado Pago)
const MEDIOS_ALLOWED = new Set(['EFECTIVO', 'DEBITO', 'CREDITO', 'TRANSFERENCIA', 'QR', 'MIXTO']);

function validatePagosArray(pagos) {
  if (!Array.isArray(pagos) || pagos.length === 0) {
    return { ok: false, error: 'Debe indicar al menos un pago' };
  }

  const clean = [];
  for (const p of pagos) {
    const medio_pago = normalizeMedio(p?.medio_pago);
    const monto = Number(p?.monto ?? 0);

    // En pagos NO permitimos MIXTO, MIXTO es resultado, no un medio.
    if (!medio_pago || medio_pago === 'MIXTO' || !MEDIOS_ALLOWED.has(medio_pago)) {
      return { ok: false, error: 'Pago inválido', detail: { medio_pago } };
    }
    if (!Number.isFinite(monto) || monto <= 0) {
      return { ok: false, error: 'Pago inválido', detail: { medio_pago, monto } };
    }

    clean.push({ medio_pago, monto: red(monto) });
  }

  // Consolidar por medio (si llegan repetidos)
  const map = new Map();
  for (const p of clean) {
    map.set(p.medio_pago, red((map.get(p.medio_pago) || 0) + p.monto));
  }

  const consolidated = Array.from(map.entries())
    .map(([medio_pago, monto]) => ({ medio_pago, monto }))
    .filter(x => x.monto > 0);

  return { ok: true, pagos: consolidated };
}

function metodoFromPagos(pagos) {
  if (!Array.isArray(pagos) || pagos.length === 0) return 'EFECTIVO';
  return pagos.length > 1 ? 'MIXTO' : normalizeMedio(pagos[0].medio_pago);
}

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
// OBTENER PAGOS DE UNA VENTA
// GET /api/ventas/:id/pagos
// ===============================
router.get('/:id/pagos', (req, res) => {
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

      // Normalizamos legacy para que el frontend ya vea QR (no MP)
      const out = (rows || []).map(r => ({
        ...r,
        medio_pago: normalizeMedio(r.medio_pago)
      }));

      res.json(out);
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

  // Validar pagos (ahora con whitelist real + normalización + MP=>QR)
  for (const p of pagos) {
    const montoPago = Number(p.monto ?? 0);
    const medio = normalizeMedio(p.medio_pago);
    if (!medio || medio === 'MIXTO' || !MEDIOS_ALLOWED.has(medio) || montoPago <= 0) {
      return res.status(400).json({
        error: 'Pago inválido',
        detail: { medio_pago: p.medio_pago, medio_normalizado: medio, monto: p.monto }
      });
    }
  }

  // Validar suma pagos == total
  const totalNum = Number(total ?? 0);
  const sumaPagos = pagos.reduce((acc, p) => acc + Number(p.monto || 0), 0);

  if (red(sumaPagos) !== red(totalNum)) {
    return res.status(400).json({
      error: 'La suma de los pagos no coincide con el total',
      total: red(totalNum),
      sumaPagos: red(sumaPagos)
    });
  }

  // Normalizar método de pago final
  const metodoPagoFinal =
    pagos.length > 1 ? 'MIXTO' : normalizeMedio(pagos[0].medio_pago || metodo_pago || '') || 'EFECTIVO';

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

              // 2.3 Insert pagos
              const stmtPagos = db.prepare(`
                INSERT INTO ventas_pagos (venta_id, turno_id, medio_pago, monto)
                VALUES (?, ?, ?, ?)
              `);

              for (const pago of pagos) {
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

// ===============================
// EDITAR MEDIO DE PAGO (simple)
// PATCH /api/ventas/:id
// ===============================
router.patch('/:id', (req, res) => {
  const ventaId = Number(req.params.id);

  if (!Number.isFinite(ventaId) || ventaId <= 0) {
    return res.status(400).json({ error: 'ID de venta inválido' });
  }

  const nuevoMetodo = normalizeMedio(req.body?.metodo_pago);
  if (!nuevoMetodo) {
    return res.status(400).json({ error: 'metodo_pago es obligatorio' });
  }
  if (nuevoMetodo === 'MIXTO') {
    return res.status(400).json({ error: 'metodo_pago inválido: para MIXTO use /:id/pagos' });
  }
  if (!MEDIOS_ALLOWED.has(nuevoMetodo)) {
    return res.status(400).json({
      error: 'metodo_pago inválido',
      allowed: Array.from(MEDIOS_ALLOWED).filter(x => x !== 'MIXTO')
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
                        if (err) return res.status(500).json({ error: 'Error al leer venta actualizada', detail: err.message });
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
});

// ===============================
// EDITAR PAGOS COMPLETOS (MIXTO o SIMPLE)
// PATCH /api/ventas/:id/pagos
// ===============================
router.patch('/:id/pagos', (req, res) => {
  const ventaId = Number(req.params.id);

  if (!Number.isFinite(ventaId) || ventaId <= 0) {
    return res.status(400).json({ error: 'ID de venta inválido' });
  }

  const vr = validatePagosArray(req.body?.pagos);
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

                            const pagosOut = (pagosRows || []).map(r => ({
                              ...r,
                              medio_pago: normalizeMedio(r.medio_pago)
                            }));

                            return res.json({ venta: v, pagos: pagosOut });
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
});

module.exports = router;
