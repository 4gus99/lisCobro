-- Agregar columnas faltantes para alinear con Base44 Cliente.json

ALTER TABLE clientes ADD COLUMN dni TEXT;
ALTER TABLE clientes ADD COLUMN notas TEXT;
ALTER TABLE clientes ADD COLUMN updated_at DATETIME DEFAULT CURRENT_TIMESTAMP;
