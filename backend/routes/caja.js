// backend/routes/caja.js
const express = require('express');
const router = express.Router();

const {
  getTurnoAbierto,
  abrirCaja,
  getResumenTurnoAbierto,
  cerrarCaja,
  registrarEgreso,
  getMovimientosTurnoActivo,
  listTurnos,
  getResumenPorTurnoId,
  debugCaja
} = require('../controllers/caja.controller');

/**
 * GET /api/caja/turno-abierto
 */
router.get('/turno-abierto', getTurnoAbierto);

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
 * GET /api/caja/movimientos/activo
 */
router.get('/movimientos/activo', getMovimientosTurnoActivo);

/**
 * GET /api/caja/turnos
 */
router.get('/turnos', listTurnos);

/**
 * GET /api/caja/resumen/:turnoId
 */
router.get('/resumen/:turnoId', getResumenPorTurnoId);

/**
 * DEBUG
 */
router.get('/__debug', debugCaja);

module.exports = router;
