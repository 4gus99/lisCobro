// backend/controllers/caja.controller.js
const db = require('../database');
const {
  requireTipoTurno,
  requirePositiveNumber,
  optionalNumber,
  requireNonEmptyString
} = require('../utils/validators');

function isoNow() {
  return new Date().toISOString();
}

// Usamos SOLO ventas.fecha (en tu DB actual NO existe ventas.created_at)
function ventaFechaExpr() {
  return `ventas.fecha`;
}

// ===============================
// HELPERS SQL
// ===============================
function pagoSumSubqueryForTurno(extraWhereSql = '') {
  return `
    COALESCE((
      SELECT SUM(vp.monto)
      FROM ventas_pagos vp
      JOIN ventas v ON v.id = vp.venta_id
      WHERE v.fecha >= ct.fecha_apertura
        AND v.fecha <= COALESCE(ct.fecha_cierre, datetime('now'))
        ${extraWhereSql}
    ), 0)
  `;
}

// ===============================
// GET /api/caja/turno-abierto
// ===============================
function getTurnoAbierto(req, res) {
  db.get(
    `SELECT * FROM caja_turnos WHERE estado = 'ABIERTO' ORDER BY id DESC LIMIT 1`,
    [],
    (err, row) => {
      if (err) {
        return res.status(500).json({
          error: 'Error al consultar turno',
          detail: err.message
        });
      }
      res.json(row || null);
    }
  );
}

// ===============================
// GET /api/caja/turno-activo
// Alias común (frontend viejo/nuevo)
// ===============================
function getTurnoActivo(req, res) {
  return getTurnoAbierto(req, res);
}

// ===============================
// POST /api/caja/abrir
// body: { tipo_turno, monto_inicial }
// DB REAL usa monto_inicial
// ===============================
function abrirCaja(req, res) {
  const tipoRes = requireTipoTurno(req.body?.tipo_turno);
  if (!tipoRes.ok) return res.status(400).json({ error: tipoRes.error });

  const montoInicial = optionalNumber(req.body?.monto_inicial, 0);

  db.get(
    `SELECT id FROM caja_turnos WHERE estado = 'ABIERTO' LIMIT 1`,
    [],
    (err, row) => {
      if (err) {
        return res.status(500).json({
          error: 'Error al verificar turno',
          detail: err.message
        });
      }

      if (row) {
        return res.status(400).json({ error: 'Ya existe un turno abierto' });
      }

      db.run(
        `
        INSERT INTO caja_turnos (tipo_turno, monto_inicial, estado, fecha_apertura)
        VALUES (?, ?, 'ABIERTO', datetime('now'))
        `,
        [tipoRes.value, montoInicial],
        function (err2) {
          if (err2) {
            return res.status(500).json({
              error: 'Error al abrir caja',
              detail: err2.message
            });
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
// Turno ABIERTO:
// - totales por medio por rango de fecha del turno
// - ventas por rango
// - egresos por turno_id (caja_egresos + caja_movimientos legacy)
// ===============================
function getResumenTurnoAbierto(req, res) {
  db.get(
    `SELECT * FROM caja_turnos WHERE estado = 'ABIERTO' ORDER BY id DESC LIMIT 1`,
    [],
    (err, turno) => {
      if (err) {
        return res.status(500).json({
          error: 'Error al obtener turno',
          detail: err.message
        });
      }

      if (!turno) {
        return res.status(404).json({ error: 'No hay turno de caja abierto' });
      }

      const turnoId = turno.id;
      const desde = turno.fecha_apertura;
      const hasta = isoNow();

      db.all(
        `
        SELECT vp.medio_pago, COALESCE(SUM(vp.monto), 0) AS total
        FROM ventas_pagos vp
        JOIN ventas ON ventas.id = vp.venta_id
        WHERE ${ventaFechaExpr()} >= ?
          AND ${ventaFechaExpr()} <= ?
        GROUP BY vp.medio_pago
        ORDER BY vp.medio_pago ASC
        `,
        [desde, hasta],
        (err2, pagos) => {
          if (err2) {
            return res.status(500).json({
              error: 'Error al calcular pagos',
              detail: err2.message
            });
          }

          db.all(
            `
            SELECT id, ${ventaFechaExpr()} AS fecha, cliente_nombre, total, metodo_pago
            FROM ventas
            WHERE ${ventaFechaExpr()} >= ?
              AND ${ventaFechaExpr()} <= ?
            ORDER BY ${ventaFechaExpr()} DESC
            `,
            [desde, hasta],
            (err3, ventas) => {
              if (err3) {
                return res.status(500).json({
                  error: 'Error al listar ventas',
                  detail: err3.message
                });
              }

              db.get(
                `
                SELECT
                  COALESCE((
                    SELECT SUM(monto)
                    FROM caja_egresos
                    WHERE turno_id = ?
                  ), 0)
                  +
                  COALESCE((
                    SELECT SUM(monto)
                    FROM caja_movimientos
                    WHERE turno_id = ?
                      AND UPPER(tipo) = 'EGRESO'
                  ), 0) AS total_egresos
                `,
                [turnoId, turnoId],
                (err4, rowEgresos) => {
                  if (err4) {
                    return res.status(500).json({
                      error: 'Error al calcular egresos',
                      detail: err4.message
                    });
                  }

                  res.json({
                    turno: {
                      id: turno.id,
                      tipo_turno: turno.tipo_turno,
                      fecha_apertura: turno.fecha_apertura,
                      monto_inicial: turno.monto_inicial ?? 0
                    },
                    totales_por_medio: pagos || [],
                    ventas: ventas || [],
                    total_egresos: rowEgresos?.total_egresos || 0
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
// DB REAL NO tiene monto_cierre -> solo setea estado + fecha_cierre
// ===============================
function cerrarCaja(req, res) {
  db.get(
    `SELECT * FROM caja_turnos WHERE estado = 'ABIERTO' ORDER BY id DESC LIMIT 1`,
    [],
    (err, turno) => {
      if (err) {
        return res.status(500).json({
          error: 'Error al obtener turno',
          detail: err.message
        });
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
        function (err2) {
          if (err2) {
            return res.status(500).json({
              error: 'Error al cerrar caja',
              detail: err2.message
            });
          }

          res.json({
            ok: true,
            turno_id: turno.id,
            fecha_cierre: isoNow()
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
    `SELECT id FROM caja_turnos WHERE estado = 'ABIERTO' ORDER BY id DESC LIMIT 1`,
    [],
    (err, turno) => {
      if (err) {
        return res.status(500).json({
          error: 'Error al obtener turno',
          detail: err.message
        });
      }

      if (!turno) {
        return res.status(400).json({ error: 'No hay turno de caja abierto' });
      }

      db.run(
        `
        INSERT INTO caja_egresos (turno_id, concepto, monto, fecha)
        VALUES (?, ?, ?, datetime('now'))
        `,
        [turno.id, motivoRes.value, montoRes.value],
        function (err2) {
          if (err2) {
            return res.status(500).json({
              error: 'Error al registrar egreso',
              detail: err2.message
            });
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
// GET /api/caja/turnos
// Devuelve turnos enriquecidos para dashboard:
// - cantidad_ventas
// - total_turno
// - total_egresos
// - ticket_promedio
// - totales por medio
// - medio_mas_usado
// - diferencia (0 por ahora)
// ===============================
function listTurnos(req, res) {
  const sql = `
    SELECT
      ct.id,
      ct.tipo_turno,
      ct.monto_inicial,
      ct.fecha_apertura,
      ct.fecha_cierre,
      ct.estado,

      COALESCE((
        SELECT COUNT(*)
        FROM ventas v
        WHERE v.fecha >= ct.fecha_apertura
          AND v.fecha <= COALESCE(ct.fecha_cierre, datetime('now'))
      ), 0) AS cantidad_ventas,

      COALESCE((
        SELECT SUM(v.total)
        FROM ventas v
        WHERE v.fecha >= ct.fecha_apertura
          AND v.fecha <= COALESCE(ct.fecha_cierre, datetime('now'))
      ), 0) AS total_turno,

      (
        COALESCE((
          SELECT SUM(e.monto)
          FROM caja_egresos e
          WHERE e.turno_id = ct.id
        ), 0)
        +
        COALESCE((
          SELECT SUM(m.monto)
          FROM caja_movimientos m
          WHERE m.turno_id = ct.id
            AND UPPER(m.tipo) = 'EGRESO'
        ), 0)
      ) AS total_egresos,

      ${pagoSumSubqueryForTurno(`AND UPPER(vp.medio_pago) = 'EFECTIVO'`)} AS total_efectivo,
      ${pagoSumSubqueryForTurno(`AND UPPER(vp.medio_pago) = 'DEBITO'`)} AS total_debito,
      ${pagoSumSubqueryForTurno(`AND UPPER(vp.medio_pago) = 'CREDITO'`)} AS total_credito,
      ${pagoSumSubqueryForTurno(`AND UPPER(vp.medio_pago) = 'TRANSFERENCIA'`)} AS total_transferencia,
      ${pagoSumSubqueryForTurno(`AND UPPER(vp.medio_pago) IN ('QR', 'MP', 'MERCADOPAGO', 'MERCADO_PAGO', 'MERCADO PAGO')`)} AS total_qr,

      CASE
        WHEN ${pagoSumSubqueryForTurno(`AND UPPER(vp.medio_pago) = 'EFECTIVO'`)} >= ${pagoSumSubqueryForTurno(`AND UPPER(vp.medio_pago) = 'DEBITO'`)}
         AND ${pagoSumSubqueryForTurno(`AND UPPER(vp.medio_pago) = 'EFECTIVO'`)} >= ${pagoSumSubqueryForTurno(`AND UPPER(vp.medio_pago) = 'CREDITO'`)}
         AND ${pagoSumSubqueryForTurno(`AND UPPER(vp.medio_pago) = 'EFECTIVO'`)} >= ${pagoSumSubqueryForTurno(`AND UPPER(vp.medio_pago) = 'TRANSFERENCIA'`)}
         AND ${pagoSumSubqueryForTurno(`AND UPPER(vp.medio_pago) = 'EFECTIVO'`)} >= ${pagoSumSubqueryForTurno(`AND UPPER(vp.medio_pago) IN ('QR', 'MP', 'MERCADOPAGO', 'MERCADO_PAGO', 'MERCADO PAGO')`)}
        THEN 'EFECTIVO'

        WHEN ${pagoSumSubqueryForTurno(`AND UPPER(vp.medio_pago) = 'DEBITO'`)} >= ${pagoSumSubqueryForTurno(`AND UPPER(vp.medio_pago) = 'CREDITO'`)}
         AND ${pagoSumSubqueryForTurno(`AND UPPER(vp.medio_pago) = 'DEBITO'`)} >= ${pagoSumSubqueryForTurno(`AND UPPER(vp.medio_pago) = 'TRANSFERENCIA'`)}
         AND ${pagoSumSubqueryForTurno(`AND UPPER(vp.medio_pago) = 'DEBITO'`)} >= ${pagoSumSubqueryForTurno(`AND UPPER(vp.medio_pago) IN ('QR', 'MP', 'MERCADOPAGO', 'MERCADO_PAGO', 'MERCADO PAGO')`)}
        THEN 'DEBITO'

        WHEN ${pagoSumSubqueryForTurno(`AND UPPER(vp.medio_pago) = 'CREDITO'`)} >= ${pagoSumSubqueryForTurno(`AND UPPER(vp.medio_pago) = 'TRANSFERENCIA'`)}
         AND ${pagoSumSubqueryForTurno(`AND UPPER(vp.medio_pago) = 'CREDITO'`)} >= ${pagoSumSubqueryForTurno(`AND UPPER(vp.medio_pago) IN ('QR', 'MP', 'MERCADOPAGO', 'MERCADO_PAGO', 'MERCADO PAGO')`)}
        THEN 'CREDITO'

        WHEN ${pagoSumSubqueryForTurno(`AND UPPER(vp.medio_pago) = 'TRANSFERENCIA'`)} >= ${pagoSumSubqueryForTurno(`AND UPPER(vp.medio_pago) IN ('QR', 'MP', 'MERCADOPAGO', 'MERCADO_PAGO', 'MERCADO PAGO')`)}
        THEN 'TRANSFERENCIA'

        WHEN (
          ${pagoSumSubqueryForTurno(`AND UPPER(vp.medio_pago) = 'EFECTIVO'`)}
          + ${pagoSumSubqueryForTurno(`AND UPPER(vp.medio_pago) = 'DEBITO'`)}
          + ${pagoSumSubqueryForTurno(`AND UPPER(vp.medio_pago) = 'CREDITO'`)}
          + ${pagoSumSubqueryForTurno(`AND UPPER(vp.medio_pago) = 'TRANSFERENCIA'`)}
          + ${pagoSumSubqueryForTurno(`AND UPPER(vp.medio_pago) IN ('QR', 'MP', 'MERCADOPAGO', 'MERCADO_PAGO', 'MERCADO PAGO')`)}
        ) = 0
        THEN 'SIN DATOS'

        ELSE 'QR'
      END AS medio_mas_usado,

      CASE
        WHEN COALESCE((
          SELECT COUNT(*)
          FROM ventas v
          WHERE v.fecha >= ct.fecha_apertura
            AND v.fecha <= COALESCE(ct.fecha_cierre, datetime('now'))
        ), 0) > 0
        THEN ROUND(
          COALESCE((
            SELECT SUM(v.total)
            FROM ventas v
            WHERE v.fecha >= ct.fecha_apertura
              AND v.fecha <= COALESCE(ct.fecha_cierre, datetime('now'))
          ), 0)
          /
          COALESCE((
            SELECT COUNT(*)
            FROM ventas v
            WHERE v.fecha >= ct.fecha_apertura
              AND v.fecha <= COALESCE(ct.fecha_cierre, datetime('now'))
          ), 0),
          2
        )
        ELSE 0
      END AS ticket_promedio,

      0 AS diferencia

    FROM caja_turnos ct
    ORDER BY ct.id DESC
  `;

  db.all(sql, [], (err, turnos) => {
    if (err) {
      return res.status(500).json({
        error: 'Error al listar turnos',
        detail: err.message
      });
    }

    res.json(turnos || []);
  });
}

module.exports = {
  getTurnoAbierto,
  getTurnoActivo,
  abrirCaja,
  getResumenTurnoAbierto,
  cerrarCaja,
  registrarEgreso,
  listTurnos
};