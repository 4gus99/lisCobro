// backend/routes/webhooks.js
const express = require('express');
const router = express.Router();

const {
  listWebhooks,
  createWebhook,
  updateWebhook,
  deleteWebhook,
  testWebhook,
  getWebhookLogs
} = require('../controllers/webhooks.controller');

// GET /api/webhooks
router.get('/', listWebhooks);

// POST /api/webhooks
router.post('/', createWebhook);

// PATCH /api/webhooks/:id
router.patch('/:id', updateWebhook);

// DELETE /api/webhooks/:id
router.delete('/:id', deleteWebhook);

// POST /api/webhooks/:id/test
router.post('/:id/test', testWebhook);

// GET /api/webhooks/:id/logs
router.get('/:id/logs', getWebhookLogs);

module.exports = router;
