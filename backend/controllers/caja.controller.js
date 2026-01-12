// backend/controllers/caja.controller.js
const db = require('../database');
const {
  parseIdParam,
  requireTipoTurno,
  requirePositiveNumber,
  optionalNumber,
  requireNonEmptyString
} = require('../utils/validators');

// ===============================
// GET /api/caja/turno-abierto
// ===============================
function getTurnoAbierto(req, res) {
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
}

// ===============================
// POST /api/caja/abrir
// body: { tipo_turno, monto_inicial }
// ===============================
function abrirCaja(req, res) {
  const tipoRes = requireTipoTurno(req.body?.tipo_turno);
  if (!tipoRes.ok) return res.status(400).json({ error: tipoRes.error });

  // monto_inicial puede ser 0 (apertura sin efectivo)
  const montoInicial = optionalNumber(req.body?.monto_inicial, 0);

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

      db.run(
        `
        INSERT INTO caja_turnos (tipo_turno, monto_inicial)
        VALUES (?, ?)
        `,
        [tipoRes.value, montoInicial],
        function (err) {
          if (err) {
            return res.status(500).json({ error: 'Error al abrir caja', detail: err.message });
          }

          res.status(201).json({
            id: this.lastID,
            tipo_turno: tipoRes.value,
            monto_inicial: montoInicial,
            estado: 'ABIERTO'
          });
        }
      );
    }
  );
}

// ===============================
// GET /api/caja/resumen
// Resumen de caja (turno abierto)
// ===============================
function getResumenTurnoAbierto(req, res) {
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

                  const totalEgresos = rowEgresos?.total_egresos || 0;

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
}

// ===============================
// POST /api/caja/cerrar
// ===============================
function cerrarCaja(req, res) {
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
}

// ===============================
// POST /api/caja/egreso
// body: { monto, motivo }
// ===============================
function registrarEgreso(req, res) {
  const montoRes = requirePositiveNumber(req.body?.monto, 'monto');
  if (!montoRes.ok) return res.status(400).json({ error: montoRes.error });

  const motivoRes = requireNonEmptyString(req.body?.motivo, 'motivo');
  if (!motivoRes.ok) return res.status(400).json({ error: motivoRes.error });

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

      db.run(
        `
        INSERT INTO caja_movimientos (turno_id, tipo, monto, motivo)
        VALUES (?, 'EGRESO', ?, ?)
        `,
        [turno.id, montoRes.value, motivoRes.value],
        function (err) {
          if (err) {
            return res.status(500).json({ error: 'Error al registrar egreso', detail: err.message });
          }

          res.status(201).json({
            ok: true,
            egreso_id: this.lastID,
            turno_id: turno.id,
            monto: montoRes.value,
            motivo: motivoRes.value
          });
        }
      );
    }
  );
}

// ===============================
// GET /api/caja/movimientos/activo
// ===============================
function getMovimientosTurnoActivo(req, res) {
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
}

// ===============================
// GET /api/caja/turnos
// ===============================
function listTurnos(req, res) {
  db.all(
    `SELECT id, tipo_turno, monto_inicial, fecha_apertura, fecha_cierre, estado
     FROM caja_turnos
     ORDER BY id DESC`,
    [],
    (err, turnos) => {
      if (err) {
        return res.status(500).json({ error: 'Error al listar turnos', detail: err.message });
      }
      res.json(turnos || []);
    }
  );
}

// ===============================
// GET /api/caja/resumen/:turnoId
// ===============================
function getResumenPorTurnoId(req, res) {
  const idRes = parseIdParam(req, 'turnoId');
  if (!idRes.ok) return res.status(400).json({ error: idRes.error });

  const turnoId = idRes.value;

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
}

// ===============================
// GET /api/caja/__debug
// ===============================
function debugCaja(req, res) {
  res.json({ ok: true, ruta: '/api/caja/__debug' });
}

module.exports = {
  getTurnoAbierto,
  abrirCaja,
  getResumenTurnoAbierto,
  cerrarCaja,
  registrarEgreso,
  getMovimientosTurnoActivo,
  listTurnos,
  getResumenPorTurnoId,
  debugCaja
};
