-- =====================================================================
-- Migración 022: poner a un lead en un automensaje desde el Chat
-- =====================================================================
-- - Disparador nuevo «manual»: el automensaje no arranca solo; lo pone
--   alguien del equipo desde la conversación (p. ej. un seguimiento
--   «por si no contesta» después de mandarle el calendario).
-- - Las ejecuciones puestas a mano se marcan (`manual`) para que:
--     · no las corte la pausa de cuando el setter escribe a mano,
--     · se corten solas cuando el lead contesta.
-- Todo aditivo e idempotente.
-- =====================================================================

ALTER TABLE flujos DROP CONSTRAINT IF EXISTS flujos_disparo_check;
ALTER TABLE flujos ADD CONSTRAINT flujos_disparo_check
  CHECK (disparo IN ('comentario','dm','historia','mencion','reaccion','boton','anuncio','por_defecto','manual'));

ALTER TABLE flujo_ejecuciones ADD COLUMN IF NOT EXISTS manual boolean NOT NULL DEFAULT false;
ALTER TABLE flujo_ejecuciones ADD COLUMN IF NOT EXISTS puesto_por uuid REFERENCES usuarios(id) ON DELETE SET NULL;
