// backend/utils/webhooks.utils.js

function safeJsonParse(s, fallback) {
  try {
    const parsed = JSON.parse(s);

    // ✅ si el fallback es array, forzamos array
    if (Array.isArray(fallback)) {
      return Array.isArray(parsed)
        ? parsed
        : (typeof parsed === 'string' && parsed.trim() ? [parsed.trim()] : fallback);
    }

    return parsed;
  } catch {
    return fallback;
  }
}

/**
 * Convierte valores “boolean-like” a 0/1 de forma segura.
 * Soporta: true/false, 1/0, "true"/"false", "1"/"0", "on"/"off", "yes"/"no"
 */
function toBoolInt(v) {
  if (v === true) return 1;
  if (v === false) return 0;

  if (typeof v === 'number') return v === 1 ? 1 : 0;

  const s = String(v ?? '').trim().toLowerCase();
  if (!s) return 0;

  if (s === '1' || s === 'true' || s === 'on' || s === 'yes' || s === 'y') return 1;
  if (s === '0' || s === 'false' || s === 'off' || s === 'no' || s === 'n') return 0;

  // fallback: truthy => 1
  return 1;
}

function isValidUrl(u) {
  try {
    const url = new URL(u);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

function normalizeEvents(events) {
  if (!Array.isArray(events)) return [];
  return events
    .map(x => String(x || '').trim())
    .filter(Boolean);
}

function nowIso() {
  return new Date().toISOString();
}

module.exports = {
  safeJsonParse,
  toBoolInt,
  isValidUrl,
  normalizeEvents,
  nowIso
};