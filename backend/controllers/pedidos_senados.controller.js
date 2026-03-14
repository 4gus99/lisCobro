// backend/controllers/pedidos_senados.controller.js
const db = require('../database');

function red(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

function normalizeStr(s) {
  return String(s ?? '').trim();
}

function normalizeUpper(s) {
  return normalizeStr(s).toUpperCase();
}

/**
 * Normaliza descuento_tipo para que quede alineado con ventas:
 * - 'ninguno'
 * - 'percent'
 * - 'fixed'
 *
 * Acepta variantes: NINGUNO, NONE, PERCENT, PORCENTAJE, FIJO, FIXED
 */
function normalizeDescuentoTipo(value) {
  const t = normalizeUpper(value || 'NINGUNO');

  if (!t || t === 'NINGUNO' || t === 'NONE') return 'ninguno';
  if (t === 'PERCENT' || t === 'PORCENTAJE' || t === '%') return 'percent';
  if (t === 'FIJO' || t === 'FIXED' || t === 'MONTO') return 'fixed';

  // fallback seguro
  return 'ninguno';
}

function calcTotales({ items, descuento_tipo, descuento_valor, sena }) {
  const subtotal = red(
    (items || []).reduce((acc, it) => acc + red(Number(it.total || 0)), 0)
  );

  const tipo = normalizeDescuentoTipo(descuento_tipo);
  const val = Number(descuento_valor || 0);

  let descMonto = 0;

  if (tipo === 'percent') {
    const pct = Math.max(0, Math.min(100, val));
    descMonto = red(subtotal * (pct / 100));
  } else if (tipo === 'fixed') {
    descMonto = red(Math.max(0, val));
  } else {
    descMonto = 0;
  }

  const total = red(Math.max(0, subtotal - descMonto));

  const senaNum = red(Math.max(0, Number(sena || 0)));
  const saldo = red(Math.max(0, total - senaNum));

  return {
    subtotal,
    descuento_tipo: tipo,
    descuento_valor: red(Math.max(0, val)),
    descuento_monto: descMonto,
    total,
    sena: senaNum,
    saldo
  };
}

// ===============================
// GET /api/pedidos-senados
// query:
//   q=texto (cliente)
//   estado=pendiente|listo|entregado|cancelado|TODOS
// ===============================
function listPedidos(req, res) {
  const q = normalizeStr(req.query.q);
  const estadoIn = normalizeUpper(req.query.estado || 'TODOS');

  const where = [];
  const params = [];

  if (q) {
    where.push('(cliente_nombre LIKE ?)');
    params.push(`%${q}%`);
  }

  if (estadoIn && estadoIn !== 'TODOS') {
    // Guardamos estado en minúscula => filtramos con LOWER para consistencia
    where.push('(LOWER(estado) = ?)');
    params.push(estadoIn.toLowerCase());
  }

  const sql = `
    SELECT
      id, cliente_id, cliente_nombre, fecha,
      subtotal, descuento_tipo, descuento_valor, descuento_monto,
      total, sena, saldo, fecha_retiro, estado, notas
    FROM pedidos_senados
    ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
    ORDER BY id DESC
    LIMIT 100
  `;

  db.all(sql, params, (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    return res.json(rows || []);
  });
}

// ===============================
// GET /api/pedidos-senados/:id
// ===============================
function getPedidoById(req, res) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'id inválido' });

  db.get(
    `SELECT * FROM pedidos_senados WHERE id = ?`,
    [id],
    (err, pedido) => {
      if (err) return res.status(500).json({ error: err.message });
      if (!pedido) return res.status(404).json({ error: 'Pedido no encontrado' });

      db.all(
        `SELECT * FROM pedidos_senados_items WHERE pedido_id = ? ORDER BY id ASC`,
        [id],
        (err2, items) => {
          if (err2) return res.status(500).json({ error: err2.message });
          return res.json({ ...pedido, items: items || [] });
        }
      );
    }
  );
}

// ===============================
// POST /api/pedidos-senados
// body:
// {
//   cliente_id?, cliente_nombre?,
//   fecha_retiro?, notas?,
//   descuento_tipo?, descuento_valor?,
//   sena?,
//   items: [{producto_id?, producto_nombre, cantidad, precio_unit, total}]
// }
// ===============================
function createPedido(req, res) {
  const body = req.body || {};

  const rawClienteId = body.cliente_id;
  const cliente_id = (rawClienteId === null || rawClienteId === undefined || rawClienteId === '')
    ? null
    : Number(rawClienteId);

  const cliente_nombre = normalizeStr(body.cliente_nombre || 'Consumidor final');

  const fecha_retiro = normalizeStr(body.fecha_retiro || '');
  const notas = normalizeStr(body.notas || '');

  const itemsIn = Array.isArray(body.items) ? body.items : [];
  if (itemsIn.length === 0) return res.status(400).json({ error: 'items requerido' });

  // Normalizar items
  const items = itemsIn.map(it => {
    const producto_id = (it.producto_id === null || it.producto_id === undefined || it.producto_id === '')
      ? null
      : Number(it.producto_id);

    const producto_nombre = normalizeStr(it.producto_nombre || '');
    const cantidad = red(Math.max(0, Number(it.cantidad || 0)));
    const precio_unit = red(Math.max(0, Number(it.precio_unit || 0)));
    const total = red(Math.max(0, Number(it.total || (cantidad * precio_unit))));

    return { producto_id, producto_nombre, cantidad, precio_unit, total };
  }).filter(it => {
    if (!(it.cantidad > 0)) return false;
    if (!it.producto_nombre && (it.producto_id === null || !Number.isFinite(it.producto_id))) return false;
    if (!Number.isFinite(it.precio_unit) || it.precio_unit < 0) return false;
    if (!Number.isFinite(it.total) || it.total < 0) return false;
    return true;
  });

  if (items.length === 0) return res.status(400).json({ error: 'items inválidos' });

  const descuento_tipo = body.descuento_tipo || 'ninguno';
  const descuento_valor = body.descuento_valor || 0;
  const sena = body.sena || 0;

  const tot = calcTotales({ items, descuento_tipo, descuento_valor, sena });

  if (tot.sena > tot.total) {
    return res.status(400).json({
      error: 'La seña no puede ser mayor al total',
      total: tot.total,
      sena: tot.sena
    });
  }

  const sqlPedido = `
    INSERT INTO pedidos_senados (
      cliente_id, cliente_nombre,
      subtotal, descuento_tipo, descuento_valor, descuento_monto,
      total, sena, saldo,
      fecha_retiro, estado, notas,
      updated_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pendiente', ?, CURRENT_TIMESTAMP)
  `;

  db.serialize(() => {
    db.run('BEGIN TRANSACTION');

    db.run(
      sqlPedido,
      [
        (Number.isFinite(cliente_id) && cliente_id > 0) ? cliente_id : null,
        cliente_nombre,
        tot.subtotal,
        tot.descuento_tipo,
        tot.descuento_valor,
        tot.descuento_monto,
        tot.total,
        tot.sena,
        tot.saldo,
        fecha_retiro || null,
        notas || null
      ],
      function onInsert(err) {
        if (err) {
          db.run('ROLLBACK');
          return res.status(500).json({ error: err.message });
        }

        const pedidoId = this.lastID;

        const stmt = db.prepare(`
          INSERT INTO pedidos_senados_items (
            pedido_id, producto_id, producto_nombre,
            cantidad, precio_unit, total
          ) VALUES (?, ?, ?, ?, ?, ?)
        `);

        let insertErrors = 0;
        let firstInsertError = null;

        for (const it of items) {
          stmt.run(
            [pedidoId, it.producto_id || null, it.producto_nombre, it.cantidad, it.precio_unit, it.total],
            (err2) => {
              if (err2) {
                insertErrors++;
                if (!firstInsertError) firstInsertError = err2.message;
              }
            }
          );
        }

        stmt.finalize((err2) => {
          if (err2 || insertErrors > 0) {
            db.run('ROLLBACK');
            return res.status(500).json({
              error: 'Error al guardar items del pedido',
              detail: err2?.message || firstInsertError || `Fallaron ${insertErrors} inserts`
            });
          }

          db.run('COMMIT', (err3) => {
            if (err3) {
              db.run('ROLLBACK');
              return res.status(500).json({ error: 'Error al confirmar transacción', detail: err3.message });
            }

            // ✅ consistencia: crear => 201
            return res.status(201).json({ ok: true, id: pedidoId });
          });
        });
      }
    );
  });
}

// ===============================
// PATCH /api/pedidos-senados/:id/estado
// body: { estado: 'pendiente'|'listo'|'entregado'|'cancelado' }
// ===============================
function patchEstado(req, res) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'id inválido' });

  const estado = normalizeUpper(req.body?.estado);
  const allowed = new Set(['PENDIENTE', 'LISTO', 'ENTREGADO', 'CANCELADO']);

  if (!allowed.has(estado)) {
    return res.status(400).json({ error: 'estado inválido' });
  }

  db.run(
    `UPDATE pedidos_senados SET estado = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
    [estado.toLowerCase(), id],
    function (err) {
      if (err) return res.status(500).json({ error: err.message });
      if (this.changes === 0) return res.status(404).json({ error: 'Pedido no encontrado' });
      return res.json({ ok: true });
    }
  );
}

module.exports = {
  listPedidos,
  getPedidoById,
  createPedido,
  patchEstado
};