import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createServer, type Server } from 'node:http';
import { createHmac } from 'node:crypto';
import pg from 'pg';
import { construirApp } from '../src/app.js';
import { closePool, query, queryOne } from '../src/db/pool.js';
import { runMigrations } from '../src/db/migrate.js';
import { config } from '../src/config.js';
import { ventaDesdeWebhook } from '../src/modules/kunfupay.js';

// El CRM como KunfuApp: entra con la sesión de Kunfupay (embed_token) y
// recibe sus webhooks firmados. Kunfupay se simula con un servidor local.

let app: any; let kfp: Server; let llamadas: any[] = [];
const CLAVE = 'whsec_prueba_123';
const VENDEDOR = `va_test_${Date.now().toString(36)}`;

beforeAll(async () => {
  kfp = createServer((req, res) => {
    let cuerpo = '';
    req.on('data', (c) => { cuerpo += c; });
    req.on('end', () => {
      llamadas.push({ url: req.url, headers: req.headers, cuerpo: JSON.parse(cuerpo || '{}') });
      const { token } = JSON.parse(cuerpo || '{}');
      if (req.url === '/api/v1/public/sales/sale_real_9' && req.headers['x-client-secret'] === 'kfs_ok') {
        res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ saleId: 'sale_real_9', clientEmail: 'real@ejemplo.com', clientName: 'Ana Real' })); return;
      }
      if (req.url !== '/api/v1/public/embed/verify' || req.headers['x-client-secret'] !== 'kfs_ok') { res.writeHead(401).end('{}'); return; }
      if (token === 'token-vencido-123') { res.writeHead(401).end('{"error":"expired"}'); return; }
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({
        userId: VENDEDOR, appKey: 'crm', appId: 'app_1', isAppAdmin: false,
        userData: { name: 'Tienda de Marta', email: `marta-${VENDEDOR}@ejemplo.com`, timezone: 'America/Bogota' },
        expiresAt: Date.now() + 3600_000,
      }));
    });
  });
  await new Promise<void>((r) => kfp.listen(0, '127.0.0.1', () => r()));
  const puerto = (kfp.address() as any).port;
  process.env.KUNFUPAY_API_BASE = `http://127.0.0.1:${puerto}/api/v1`;
  process.env.KUNFUPAY_CLIENT_ID = 'kfp_ok';
  process.env.KUNFUPAY_CLIENT_SECRET = 'kfs_ok';
  process.env.KUNFUPAY_WEBHOOK_SIGNING_KEY = CLAVE;
  app = await construirApp(); await app.ready();
});
afterAll(async () => { await app?.close(); kfp?.close(); await closePool(); });

const entrar = (token: string) => app.inject({ method: 'POST', url: '/api/auth/kunfupay', payload: { token } });
const webhook = (cuerpo: any, firma?: string) => {
  const crudo = JSON.stringify(cuerpo);
  return app.inject({
    method: 'POST', url: '/webhooks/kunfupay', payload: crudo,
    headers: { 'content-type': 'application/json', 'x-kunfupay-signature': firma ?? createHmac('sha256', CLAVE).update(crudo).digest('hex'), 'x-kunfupay-webhook-id': cuerpo.webhookId },
  });
};

describe('Entrar con la sesión de Kunfupay', () => {
  it('la primera vez crea la cuenta del vendedor (con su pipeline) y devuelve una sesión del CRM', async () => {
    const r = await entrar('embed-token-valido-1');
    expect(r.statusCode).toBe(200);
    const d = r.json();
    expect(d.nueva).toBe(true);
    expect(d.cuenta.nombre).toBe('Tienda de Marta');
    expect(d.usuario.rol).toBe('owner');
    expect(d.cuenta.zona_horaria).toBe('America/Bogota');
    // Kunfupay recibió el token con las credenciales de la app (nunca el navegador).
    const ultima = llamadas.at(-1);
    expect(ultima.cuerpo.token).toBe('embed-token-valido-1');
    expect(ultima.headers['x-client-id']).toBe('kfp_ok');
    // Con esa sesión, el CRM funciona: tiene su embudo de 8 etapas.
    const p = await app.inject({ method: 'GET', url: '/api/pipelines', headers: { authorization: `Bearer ${d.token}` } });
    expect(p.statusCode).toBe(200);
    const etapas = await query(`SELECT 1 FROM etapas WHERE cuenta_id = $1`, [d.cuenta.id]);
    expect(etapas.length).toBe(8);
  });

  it('las siguientes veces entra a la misma cuenta', async () => {
    const a = (await entrar('embed-token-valido-2')).json();
    const b = (await entrar('embed-token-valido-3')).json();
    expect(a.nueva).toBe(false);
    expect(a.cuenta.id).toBe(b.cuenta.id);
    const n = await queryOne(`SELECT count(*)::int AS n FROM cuentas WHERE kunfupay_vendor_id = $1`, [VENDEDOR]);
    expect(n?.n).toBe(1);
  });

  it('un token vencido o inventado no entra', async () => {
    expect((await entrar('token-vencido-123')).statusCode).toBe(401);
    expect((await entrar('x')).statusCode).toBe(400);
  });
});

describe('Webhooks de Kunfupay', () => {
  it('rechaza una firma falsa', async () => {
    const r = await webhook({ webhookId: 'wh_falso', event: 'app.installed', userId: VENDEDOR }, 'a'.repeat(64));
    expect(r.statusCode).toBe(401);
  });

  it('una venta de Kunfupay entra al CRM como venta del lead (una sola vez aunque llegue repetida)', async () => {
    const venta = { webhookId: `wh_${Date.now()}`, event: 'sale.completed', userId: VENDEDOR,
      data: { id: 'sale_1', amount: 497, currency: 'eur', product: { name: 'Mentoría 1:1' }, customer: { email: 'comprador@ejemplo.com', name: 'Lucía Pérez' } } };
    const r1 = await webhook(venta);
    expect(r1.statusCode).toBe(200);
    expect(r1.json().venta).toBe(true);
    const r2 = await webhook(venta);
    expect(r2.json().duplicado).toBe(true);
    const cuenta = await queryOne(`SELECT id FROM cuentas WHERE kunfupay_vendor_id = $1`, [VENDEDOR]);
    const ventas = await query(`SELECT precio_acordado AS valor, pasarela FROM ventas WHERE cuenta_id = $1`, [cuenta!.id]);
    expect(ventas.length).toBe(1);
    expect(Number(ventas[0].valor)).toBe(497);
    const lead = await queryOne(`SELECT e.slug FROM leads l JOIN oportunidades o ON o.lead_id = l.id JOIN etapas e ON e.id = o.etapa_id WHERE l.cuenta_id = $1 AND l.email = 'comprador@ejemplo.com'`, [cuenta!.id]);
    expect(lead?.slug).toBe('venta');
  });

  it('sale.completed real (sin email) busca el comprador en /public/sales/:saleId', async () => {
    const r = await webhook({ webhookId: `wh_real_${Date.now()}`, event: 'sale.completed', userId: VENDEDOR,
      data: { saleId: 'sale_real_9', productId: 'p1', productName: 'Curso', price: 29.99, netPrice: 27, currency: 'EUR', paymentStatus: 'paid', country: 'ES', date: new Date().toISOString() } });
    expect(r.json().venta).toBe(true);
    const cuenta = await queryOne(`SELECT id FROM cuentas WHERE kunfupay_vendor_id = $1`, [VENDEDOR]);
    const v = await queryOne(`SELECT v.precio_acordado AS valor FROM ventas v JOIN leads l ON l.id = v.lead_id WHERE v.cuenta_id = $1 AND l.email = 'real@ejemplo.com'`, [cuenta!.id]);
    expect(Number(v?.valor)).toBe(29.99);
  });

  it('desinstalar la app marca la cuenta; volver a entrar la reactiva', async () => {
    await webhook({ webhookId: `wh_u_${Date.now()}`, event: 'app.uninstalled', userId: VENDEDOR });
    expect((await queryOne(`SELECT kunfupay_instalada FROM cuentas WHERE kunfupay_vendor_id = $1`, [VENDEDOR]))?.kunfupay_instalada).toBe(false);
    await entrar('embed-token-valido-4');
    expect((await queryOne(`SELECT kunfupay_instalada FROM cuentas WHERE kunfupay_vendor_id = $1`, [VENDEDOR]))?.kunfupay_instalada).toBe(true);
  });

  it('lee montos en centavos y datos dentro de «payload»', () => {
    expect(ventaDesdeWebhook({ payload: { amount_cents: 1990, currency: 'usd', buyer: { email: 'a@b.co' } } }))
      .toMatchObject({ valor: 19.9, moneda: 'USD', email: 'a@b.co' });
  });
});

describe('Esquema propio (DB_SCHEMA) para vivir en una base compartida', () => {
  it('todas las migraciones corren dentro de un esquema «crm» sin tocar «public»', async () => {
    const u = new URL(config.databaseUrl); u.pathname = '/infocrm_test_esquema';
    const admin = new pg.Client({ connectionString: config.databaseUrl });
    await admin.connect();
    await admin.query('DROP DATABASE IF EXISTS infocrm_test_esquema');
    await admin.query('CREATE DATABASE infocrm_test_esquema');
    await admin.end();
    const antes = config.dbSchema;
    (config as any).dbSchema = 'crm';
    try { await runMigrations(u.toString(), true); } finally { (config as any).dbSchema = antes; }
    const c = new pg.Client({ connectionString: u.toString() });
    await c.connect();
    const tablas = await c.query(`SELECT table_schema, count(*)::int AS n FROM information_schema.tables WHERE table_schema IN ('crm','public') GROUP BY 1`);
    await c.end();
    const porEsquema = Object.fromEntries(tablas.rows.map((r: any) => [r.table_schema, r.n]));
    expect(porEsquema.crm).toBeGreaterThanOrEqual(40);
    expect(porEsquema.public ?? 0).toBe(0);
  });
});
