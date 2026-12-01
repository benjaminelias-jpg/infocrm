import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { construirApp } from '../src/app.js';
import { closePool, query, queryOne, pool } from '../src/db/pool.js';
import { registrarEvento } from '../src/modules/eventos.js';
import { procesarEsperasVencidas } from '../src/modules/instagram_dm.js';
import { procesarEventoInstagram } from '../src/modules/instagram_eventos.js';
import { cuentaDePrueba } from './ayuda.js';

// Poner a un lead en un automensaje desde el Chat: el setter le manda el
// calendario, toma la charla a mano y lo deja en un seguimiento «por si no contesta».

let app: any; let token = ''; let cuentaId = '';
const pedir = async (method: string, url: string, payload?: any) => {
  const r = await app.inject({ method, url, headers: { authorization: `Bearer ${token}` }, payload });
  return { codigo: r.statusCode, datos: r.body ? r.json() : null };
};
const nuevoLead = async (u: string) => (await registrarEvento({ cuentaId, tipo: 'lead_creado', identidad: { igUsername: u, igUserId: `ig_${u}` }, fuente: 'manual' })).leadId;
const salientes = async (leadId: string) => (await query(`SELECT cuerpo FROM mensajes WHERE lead_id = $1 AND direccion = 'saliente' ORDER BY creado_en`, [leadId])).map((m: any) => m.cuerpo);
const esperas = async (leadId: string) => query(`SELECT id, flujo_id, esperando, manual FROM flujo_ejecuciones WHERE lead_id = $1 AND estado = 'esperando'`, [leadId]);
const flujo = async (nombre: string, disparo: string, pasos: any[], palabra: string | null = null) =>
  (await pedir('POST', '/api/flujos', { nombre, disparo, palabra_clave: palabra, pasos, activo: true })).datos;
const vencer = async (leadId: string) => {
  await pool.query(`UPDATE flujo_ejecuciones SET reanudar_en = now() - interval '1 second' WHERE lead_id = $1 AND estado = 'esperando'`, [leadId]);
  return procesarEsperasVencidas(cuentaId, 20);
};

/** Seguimiento típico: espera su respuesta 3 h; si no contesta, le escribe. */
const SEGUIMIENTO = [
  { id: 'inicio', tipo: 'inicio', siguiente: 'w' },
  { id: 'w', tipo: 'esperar_respuesta', limite_min: 180, siguiente: 'gracias', siguiente_sin_respuesta: 'm1' },
  { id: 'gracias', tipo: 'etiquetar', etiqueta: 'contesto-seguimiento', siguiente: null },
  { id: 'm1', tipo: 'enviar_dm', texto: 'Hola {{nombre}}, ¿pudiste ver los horarios?', siguiente: null },
];

beforeAll(async () => {
  app = await construirApp(); await app.ready();
  const r = await cuentaDePrueba('Manual');
  cuentaId = r.cuenta.id;
  token = (await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: r.usuario.email, password: 'contrasena-larga-123' } })).json().token;
});
afterAll(async () => { await app?.close(); await closePool(); });

describe('automensaje que se pone a mano desde el Chat', () => {
  it('se puede crear con el disparador «manual» y nunca arranca solo', async () => {
    const f = await flujo('Seguimiento solo', 'manual', SEGUIMIENTO);
    expect(f.disparo).toBe('manual');
    expect(f.activo).toBe(true);
    const lead = await nuevoLead('manual.solo');
    const r = await procesarEventoInstagram(cuentaId, { tipo: 'dm', leadId: lead, texto: 'hola', sinInstagram: true });
    expect(r?.flujo ?? null).toBeNull();
    expect(await esperas(lead)).toHaveLength(0);
  });

  it('lo pone aunque el setter tenga la charla a mano, y escribirle a mano no lo corta', async () => {
    const f = await flujo('Seguimiento calendario', 'manual', SEGUIMIENTO);
    const lead = await nuevoLead('manual.uno');
    // El setter le manda el calendario a mano: los automensajes quedan en pausa.
    expect((await pedir('POST', `/api/chat/${lead}/enviar`, { texto: 'Te paso mi calendario: https://cal.ejemplo/agenda' })).codigo).toBe(201);
    expect((await queryOne(`SELECT automensajes_pausados_hasta > now() AS p FROM leads WHERE id = $1`, [lead])).p).toBe(true);

    const r = await pedir('POST', `/api/ux/chat/${lead}/automatizacion`, { flujo_id: f.id });
    expect(r.codigo).toBe(201);
    expect(r.datos.flujo).toBe('Seguimiento calendario');
    expect(r.datos.esperas).toHaveLength(1);
    expect(r.datos.esperas[0]).toMatchObject({ manual: true, esperando: 'respuesta', flujo: 'Seguimiento calendario' });
    expect(r.datos.esperas[0].puesto_por).toBeTruthy();

    // Le escribe otra vez a mano: el seguimiento sigue.
    await pedir('POST', `/api/chat/${lead}/enviar`, { texto: 'Cualquier duda avisame' });
    expect(await esperas(lead)).toHaveLength(1);

    // No contestó en 3 h: sale el seguimiento.
    expect(await vencer(lead)).toBe(1);
    expect((await salientes(lead)).at(-1)).toBe('Hola manual.uno, ¿pudiste ver los horarios?');
    expect(await esperas(lead)).toHaveLength(0);
  });

  it('si contesta mientras espera su respuesta, sigue por «Si responde» (aunque esté en pausa)', async () => {
    const f = await flujo('Seguimiento responde', 'manual', SEGUIMIENTO);
    const lead = await nuevoLead('manual.dos');
    await pedir('POST', `/api/chat/${lead}/enviar`, { texto: 'Te paso mi calendario' });
    await pedir('POST', `/api/ux/chat/${lead}/automatizacion`, { flujo_id: f.id });
    const r = await procesarEventoInstagram(cuentaId, { tipo: 'dm', leadId: lead, texto: 'dale, ahora lo miro', sinInstagram: true });
    expect(r?.reanudado).toBe(true);
    expect((await queryOne(`SELECT etiquetas FROM leads WHERE id = $1`, [lead])).etiquetas).toContain('contesto-seguimiento');
    expect(await esperas(lead)).toHaveLength(0);
    await vencer(lead);
    expect(await salientes(lead)).not.toContain('Hola manual.dos, ¿pudiste ver los horarios?');
  });

  it('si contesta durante una espera fija, el seguimiento se corta solo', async () => {
    const f = await flujo('Seguimiento fijo', 'manual', [
      { id: 'inicio', tipo: 'inicio', siguiente: 'e' },
      { id: 'e', tipo: 'esperar', minutos: 60, siguiente: 'm' },
      { id: 'm', tipo: 'enviar_dm', texto: 'Seguimiento a la hora', siguiente: null },
    ]);
    const lead = await nuevoLead('manual.tres');
    await pedir('POST', `/api/ux/chat/${lead}/automatizacion`, { flujo_id: f.id });
    expect(await esperas(lead)).toHaveLength(1);
    const r = await procesarEventoInstagram(cuentaId, { tipo: 'dm', leadId: lead, texto: 'ya agendé!', sinInstagram: true });
    expect(r?.seguimiento_cortado).toBe(1);
    expect(await esperas(lead)).toHaveLength(0);
    await vencer(lead);
    expect(await salientes(lead)).not.toContain('Seguimiento a la hora');
    const ej = await queryOne(`SELECT estado, resultado FROM flujo_ejecuciones WHERE flujo_id = $1 AND lead_id = $2`, [f.id, lead]);
    expect(ej.estado).toBe('cancelado');
    expect(JSON.stringify(ej.resultado)).toContain('se cortó solo');
  });

  it('un automensaje automático sí se corta cuando el setter escribe a mano', async () => {
    await flujo('Bienvenida HOLA', 'dm', [
      { id: 'inicio', tipo: 'inicio', siguiente: 'w' },
      { id: 'w', tipo: 'esperar_respuesta', siguiente: null },
    ], 'HOLA');
    const lead = await nuevoLead('manual.cuatro');
    await procesarEventoInstagram(cuentaId, { tipo: 'dm', leadId: lead, texto: 'HOLA', sinInstagram: true });
    expect(await esperas(lead)).toHaveLength(1);
    await pedir('POST', `/api/chat/${lead}/enviar`, { texto: 'Hola! te atiendo yo' });
    expect(await esperas(lead)).toHaveLength(0);
  });

  it('una automatización a la vez: ponerlo en otra corta la anterior; y se puede sacar', async () => {
    const a = await flujo('Seguimiento A', 'manual', SEGUIMIENTO);
    const b = await flujo('Seguimiento B', 'manual', SEGUIMIENTO);
    const lead = await nuevoLead('manual.cinco');
    await pedir('POST', `/api/ux/chat/${lead}/automatizacion`, { flujo_id: a.id });
    const r = await pedir('POST', `/api/ux/chat/${lead}/automatizacion`, { flujo_id: b.id });
    expect(r.datos.cortados).toEqual(['Seguimiento A']);
    expect((await esperas(lead)).map((e: any) => e.flujo_id)).toEqual([b.id]);

    const s = await pedir('POST', `/api/ux/chat/${lead}/automatizacion/sacar`, { flujo_id: b.id });
    expect(s.datos.sacados).toBe(1);
    expect(s.datos.esperas).toHaveLength(0);
  });

  it('lista los automensajes para elegir (los de «a mano» primero) y frena los incompletos', async () => {
    const roto = await flujo('Roto', 'manual', [
      { id: 'inicio', tipo: 'inicio', siguiente: 'm' },
      { id: 'm', tipo: 'enviar_dm', texto: '', siguiente: null },
    ]);
    const lista = (await pedir('GET', '/api/ux/chat/automatizaciones')).datos;
    expect(lista[0].disparo).toBe('manual');
    const seg = lista.find((f: any) => f.nombre === 'Seguimiento calendario');
    expect(seg).toMatchObject({ pasos: 3, mensajes: 1, primer_paso: 'Espera su respuesta 3 h', problema: null });
    expect(seg.veces_a_mano).toBeGreaterThan(0);
    expect(lista.find((f: any) => f.id === roto.id).problema).toBeTruthy();

    const lead = await nuevoLead('manual.seis');
    const r = await pedir('POST', `/api/ux/chat/${lead}/automatizacion`, { flujo_id: roto.id });
    expect(r.codigo).toBe(400);
    expect(JSON.stringify(r.datos)).toContain('«Roto» tiene pasos sin completar');
  });
});
