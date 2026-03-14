// backend/controllers/webhooks.controller.js
const db = require('../database');
const {
  safeJsonParse,
  toBoolInt,
  isValidUrl,
  normalizeEvents,
  nowIso
} = require('../utils/webhooks.utils');

const { emitEvent } = require('../utils/webhooks.emitter');

// -------------------------------
// GET /api/webhooks
// -------------------------------
function listWebhooks(req, res) {
  db.all(
    // ✅ no traemos "secret" en listados
    `SELECT id, name, url, enabled, events_json, sign_enabled, created_at, updated_at
     FROM webhooks
     ORDER BY id DESC`,
    [],
    (err, rows) => {
      if (err) {
        console.error('[webhooks] list error:', err);
        return res.status(500).json({ error: 'Error al listar webhooks' });
      }

      const data = (rows || []).map(r => ({
        id: r.id,
        name: r.name,
        url: r.url,
        enabled: !!r.enabled,
        events: safeJsonParse(r.events_json, []),
        sign_enabled: !!r.sign_enabled,
        // no sabemos si hay secret si no lo leemos; pero UI solo necesita máscara si sign_enabled
        secret_masked: r.sign_enabled ? '********' : '',
        created_at: r.created_at,
        updated_at: r.updated_at
      }));

      res.json(data);
    }
  );
}

// -------------------------------
// POST /api/webhooks
// -------------------------------
function createWebhook(req, res) {
  const name = String(req.body?.name || '').trim();
  const url = String(req.body?.url || '').trim();
  const enabled = req.body?.enabled != null ? !!req.body.enabled : true;
  const signEnabled = !!req.body?.sign_enabled;
  const secret = String(req.body?.secret || '').trim();
  const events = normalizeEvents(req.body?.events);

  if (!name || name.length < 2) return res.status(400).json({ error: 'Nombre inválido' });
  if (!isValidUrl(url)) return res.status(400).json({ error: 'URL inválida' });
  if (!events.length) return res.status(400).json({ error: 'Debe seleccionar al menos 1 evento' });
  if (signEnabled && secret.length < 16) {
    return res.status(400).json({ error: 'Secret inválido (mínimo 16 chars)' });
  }

  const ts = nowIso();

  db.run(
    `INSERT INTO webhooks (name, url, enabled, events_json, sign_enabled, secret, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      name,
      url,
      toBoolInt(enabled),
      JSON.stringify(events),
      toBoolInt(signEnabled),
      signEnabled ? secret : '',
      ts,
      ts
    ],
    function (err) {
      if (err) {
        console.error('[webhooks] create error:', err);
        return res.status(500).json({ error: 'Error al crear webhook' });
      }

      // ✅ create => 201
      res.status(201).json({
        id: this.lastID,
        name,
        url,
        enabled,
        events,
        sign_enabled: signEnabled,
        secret_masked: signEnabled ? '********' : '',
        created_at: ts,
        updated_at: ts
      });
    }
  );
}

// -------------------------------
// PATCH /api/webhooks/:id
// -------------------------------
function patchWebhook(req, res) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'id inválido' });
  }

  // En update sí necesitamos secret actual
  db.get(`SELECT * FROM webhooks WHERE id = ?`, [id], (err, row) => {
    if (err) return res.status(500).json({ error: 'Error al leer webhook' });
    if (!row) return res.status(404).json({ error: 'Webhook no encontrado' });

    const next = {
      name: req.body?.name != null ? String(req.body.name).trim() : row.name,
      url: req.body?.url != null ? String(req.body.url).trim() : row.url,
      enabled: req.body?.enabled != null ? !!req.body.enabled : !!row.enabled,
      sign_enabled: req.body?.sign_enabled != null ? !!req.body.sign_enabled : !!row.sign_enabled,
      secret: req.body?.secret != null ? String(req.body.secret).trim() : (row.secret || ''),
      events: req.body?.events != null
        ? normalizeEvents(req.body.events)
        : safeJsonParse(row.events_json, [])
    };

    if (!next.name || next.name.length < 2) {
      return res.status(400).json({ error: 'Nombre inválido' });
    }
    if (!isValidUrl(next.url)) {
      return res.status(400).json({ error: 'URL inválida' });
    }
    if (!next.events.length) {
      return res.status(400).json({ error: 'Debe seleccionar al menos 1 evento' });
    }
    if (next.sign_enabled && next.secret.length < 16) {
      return res.status(400).json({ error: 'Secret inválido (mínimo 16 chars)' });
    }

    const ts = nowIso();

    db.run(
      `UPDATE webhooks
       SET name = ?, url = ?, enabled = ?, events_json = ?, sign_enabled = ?, secret = ?, updated_at = ?
       WHERE id = ?`,
      [
        next.name,
        next.url,
        toBoolInt(next.enabled),
        JSON.stringify(next.events),
        toBoolInt(next.sign_enabled),
        next.sign_enabled ? next.secret : '',
        ts,
        id
      ],
      function (err2) {
        if (err2) return res.status(500).json({ error: 'Error al actualizar webhook' });

        res.json({
          id,
          name: next.name,
          url: next.url,
          enabled: next.enabled,
          events: next.events,
          sign_enabled: next.sign_enabled,
          secret_masked: next.sign_enabled ? '********' : '',
          updated_at: ts
        });
      }
    );
  });
}

// -------------------------------
// DELETE /api/webhooks/:id
// -------------------------------
function deleteWebhook(req, res) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'id inválido' });
  }

  db.run(`DELETE FROM webhooks WHERE id = ?`, [id], function (err) {
    if (err) return res.status(500).json({ error: 'Error al eliminar webhook' });
    if (this.changes === 0) return res.status(404).json({ error: 'Webhook no encontrado' });
    res.json({ ok: true });
  });
}

// -------------------------------
// GET /api/webhooks/:id/logs
// -------------------------------
function listWebhookLogs(req, res) {
  const id = Number(req.params.id);
  const limit = Math.min(Math.max(Number(req.query?.limit || 50), 1), 200);

  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'id inválido' });
  }

  db.all(
    `SELECT id, webhook_id, event, status, http_status, duration_ms, last_error, created_at
     FROM webhook_logs
     WHERE webhook_id = ?
     ORDER BY id DESC
     LIMIT ?`,
    [id, limit],
    (err, rows) => {
      if (err) return res.status(500).json({ error: 'Error al listar logs' });
      res.json(rows || []);
    }
  );
}

// -------------------------------
// POST /api/webhooks/:id/test
// -------------------------------
function testWebhook(req, res) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'id inválido' });
  }

  db.get(`SELECT * FROM webhooks WHERE id = ?`, [id], async (err, row) => {
    if (err) return res.status(500).json({ error: 'Error al leer webhook' });
    if (!row) return res.status(404).json({ error: 'Webhook no encontrado' });

    try {
      await emitEvent('webhook.test', {
        message: 'Evento de prueba (manual)',
        webhook_id: row.id,
        webhook_name: row.name,
        now: new Date().toISOString()
      });
    } catch (e) {
      console.error('[webhooks] test emitEvent failed:', e?.message || e);
      return res.status(500).json({ error: 'Error al enviar webhook de prueba', detail: e?.message || String(e) });
    }

    res.json({ ok: true });
  });
}

// ===============================
// Aliases para no romper routes
// ===============================
const updateWebhook = patchWebhook;
const getWebhookLogs = listWebhookLogs;

// ===============================
// Exports
// ===============================
module.exports = {
  listWebhooks,
  createWebhook,
  updateWebhook,
  deleteWebhook,
  testWebhook,
  getWebhookLogs
};