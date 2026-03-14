// backend/routes/caja.js
const express = require('express');
const router = express.Router();

const {
  getTurnoAbierto,
  getTurnoActivo,
  abrirCaja,
  getResumenTurnoAbierto,
  cerrarCaja,
  registrarEgreso,
  listTurnos
} = require('../controllers/caja.controller');

/**
 * GET /api/caja/turno-abierto
 */
router.get('/turno-abierto', getTurnoAbierto);

/**
 * GET /api/caja/turno-activo
 * Alias común para compat con frontend
 */
router.get('/turno-activo', getTurnoActivo);

/**
 * POST /api/caja/abrir
 * body: { tipo_turno, monto_inicial }
 */
router.post('/abrir', abrirCaja);

/**
 * GET /api/caja/resumen
 * Resumen de caja del turno abierto
 */
router.get('/resumen', getResumenTurnoAbierto);

/**
 * POST /api/caja/cerrar
 */
router.post('/cerrar', cerrarCaja);

/**
 * POST /api/caja/egreso
 */
router.post('/egreso', registrarEgreso);

/**
 * GET /api/caja/turnos
 */
router.get('/turnos', listTurnos);

module.exports = router;