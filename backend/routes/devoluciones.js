// backend/routes/devoluciones.js
const express = require('express');
const router = express.Router();

const {
  listDevoluciones,
  getDevolucionById,
  createDevolucion
} = require('../controllers/devoluciones.controller');

router.get('/', listDevoluciones);
router.get('/:id', getDevolucionById);
router.post('/', createDevolucion);

module.exports = router;