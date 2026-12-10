-- KunfuCalendar (el calendario de Kunfupay): el slug público del vendedor
-- (calendar.kunfupay.com/u/<slug>) que conectó a su cuenta del CRM.
ALTER TABLE cuentas ADD COLUMN IF NOT EXISTS kunfu_calendar_slug text;
