// backend/utils/webhookSender.js
// LEGACY COMPAT WRAPPER
// Este archivo existía con una implementación alternativa de webhooks,
// pero generaba desalineaciones de schema (webhook_logs attempts/response_text),
// y filtros de eventos inconsistentes.
//
// Para evitar bugs “fantasma”, mantenemos el módulo pero delegamos en
// la implementación canónica: backend/utils/webhooks.emitter.js

const { emitEvent } = require('./webhooks.emitter');

module.exports = { emitEvent };