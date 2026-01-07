const express = require('express');
const router = express.Router();
const db = require('../database');

/**
 * GET /api/caja/turno-abierto
 * Devuelve el turno actualmente abierto (si existe)
 */
router.get('/turno-abierto', (req, res) => {
  db.get(
    `SELECT * FROM caja_turnos WHERE estado = 'ABIERTO' LIMIT 1`,
    [],
    (err, row) => {
      if (err) {
        return res.status(500).json({ error: 'Error al consultar turno', detail: err.message });
      }
      res.json(row || null);
    }
  );
});

/**
 * POST /api/caja/abrir
 * Abre un turno de caja
 * body: { tipo_turno, monto_inicial }
 */
router.post('/abrir', (req, res) => {
  const { tipo_turno, monto_inicial } = req.body;

  if (!tipo_turno || !['TARDE', 'NOCHE'].includes(tipo_turno)) {
    return res.status(400).json({ error: 'tipo_turno debe ser TARDE o NOCHE' });
  }

  const monto = Number(monto_inicial || 0);

  // Verificar que no haya otro turno abierto
  db.get(
    `SELECT id FROM caja_turnos WHERE estado = 'ABIERTO'`,
    [],
    (err, row) => {
      if (err) {
        return res.status(500).json({ error: 'Error al verificar turno', detail: err.message });
      }

      if (row) {
        return res.status(400).json({ error: 'Ya existe un turno abierto' });
      }

      // Abrir turno
      db.run(
        `
        INSERT INTO caja_turnos (tipo_turno, monto_inicial)
        VALUES (?, ?)
        `,
        [tipo_turno, monto],
        function (err) {
          if (err) {
            return res.status(500).json({ error: 'Error al abrir caja', detail: err.message });
          }

          res.status(201).json({
            id: this.lastID,
            tipo_turno,
            monto_inicial: monto,
            estado: 'ABIERTO'
          });
        }
      );
    }
  );
});

// ===============================
// Resumen de caja (turno abierto)
// ===============================
router.get('/resumen', (req, res) => {
  // 1) Obtener turno abierto
  db.get(
    `SELECT * FROM caja_turnos WHERE estado = 'ABIERTO' LIMIT 1`,
    [],
    (err, turno) => {
      if (err) {
        return res.status(500).json({ error: 'Error al obtener turno', detail: err.message });
      }

      if (!turno) {
        return res.status(404).json({ error: 'No hay turno de caja abierto' });
      }

      const turnoId = turno.id;

      // 2) Totales por medio de pago (VENTAS)
      db.all(
        `
        SELECT medio_pago, SUM(monto) as total
        FROM ventas_pagos
        WHERE turno_id = ?
        GROUP BY medio_pago
        `,
        [turnoId],
        (err, pagos) => {
          if (err) {
            return res.status(500).json({ error: 'Error al calcular pagos', detail: err.message });
          }

          // 3) Ventas del turno
          db.all(
            `
            SELECT id, fecha, cliente_nombre, total
            FROM ventas
            WHERE id IN (
              SELECT venta_id FROM ventas_pagos WHERE turno_id = ?
            )
            ORDER BY fecha DESC
            `,
            [turnoId],
            (err, ventas) => {
              if (err) {
                return res.status(500).json({ error: 'Error al listar ventas', detail: err.message });
              }

              // 4) Total de EGRESOS del turno
              db.get(
                `
                SELECT COALESCE(SUM(monto), 0) AS total_egresos
                FROM caja_movimientos
                WHERE turno_id = ?
                  AND tipo = 'EGRESO'
                `,
                [turnoId],
                (err, rowEgresos) => {
                  if (err) {
                    return res.status(500).json({ error: 'Error al calcular egresos', detail: err.message });
                  }

                  const totalEgresos = rowEgresos.total_egresos || 0;

                  // RESPUESTA FINAL
                  res.json({
                    turno: {
                      id: turno.id,
                      tipo_turno: turno.tipo_turno,
                      fecha_apertura: turno.fecha_apertura,
                      monto_inicial: turno.monto_inicial
                    },
                    totales_por_medio: pagos,
                    ventas,
                    total_egresos: totalEgresos
                  });
                }
              );
            }
          );
        }
      );
    }
  );
});


// ===============================
// Cerrar caja (turno abierto)
// ===============================
router.post('/cerrar', (req, res) => {
  // 1) Obtener turno abierto
  db.get(
    `SELECT * FROM caja_turnos WHERE estado = 'ABIERTO' LIMIT 1`,
    [],
    (err, turno) => {
      if (err) {
        return res.status(500).json({ error: 'Error al obtener turno', detail: err.message });
      }

      if (!turno) {
        return res.status(400).json({ error: 'No hay un turno de caja abierto' });
      }

      // 2) Cerrar turno
      db.run(
        `
        UPDATE caja_turnos
        SET estado = 'CERRADO',
            fecha_cierre = datetime('now')
        WHERE id = ?
        `,
        [turno.id],
        function (err) {
          if (err) {
            return res.status(500).json({ error: 'Error al cerrar caja', detail: err.message });
          }

          res.json({
            ok: true,
            turno_id: turno.id,
            fecha_cierre: new Date().toISOString()
          });
        }
      );
    }
  );
});

// ===============================
// Registrar EGRESO de caja
// ===============================
router.post('/egreso', (req, res) => {
  const { monto, motivo } = req.body;

  const montoNum = Number(monto);

  // Validaciones básicas
  if (!montoNum || montoNum <= 0) {
    return res.status(400).json({ error: 'El monto debe ser mayor a 0' });
  }

  if (!motivo || String(motivo).trim().length === 0) {
    return res.status(400).json({ error: 'El motivo es obligatorio' });
  }

  // 1) Obtener turno ABIERTO
  db.get(
    `SELECT id FROM caja_turnos WHERE estado = 'ABIERTO' LIMIT 1`,
    [],
    (err, turno) => {
      if (err) {
        return res.status(500).json({ error: 'Error al obtener turno', detail: err.message });
      }

      if (!turno) {
        return res.status(400).json({ error: 'No hay turno de caja abierto' });
      }

      // 2) Insertar egreso
      db.run(
        `
        INSERT INTO caja_movimientos (turno_id, tipo, monto, motivo)
        VALUES (?, 'EGRESO', ?, ?)
        `,
        [turno.id, montoNum, motivo.trim()],
        function (err) {
          if (err) {
            return res.status(500).json({ error: 'Error al registrar egreso', detail: err.message });
          }

          res.status(201).json({
            ok: true,
            egreso_id: this.lastID,
            turno_id: turno.id,
            monto: montoNum,
            motivo: motivo.trim()
          });
        }
      );
    }
  );
});

// ===============================
// Movimientos del turno ABIERTO
// ===============================
router.get('/movimientos/activo', (req, res) => {
  // 1) Obtener turno abierto
  db.get(
    `SELECT id, tipo_turno, monto_inicial, fecha_apertura, fecha_cierre, estado
     FROM caja_turnos
     WHERE estado = 'ABIERTO'
     LIMIT 1`,
    [],
    (err, turno) => {
      if (err) {
        return res.status(500).json({ error: 'Error al obtener turno', detail: err.message });
      }

      if (!turno) {
        return res.status(404).json({ error: 'No hay turno de caja abierto' });
      }

      // 2) Obtener movimientos de ese turno
      db.all(
        `SELECT id, turno_id, tipo, monto, motivo, fecha
         FROM caja_movimientos
         WHERE turno_id = ?
         ORDER BY datetime(fecha) DESC, id DESC`,
        [turno.id],
        (err, movimientos) => {
          if (err) {
            return res.status(500).json({ error: 'Error al listar movimientos', detail: err.message });
          }

          res.json({
            turno,
            movimientos
          });
        }
      );
    }
  );
});


// ===============================
// Historial de turnos de caja
// ===============================
router.get('/turnos', (req, res) => {
  db.all(
    `SELECT id, tipo_turno, monto_inicial, fecha_apertura, fecha_cierre, estado
     FROM caja_turnos
     ORDER BY id DESC`,
    [],
    (err, turnos) => {
      if (err) {
        return res.status(500).json({ error: 'Error al listar turnos', detail: err.message });
      }
      res.json(turnos);
    }
  );
});

// ===============================
// Resumen por turno_id (histórico)
// ===============================
router.get('/resumen/:turnoId', (req, res) => {
  const turnoId = Number(req.params.turnoId);
  if (!turnoId) return res.status(400).json({ error: 'turnoId inválido' });

  db.get(
    `SELECT id, tipo_turno, monto_inicial, fecha_apertura, fecha_cierre, estado
     FROM caja_turnos
     WHERE id = ?`,
    [turnoId],
    (err, turno) => {
      if (err) return res.status(500).json({ error: 'Error al obtener turno', detail: err.message });
      if (!turno) return res.status(404).json({ error: 'Turno no encontrado' });

      db.all(
        `
        SELECT medio_pago, SUM(monto) as total
        FROM ventas_pagos
        WHERE turno_id = ?
        GROUP BY medio_pago
        `,
        [turnoId],
        (err, totales) => {
          if (err) return res.status(500).json({ error: 'Error al calcular pagos', detail: err.message });

          db.all(
            `
            SELECT id, fecha, cliente_nombre, total
            FROM ventas
            WHERE id IN (SELECT venta_id FROM ventas_pagos WHERE turno_id = ?)
            ORDER BY fecha DESC
            `,
            [turnoId],
            (err, ventas) => {
              if (err) return res.status(500).json({ error: 'Error al listar ventas', detail: err.message });

              res.json({ turno, totales_por_medio: totales, ventas });
            }
          );
        }
      );
    }
  );
});

// DEBUG: confirmar que el router de caja está cargado
router.get('/__debug', (req, res) => {
  res.json({ ok: true, ruta: '/api/caja/__debug' });
});

module.exports = router;