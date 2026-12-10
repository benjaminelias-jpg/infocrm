import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import { construirApp } from '../src/app.js';
import { closePool, query, queryOne, pool } from '../src/db/pool.js';
import { registrarEvento } from '../src/modules/eventos.js';
import {
  ejecutarFlujo, reanudarPorMensaje, procesarEsperasVencidas, simularPasos, normalizarFlujo, salidas,
  validarFlujoDetallado, conApertura, APERTURA_BOTON,
} from '../src/modules/instagram_dm.js';
import { cuentaDePrueba } from './ayuda.js';

let app: any; let token = ''; let cuentaId = '';
const pedir = async (method: string, url: string, payload?: any) => {
  const r = await app.inject({ method, url, headers: { authorization: `Bearer ${token}` }, payload });
  return { codigo: r.statusCode, datos: r.body ? r.json() : null };
};
const nuevoLead = async (u: string) => (await registrarEvento({ cuentaId, tipo: 'lead_creado', identidad: { igUsername: u, igUserId: `ig_${u}` }, fuente: 'manual' })).leadId;
const salientes = async (leadId: string) => (await query(`SELECT cuerpo FROM mensajes WHERE lead_id = $1 AND direccion = 'saliente' ORDER BY creado_en, id`, [leadId])).map((m: any) => m.cuerpo);
const campos = async (leadId: string) => (await queryOne(`SELECT campos FROM leads WHERE id = $1`, [leadId])).campos;
const flujo = async (nombre: string, disparo: string, pasos: any[], palabra: string | null = null) =>
  (await pedir('POST', '/api/flujos', { nombre, disparo, palabra_clave: palabra, pasos, activo: true })).datos;
const textos = (r: any) => (r.resultados ?? []).map((x: any) => x.texto).join('\n');

beforeAll(async () => {
  app = await construirApp(); await app.ready();
  const r = await cuentaDePrueba('ManyChat');
  cuentaId = r.cuenta.id;
  token = (await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: r.usuario.email, password: 'contrasena-larga-123' } })).json().token;
});
afterAll(async () => { await app?.close(); await closePool(); });

const texto = (t: string, id = 't') => ({ id, tipo: 'texto', texto: t });

describe('normalizar y salidas de los nodos nuevos', () => {
  it('mensaje con botones: ramifica por botón, sin «siguiente» ni «Y también»', () => {
    const n = normalizarFlujo([
      { id: 'inicio', tipo: 'inicio', siguiente: 'm', respuesta_publica: ['  Te escribí 👀 ', '', 'Revisá tus DMs'] },
      {
        id: 'm', tipo: 'mensaje', siguiente: 'x', tambien: ['x'], espera: 'respuesta', limite_min: 60, siguiente_sin_respuesta: 'x',
        bloques: [{ tipo: 'texto', texto: 'Hola' }, { tipo: 'cualquiera' }, { tipo: 'retraso', segundos: 99 }, texto('¿Vendés algo digital?', 't2')],
        botones: [{ titulo: 'Sí, negocio digital súper largo', siguiente: 'x', campo: ' negocio_digital ', valor: 'true' }, { id: 'b2', titulo: 'No', siguiente: 'nada' }],
      },
      { id: 'x', tipo: 'acciones', acciones: [{ tipo: 'etiquetar', etiqueta: 'Caliente', siguiente: 'm' }, { tipo: 'no_existe' }], siguiente: 'z' },
      { id: 'e1', tipo: 'esperar', segundos: 5000 },
      { id: 'e2', tipo: 'esperar', segundos: 0, minutos: 30 },
    ]);
    const m = n.find((p) => p.id === 'm')!;
    expect(m.bloques.map((b: any) => b.tipo)).toEqual(['texto', 'retraso', 'texto']);
    expect(m.bloques[1].segundos).toBe(10);
    expect(m.bloques[0].id).toBeTruthy();
    expect(m.botones[0]).toMatchObject({ titulo: 'Sí, negocio digital ', siguiente: 'x', campo: 'negocio_digital', valor: 'true' });
    expect(m.botones[1]).toMatchObject({ id: 'b2', siguiente: null });
    expect(m.siguiente).toBeUndefined();
    expect(m.tambien).toBeUndefined();
    expect(m.espera).toBeUndefined();
    expect(salidas(m)).toEqual(['x', null, 'x']);
    const x = n.find((p) => p.id === 'x')!;
    expect(x.acciones).toHaveLength(1);
    expect(x.acciones[0]).toMatchObject({ tipo: 'etiquetar', etiqueta: 'Caliente' });
    expect(x.acciones[0].siguiente).toBeUndefined();
    expect(x.siguiente).toBeNull(); // «z» no existe
    expect(n.find((p) => p.id === 'inicio')!.respuesta_publica).toEqual(['Te escribí 👀', 'Revisá tus DMs']);
    expect(n.find((p) => p.id === 'e1')!.segundos).toBe(3600);
    expect(n.find((p) => p.id === 'e2')!.segundos).toBeUndefined();
  });

  it('mensaje sin botones: «Si responde» / «Si no responde» solo con espera', () => {
    const n = normalizarFlujo([
      { id: 'inicio', tipo: 'inicio', siguiente: 'p' },
      { id: 'p', tipo: 'mensaje', bloques: [texto('¿A qué te dedicás?')], espera: 'respuesta', guardar_en: 'campo:Nicho', limite_min: 120, siguiente: 'a', siguiente_sin_respuesta: 'b' },
      { id: 'q', tipo: 'mensaje', bloques: [texto('Hola')], limite_min: 120, siguiente: 'a', siguiente_sin_respuesta: 'b', espera: 'otra' },
      { id: 'a', tipo: 'mensaje', bloques: [texto('Genial')] },
      { id: 'b', tipo: 'mensaje', titulo: 'Seguimiento', bloques: [texto('¿Pudiste verlo?')] },
    ]);
    const p = n.find((x) => x.id === 'p')!;
    expect(salidas(p)).toEqual(['a', 'b']);
    expect(p.guardar_en).toBe('campo:Nicho');
    const q = n.find((x) => x.id === 'q')!;
    expect(q.espera).toBeUndefined();
    expect(q.limite_min).toBeUndefined();
    expect(salidas(q)).toEqual(['a']);
    expect(n.find((x) => x.id === 'b')!.titulo).toBe('Seguimiento');
  });
});

describe('validación', () => {
  const conPrimero = (primero: any, extra: any[] = []) => normalizarFlujo([
    { id: 'inicio', tipo: 'inicio', siguiente: 'acc' },
    { id: 'acc', tipo: 'acciones', acciones: [{ tipo: 'etiquetar', etiqueta: 'Nuevo' }], siguiente: 'm' },
    { id: 'm', ...primero },
    ...extra,
  ]);

  it('el primer mensaje puede tener de todo: si no es un texto con botones, va una apertura antes', () => {
    const solo = conPrimero({ tipo: 'mensaje', bloques: [texto('Hola'), { tipo: 'imagen', url: 'https://x.test/a.png' }] });
    expect(validarFlujoDetallado(solo)).toEqual([]);
    const g = conApertura(solo);
    const ap = g.find((n) => n.id === 'ap_m')!;
    expect(ap).toMatchObject({ tipo: 'mensaje', apertura_de: 'm' });
    expect(ap.botones).toEqual([{ id: 'abrir', titulo: APERTURA_BOTON, siguiente: 'm' }]);
    // Lo de antes (acciones) ahora lleva a la apertura; el mensaje original queda igual.
    expect(g.find((n) => n.id === 'acc')!.siguiente).toBe('ap_m');
    expect(g.find((n) => n.id === 'm')!.bloques).toHaveLength(2);
    // Texto y botón propios.
    const propio = conApertura(conPrimero({ tipo: 'mensaje', bloques: [texto('Hola')], apertura_texto: 'Tocá 👇', apertura_boton: 'Dale' }));
    expect(propio.find((n) => n.id === 'ap_m')).toMatchObject({ bloques: [{ texto: 'Tocá 👇' }], botones: [{ titulo: 'Dale' }] });
    // Si ya es un texto con botones, no hace falta.
    const ok = conPrimero({ tipo: 'mensaje', bloques: [texto('¿Te lo mando?')], botones: [{ titulo: 'Sí', siguiente: 'm2' }] },
      [{ id: 'm2', tipo: 'mensaje', bloques: [texto('Acá va'), { tipo: 'imagen', url: 'https://x.test/a.png' }] }]);
    expect(validarFlujoDetallado(ok)).toEqual([]);
    expect(conApertura(ok).some((n) => n.id.startsWith('ap_'))).toBe(false);
  });

  it('marca bloques, botones y acciones incompletos', () => {
    const r = validarFlujoDetallado(normalizarFlujo([
      { id: 'inicio', tipo: 'inicio', siguiente: 'm' },
      {
        id: 'm', tipo: 'mensaje', bloques: [texto('¿Seguimos?'), { tipo: 'audio' }, { tipo: 'enlace', url: 'nada' }, texto('', 't3')],
        botones: [{ titulo: '', siguiente: 'a' }],
      },
      { id: 'a', tipo: 'acciones', acciones: [{ tipo: 'campo' }, { tipo: 'webhook', url: 'ftp://x' }, { tipo: 'etiquetar', etiqueta: 'ok' }], siguiente: 'v' },
      { id: 'v', tipo: 'acciones', acciones: [] },
    ])).map((p) => p.texto);
    expect(r).toEqual(expect.arrayContaining([
      'Mensaje: elegí el archivo del bloque 2.',
      'Mensaje: pegá un enlace válido (https://…) en el bloque 3.',
      'Mensaje: el texto del bloque 4 está vacío.',
      'Mensaje: el botón 1 no tiene texto.',
      'Acciones: acción 1 (Guardar campo): elegí el campo.',
      'Acciones: acción 2 (Avisar a otra app): pegá una URL válida (https://…).',
      'Acciones: agregá al menos una acción.',
    ]));
    const botonesSinTexto = validarFlujoDetallado(normalizarFlujo([
      { id: 'inicio', tipo: 'inicio', siguiente: 'm' },
      { id: 'm', tipo: 'mensaje', bloques: [texto('Mirá'), { tipo: 'imagen', url: 'https://x.test/a.png' }], botones: [{ titulo: 'Ok' }] },
    ]), { disparo: 'manual' }).map((p) => p.texto);
    expect(botonesSinTexto).toContain('Mensaje: los botones van debajo de un texto: el último bloque tiene que ser un texto.');
  });

  it('un mensaje con botones corta los círculos; uno sin espera no', () => {
    const circulo = (m: any) => validarFlujoDetallado(normalizarFlujo([
      { id: 'inicio', tipo: 'inicio', siguiente: 'm' },
      { id: 'm', tipo: 'mensaje', ...m },
      { id: 'a', tipo: 'acciones', acciones: [{ tipo: 'sumar', cantidad: 1 }], siguiente: 'm' },
    ]), { disparo: 'manual' }).some((p) => /círculo/.test(p.texto));
    expect(circulo({ bloques: [texto('¿Otra?')], botones: [{ titulo: 'Sí', siguiente: 'a' }] })).toBe(false);
    expect(circulo({ bloques: [texto('¿Otra?')], espera: 'respuesta', siguiente: 'a' })).toBe(false);
    expect(circulo({ bloques: [texto('Hola')], siguiente: 'a' })).toBe(true);
  });
});

describe('prueba (simular) de un flujo estilo ManyChat', () => {
  const pasos = [
    { id: 'inicio', tipo: 'inicio', siguiente: 'm1', respuesta_publica: ['¡Te escribí por privado! 👀'] },
    {
      id: 'm1', tipo: 'mensaje', bloques: [texto('¿Vendés algo digital?')],
      botones: [
        { id: 'si', titulo: 'Negocio digital', campo: 'negocio_digital', valor: 'true', siguiente: 'acc' },
        { id: 'no', titulo: 'Otro', campo: 'negocio_digital', valor: 'false', siguiente: null },
      ],
    },
    { id: 'acc', tipo: 'acciones', acciones: [{ tipo: 'etiquetar', etiqueta: 'Digital' }, { tipo: 'campo', campo: 'Nicho', valor: 'Coaching' }], siguiente: 'c' },
    { id: 'c', tipo: 'condicion', campo: 'campo', campo_nombre: 'negocio_digital', operador: 'verdadero', siguiente_si: 'm2', siguiente_no: null },
    { id: 'm2', tipo: 'mensaje', bloques: [texto('Mirá esto'), { tipo: 'retraso', segundos: 3 }, { tipo: 'enlace', titulo: 'La guía', url: 'https://x.test/guia' }] },
  ];

  it('recorre respuesta pública, botón con campo, acciones y condición tipada', async () => {
    const r = textos(await simularPasos(cuentaId, pasos));
    expect(r).toContain('Respondería el comentario en público: «¡Te escribí por privado! 👀»');
    expect(r).toContain('«¿Vendés algo digital?» con 2 botones');
    expect(r).toContain('el lead toca «Negocio digital»');
    expect(r).toContain('Guardar «negocio_digital» = «Verdadero» (prueba)');
    expect(r).toContain('Poner etiqueta «Digital» (prueba)');
    expect(r).toContain('Guardar «Nicho» = «Coaching» (prueba)');
    expect(r).toContain('¿«negocio_digital» es verdadero? → Sí');
    expect(r).toContain('Esperar 3 s (prueba');
    expect(r).toContain('«La guía https://x.test/guia»');
  });

  it('respeta el botón elegido y «no respondió»', async () => {
    const otro = textos(await simularPasos(cuentaId, pasos, { respuestas: { m1: 'no' } }));
    expect(otro).toContain('el lead toca «Otro»');
    expect(otro).toContain('= «Falso» (prueba)');
    expect(otro).not.toContain('Poner etiqueta');
    const sin = textos(await simularPasos(cuentaId, [
      { id: 'inicio', tipo: 'inicio', siguiente: 'p' },
      { id: 'p', tipo: 'mensaje', bloques: [texto('¿Pudiste verlo?')], espera: 'respuesta', limite_min: 60, siguiente: 'a', siguiente_sin_respuesta: 'b' },
      { id: 'a', tipo: 'mensaje', bloques: [texto('Genial')] },
      { id: 'b', tipo: 'mensaje', bloques: [texto('Te escribo de nuevo')] },
    ], { respuestas: { p: 'sin' } }));
    expect(sin).toContain('no respondió en 1 h');
    expect(sin).toContain('Te escribo de nuevo');
    expect(sin).not.toContain('«Genial»');
  });

  it('la prueba con disparador «comentario» muestra la apertura antes del mensaje', async () => {
    const pasos = [{ id: 'inicio', tipo: 'inicio', siguiente: 'm' }, { id: 'm', tipo: 'mensaje', bloques: [texto('Mirá esto'), { tipo: 'imagen', url: 'https://x.test/a.png' }] }];
    const com = (await pedir('POST', '/api/ux/automensajes/simular', { pasos, disparo: 'comentario' })).datos;
    expect(com.problemas).toEqual([]);
    const t = com.resultados.map((x: any) => x.texto).join('\n');
    expect(t.indexOf(APERTURA_BOTON)).toBeGreaterThan(-1);
    expect(t.indexOf(APERTURA_BOTON)).toBeLessThan(t.indexOf('Mirá esto'));
    const dm = (await pedir('POST', '/api/ux/automensajes/simular', { pasos, disparo: 'dm' })).datos;
    expect(dm.resultados.map((x: any) => x.texto).join('\n')).not.toContain(APERTURA_BOTON);
  });
});

describe('de verdad (sin Instagram)', () => {
  it('botón por payload y por texto: guarda el campo y sigue por su flecha', async () => {
    const f = await flujo('Calificador', 'comentario', [
      { id: 'inicio', tipo: 'inicio', siguiente: 'm1', respuesta_publica: ['Te escribí 👀'] },
      {
        id: 'm1', tipo: 'mensaje', bloques: [texto('¿Vendés algo digital?')],
        botones: [
          { id: 'si', titulo: 'Negocio digital', campo: 'negocio_digital', valor: 'true', siguiente: 'm2' },
          { id: 'no', titulo: 'Otro', campo: 'negocio_digital', valor: 'false', siguiente: null },
        ],
      },
      { id: 'm2', tipo: 'mensaje', bloques: [texto('¡Genial {{nombre}}!'), { tipo: 'retraso', segundos: 2 }, { tipo: 'enlace', titulo: 'La guía', url: 'https://x.test/guia' }], siguiente: 'acc' },
      { id: 'acc', tipo: 'acciones', acciones: [{ tipo: 'etiquetar', etiqueta: 'Digital' }, { tipo: 'campo', campo: 'Nicho', valor: 'Coaching' }, { tipo: 'borrar_campo', campo: 'viejo' }] },
    ], 'GUIA');
    expect(f.activo).toBe(true);
    expect(f.avisos).toEqual([]);

    const lead = await nuevoLead('mc.uno');
    await pool.query(`UPDATE leads SET campos = '{"viejo":"x"}'::jsonb WHERE id = $1`, [lead]);
    const r1: any = await ejecutarFlujo(cuentaId, f.id, { leadId: lead, sinInstagram: true, commentId: 'c-1' });
    expect(r1.estado).toBe('esperando');
    expect(textos(r1)).toContain('Respuesta pública «Te escribí 👀» (simulado');
    expect(await salientes(lead)).toEqual(['¿Vendés algo digital?\n[Negocio digital] [Otro]']);
    const ej = await queryOne(`SELECT id, nodo_id, esperando FROM flujo_ejecuciones WHERE id = $1`, [r1.ejecucionId]);
    expect(ej).toMatchObject({ nodo_id: 'm1', esperando: 'respuesta' });

    expect(await reanudarPorMensaje(cuentaId, lead, { payload: `fx:${ej.id}:m1:si` })).toBe(true);
    expect(await campos(lead)).toEqual({ negocio_digital: 'true', Nicho: 'Coaching' });
    const msgs = await salientes(lead);
    expect(msgs.slice(1)).toEqual(['¡Genial mc.uno!', 'La guía\nhttps://x.test/guia']);
    expect((await queryOne(`SELECT etiquetas FROM leads WHERE id = $1`, [lead])).etiquetas).toContain('Digital');

    // Escribe en vez de tocar: «otro» coincide con el botón.
    const lead2 = await nuevoLead('mc.dos');
    await ejecutarFlujo(cuentaId, f.id, { leadId: lead2, sinInstagram: true });
    expect(await reanudarPorMensaje(cuentaId, lead2, { texto: 'otro' })).toBe(true);
    expect(await campos(lead2)).toEqual({ negocio_digital: 'false' });
    expect(await salientes(lead2)).toHaveLength(1);
  });

  it('por comentario: primero la apertura; al tocarla (o escribir) llega el mensaje completo', async () => {
    const f = await flujo('Con imagen', 'comentario', [
      { id: 'inicio', tipo: 'inicio', siguiente: 'm' },
      { id: 'm', tipo: 'mensaje', bloques: [texto('Acá está {{nombre}}'), { tipo: 'imagen', url: 'https://x.test/a.png', nombre: 'Guía' }, texto('¿Te sirvió?', 't2')],
        botones: [{ id: 'si', titulo: 'Sí', siguiente: null }] },
    ]);
    expect(f.avisos).toEqual([]);
    const lead = await nuevoLead('mc.ap');
    const r: any = await ejecutarFlujo(cuentaId, f.id, { leadId: lead, sinInstagram: true, commentId: 'c-ap' });
    expect(r.estado).toBe('esperando');
    expect(await salientes(lead)).toHaveLength(1);
    expect((await salientes(lead))[0]).toContain(`[${APERTURA_BOTON}]`);
    const ej = await queryOne(`SELECT id, nodo_id FROM flujo_ejecuciones WHERE id = $1`, [r.ejecucionId]);
    expect(ej.nodo_id).toBe('ap_m');
    expect(await reanudarPorMensaje(cuentaId, lead, { payload: `fx:${ej.id}:ap_m:abrir` })).toBe(true);
    const msgs = await salientes(lead);
    expect(msgs.slice(1)).toEqual(['Acá está mc.ap', '🖼️ Guía', '¿Te sirvió?\n[Sí]']);

    // Escribe cualquier cosa en vez de tocar: igual abre la conversación.
    const lead2 = await nuevoLead('mc.ap2');
    await ejecutarFlujo(cuentaId, f.id, { leadId: lead2, sinInstagram: true, commentId: 'c-ap2' });
    expect(await reanudarPorMensaje(cuentaId, lead2, { texto: 'hola' })).toBe(true);
    expect(await salientes(lead2)).toHaveLength(4);

    // Sin comentario (por ejemplo, puesto a mano): va directo, sin apertura.
    const lead3 = await nuevoLead('mc.ap3');
    await ejecutarFlujo(cuentaId, f.id, { leadId: lead3, sinInstagram: true });
    expect((await salientes(lead3))[0]).toBe('Acá está mc.ap3');
  });

  it('pregunta abierta: guarda la respuesta; si no responde, sigue con el seguimiento', async () => {
    const f = await flujo('Pregunta', 'manual', [
      { id: 'inicio', tipo: 'inicio', siguiente: 'p' },
      { id: 'p', tipo: 'mensaje', bloques: [texto('¿A qué te dedicás?')], espera: 'respuesta', guardar_en: 'campo:Nicho', limite_min: 60, siguiente: 'a', siguiente_sin_respuesta: 's' },
      { id: 'a', tipo: 'mensaje', bloques: [texto('Buenísimo: {{campo.Nicho}}')] },
      { id: 's', tipo: 'mensaje', titulo: 'Seguimiento', bloques: [texto('¿Pudiste leerme?')] },
    ]);
    const lead = await nuevoLead('mc.tres');
    await ejecutarFlujo(cuentaId, f.id, { leadId: lead, sinInstagram: true });
    expect(await reanudarPorMensaje(cuentaId, lead, { texto: 'Coaching fitness' })).toBe(true);
    expect(await campos(lead)).toEqual({ Nicho: 'Coaching fitness' });
    expect(await salientes(lead)).toEqual(['¿A qué te dedicás?', 'Buenísimo: Coaching fitness']);

    const lead2 = await nuevoLead('mc.cuatro');
    const r: any = await ejecutarFlujo(cuentaId, f.id, { leadId: lead2, sinInstagram: true });
    await pool.query(`UPDATE flujo_ejecuciones SET reanudar_en = now() - interval '1 minute' WHERE id = $1`, [r.ejecucionId]);
    await procesarEsperasVencidas(cuentaId);
    expect(await salientes(lead2)).toEqual(['¿A qué te dedicás?', '¿Pudiste leerme?']);
  });

  it('condiciones tipadas: verdadero, falso, vacío, distinto e igual numérico', async () => {
    const caso = async (operador: string, valor: string | null, camposLead: Record<string, string>) => {
      const f = await flujo(`Cond ${operador} ${randomUUID().slice(0, 6)}`, 'manual', [
        { id: 'inicio', tipo: 'inicio', siguiente: 'c' },
        { id: 'c', tipo: 'condicion', campo: 'campo', campo_nombre: 'k', operador, valor, siguiente_si: 'si', siguiente_no: 'no' },
        { id: 'si', tipo: 'enviar_dm', texto: 'SI' },
        { id: 'no', tipo: 'enviar_dm', texto: 'NO' },
      ]);
      expect(f.avisos).toEqual([]);
      const lead = await nuevoLead(`cond.${randomUUID().slice(0, 8)}`);
      await pool.query(`UPDATE leads SET campos = $2::jsonb WHERE id = $1`, [lead, JSON.stringify(camposLead)]);
      await ejecutarFlujo(cuentaId, f.id, { leadId: lead, sinInstagram: true });
      return (await salientes(lead))[0];
    };
    expect(await caso('verdadero', null, { k: 'true' })).toBe('SI');
    expect(await caso('verdadero', null, { k: 'Sí' })).toBe('SI');
    expect(await caso('verdadero', null, { k: 'false' })).toBe('NO');
    expect(await caso('falso', null, { k: 'false' })).toBe('SI');
    expect(await caso('falso', null, {})).toBe('NO');
    expect(await caso('vacio', null, {})).toBe('SI');
    expect(await caso('vacio', null, { k: 'algo' })).toBe('NO');
    expect(await caso('distinto', 'Plan A', { k: 'Plan B' })).toBe('SI');
    expect(await caso('distinto', 'Plan A', { k: 'plan a' })).toBe('NO');
    expect(await caso('igual', '20000', { k: '20000.0' })).toBe('SI');
    expect(await caso('igual', 'Fitness', { k: 'fitness' })).toBe('SI');
  });

  it('pausa inteligente en segundos: corta sigue de una, larga pausa y sigue sola', async () => {
    const corta = await flujo('Pausa corta', 'manual', [
      { id: 'inicio', tipo: 'inicio', siguiente: 'e' },
      { id: 'e', tipo: 'esperar', segundos: 5, siguiente: 'm' },
      { id: 'm', tipo: 'enviar_dm', texto: 'Después de la pausa' },
    ]);
    const lead = await nuevoLead('pausa.corta');
    const r: any = await ejecutarFlujo(cuentaId, corta.id, { leadId: lead, sinInstagram: true });
    expect(r.estado).toBe('ok');
    expect(textos(r)).toContain('Esperó 5 s');
    expect(await salientes(lead)).toEqual(['Después de la pausa']);

    const larga = await flujo('Pausa larga', 'manual', [
      { id: 'inicio', tipo: 'inicio', siguiente: 'e' },
      { id: 'e', tipo: 'esperar', segundos: 40, siguiente: 'm' },
      { id: 'm', tipo: 'enviar_dm', texto: 'Pasaron 40 segundos' },
    ]);
    const lead2 = await nuevoLead('pausa.larga');
    const r2: any = await ejecutarFlujo(cuentaId, larga.id, { leadId: lead2, sinInstagram: true });
    expect(r2.estado).toBe('esperando');
    const ej = await queryOne(`SELECT esperando, reanudar_en FROM flujo_ejecuciones WHERE id = $1`, [r2.ejecucionId]);
    expect(ej.esperando).toBe('tiempo');
    const falta = new Date(ej.reanudar_en).getTime() - Date.now();
    expect(falta).toBeGreaterThan(30_000);
    expect(falta).toBeLessThan(45_000);
    expect(textos(r2)).toContain('Esperando 40 s');
    await pool.query(`UPDATE flujo_ejecuciones SET reanudar_en = now() - interval '1 second' WHERE id = $1`, [r2.ejecucionId]);
    await procesarEsperasVencidas(cuentaId);
    expect(await salientes(lead2)).toEqual(['Pasaron 40 segundos']);

    expect(textos(await simularPasos(cuentaId, [
      { id: 'inicio', tipo: 'inicio', siguiente: 'e' }, { id: 'e', tipo: 'esperar', segundos: 90 },
    ]))).toContain('Esperar 1 min 30 s (prueba: sigo de inmediato)');
  });

  it('un archivo borrado adentro de un Mensaje deja el automensaje en pausa', async () => {
    const f = await flujo('Archivo borrado', 'manual', [
      { id: 'inicio', tipo: 'inicio', siguiente: 'm' },
      { id: 'm', tipo: 'mensaje', bloques: [{ tipo: 'audio', recurso_id: randomUUID() }] },
    ]);
    expect(f.activo).toBe(false);
    expect(f.avisos).toContain('Mensaje: el archivo del bloque 1 ya no existe. Elegí otro.');
  });
});

describe('campos de usuario con tipo', () => {
  it('guarda la lista sin repetidos (sin importar mayúsculas) y valida el tipo', async () => {
    expect((await pedir('GET', '/api/ux/automensajes/campos-usuario')).datos).toEqual([]);
    const r = await pedir('PUT', '/api/ux/automensajes/campos-usuario', {
      campos: [
        { clave: 'Nicho', nombre: 'Nicho', tipo: 'texto' },
        { clave: 'Negocio digital', nombre: 'Negocio digital', tipo: 'si_no' },
        { clave: 'Facturación', nombre: 'Facturación', tipo: 'numero' },
        { clave: 'Plan', nombre: 'Plan', tipo: 'lista', opciones: ['A', 'B', 'A'] },
        { clave: 'nicho', nombre: 'Nicho', tipo: 'lista', opciones: ['Fitness'] },
      ],
    });
    expect(r.codigo).toBe(200);
    const lista = (await pedir('GET', '/api/ux/automensajes/campos-usuario')).datos;
    expect(lista).toHaveLength(4);
    expect(lista.find((c: any) => c.clave.toLowerCase() === 'nicho')).toEqual({ clave: 'nicho', nombre: 'Nicho', tipo: 'lista', opciones: ['Fitness'] });
    expect(lista.find((c: any) => c.clave === 'Plan').opciones).toEqual(['A', 'B']);
    expect(lista.find((c: any) => c.clave === 'Negocio digital').opciones).toBeUndefined();
    expect((await pedir('PUT', '/api/ux/automensajes/campos-usuario', { campos: [{ clave: 'x', nombre: 'x', tipo: 'hora' }] })).codigo).toBe(400);
  });
});
