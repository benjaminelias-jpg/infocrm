// El CRM dentro de Kunfupay (como KunfuApp, igual que Auto DM).
//
// 1. Kunfupay abre el CRM en un iframe con ?embed_token=… (y lo renueva por
//    postMessage «kunfupay:token»).
// 2. El navegador manda ese token a POST /api/auth/kunfupay.
// 3. Acá se valida contra Kunfupay (POST {KUNFUPAY_API_BASE}/public/embed/verify
//    con X-Client-Id / X-Client-Secret) y se entra a la cuenta de ese vendedor
//    (si es la primera vez, se crea con su pipeline, reglas y webhooks).
// 4. Kunfupay avisa instalaciones y ventas por POST /webhooks/kunfupay
//    (HMAC-SHA256 del cuerpo crudo en «x-kunfupay-signature»).
//
// Todo lo específico de Kunfupay vive en este archivo: si cambia el contrato,
// se toca solo acá.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { query, queryOne } from '../db/pool.js';
import { crearCuenta } from './cuentas.js';
import { registrarEvento } from './eventos.js';
import { AppError, noAutorizado } from '../lib/errores.js';
import type { Sesion } from '../lib/auth.js';

/** Lo que devuelve Kunfupay al validar un embed_token (solo lo que usamos). */
export interface VendedorKunfupay {
  userId: string;                 // alias «va_…» del vendedor
  isAppAdmin?: boolean;
  expiresAt?: number;
  userData?: {
    name?: string; email?: string; username?: string; storeSlug?: string;
    timezone?: string; country?: string; profileImage?: string;
  };
}

export const kunfupayConfig = () => ({
  apiBase: (process.env.KUNFUPAY_API_BASE || 'https://business.kunfupay.com/api/v1').replace(/\/+$/, ''),
  clientId: process.env.KUNFUPAY_CLIENT_ID || '',
  clientSecret: process.env.KUNFUPAY_CLIENT_SECRET || '',
  webhookKey: process.env.KUNFUPAY_WEBHOOK_SIGNING_KEY || '',
});

/** Valida el embed_token con Kunfupay. Nunca confía en datos del navegador. */
export async function verificarEmbedToken(token: string): Promise<VendedorKunfupay> {
  const c = kunfupayConfig();
  if (!c.clientId || !c.clientSecret) {
    throw new AppError(503, 'kunfupay_sin_configurar', 'Falta configurar KUNFUPAY_CLIENT_ID y KUNFUPAY_CLIENT_SECRET en el servidor.');
  }
  let res: Response;
  try {
    res = await fetch(`${c.apiBase}/public/embed/verify`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-client-id': c.clientId, 'x-client-secret': c.clientSecret, 'x-kunfupay-embed-token': token },
      body: JSON.stringify({ token }),
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new AppError(503, 'kunfupay_no_responde', 'No pudimos validar tu sesión con Kunfupay. Probá de nuevo en un momento.');
  }
  if (res.status === 401 || res.status === 403 || res.status === 400) throw noAutorizado('La sesión de Kunfupay venció. Volvé a abrir el CRM desde tu panel.');
  if (!res.ok) throw new AppError(503, 'kunfupay_error', 'Kunfupay no pudo validar la sesión. Probá de nuevo en un momento.');
  const datos = await res.json().catch(() => null) as VendedorKunfupay | null;
  if (!datos?.userId || typeof datos.userId !== 'string') throw noAutorizado('Kunfupay no devolvió el vendedor.');
  return datos;
}

/**
 * La cuenta del CRM de ese vendedor. Si no existe, se crea completa (pipeline,
 * etapas, reglas, webhooks) con el vendedor como dueño.
 */
export async function cuentaDeVendedor(v: VendedorKunfupay) {
  const existente = await queryOne(`SELECT * FROM cuentas WHERE kunfupay_vendor_id = $1`, [v.userId]);
  if (existente) {
    if (!existente.kunfupay_instalada || !existente.activo) {
      await query(`UPDATE cuentas SET kunfupay_instalada = true, activo = true, actualizado_en = now() WHERE id = $1`, [existente.id]);
    }
    return { cuenta: existente, creada: false };
  }
  const d = v.userData ?? {};
  const nombre = d.name?.trim() || d.username?.trim() || d.storeSlug?.trim() || 'Mi negocio';
  const slug = `kfp-${v.userId.replace(/[^a-z0-9]/gi, '').toLowerCase().slice(-24)}-${randomBytes(2).toString('hex')}`;
  const { cuenta } = await crearCuenta({
    nombre,
    slug,
    zonaHoraria: d.timezone || undefined,
    owner: {
      nombre,
      // Nunca entra con contraseña: entra por Kunfupay. El email es solo informativo.
      email: (d.email?.trim() || `${v.userId}@vendedores.kunfupay`).toLowerCase(),
      password: randomBytes(24).toString('hex'),
    },
  });
  await query(`UPDATE cuentas SET kunfupay_vendor_id = $2, kunfupay_instalada = true WHERE id = $1`, [cuenta.id, v.userId]);
  await query(`UPDATE usuarios SET kunfupay_user_id = $2 WHERE cuenta_id = $1 AND rol = 'owner'`, [cuenta.id, v.userId]);
  return { cuenta: { ...cuenta, kunfupay_vendor_id: v.userId }, creada: true };
}

/** Sesión del CRM para el vendedor (entra como dueño de su cuenta). */
export async function sesionDeVendedor(v: VendedorKunfupay) {
  const { cuenta, creada } = await cuentaDeVendedor(v);
  const usuario = await queryOne(
    `SELECT id, nombre, email, rol FROM usuarios
      WHERE cuenta_id = $1 AND activo AND (kunfupay_user_id = $2 OR rol = 'owner')
      ORDER BY (kunfupay_user_id = $2) DESC NULLS LAST, creado_en ASC LIMIT 1`,
    [cuenta.id, v.userId],
  );
  if (!usuario) throw noAutorizado('La cuenta no tiene un usuario activo.');
  await query(`UPDATE usuarios SET ultimo_acceso_en = now() WHERE id = $1`, [usuario.id]);
  const sesion: Sesion = { usuarioId: usuario.id, cuentaId: cuenta.id, email: usuario.email, rol: usuario.rol, nombre: usuario.nombre };
  return {
    sesion, creada,
    usuario: { id: usuario.id, nombre: usuario.nombre, email: usuario.email, rol: usuario.rol },
    cuenta: { id: cuenta.id, nombre: cuenta.nombre, moneda: cuenta.moneda, zona_horaria: cuenta.zona_horaria },
  };
}

// --- Webhooks de Kunfupay ----------------------------------------------

/** HMAC-SHA256 en hex del cuerpo crudo, comparado en tiempo constante. */
export function firmaValida(cuerpoCrudo: string, firma: string, clave = kunfupayConfig().webhookKey): boolean {
  if (!clave || !/^[a-f0-9]{64}$/i.test(firma)) return false;
  const esperada = createHmac('sha256', clave).update(cuerpoCrudo).digest('hex');
  return timingSafeEqual(Buffer.from(esperada, 'hex'), Buffer.from(firma.toLowerCase(), 'hex'));
}

const num = (x: unknown) => (typeof x === 'number' ? x : typeof x === 'string' && x.trim() !== '' && !isNaN(Number(x)) ? Number(x) : undefined);
const txt = (x: unknown) => (typeof x === 'string' && x.trim() ? x.trim() : undefined);

/**
 * Una venta de Kunfupay → evento «venta» en el CRM (mueve al lead a Venta,
 * suma a Finanzas, dispara reglas). Toma los campos de forma tolerante porque
 * cada evento trae su forma; si cambia, se ajusta solo esta función.
 */
export function ventaDesdeWebhook(data: any) {
  const p = data?.payload && typeof data.payload === 'object' ? data.payload : data ?? {};
  const comprador = p.customer ?? p.buyer ?? p.client ?? p.user ?? {};
  const centavos = num(p.amount_cents ?? p.amountCents);
  const valor = centavos !== undefined ? centavos / 100 : num(p.amount ?? p.total ?? p.price ?? p.value);
  return {
    email: txt(comprador.email ?? p.email ?? p.customerEmail ?? p.buyerEmail),
    nombre: txt(comprador.name ?? comprador.fullName ?? p.customerName ?? p.buyerName),
    telefono: txt(comprador.phone ?? p.phone),
    valor,
    moneda: txt(p.currency ?? p.moneda)?.toUpperCase(),
    titulo: txt(p.product?.name ?? p.productName ?? p.product_name ?? p.description ?? p.concept),
    id: txt(p.id ?? p.saleId ?? p.paymentId ?? p.payment_id ?? data?.id),
  };
}

/** sale.completed no trae email: se pide la venta a la API pública (clientEmail, clientName). */
export async function completarVenta(v: ReturnType<typeof ventaDesdeWebhook>) {
  if (v.email || !v.id) return v;
  const c = kunfupayConfig();
  if (!c.clientId || !c.clientSecret) return v;
  try {
    const r = await fetch(`${c.apiBase}/public/sales/${encodeURIComponent(v.id)}`, {
      headers: { 'x-client-id': c.clientId, 'x-client-secret': c.clientSecret },
      signal: AbortSignal.timeout(8_000),
    });
    if (!r.ok) return v;
    const j: any = await r.json().catch(() => null);
    const s = j?.data ?? j?.sale ?? j ?? {};
    return { ...v, email: txt(s.clientEmail ?? s.email), nombre: v.nombre ?? txt(s.clientName) };
  } catch { return v; }
}

const EVENTOS_VENTA = new Set([
  'sale.completed', 'external.payment.completed', 'external.productPayment.completed',
  'subscription.invoice.paid', 'external.subscription.payment_succeeded', 'payment_intent.succeeded',
]);

export async function procesarWebhook(cuerpo: any) {
  const { webhookId, event, userId, data } = cuerpo ?? {};
  if (!webhookId || !event) throw new AppError(400, 'peticion_invalida', 'Falta webhookId o event');
  const yaEsta = await queryOne(`INSERT INTO kunfupay_webhook_eventos (webhook_id, evento, vendor_id, cuerpo)
                                 VALUES ($1,$2,$3,$4) ON CONFLICT (webhook_id) DO NOTHING RETURNING webhook_id`,
    [String(webhookId), String(event), userId ? String(userId) : null, JSON.stringify(cuerpo)]);
  if (!yaEsta) return { duplicado: true };

  let resultado: any = { ignorado: true };
  let cuentaId: string | null = null;
  try {
    if (event === 'app.installed' && userId) {
      const { cuenta, creada } = await cuentaDeVendedor({ userId: String(userId), userData: data?.userData });
      cuentaId = cuenta.id; resultado = { cuenta: cuenta.id, creada };
    } else if (event === 'app.uninstalled' && userId) {
      const c = await queryOne(`UPDATE cuentas SET kunfupay_instalada = false, actualizado_en = now()
                                 WHERE kunfupay_vendor_id = $1 RETURNING id`, [String(userId)]);
      cuentaId = c?.id ?? null; resultado = { desinstalada: !!c };
    } else if (EVENTOS_VENTA.has(event) && userId) {
      const c = await queryOne(`SELECT id, moneda FROM cuentas WHERE kunfupay_vendor_id = $1`, [String(userId)]);
      const v = await completarVenta(ventaDesdeWebhook(data));
      if (!c) resultado = { ignorado: true, motivo: 'vendedor_sin_cuenta' };
      else if (!v.email) { cuentaId = c.id; resultado = { ignorado: true, motivo: 'venta_sin_email' }; }
      else {
        cuentaId = c.id;
        const r = await registrarEvento({
          cuentaId: c.id, tipo: 'venta', fuente: 'kunfupay',
          identidad: { email: v.email, nombre: v.nombre, telefono: v.telefono },
          valor: v.valor, moneda: v.moneda ?? c.moneda, titulo: v.titulo, pagoCompletado: true,
          payload: { kunfupay_evento: event, ...(data ?? {}) },
          idempotencyKey: `kunfupay:${v.id ?? webhookId}`,
        });
        resultado = { venta: true, lead: r.leadId, duplicado: r.duplicado };
      }
    }
  } catch (e: any) {
    await query(`UPDATE kunfupay_webhook_eventos SET error = $2 WHERE webhook_id = $1`, [String(webhookId), String(e?.message ?? e)]);
    throw e;
  }
  await query(`UPDATE kunfupay_webhook_eventos SET resultado = $2, cuenta_id = $3 WHERE webhook_id = $1`,
    [String(webhookId), JSON.stringify(resultado), cuentaId]);
  return resultado;
}
