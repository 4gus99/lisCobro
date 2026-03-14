// backend/utils/webhooks.emitter.js
const db = require('../database');

// fetch compatible:
// - Node 18+ => global.fetch
// - Node <18 => intenta node-fetch@2 (si existe), sino deja error claro al emitir
let fetchFn = global.fetch;
if (!fetchFn) {
  try {
    // node-fetch@2 exporta función directamente
    // eslint-disable-next-line global-require
    fetchFn = require('node-fetch');
  } catch {
    fetchFn = null;
  }
}

function dbAll(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => (err ? reject(err) : resolve(rows)));
  });
}

function dbRun(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) return reject(err);
      resolve({ lastID: this?.lastID, changes: this?.changes });
    });
  });
}

function safeJsonStringify(obj) {
  try {
    return JSON.stringify(obj);
  } catch (e) {
    return JSON.stringify({ error: 'No se pudo serializar payload', detail: String(e?.message || e) });
  }
}

/**
 * Normaliza events_json a array de strings.
 */
function normalizeEvents(eventsJsonRaw) {
  const raw = eventsJsonRaw;

  if (raw === null || raw === undefined) return [];
  if (Array.isArray(raw)) {
    return raw.map((x) => String(x || '').trim()).filter(Boolean);
  }

  const s = String(raw || '').trim();
  if (!s) return [];

  // Intento 1: JSON.parse (["a","b"] o "a")
  try {
    const parsed = JSON.parse(s);
    if (Array.isArray(parsed)) {
      return parsed.map((x) => String(x || '').trim()).filter(Boolean);
    }
    if (typeof parsed === 'string') {
      const one = parsed.trim();
      return one ? [one] : [];
    }
    return [];
  } catch {
    // Intento 2: CSV "a, b"
    if (s.includes(',')) {
      return s.split(',').map((x) => String(x || '').trim()).filter(Boolean);
    }
    // Intento 3: string simple "venta.created"
    return [s];
  }
}

function includesEvent(eventsArray, eventName) {
  const ev = String(eventName || '').trim();
  if (!ev) return false;

  const evLower = ev.toLowerCase();

  for (const e of eventsArray || []) {
    const x = String(e || '').trim();
    if (!x) continue;
    if (x.toLowerCase() === evLower) return true;
  }
  return false;
}

async function emitEvent(event, data, opts = {}) {
  const timeoutMs = Number.isFinite(Number(opts.timeoutMs)) ? Number(opts.timeoutMs) : 5000;
  const debug = !!opts.debug;

  if (!fetchFn) {
    // No tiramos abajo el server: solo log + log a DB (skipped)
    const msg = 'fetch no disponible. En Node <18 instalá node-fetch@2 o actualizá Node.';
    console.error('[emitEvent]', msg);

    try {
      await dbRun(
        `INSERT INTO webhook_logs
          (webhook_id, event, status, http_status, duration_ms, last_error, payload_json)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [null, event, 'skipped', null, 0, msg, safeJsonStringify({ event, data })]
      );
    } catch {
      // ignore
    }
    return;
  }

  let rows = [];
  try {
    // enabled puede venir raro; CAST lo normaliza a int
    rows = await dbAll(`SELECT * FROM webhooks WHERE CAST(enabled AS INTEGER) = 1`, []);
  } catch (e) {
    console.error('[emitEvent] Error leyendo webhooks:', e?.message || e);
    return;
  }

  const targets = (rows || []).filter((w) => {
    const events = normalizeEvents(w.events_json);
    return includesEvent(events, event);
  });

  if (debug) {
    console.log('[emitEvent][debug]', {
      event,
      enabled_webhooks: (rows || []).length,
      targets: targets.length
    });
  }

  const payload = { event, data };
  const payloadJson = safeJsonStringify(payload);

  // Si NO hay targets, logueamos igual (skipped)
  if (targets.length === 0) {
    const debugInfo = {
      enabled_webhooks: Array.isArray(rows) ? rows.length : 0,
      event,
      note: 'No hay webhooks enabled suscritos a este evento (revisar events_json).'
    };

    try {
      await dbRun(
        `INSERT INTO webhook_logs
          (webhook_id, event, status, http_status, duration_ms, last_error, payload_json)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [null, event, 'skipped', null, 0, safeJsonStringify(debugInfo), payloadJson]
      );
    } catch (e) {
      console.error('[emitEvent] Error insertando log (skipped):', e?.message || e);
    }
    return;
  }

  // Enviar a cada webhook
  for (const wh of targets) {
    const started = Date.now();
    let status = 'failed';
    let httpStatus = null;
    let lastError = null;

    try {
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), timeoutMs);

      const res = await fetchFn(wh.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Liscobro-Event': event
        },
        body: payloadJson,
        signal: controller.signal
      });

      clearTimeout(t);

      httpStatus = res.status;
      status = res.ok ? 'success' : 'failed';

      if (!res.ok) {
        try {
          const txt = await res.text();
          const snippet = String(txt || '').slice(0, 500);
          lastError = snippet
            ? `HTTP ${res.status} ${res.statusText} - body: ${snippet}`
            : `HTTP ${res.status} ${res.statusText}`;
        } catch {
          lastError = `HTTP ${res.status} ${res.statusText}`;
        }
      }
    } catch (e) {
      const msg = String(e?.message || e);
      if (msg.toLowerCase().includes('aborted')) {
        lastError = `Timeout (${timeoutMs}ms)`;
      } else {
        lastError = msg;
      }
    }

    const duration = Date.now() - started;

    try {
      await dbRun(
        `INSERT INTO webhook_logs
          (webhook_id, event, status, http_status, duration_ms, last_error, payload_json)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [wh.id, event, status, httpStatus, duration, lastError, payloadJson]
      );
    } catch (e) {
      console.error('[emitEvent] Error insertando log en webhook_logs:', e?.message || e);
      console.error('[emitEvent] Datos log:', {
        webhook_id: wh.id, event, status, httpStatus, duration, lastError
      });
    }
  }
}

module.exports = { emitEvent };