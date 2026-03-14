// backend/routes/ventas.js
const express = require('express');
const router = express.Router();

const {
  listVentas,
  getVentaById,
  getPagosVenta,
  createVenta,
  patchVentaMetodo,
  patchVentaPagos
} = require('../controllers/ventas.controller');

router.get('/', listVentas);
router.post('/', createVenta);

router.get('/:id', getVentaById);
router.get('/:id/pagos', getPagosVenta);

router.patch('/:id', patchVentaMetodo);
router.patch('/:id/pagos', patchVentaPagos);

module.exports = router;