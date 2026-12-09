-- Carpetas para ordenar las automatizaciones (solo organización visual).
ALTER TABLE flujos ADD COLUMN IF NOT EXISTS carpeta text;
