// backend/database.js
const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const dbPath = path.join(__dirname, 'db', 'sederia.db');

// OPEN_READWRITE | OPEN_CREATE por claridad
const db = new sqlite3.Database(
  dbPath,
  sqlite3.OPEN_READWRITE | sqlite3.OPEN_CREATE,
  (err) => {
    if (err) {
      console.error('[DB] Error abriendo DB:', err.message);
    } else {
      console.log('[DB] SQLite conectado:', dbPath);
    }
  }
);

// Logueo de errores a nivel conexión (por si algo se cuela)
db.on('error', (err) => {
  console.error('[DB] Error evento:', err);
});

// Helpers mínimos para NO “tragar” errores SQL silenciosamente
function run(sql, params = []) {
  db.run(sql, params, (err) => {
    if (err) {
      console.error('[DB][RUN] Error:', err.message);
      console.error('[DB][RUN] SQL:', sql);
      if (params && params.length) console.error('[DB][RUN] Params:', params);
    }
  });
}

function exec(sql) {
  db.exec(sql, (err) => {
    if (err) {
      console.error('[DB][EXEC] Error:', err.message);
      console.error('[DB][EXEC] SQL:', sql);
    }
  });
}

db.serialize(() => {
  // PRAGMAs recomendados
  // foreign_keys ON: claves foráneas efectivas
  // busy_timeout: evita SQLITE_BUSY en bursts
  // WAL: mejor concurrencia lectura/escritura
  run('PRAGMA foreign_keys = ON');
  run('PRAGMA busy_timeout = 5000');
  run('PRAGMA journal_mode = WAL');
  run('PRAGMA synchronous = NORMAL');

  // =========================
  // TABLAS BASE
  // =========================
  run(`
    CREATE TABLE IF NOT EXISTS clientes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nombre TEXT NOT NULL,
      telefono TEXT,
      email TEXT,
      dni TEXT,
      notas TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  run(`
    CREATE TABLE IF NOT EXISTS productos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nombre TEXT NOT NULL,
      precio REAL NOT NULL DEFAULT 0,
      stock REAL NOT NULL DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  run(`
    CREATE TABLE IF NOT EXISTS ventas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cliente_id INTEGER,
      cliente_nombre TEXT,
      fecha DATETIME DEFAULT CURRENT_TIMESTAMP,
      subtotal REAL NOT NULL DEFAULT 0,
      descuento_tipo TEXT DEFAULT 'ninguno',
      descuento_valor REAL DEFAULT 0,
      descuento_monto REAL DEFAULT 0,
      total REAL NOT NULL DEFAULT 0,
      metodo_pago TEXT DEFAULT 'EFECTIVO',
      estado TEXT DEFAULT 'completada',
      notas TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (cliente_id) REFERENCES clientes(id)
    )
  `);

  run(`
    CREATE TABLE IF NOT EXISTS ventas_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      venta_id INTEGER NOT NULL,
      producto_id INTEGER,
      producto_nombre TEXT,
      cantidad REAL NOT NULL DEFAULT 0,
      precio_unit REAL NOT NULL DEFAULT 0,
      total REAL NOT NULL DEFAULT 0,
      FOREIGN KEY (venta_id) REFERENCES ventas(id) ON DELETE CASCADE,
      FOREIGN KEY (producto_id) REFERENCES productos(id)
    )
  `);

  run(`
    CREATE TABLE IF NOT EXISTS ventas_pagos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      venta_id INTEGER NOT NULL,
      medio_pago TEXT NOT NULL,
      monto REAL NOT NULL DEFAULT 0,
      FOREIGN KEY (venta_id) REFERENCES ventas(id) ON DELETE CASCADE
    )
  `);

  run(`
    CREATE TABLE IF NOT EXISTS caja_turnos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tipo_turno TEXT NOT NULL,
      fecha_apertura DATETIME DEFAULT CURRENT_TIMESTAMP,
      fecha_cierre DATETIME,
      monto_apertura REAL DEFAULT 0,
      monto_cierre REAL DEFAULT 0,
      estado TEXT DEFAULT 'abierto',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  run(`
    CREATE TABLE IF NOT EXISTS caja_egresos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      turno_id INTEGER NOT NULL,
      concepto TEXT NOT NULL,
      monto REAL NOT NULL DEFAULT 0,
      fecha DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (turno_id) REFERENCES caja_turnos(id) ON DELETE CASCADE
    )
  `);

  // =========================
  // PEDIDOS SEÑADOS
  // =========================
  exec(`
    CREATE TABLE IF NOT EXISTS pedidos_senados (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cliente_id INTEGER,
      cliente_nombre TEXT,

      fecha DATETIME DEFAULT CURRENT_TIMESTAMP,

      subtotal REAL NOT NULL DEFAULT 0,
      descuento_tipo TEXT DEFAULT 'ninguno',
      descuento_valor REAL DEFAULT 0,
      descuento_monto REAL DEFAULT 0,

      total REAL NOT NULL DEFAULT 0,

      sena REAL NOT NULL DEFAULT 0,
      saldo REAL NOT NULL DEFAULT 0,

      fecha_retiro TEXT,
      estado TEXT DEFAULT 'pendiente',
      notas TEXT,

      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,

      FOREIGN KEY (cliente_id) REFERENCES clientes(id)
    );

    CREATE TABLE IF NOT EXISTS pedidos_senados_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      pedido_id INTEGER NOT NULL,
      producto_id INTEGER,
      producto_nombre TEXT,

      cantidad REAL NOT NULL DEFAULT 0,
      precio_unit REAL NOT NULL DEFAULT 0,
      total REAL NOT NULL DEFAULT 0,

      FOREIGN KEY (pedido_id) REFERENCES pedidos_senados(id) ON DELETE CASCADE,
      FOREIGN KEY (producto_id) REFERENCES productos(id)
    );

    CREATE INDEX IF NOT EXISTS idx_pedidos_senados_fecha ON pedidos_senados(fecha);
    CREATE INDEX IF NOT EXISTS idx_pedidos_senados_cliente ON pedidos_senados(cliente_id);
    CREATE INDEX IF NOT EXISTS idx_pedidos_senados_items_pedido ON pedidos_senados_items(pedido_id);
    CREATE INDEX IF NOT EXISTS idx_pedidos_senados_items_producto ON pedidos_senados_items(producto_id);
  `);

  // =========================
  // DEVOLUCIONES
  // =========================
  exec(`
    CREATE TABLE IF NOT EXISTS devoluciones (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      venta_id INTEGER NOT NULL,
      cliente_id INTEGER,
      cliente_nombre TEXT,

      motivo TEXT NOT NULL,
      tipo_devolucion TEXT NOT NULL DEFAULT 'REEMBOLSO_EFECTIVO',
      notas TEXT,

      monto_total REAL NOT NULL DEFAULT 0,
      estado TEXT NOT NULL DEFAULT 'realizada',

      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,

      FOREIGN KEY (venta_id) REFERENCES ventas(id),
      FOREIGN KEY (cliente_id) REFERENCES clientes(id)
    );

    CREATE TABLE IF NOT EXISTS devoluciones_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      devolucion_id INTEGER NOT NULL,
      venta_item_id INTEGER,
      producto_id INTEGER,
      producto_nombre TEXT NOT NULL,

      cantidad REAL NOT NULL DEFAULT 0,
      precio_unitario REAL NOT NULL DEFAULT 0,
      subtotal REAL NOT NULL DEFAULT 0,

      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,

      FOREIGN KEY (devolucion_id) REFERENCES devoluciones(id) ON DELETE CASCADE,
      FOREIGN KEY (venta_item_id) REFERENCES ventas_items(id),
      FOREIGN KEY (producto_id) REFERENCES productos(id)
    );

    CREATE INDEX IF NOT EXISTS idx_devoluciones_venta_id ON devoluciones(venta_id);
    CREATE INDEX IF NOT EXISTS idx_devoluciones_cliente_id ON devoluciones(cliente_id);
    CREATE INDEX IF NOT EXISTS idx_devoluciones_created_at ON devoluciones(created_at);
    CREATE INDEX IF NOT EXISTS idx_devoluciones_items_devolucion_id ON devoluciones_items(devolucion_id);
  `);
});

module.exports = db;