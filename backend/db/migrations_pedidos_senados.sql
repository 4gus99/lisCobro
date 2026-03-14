-- =========================================
-- MIGRATION: Pedidos Señados
-- Ejecutar UNA sola vez.
-- =========================================

PRAGMA foreign_keys = ON;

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