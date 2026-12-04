-- =====================================================================
-- Migración 023: el CRM como KunfuApp
-- Cada cuenta del CRM puede ser la de un vendedor de Kunfupay. El id que
-- manda Kunfupay (alias «va_…» de /public/embed/verify) queda en la cuenta
-- y el usuario dueño; así el mismo vendedor siempre cae en su cuenta.
-- =====================================================================

ALTER TABLE cuentas  ADD COLUMN IF NOT EXISTS kunfupay_vendor_id text;
ALTER TABLE cuentas  ADD COLUMN IF NOT EXISTS kunfupay_instalada boolean NOT NULL DEFAULT true;
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS kunfupay_user_id text;

CREATE UNIQUE INDEX IF NOT EXISTS cuentas_kunfupay_vendor_uidx
  ON cuentas (kunfupay_vendor_id) WHERE kunfupay_vendor_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS usuarios_kunfupay_user_uidx
  ON usuarios (cuenta_id, kunfupay_user_id) WHERE kunfupay_user_id IS NOT NULL;

-- Webhooks que manda Kunfupay (firmados). El id del webhook es la clave:
-- si llega dos veces, la segunda no hace nada.
CREATE TABLE IF NOT EXISTS kunfupay_webhook_eventos (
  webhook_id   text        PRIMARY KEY,
  evento       text        NOT NULL,
  vendor_id    text,
  cuenta_id    uuid        REFERENCES cuentas(id) ON DELETE SET NULL,
  cuerpo       jsonb       NOT NULL DEFAULT '{}'::jsonb,
  resultado    jsonb,
  error        text,
  recibido_en  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS kunfupay_webhook_eventos_cuenta_idx ON kunfupay_webhook_eventos (cuenta_id, recibido_en DESC);

-- Las ventas que manda Kunfupay quedan registradas con su origen.
ALTER TABLE eventos DROP CONSTRAINT IF EXISTS eventos_fuente_check;
ALTER TABLE eventos ADD CONSTRAINT eventos_fuente_check
  CHECK (fuente IN ('manychat','instagram','calendly','stripe','hotmart','manual','api','regla','seed','generico','agenda','kunfupay'));
