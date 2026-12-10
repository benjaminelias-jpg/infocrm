import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { conectarKunfuCalendar, desconectarKunfuCalendar, estadoKunfuCalendar } from '../modules/kunfu_calendar.js';

/**
 * KunfuCalendar (el calendario de Kunfupay):
 *   GET    /api/kunfu-calendar           → estado (conectado, perfil, sugerido…)
 *   POST   /api/kunfu-calendar { link }  → conecta su link calendar.kunfupay.com/u/<slug>
 *   DELETE /api/kunfu-calendar           → lo desconecta
 */
export default async function rutasKunfuCalendar(app: FastifyInstance) {
  app.get('/api/kunfu-calendar', async (req) => estadoKunfuCalendar(req.sesion.cuentaId));
  app.post('/api/kunfu-calendar', async (req) => {
    const { link } = z.object({ link: z.string().trim().min(1, 'Pegá el link de tu KunfuCalendar').max(500) }).parse(req.body ?? {});
    return conectarKunfuCalendar(req.sesion.cuentaId, link);
  });
  app.delete('/api/kunfu-calendar', async (req) => desconectarKunfuCalendar(req.sesion.cuentaId));
}
