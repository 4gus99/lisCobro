// backend/routes/clientes.js
const express = require('express');
const router = express.Router();

const {
  listClientes,
  getClienteById,
  createCliente,
  updateCliente,
  deleteCliente
} = require('../controllers/clientes.controller');

router.get('/', listClientes);
router.get('/:id', getClienteById);   
router.post('/', createCliente);
router.put('/:id', updateCliente);
router.delete('/:id', deleteCliente);

module.exports = router;
