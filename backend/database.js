const sqlite3 = require('sqlite3').verbose();
const path = require('path');

// Ruta al archivo de base de datos
const dbPath = path.join(__dirname, 'db', 'sederia.db');

// Abrir o crear la base de datos
const db = new sqlite3.Database(dbPath, (err) => {
  if (err) {
    console.error('❌ Error al abrir la base de datos', err);
  } else {
    console.log('✅ Base de datos conectada');
  }
});

// Crear tablas
db.serialize(() => {
  db.run(`
  CREATE TABLE IF NOT EXISTS clientes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nombre TEXT NOT NULL,
    telefono TEXT,
    dni TEXT,
    email TEXT,
    notas TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`);


  // ================= MIGRACIONES CLIENTES =================
  const addColumn = (sql, colName) => {
    db.run(sql, (err) => {
      if (err) {
        if (!String(err.message).includes("duplicate column name")) {
          console.error(`❌ Error agregando columna ${colName}:`, err.message);
        }
      } else {
        console.log(`✅ Columna ${colName} agregada`);
      }
    });
  };

  addColumn(`ALTER TABLE clientes ADD COLUMN dni TEXT`, "dni");
  addColumn(`ALTER TABLE clientes ADD COLUMN email TEXT`, "email");
  addColumn(`ALTER TABLE clientes ADD COLUMN notas TEXT`, "notas");
  addColumn(`ALTER TABLE clientes ADD COLUMN tipo TEXT NOT NULL DEFAULT 'CONSUMIDOR_FINAL'`, "tipo");
  addColumn(`ALTER TABLE clientes ADD COLUMN created_at DATETIME`, "created_at");
  addColumn(`ALTER TABLE clientes ADD COLUMN updated_at DATETIME`, "updated_at");

  

  db.run(`
  CREATE TABLE IF NOT EXISTS caja_movimientos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    turno_id INTEGER NOT NULL,
    tipo TEXT NOT NULL CHECK (tipo IN ('EGRESO')),
    monto REAL NOT NULL CHECK (monto > 0),
    motivo TEXT NOT NULL,
    fecha TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (turno_id) REFERENCES caja_turnos(id)
  )
`);


  db.run(`
    CREATE TABLE IF NOT EXISTS productos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nombre TEXT NOT NULL,
      categoria TEXT,
      precio REAL NOT NULL DEFAULT 0,
      stock REAL NOT NULL DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS ventas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cliente_id INTEGER,
      cliente_nombre TEXT NOT NULL,
      fecha DATETIME DEFAULT CURRENT_TIMESTAMP,
      subtotal REAL NOT NULL DEFAULT 0,
      descuento_tipo TEXT NOT NULL DEFAULT 'ninguno',
      descuento_valor REAL NOT NULL DEFAULT 0,
      descuento_monto REAL NOT NULL DEFAULT 0,
      total REAL NOT NULL DEFAULT 0,
      metodo_pago TEXT NOT NULL,
      estado TEXT NOT NULL DEFAULT 'completada',
      notas TEXT,
      FOREIGN KEY (cliente_id) REFERENCES clientes(id)
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS ventas_detalle (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      venta_id INTEGER NOT NULL,
      producto_id INTEGER NOT NULL,
      producto_nombre TEXT NOT NULL,
      cantidad REAL NOT NULL,
      precio_unitario REAL NOT NULL,
      subtotal REAL NOT NULL,
      FOREIGN KEY (venta_id) REFERENCES ventas(id)
    )
  `);

  db.run(`
  CREATE TABLE IF NOT EXISTS caja_turnos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tipo_turno TEXT NOT NULL,            -- TARDE / NOCHE
    monto_inicial REAL NOT NULL DEFAULT 0,
    fecha_apertura DATETIME DEFAULT CURRENT_TIMESTAMP,
    fecha_cierre DATETIME,
    estado TEXT NOT NULL DEFAULT 'ABIERTO'
  )
`);

db.run(`
  CREATE TABLE IF NOT EXISTS ventas_pagos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    venta_id INTEGER NOT NULL,
    turno_id INTEGER NOT NULL,
    medio_pago TEXT NOT NULL,
    monto REAL NOT NULL,
    FOREIGN KEY (venta_id) REFERENCES ventas(id),
    FOREIGN KEY (turno_id) REFERENCES caja_turnos(id)
  )
`);


});


module.exports = db;
