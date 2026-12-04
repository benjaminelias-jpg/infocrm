import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { firmarToken } from '../lib/auth.js';
import { firmaValida, procesarWebhook, sesionDeVendedor, verificarEmbedToken } from '../modules/kunfupay.js';

/**
 * Entrada desde Kunfupay (sin email ni contraseña):
 *   POST /api/auth/kunfupay  { token }  → { token, usuario, cuenta }  (igual que /api/auth/login)
 *   POST /webhooks/kunfupay              ← eventos firmados de Kunfupay
 */
export default async function rutasKunfupay(app: FastifyInstance) {
  app.post('/api/auth/kunfupay', async (req) => {
    const { token } = z.object({ token: z.string().min(10, 'Falta el token de Kunfupay').max(8000) }).parse(req.body);
    const vendedor = await verificarEmbedToken(token);
    const s = await sesionDeVendedor(vendedor);
    return { token: firmarToken(s.sesion), usuario: s.usuario, cuenta: s.cuenta, nueva: s.creada };
  });

  app.post('/webhooks/kunfupay', async (req, reply) => {
    const crudo: string = (req as any).rawBody ?? '';
    const firma = String(req.headers['x-kunfupay-signature'] ?? '');
    if (!firmaValida(crudo, firma)) return reply.code(401).send({ error: 'Invalid signature' });
    const cuerpo: any = req.body ?? {};
    const idCabecera = req.headers['x-kunfupay-webhook-id'];
    if (cuerpo.webhookId && idCabecera && String(idCabecera) !== String(cuerpo.webhookId)) {
      return reply.code(400).send({ error: 'Webhook id mismatch' });
    }
    return { ok: true, ...(await procesarWebhook(cuerpo)) };
  });
}
