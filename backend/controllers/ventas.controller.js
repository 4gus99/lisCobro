// backend/controllers/ventas.controller.js
const db = require('../database');
const { emitEvent } = require('../utils/webhooks.emitter');

function formatFechaAR(fechaStr) {
  if (!fechaStr) return null;

  // Espera formato: YYYY-MM-DD HH:mm:ss
  const [datePart, timePart] = String(fechaStr).split(' ');
  if (!datePart) return fechaStr;

  const [yyyy, mm, dd] = datePart.split('-');

  if (!yyyy || !mm || !dd) return fechaStr;

  return `${dd}-${mm}-${yyyy}${timePart ? ' ' + timePart : ''}`;
}

const {
  red,
  normalizeMedio,
  MEDIOS_ALLOWED,
  validatePagosArray,
  metodoFromPagos
} = require('../utils/ventas.validators');

// ===================================================
// Detectar schema real de ventas_pagos (compat)
// - algunas DB viejas tienen turno_id NOT NULL
// ===================================================
let _ventasPagosHasTurnoId = null;
let _ventasPagosChecked = false;

function detectVentasPagosSchema(cb) {
  if (_ventasPagosChecked) return cb(null, { hasTurnoId: _ventasPagosHasTurnoId });

  db.all(`PRAGMA table_info(ventas_pagos);`, [], (err, cols) => {
    _ventasPagosChecked = true;
    if (err) {
      // si falla el PRAGMA, asumimos "sin turno_id" (fallback)
      _ventasPagosHasTurnoId = false;
      return cb(null, { hasTurnoId: _ventasPagosHasTurnoId });
    }

    const names = (cols || []).map(c => String(c.name || '').toLowerCase());
    _ventasPagosHasTurnoId = names.includes('turno_id');
    return cb(null, { hasTurnoId: _ventasPagosHasTurnoId });
  });
}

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
// GET /api/ventas/:id
// Devuelve venta + items
// ===============================
function getVentaById(req, res) {
  const ventaId = Number(req.params.id);
  if (!Number.isFinite(ventaId) || ventaId <= 0) {
    return res.status(400).json({ error: 'ID de venta inválido' });
  }

  db.get(`SELECT * FROM ventas WHERE id = ?`, [ventaId], (errVenta, venta) => {
    if (errVenta) {
      return res.status(500).json({
        error: 'Error al obtener venta',
        detail: errVenta.message
      });
    }

    if (!venta) {
      return res.status(404).json({ error: 'Venta no encontrada' });
    }

    db.all(
      `
      SELECT
        id,
        venta_id,
        producto_id,
        producto_nombre,
        cantidad,
        precio_unit,
        total
      FROM ventas_items
      WHERE venta_id = ?
      ORDER BY id ASC
      `,
      [ventaId],
      (errItems, itemsRows) => {
        if (errItems) {
          return res.status(500).json({
            error: 'Error al obtener items de la venta',
            detail: errItems.message
          });
        }

        const items = (itemsRows || []).map((it) => ({
          id: it.id,
          venta_id: it.venta_id,
          producto_id: it.producto_id,
          producto_nombre: it.producto_nombre,
          cantidad: Number(it.cantidad || 0),
          precio_unitario: Number(it.precio_unit || 0),
          subtotal: Number(it.total || 0)
        }));

        return res.json({
          venta,
          items
        });
      }
    );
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
    `SELECT id, venta_id, medio_pago, monto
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
// POST /api/ventas  (crear venta + items + pagos)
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

  // Validación pagos
  const vr = validatePagosArray(pagos);
  if (!vr.ok) return res.status(400).json({ error: vr.error, detail: vr.detail });
  const pagosClean = vr.pagos;

  const isTelaItem = (it) => {
    const tipo = String(it?.tipo || '').trim().toUpperCase();
    const pid = String(it?.producto_id || '');
    return tipo === 'TELA' || pid.startsWith('TELA_');
  };

  // Validar items (mínimo)
  for (const it of items) {
    const cantidad = Number(it?.cantidad ?? 0);
    const precio = Number(it?.precio_unitario ?? it?.precio_unit ?? 0);

    const tela = isTelaItem(it);

    if (!Number.isFinite(cantidad) || cantidad <= 0 || !Number.isFinite(precio) || precio < 0) {
      return res.status(400).json({
        error: 'Item inválido',
        detail: { producto_id: it?.producto_id, tipo: it?.tipo, cantidad, precio_unitario: precio }
      });
    }

    if (tela) {
      const nombre = String(it?.producto_nombre || '').trim();
      if (!nombre) {
        return res.status(400).json({
          error: 'Item inválido',
          detail: { motivo: 'Tela sin producto_nombre', producto_id: it?.producto_id, tipo: it?.tipo }
        });
      }
    } else {
      const pidNum = Number(it?.producto_id);
      if (!Number.isFinite(pidNum) || pidNum <= 0) {
        return res.status(400).json({
          error: 'Item inválido',
          detail: { motivo: 'producto_id inválido', producto_id: it?.producto_id, tipo: it?.tipo }
        });
      }
    }
  }

  // Validar suma pagos == total (tolerancia por redondeo)
  const totalNum = Number(total ?? 0);
  const sumaPagos = pagosClean.reduce((acc, p) => acc + Number(p?.monto || 0), 0);

  if (red(sumaPagos) !== red(totalNum)) {
    return res.status(400).json({
      error: 'La suma de los pagos no coincide con el total',
      total: red(totalNum),
      sumaPagos: red(sumaPagos)
    });
  }

  // Método final
  const metodoPagoFinal = metodoFromPagos(pagosClean) || normalizeMedio(metodo_pago || 'EFECTIVO');

  // 1) Turno abierto
  db.get(`SELECT id FROM caja_turnos WHERE estado = 'ABIERTO' ORDER BY id DESC LIMIT 1`, [], (err, turno) => {
    if (err) return res.status(500).json({ error: 'Error al obtener turno de caja', detail: err.message });
    if (!turno) return res.status(400).json({ error: 'No hay un turno de caja abierto' });

    // 2) Detectar schema real de ventas_pagos (si tiene turno_id)
    detectVentasPagosSchema((_, schema) => {
      const hasTurnoId = !!schema?.hasTurnoId;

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
          function (err2) {
            if (err2) {
              db.run('ROLLBACK');
              return res.status(500).json({ error: 'Error al guardar venta', detail: err2.message });
            }

            const ventaId = this.lastID;

            // =========================
            // ITEMS (ventas_items)
            // =========================
            const stmtItems = db.prepare(`
              INSERT INTO ventas_items
                (venta_id, producto_id, producto_nombre, cantidad, precio_unit, total)
              VALUES (?, ?, ?, ?, ?, ?)
            `);

            let itemInsertErrors = 0;
            let firstItemsErr = null;

            for (const item of items) {
              const tela = isTelaItem(item);
              const productoIdDB = tela ? null : Number(item.producto_id);

              const cantidad = Number(item.cantidad ?? 1);
              const precio = Number(item.precio_unitario ?? item.precio_unit ?? 0);

              const totalItem = Number.isFinite(Number(item.total))
                ? Number(item.total)
                : (Number.isFinite(Number(item.subtotal))
                    ? Number(item.subtotal)
                    : Number((cantidad * precio).toFixed(2)));

              stmtItems.run(
                [
                  ventaId,
                  productoIdDB,
                  String(item.producto_nombre || ''),
                  cantidad,
                  precio,
                  totalItem
                ],
                (e) => {
                  if (e) {
                    itemInsertErrors++;
                    if (!firstItemsErr) firstItemsErr = e.message;
                  }
                }
              );
            }

            stmtItems.finalize((eFinal) => {
              if (eFinal || itemInsertErrors > 0) {
                db.run('ROLLBACK');
                return res.status(500).json({
                  error: 'Error al guardar items',
                  detail: eFinal?.message || firstItemsErr || `Fallaron ${itemInsertErrors} inserts`
                });
              }

              // =========================
              // PAGOS (ventas_pagos)
              // - si existe turno_id, lo insertamos
              // =========================
              const sqlPago = hasTurnoId
                ? `INSERT INTO ventas_pagos (venta_id, turno_id, medio_pago, monto) VALUES (?, ?, ?, ?)`
                : `INSERT INTO ventas_pagos (venta_id, medio_pago, monto) VALUES (?, ?, ?)`;

              const stmtPagos = db.prepare(sqlPago);

              let pagosInsertErrors = 0;
              let firstPagosErr = null;

              for (const pago of pagosClean) {
                const medio = normalizeMedio(pago.medio_pago);
                if (!medio || !MEDIOS_ALLOWED.has(medio)) {
                  pagosInsertErrors++;
                  if (!firstPagosErr) firstPagosErr = `medio_pago inválido: ${String(pago.medio_pago)}`;
                  continue;
                }

                const monto = Number(pago.monto);

                const params = hasTurnoId
                  ? [ventaId, turno.id, medio, monto]
                  : [ventaId, medio, monto];

                stmtPagos.run(params, (ePago) => {
                  if (ePago) {
                    pagosInsertErrors++;
                    if (!firstPagosErr) firstPagosErr = ePago.message;
                  }
                });
              }

              stmtPagos.finalize((eFinalPago) => {
                if (eFinalPago || pagosInsertErrors > 0) {
                  db.run('ROLLBACK');
                  return res.status(500).json({
                    error: 'Error al registrar pagos',
                    detail: eFinalPago?.message || firstPagosErr || `Fallaron ${pagosInsertErrors} inserts`
                  });
                }

                db.run('COMMIT', (eCommit) => {
                  if (eCommit) {
                    db.run('ROLLBACK');
                    return res.status(500).json({ error: 'Error al confirmar transacción', detail: eCommit.message });
                  }

                  // Emit event post-commit
                  const fallbackVenta = {
                    id: ventaId,
                    fecha: null,
                    total: totalNum,
                    metodo_pago: metodoPagoFinal,
                    cliente_id: (cliente_id === null || cliente_id === undefined || cliente_id === '') ? null : Number(cliente_id),
                    cliente_nombre: String(cliente_nombre || 'Consumidor final')
                  };

                  db.get(`SELECT * FROM ventas WHERE id = ?`, [ventaId], (eGet, ventaRow) => {
                    if (eGet) {
                      console.error('[venta.created] No pude leer venta post-COMMIT:', eGet.message);
                    }

                    const v = ventaRow || fallbackVenta;

                    emitEvent('venta.created', {
                      venta: {
                        id: v.id,
                        fecha: formatFechaAR(v.fecha),
                        total: v.total,
                        metodo_pago: v.metodo_pago,
                        cliente_id: v.cliente_id,
                        cliente_nombre: v.cliente_nombre
                      }
                    }).catch((eEmit) => {
                      console.error('[emitEvent] venta.created failed:', eEmit?.message || eEmit);
                    });

                    return res.status(201).json({
                      id: ventaId,
                      metodo_pago: metodoPagoFinal,
                      total: totalNum
                    });
                  });
                });
              });
            });
          }
        );
      });
    });
  });
}

// ===============================
// PATCH /api/ventas/:id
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

    const totalNum = red(venta.total ?? 0);

    db.serialize(() => {
      db.run('BEGIN TRANSACTION');

      db.run(`UPDATE ventas SET metodo_pago = ? WHERE id = ?`, [nuevoMetodo, ventaId], (e1) => {
        if (e1) {
          db.run('ROLLBACK');
          return res.status(500).json({ error: 'Error al actualizar venta', detail: e1.message });
        }

        db.run(`DELETE FROM ventas_pagos WHERE venta_id = ?`, [ventaId], (e2) => {
          if (e2) {
            db.run('ROLLBACK');
            return res.status(500).json({ error: 'Error al borrar pagos anteriores', detail: e2.message });
          }

          detectVentasPagosSchema((_, schema) => {
            const hasTurnoId = !!schema?.hasTurnoId;

            if (hasTurnoId) {
              db.get(`SELECT id FROM caja_turnos WHERE estado = 'ABIERTO' ORDER BY id DESC LIMIT 1`, [], (eT, turno) => {
                const turnoId = turno?.id ?? null;

                db.run(
                  `INSERT INTO ventas_pagos (venta_id, turno_id, medio_pago, monto) VALUES (?, ?, ?, ?)`,
                  [ventaId, turnoId, nuevoMetodo, totalNum],
                  (e3) => {
                    if (e3) {
                      db.run('ROLLBACK');
                      return res.status(500).json({ error: 'Error al insertar pago nuevo', detail: e3.message });
                    }

                    db.run('COMMIT', (eC) => {
                      if (eC) {
                        db.run('ROLLBACK');
                        return res.status(500).json({ error: 'Error al confirmar transacción', detail: eC.message });
                      }

                      db.get(`SELECT * FROM ventas WHERE id = ?`, [ventaId], (eGet, updated) => {
                        if (eGet) return res.status(500).json({ error: 'Error al leer venta actualizada', detail: eGet.message });
                        return res.json(updated || { id: ventaId, metodo_pago: nuevoMetodo });
                      });
                    });
                  }
                );
              });
            } else {
              db.run(
                `INSERT INTO ventas_pagos (venta_id, medio_pago, monto) VALUES (?, ?, ?)`,
                [ventaId, nuevoMetodo, totalNum],
                (e3) => {
                  if (e3) {
                    db.run('ROLLBACK');
                    return res.status(500).json({ error: 'Error al insertar pago nuevo', detail: e3.message });
                  }

                  db.run('COMMIT', (eC) => {
                    if (eC) {
                      db.run('ROLLBACK');
                      return res.status(500).json({ error: 'Error al confirmar transacción', detail: eC.message });
                    }

                    db.get(`SELECT * FROM ventas WHERE id = ?`, [ventaId], (eGet, updated) => {
                      if (eGet) return res.status(500).json({ error: 'Error al leer venta actualizada', detail: eGet.message });
                      return res.json(updated || { id: ventaId, metodo_pago: nuevoMetodo });
                    });
                  });
                }
              );
            }
          });
        });
      });
    });
  });
}

// ===============================
// PATCH /api/ventas/:id/pagos
// ===============================
function patchVentaPagos(req, res) {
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

    detectVentasPagosSchema((_, schema) => {
      const hasTurnoId = !!schema?.hasTurnoId;

      db.serialize(() => {
        db.run('BEGIN TRANSACTION');

        db.run(`DELETE FROM ventas_pagos WHERE venta_id = ?`, [ventaId], (eDel) => {
          if (eDel) {
            db.run('ROLLBACK');
            return res.status(500).json({ error: 'Error al borrar pagos anteriores', detail: eDel.message });
          }

          const sqlIns = hasTurnoId
            ? `INSERT INTO ventas_pagos (venta_id, turno_id, medio_pago, monto) VALUES (?, ?, ?, ?)`
            : `INSERT INTO ventas_pagos (venta_id, medio_pago, monto) VALUES (?, ?, ?)`;

          const stmt = db.prepare(sqlIns);

          let insertErrors = 0;
          let firstErr = null;

          const insertAll = (turnoId) => {
            for (const p of pagosClean) {
              const medio = normalizeMedio(p.medio_pago);
              const monto = Number(p.monto);

              const params = hasTurnoId
                ? [ventaId, turnoId, medio, monto]
                : [ventaId, medio, monto];

              stmt.run(params, (eIns) => {
                if (eIns) {
                  insertErrors++;
                  if (!firstErr) firstErr = eIns.message;
                }
              });
            }

            stmt.finalize((eFin) => {
              if (eFin || insertErrors > 0) {
                db.run('ROLLBACK');
                return res.status(500).json({
                  error: 'Error al insertar pagos nuevos',
                  detail: eFin?.message || firstErr || `Fallaron ${insertErrors} inserts`
                });
              }

              db.run(`UPDATE ventas SET metodo_pago = ? WHERE id = ?`, [metodoPagoFinal, ventaId], (eUp) => {
                if (eUp) {
                  db.run('ROLLBACK');
                  return res.status(500).json({ error: 'Error al actualizar método de pago', detail: eUp.message });
                }

                db.run('COMMIT', (eCom) => {
                  if (eCom) {
                    db.run('ROLLBACK');
                    return res.status(500).json({ error: 'Error al confirmar transacción', detail: eCom.message });
                  }

                  db.get(`SELECT * FROM ventas WHERE id = ?`, [ventaId], (eV, v) => {
                    if (eV) return res.status(500).json({ error: 'Error al leer venta', detail: eV.message });

                    db.all(
                      `SELECT id, venta_id, medio_pago, monto
                       FROM ventas_pagos
                       WHERE venta_id = ?
                       ORDER BY id ASC`,
                      [ventaId],
                      (eP, pagosRows) => {
                        if (eP) return res.status(500).json({ error: 'Error al leer pagos', detail: eP.message });
                        return res.json({ venta: v, pagos: pagosRows || [] });
                      }
                    );
                  });
                });
              });
            });
          };

          if (hasTurnoId) {
            db.get(`SELECT id FROM caja_turnos WHERE estado = 'ABIERTO' ORDER BY id DESC LIMIT 1`, [], (eT, turno) => {
              const turnoId = turno?.id ?? null;
              insertAll(turnoId);
            });
          } else {
            insertAll(null);
          }
        });
      });
    });
  });
}

module.exports = {
  listVentas,
  getVentaById,
  getPagosVenta,
  createVenta,
  patchVentaMetodo,
  patchVentaPagos
};