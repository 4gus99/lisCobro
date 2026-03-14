// backend/routes/pedidos-senados.js
const express = require('express');
const router = express.Router();

// Cargar controller (soporta nombre con guion o con guion bajo)
let ctrl = null;

try {
  // Opción A: pedidos_senados.controller.js
  ctrl = require('../controllers/pedidos_senados.controller');
} catch (e1) {
  try {
    // Opción B: pedidos-senados.controller.js
    ctrl = require('../controllers/pedidos-senados.controller');
  } catch (e2) {
    throw new Error(
      '[pedidos-senados] No se pudo cargar el controller. ' +
      'Busqué: backend/controllers/pedidos_senados.controller.js o pedidos-senados.controller.js'
    );
  }
}

const { listPedidos, getPedidoById, createPedido, patchEstado } = ctrl || {};

// Validación fuerte para evitar el "handler must be a function"
function assertFn(fn, name) {
  if (typeof fn !== 'function') {
    throw new Error(
      `[pedidos-senados] El handler "${name}" no es una función. ` +
      `Revisá exports del controller. Recibí: ${typeof fn}`
    );
  }
}

assertFn(listPedidos, 'listPedidos');
assertFn(getPedidoById, 'getPedidoById');
assertFn(createPedido, 'createPedido');
assertFn(patchEstado, 'patchEstado');

// Routes
router.get('/', listPedidos);
router.get('/:id', getPedidoById);
router.post('/', createPedido);
router.patch('/:id/estado', patchEstado);

module.exports = router;
