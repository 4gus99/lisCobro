// backend/routes/clientes.js
const express = require('express');
const router = express.Router();

let controller = {};
try {
  // OJO: si este archivo está mal / sobrescrito, no debe tumbar el server
  controller = require('../controllers/clientes.controller');
} catch (e) {
  console.error('[routes/clientes] No se pudo cargar clientes.controller.js:', e?.message || e);
  controller = {};
}

// Helpers: garantizan que Express reciba siempre una función
function stub(name) {
  return (req, res) => {
    res.status(501).json({
      error: `Endpoint no disponible: ${name}`,
      detail: 'clientes.controller.js está ausente o incorrecto (fue sobrescrito por error).'
    });
  };
}

const listClientes   = typeof controller.listClientes === 'function' ? controller.listClientes : stub('listClientes');
const getClienteById = typeof controller.getClienteById === 'function' ? controller.getClienteById : stub('getClienteById');
const createCliente  = typeof controller.createCliente === 'function' ? controller.createCliente : stub('createCliente');
const updateCliente  = typeof controller.updateCliente === 'function' ? controller.updateCliente : stub('updateCliente');
const deleteCliente  = typeof controller.deleteCliente === 'function' ? controller.deleteCliente : stub('deleteCliente');

// GET /api/clientes
router.get('/', listClientes);

// GET /api/clientes/:id
router.get('/:id', getClienteById);

// POST /api/clientes
router.post('/', createCliente);

// PUT /api/clientes/:id
router.put('/:id', updateCliente);

// DELETE /api/clientes/:id
router.delete('/:id', deleteCliente);

module.exports = router;
