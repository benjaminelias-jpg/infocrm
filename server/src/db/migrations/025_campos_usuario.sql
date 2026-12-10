-- Campos de usuario con tipo (texto, número, verdadero/falso, lista), por cuenta.
-- Los valores siguen viviendo en leads.campos (texto); esto solo define cómo se editan y comparan.
ALTER TABLE cuentas ADD COLUMN IF NOT EXISTS campos_usuario jsonb NOT NULL DEFAULT '[]'::jsonb;
