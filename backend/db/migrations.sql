-- Agregar columnas faltantes para alinear con Base44 Cliente.json

--ALTER TABLE clientes ADD COLUMN dni TEXT;
--ALTER TABLE clientes ADD COLUMN notas TEXT;
--ALTER TABLE clientes ADD COLUMN updated_at DATETIME DEFAULT CURRENT_TIMESTAMP;

-- ============================
-- PEDIDOS SEÑADOS (MVP)
-- ============================

CREATE TABLE IF NOT EXISTS pedidos_senados (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  cliente_id INTEGER,
  subtotal REAL NOT NULL DEFAULT 0,
  total REAL NOT NULL DEFAULT 0,
  sena_monto REAL NOT NULL DEFAULT 0,
  saldo_pendiente REAL NOT NULL DEFAULT 0,
  fecha_retiro_estimada TEXT,
  notas TEXT,
  estado TEXT NOT NULL DEFAULT 'pendiente',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS pedidos_senados_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pedido_id INTEGER NOT NULL,
  producto_id INTEGER NOT NULL,
  producto_nombre TEXT,
  precio_unitario REAL NOT NULL DEFAULT 0,
  cantidad REAL NOT NULL DEFAULT 0,
  subtotal REAL NOT NULL DEFAULT 0,
  FOREIGN KEY (pedido_id) REFERENCES pedidos_senados(id)
);

-- ===============================
-- WEBHOOKS
-- ===============================

CREATE TABLE IF NOT EXISTS webhooks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,               -- 1/0
  events_json TEXT NOT NULL DEFAULT '[]',           -- JSON array
  sign_enabled INTEGER NOT NULL DEFAULT 0,          -- 1/0
  secret TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_webhooks_enabled ON webhooks(enabled);

-- ===============================
-- WEBHOOK LOGS
-- ===============================

CREATE TABLE IF NOT EXISTS webhook_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  webhook_id INTEGER NOT NULL,
  event TEXT NOT NULL,
  status TEXT NOT NULL,            -- success / failed
  http_status INTEGER,             -- 200/500/etc
  attempts INTEGER NOT NULL DEFAULT 1,
  duration_ms INTEGER,
  last_error TEXT,
  payload_json TEXT NOT NULL DEFAULT '{}',
  response_text TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (webhook_id) REFERENCES webhooks(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_webhook_logs_webhook_id ON webhook_logs(webhook_id);
CREATE INDEX IF NOT EXISTS idx_webhook_logs_created_at ON webhook_logs(created_at);

-- ===============================
-- DEVOLUCIONES
-- ===============================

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
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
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
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (devolucion_id) REFERENCES devoluciones(id) ON DELETE CASCADE,
  FOREIGN KEY (venta_item_id) REFERENCES ventas_items(id),
  FOREIGN KEY (producto_id) REFERENCES productos(id)
);

CREATE INDEX IF NOT EXISTS idx_devoluciones_venta_id ON devoluciones(venta_id);
CREATE INDEX IF NOT EXISTS idx_devoluciones_cliente_id ON devoluciones(cliente_id);
CREATE INDEX IF NOT EXISTS idx_devoluciones_created_at ON devoluciones(created_at);
CREATE INDEX IF NOT EXISTS idx_devoluciones_items_devolucion_id ON devoluciones_items(devolucion_id); 