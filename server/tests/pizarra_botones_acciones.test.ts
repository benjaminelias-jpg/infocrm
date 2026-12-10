import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import { construirApp } from '../src/app.js';
import { closePool, query, queryOne, pool } from '../src/db/pool.js';
import { registrarEvento } from '../src/modules/eventos.js';
import {
  ejecutarFlujo, reanudarPorMensaje, simularPasos, normalizarFlujo, salidas, validarFlujoDetallado,
  mensajeConBotones, esMensajeDeApertura, fechaEnZona,
} from '../src/modules/instagram_dm.js';
import { limpiarCacheKunfuCalendar, slugDeLink, slugificar } from '../src/modules/kunfu_calendar.js';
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
const texto = (t: string, id = 't') => ({ id, tipo: 'texto', texto: t });
const acciones = (id: string, lista: any[], siguiente: string | null = null) => ({ id, tipo: 'acciones', acciones: lista, siguiente });

beforeAll(async () => {
  app = await construirApp(); await app.ready();
  const r = await cuentaDePrueba('Botones');
  cuentaId = r.cuenta.id;
  await pool.query(`UPDATE cuentas SET zona_horaria = 'America/Argentina/Buenos_Aires' WHERE id = $1`, [cuentaId]);
  token = (await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: r.usuario.email, password: 'contrasena-larga-123' } })).json().token;
});
afterAll(async () => { await app?.close(); await closePool(); });

// Calificador: «Negocio digital» → Verdadero, «Físico» → Falso (por el conector ⚡ de cada botón).
const calificador = () => [
  { id: 'inicio', tipo: 'inicio', siguiente: 'm1' },
  {
    id: 'm1', tipo: 'mensaje', bloques: [texto('¿Qué vendés?')],
    botones: [
      { id: 'dig', titulo: 'Negocio digital', siguiente: 'm2', acciones: 'aV' },
      { id: 'fis', titulo: 'Físico', siguiente: 'm2', acciones: 'aF' },
    ],
  },
  acciones('aV', [{ id: 'x1', tipo: 'campo', campo: 'negocio digital', valor: 'true' }]),
  acciones('aF', [{ id: 'x2', tipo: 'campo', campo: 'negocio digital', valor: 'false' }, { id: 'x3', tipo: 'etiquetar', etiqueta: 'Físico' }]),
  { id: 'm2', tipo: 'mensaje', bloques: [texto('¡Listo {{nombre}}!')] },
];

describe('botones: conector ⚡ de acciones', () => {
  it('normaliza y cuenta el nodo de acciones como alcanzable', () => {
    const n = normalizarFlujo(calificador());
    const m1 = n.find((x) => x.id === 'm1')!;
    expect(m1.botones.map((b: any) => b.acciones)).toEqual(['aV', 'aF']);
    expect(salidas(m1)).toEqual(expect.arrayContaining(['m2', 'aV', 'aF']));
    expect(validarFlujoDetallado(n)).toEqual([]);
    // Un nodo de acciones vacío conectado al ⚡ se revisa.
    const vacio = normalizarFlujo([...calificador().filter((x) => x.id !== 'aV'), acciones('aV', [])]);
    expect(validarFlujoDetallado(vacio).some((p) => p.nodo === 'aV')).toBe(true);
    // Si el destino no existe, se descarta.
    const roto = normalizarFlujo([{ id: 'inicio', tipo: 'inicio', siguiente: 'm' }, { id: 'm', tipo: 'mensaje', bloques: [texto('Hola')], botones: [{ id: 'b', titulo: 'Sí', acciones: 'nada' }] }]);
    expect(roto[1].botones[0].acciones).toBeUndefined();
  });

  it('de verdad: al tocar el botón corre su nodo de acciones y sigue por su flecha', async () => {
    const f = await flujo('Calificador ⚡', 'dm', calificador());
    expect(f.avisos).toEqual([]);
    const lead = await nuevoLead('bt.uno');
    const r: any = await ejecutarFlujo(cuentaId, f.id, { leadId: lead, sinInstagram: true });
    expect(r.estado).toBe('esperando');
    expect(await reanudarPorMensaje(cuentaId, lead, { payload: `fx:${r.ejecucionId}:m1:dig` })).toBe(true);
    expect(await campos(lead)).toEqual({ 'negocio digital': 'true' });
    expect((await salientes(lead)).slice(1)).toEqual(['¡Listo bt.uno!']);

    const lead2 = await nuevoLead('bt.dos');
    await ejecutarFlujo(cuentaId, f.id, { leadId: lead2, sinInstagram: true });
    expect(await reanudarPorMensaje(cuentaId, lead2, { texto: 'físico' })).toBe(true);
    expect(await campos(lead2)).toEqual({ 'negocio digital': 'false' });
    expect((await queryOne(`SELECT etiquetas FROM leads WHERE id = $1`, [lead2])).etiquetas).toContain('Físico');
  });

  it('en la prueba: muestra la acción del botón elegido', async () => {
    const t = textos(await simularPasos(cuentaId, calificador(), { respuestas: { m1: 'fis' } }));
    expect(t).toContain('el lead toca «Físico»');
    expect(t).toContain('Guardar «negocio digital» = «Falso» (prueba)');
    expect(t).not.toContain('= «Verdadero»');
    expect(t).toContain('¡Listo');
  });

  it('el nodo de acciones con su propia flecha sigue después («Y también»)', async () => {
    const pasos = [
      { id: 'inicio', tipo: 'inicio', siguiente: 'm1' },
      { id: 'm1', tipo: 'mensaje', bloques: [texto('¿Seguimos?')], botones: [{ id: 'si', titulo: 'Sí', siguiente: 'm2', acciones: 'a' }] },
      acciones('a', [{ id: 'z', tipo: 'etiquetar', etiqueta: 'Tocó sí' }], 'm3'),
      { id: 'm2', tipo: 'mensaje', bloques: [texto('Principal')] },
      { id: 'm3', tipo: 'mensaje', bloques: [texto('Extra')] },
    ];
    const t = textos(await simularPasos(cuentaId, pasos));
    expect(t.indexOf('Tocó sí')).toBeLessThan(t.indexOf('Principal'));
    expect(t.indexOf('Principal')).toBeLessThan(t.indexOf('Extra'));
  });
});

describe('botones de link', () => {
  const conLink = (extra: any[] = []) => [
    { id: 'inicio', tipo: 'inicio', siguiente: 'm' },
    { id: 'm', tipo: 'mensaje', bloques: [texto('Mirá la clase 👇')], botones: [{ id: 'l', titulo: 'Ver clase', url: ' https://x.test/clase ' }, ...extra], siguiente: 'm2' },
    { id: 'm2', tipo: 'mensaje', bloques: [texto('¿Te gustó?')] },
  ];

  it('normaliza: el de link no tiene flecha; si todos son de link, el mensaje sigue por su «siguiente»', () => {
    const n = normalizarFlujo(conLink());
    const m = n.find((x) => x.id === 'm')!;
    expect(m.botones).toEqual([{ id: 'l', titulo: 'Ver clase', url: 'https://x.test/clase', siguiente: null }]);
    expect(m.siguiente).toBe('m2');
    expect(salidas(m)).toEqual(['m2']);
    expect(esMensajeDeApertura(m)).toBe(false);
    // Con uno de flujo, el mensaje pausa y su «siguiente» se va.
    const n2 = normalizarFlujo(conLink([{ id: 'o', titulo: 'Otro', siguiente: 'm2', acciones: 'zz', url: undefined }]));
    expect(n2.find((x) => x.id === 'm')!.siguiente).toBeUndefined();
  });

  it('arma la plantilla de botones (web_url + postback) y el texto del Chat', () => {
    const r = mensajeConBotones('Hola', [{ id: 'l', titulo: 'Ver clase', url: 'https://x.test/c' }, { id: 'o', titulo: 'Otro' }], 7, 'm');
    expect(r.mensaje).toEqual({
      attachment: { type: 'template', payload: { template_type: 'button', text: 'Hola', buttons: [
        { type: 'web_url', url: 'https://x.test/c', title: 'Ver clase' },
        { type: 'postback', title: 'Otro', payload: 'fx:7:m:o' },
      ] } },
    });
    expect(r.cuerpo).toBe('Hola\n[🔗 Ver clase] [Otro]');
    expect(mensajeConBotones('Hola', [{ id: 'o', titulo: 'Otro' }], 7, 'm').mensaje).toEqual({
      text: 'Hola', quick_replies: [{ content_type: 'text', title: 'Otro', payload: 'fx:7:m:o' }],
    });
  });

  it('valida el link, hasta 3 botones y texto de hasta 640', () => {
    const malo = validarFlujoDetallado(normalizarFlujo([
      { id: 'inicio', tipo: 'inicio', siguiente: 'm' },
      { id: 'm', tipo: 'mensaje', bloques: [texto('x'.repeat(700))], botones: [
        { id: 'a', titulo: 'A', url: 'no-es-link' }, { id: 'b', titulo: 'B' }, { id: 'c', titulo: 'C' }, { id: 'd', titulo: 'D' },
      ] },
    ])).map((p) => p.texto).join('\n');
    expect(malo).toContain('el botón 1 necesita un link válido (https://…).');
    expect(malo).toContain('con un botón de link van hasta 3 botones (límite de Instagram).');
    expect(malo).toContain('hasta 640 caracteres');
  });

  it('solo con botones de link no se pausa: manda y sigue', async () => {
    const f = await flujo('Link', 'dm', conLink());
    expect(f.avisos).toEqual([]);
    const lead = await nuevoLead('bt.link');
    const r: any = await ejecutarFlujo(cuentaId, f.id, { leadId: lead, sinInstagram: true });
    expect(r.estado).not.toBe('esperando');
    expect(await salientes(lead)).toEqual(['Mirá la clase 👇\n[🔗 Ver clase]', '¿Te gustó?']);
  });

  it('link + botón de flujo: pausa y el postback lo reanuda', async () => {
    const f = await flujo('Link y flujo', 'dm', conLink([{ id: 'o', titulo: 'Más info', siguiente: 'm2' }]));
    const lead = await nuevoLead('bt.mix');
    const r: any = await ejecutarFlujo(cuentaId, f.id, { leadId: lead, sinInstagram: true });
    expect(r.estado).toBe('esperando');
    expect(await salientes(lead)).toEqual(['Mirá la clase 👇\n[🔗 Ver clase] [Más info]']);
    expect(await reanudarPorMensaje(cuentaId, lead, { payload: `fx:${r.ejecucionId}:m:o` })).toBe(true);
    expect((await salientes(lead))[1]).toBe('¿Te gustó?');
  });
});

describe('Establecer campo de usuario', () => {
  const correr = async (u: string, lista: any[], ctx: any = {}) => {
    const f = await flujo(`Campos ${u}`, 'manual', [{ id: 'inicio', tipo: 'inicio', siguiente: 'a' }, acciones('a', lista)]);
    const lead = await nuevoLead(u);
    await pool.query(`UPDATE leads SET campos = '{"Edad":"30","Nicho":"Fitness","viejo":"x"}'::jsonb WHERE id = $1`, [lead]);
    const r: any = await ejecutarFlujo(cuentaId, f.id, { leadId: lead, sinInstagram: true, ...ctx });
    return { lead, r };
  };

  it('fijar, borrar, sumar/restar, hoy, respuesta y copiar', async () => {
    const { lead, r } = await correr('cp.uno', [
      { id: '1', tipo: 'campo', campo: 'negocio digital', valor: 'true' },
      { id: '2', tipo: 'campo', campo: 'viejo', modo: 'borrar' },
      { id: '3', tipo: 'campo', campo: 'Edad', modo: 'sumar', cantidad: 5 },
      { id: '4', tipo: 'campo', campo: 'Puntos', modo: 'restar', cantidad: '2' },
      { id: '5', tipo: 'campo', campo: 'Alta', modo: 'hoy' },
      { id: '6', tipo: 'campo', campo: 'Vence', modo: 'hoy', dias: 7 },
      { id: '7', tipo: 'campo', campo: 'Dijo', modo: 'respuesta' },
      { id: '8', tipo: 'campo', campo: 'Copia', modo: 'copiar', desde: 'Nicho' },
      { id: '9', tipo: 'campo', campo: 'Saludo', valor: 'Hola {{nombre}}: {{ultima_respuesta}}' },
    ], { texto: 'quiero la guía' });
    const hoy = fechaEnZona('America/Argentina/Buenos_Aires');
    const c = await campos(lead);
    expect(c).toMatchObject({
      'negocio digital': 'true', Edad: '35', Puntos: '-2', Alta: hoy, Vence: fechaEnZona('America/Argentina/Buenos_Aires', 7),
      Dijo: 'quiero la guía', Copia: 'Fitness', Saludo: 'Hola cp.uno: quiero la guía',
    });
    expect(c.viejo).toBeUndefined();
    const t = textos(r);
    expect(t).toContain('Guardar «negocio digital» = «Verdadero»');
    expect(t).toContain('«Edad» +5 (queda en 35)');
    expect(t).toContain('«Alta» = hoy');
    expect(t).toContain('Borrar «viejo»');
  });

  it('campos del contacto: @email, @telefono, @nombre', async () => {
    const { lead, r } = await correr('cp.dos', [
      { id: '1', tipo: 'campo', campo: '@email', modo: 'respuesta' },
      { id: '2', tipo: 'campo', campo: '@telefono', valor: 'no tengo' },
      { id: '3', tipo: 'campo', campo: '@nombre', valor: 'Ana' },
    ], { texto: 'mi mail es Ana@Correo.com' });
    const l = await queryOne(`SELECT email, telefono, nombre FROM leads WHERE id = $1`, [lead]);
    expect(l).toMatchObject({ email: 'ana@correo.com', telefono: null, nombre: 'Ana' });
    expect(textos(r)).toContain('no parece un teléfono');
  });

  it('valida lo que falta', () => {
    const v = (a: any) => validarFlujoDetallado(normalizarFlujo([{ id: 'inicio', tipo: 'inicio', siguiente: 'a' }, acciones('a', [a])])).map((p) => p.texto).join('\n');
    expect(v({ tipo: 'campo', campo: 'X', modo: 'sumar' })).toContain('poné cuánto sumar o restar');
    expect(v({ tipo: 'campo', campo: 'X', modo: 'copiar' })).toContain('elegí de qué campo copiar');
    expect(v({ tipo: 'campo', modo: 'hoy' })).toContain('elegí el campo');
    expect(v({ tipo: 'nota' })).toContain('escribí la nota');
    expect(v({ tipo: 'iniciar_flujo' })).toContain('elegí qué automatización iniciar');
    expect(v({ tipo: 'campo', campo: 'X', modo: 'restar', cantidad: 3 })).toBe('');
  });
});

describe('acciones nuevas', () => {
  it('nota con variables', async () => {
    const f = await flujo('Nota', 'manual', [{ id: 'inicio', tipo: 'inicio', siguiente: 'a' }, acciones('a', [{ id: '1', tipo: 'nota', texto: 'Pidió la guía ({{usuario}})' }])]);
    const lead = await nuevoLead('ac.nota');
    await ejecutarFlujo(cuentaId, f.id, { leadId: lead, sinInstagram: true });
    const n = await queryOne(`SELECT cuerpo FROM notas WHERE lead_id = $1`, [lead]);
    expect(n.cuerpo).toBe('Pidió la guía (@ac.nota)');
  });

  it('iniciar otra automatización (no a sí misma, hasta 3 encadenadas)', async () => {
    const destino = await flujo('Destino', 'manual', [{ id: 'inicio', tipo: 'inicio', siguiente: 'm' }, { id: 'm', tipo: 'mensaje', bloques: [texto('Desde la otra')] }]);
    const origen = await flujo('Origen', 'manual', [{ id: 'inicio', tipo: 'inicio', siguiente: 'a' }, acciones('a', [{ id: '1', tipo: 'iniciar_flujo', flujo_id: destino.id }])]);
    const lead = await nuevoLead('ac.ini');
    const r: any = await ejecutarFlujo(cuentaId, origen.id, { leadId: lead, sinInstagram: true });
    expect(textos(r)).toContain('Inició «Destino»');
    expect(await salientes(lead)).toEqual(['Desde la otra']);
    // En la prueba solo lo cuenta.
    const sim = textos(await simularPasos(cuentaId, [{ id: 'inicio', tipo: 'inicio', siguiente: 'a' }, acciones('a', [{ id: '1', tipo: 'iniciar_flujo', flujo_id: destino.id }])]));
    expect(sim).toContain('Iniciaría «Destino» (prueba)');
    // A sí misma, no.
    const yo = await flujo('Yo', 'manual', [{ id: 'inicio', tipo: 'inicio', siguiente: 'a' }, acciones('a', [])]);
    await pedir('PATCH', `/api/flujos/${yo.id}`, { pasos: [{ id: 'inicio', tipo: 'inicio', siguiente: 'a' }, acciones('a', [{ id: '1', tipo: 'iniciar_flujo', flujo_id: yo.id }])] });
    const r2: any = await ejecutarFlujo(cuentaId, yo.id, { leadId: lead, sinInstagram: true });
    expect(textos(r2)).toContain('no puede iniciarse a sí misma');
    // Profundidad: A→B→C→D corta en el 4.º.
    const d = await flujo('D', 'manual', [{ id: 'inicio', tipo: 'inicio', siguiente: 'm' }, { id: 'm', tipo: 'mensaje', bloques: [texto('D')] }]);
    const cc = await flujo('C', 'manual', [{ id: 'inicio', tipo: 'inicio', siguiente: 'a' }, acciones('a', [{ id: '1', tipo: 'iniciar_flujo', flujo_id: d.id }])]);
    const b = await flujo('B', 'manual', [{ id: 'inicio', tipo: 'inicio', siguiente: 'a' }, acciones('a', [{ id: '1', tipo: 'iniciar_flujo', flujo_id: cc.id }])]);
    const a = await flujo('A', 'manual', [{ id: 'inicio', tipo: 'inicio', siguiente: 'a' }, acciones('a', [{ id: '1', tipo: 'iniciar_flujo', flujo_id: b.id }])]);
    const lead3 = await nuevoLead('ac.prof');
    await ejecutarFlujo(cuentaId, a.id, { leadId: lead3, sinInstagram: true, nivel: 1 });
    const anotC = await queryOne(`SELECT resultado FROM flujo_ejecuciones WHERE flujo_id = $1 AND lead_id = $2`, [cc.id, lead3]);
    expect(JSON.stringify(anotC.resultado)).toContain('automatizaciones encadenadas');
    expect(await salientes(lead3)).toEqual([]);
  });

  it('sacar de automatizaciones: corta las esperas de las otras, no la propia', async () => {
    const espera = await flujo('Espera', 'manual', [
      { id: 'inicio', tipo: 'inicio', siguiente: 'm' },
      { id: 'm', tipo: 'mensaje', bloques: [texto('¿Seguís?')], botones: [{ id: 's', titulo: 'Sí' }] },
    ]);
    const corta = await flujo('Corta', 'manual', [{ id: 'inicio', tipo: 'inicio', siguiente: 'a' }, acciones('a', [{ id: '1', tipo: 'detener_flujo', flujo_id: espera.id }])]);
    const todas = await flujo('Todas', 'manual', [
      { id: 'inicio', tipo: 'inicio', siguiente: 'a' }, acciones('a', [{ id: '1', tipo: 'detener_flujo' }], 'm'),
      { id: 'm', tipo: 'mensaje', bloques: [texto('¿Y vos?')], botones: [{ id: 's', titulo: 'Sí' }] },
    ]);
    const lead = await nuevoLead('ac.det');
    const e1: any = await ejecutarFlujo(cuentaId, espera.id, { leadId: lead, sinInstagram: true });
    const r: any = await ejecutarFlujo(cuentaId, corta.id, { leadId: lead, sinInstagram: true });
    expect(textos(r)).toContain('Sacado de «Espera»: 1 espera cortada');
    expect((await queryOne(`SELECT estado FROM flujo_ejecuciones WHERE id = $1`, [e1.ejecucionId])).estado).toBe('cancelado');
    const e2: any = await ejecutarFlujo(cuentaId, espera.id, { leadId: lead, sinInstagram: true });
    const r2: any = await ejecutarFlujo(cuentaId, todas.id, { leadId: lead, sinInstagram: true });
    expect(textos(r2)).toContain('Sacado de las demás automatizaciones: 1 espera cortada');
    expect((await queryOne(`SELECT estado FROM flujo_ejecuciones WHERE id = $1`, [e2.ejecucionId])).estado).toBe('cancelado');
    expect((await queryOne(`SELECT estado FROM flujo_ejecuciones WHERE id = $1`, [r2.ejecucionId])).estado).toBe('esperando');
  });
});

describe('campos de tipo fecha', () => {
  it('se puede crear y comparar (antes/después/hace más/menos de N días)', async () => {
    const put = await pedir('PUT', '/api/ux/automensajes/campos-usuario', { campos: [{ clave: 'Alta', nombre: 'Alta', tipo: 'fecha' }] });
    expect(put.codigo).toBe(200);
    expect(put.datos).toEqual([{ clave: 'Alta', nombre: 'Alta', tipo: 'fecha' }]);
    const caso = async (operador: string, valor: string, fecha: string) => {
      const pasos = [
        { id: 'inicio', tipo: 'inicio', siguiente: 'c' },
        { id: 'c', tipo: 'condicion', campo: 'campo', campo_nombre: 'Alta', operador, valor, siguiente_si: 'si', siguiente_no: 'no' },
        { id: 'si', tipo: 'mensaje', bloques: [texto('SI')] }, { id: 'no', tipo: 'mensaje', bloques: [texto('NO')] },
      ];
      const f = await flujo(`Fecha ${operador} ${valor} ${fecha}`, 'manual', pasos);
      const lead = await nuevoLead(`fe.${operador}.${Math.random().toString(36).slice(2, 7)}`);
      await pool.query(`UPDATE leads SET campos = jsonb_build_object('Alta', $2::text) WHERE id = $1`, [lead, fecha]);
      await ejecutarFlujo(cuentaId, f.id, { leadId: lead, sinInstagram: true });
      return (await salientes(lead))[0];
    };
    const z = 'America/Argentina/Buenos_Aires';
    expect(await caso('antes', 'hoy', fechaEnZona(z, -1))).toBe('SI');
    expect(await caso('antes', 'hoy', fechaEnZona(z, 1))).toBe('NO');
    expect(await caso('despues', '2020-01-01', fechaEnZona(z))).toBe('SI');
    expect(await caso('hace_mas', '10', fechaEnZona(z, -15))).toBe('SI');
    expect(await caso('hace_mas', '10', fechaEnZona(z, -3))).toBe('NO');
    expect(await caso('hace_menos', '10', fechaEnZona(z, -3))).toBe('SI');
    expect(await caso('antes', 'hoy', 'no es fecha')).toBe('NO');
  });
});

describe('KunfuCalendar', () => {
  afterEach(() => { vi.restoreAllMocks(); limpiarCacheKunfuCalendar(); });
  const perfil = (slug: string) => ({
    displayName: 'Benja Elías', slug, timezone: 'America/Argentina/Buenos_Aires', avatarUrl: 'https://img.test/a.png', bio: '',
    services: [{ id: 's1', title: 'Llamada de 30 min', description: '', slug: 'llamada', durationMin: 30, priceCents: 0, currency: 'USD', isHighlighted: false, sortOrder: 0 }],
  });
  const simular = (existe: (slug: string) => boolean) => {
    const real = globalThis.fetch;
    return vi.spyOn(globalThis, 'fetch').mockImplementation(async (url: any, init?: any) => {
      const u = String(url);
      const m = u.match(/^https:\/\/calendar\.kunfupay\.com\/api\/public\/vendors\/([^/?]+)$/);
      if (!m) return real(url, init);
      const slug = decodeURIComponent(m[1]);
      return existe(slug)
        ? new Response(JSON.stringify(perfil(slug)), { status: 200, headers: { 'content-type': 'application/json' } })
        : new Response(JSON.stringify({ error: 'vendor_not_found' }), { status: 404, headers: { 'content-type': 'application/json' } });
    });
  };

  it('saca el slug del link', () => {
    expect(slugificar('Benjamín  Elías!')).toBe('benjamin-elias');
    expect(slugDeLink('https://calendar.kunfupay.com/u/benja')).toBe('benja');
    expect(slugDeLink('calendar.kunfupay.com/en/u/Benja/llamada?x=1')).toBe('benja');
    expect(slugDeLink('benja-elias')).toBe('benja-elias');
    expect(slugDeLink('https://otro.com/u/benja')).toBeNull();
  });

  it('sin conectar: sugiere por el nombre (sin guardar); conectar, perder y desconectar', async () => {
    await pool.query(`UPDATE cuentas SET nombre = 'Benja Elías' WHERE id = $1`, [cuentaId]);
    let existe = (s: string) => s === 'benja-elias';
    const espia = simular((s) => existe(s));
    const g = await pedir('GET', '/api/kunfu-calendar');
    expect(g.codigo).toBe(200);
    expect(g.datos).toMatchObject({
      conectado: false, slug: null, link: null, perfil: null, perdido: false,
      origen: 'https://calendar.kunfupay.com', panel: '/home/kunfuapps/embed/dev-oneandone-sllti3',
      sugerido: { slug: 'benja-elias', displayName: 'Benja Elías', link: 'https://calendar.kunfupay.com/u/benja-elias' },
    });
    expect(g.datos.sugerido.services[0]).toEqual({
      title: 'Llamada de 30 min', slug: 'llamada', durationMin: 30, priceCents: 0, currency: 'USD',
      link: 'https://calendar.kunfupay.com/u/benja-elias/llamada',
    });
    expect((await queryOne(`SELECT kunfu_calendar_slug FROM cuentas WHERE id = $1`, [cuentaId])).kunfu_calendar_slug).toBeNull();

    const malo = await pedir('POST', '/api/kunfu-calendar', { link: 'https://calendar.kunfupay.com/u/nadie' });
    expect(malo.codigo).toBe(400);
    expect(malo.datos.mensaje).toBe('No encontramos ese KunfuCalendar. Revisá el link (calendar.kunfupay.com/u/tu-nombre).');

    const ok = await pedir('POST', '/api/kunfu-calendar', { link: 'https://calendar.kunfupay.com/u/benja-elias/llamada' });
    expect(ok.codigo).toBe(200);
    expect(ok.datos).toMatchObject({ conectado: true, slug: 'benja-elias', link: 'https://calendar.kunfupay.com/u/benja-elias', perdido: false, sugerido: null });
    expect(ok.datos.perfil).toMatchObject({ displayName: 'Benja Elías', link: 'https://calendar.kunfupay.com/u/benja-elias' });
    expect(ok.datos.perfil.slug).toBeUndefined();

    // Lo desactivaron (404): queda «perdido».
    existe = () => false; limpiarCacheKunfuCalendar();
    const perdido = await pedir('GET', '/api/kunfu-calendar');
    expect(perdido.datos).toMatchObject({ conectado: false, slug: 'benja-elias', perdido: true, perfil: null });

    const fuera = await pedir('DELETE', '/api/kunfu-calendar');
    expect(fuera.datos).toMatchObject({ conectado: false, slug: null, perdido: false, sugerido: null });
    expect(espia).toHaveBeenCalled();
  });

  it('si KunfuCalendar no responde, no rompe', async () => {
    const real = globalThis.fetch;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url: any, init?: any) => {
      if (String(url).startsWith('https://calendar.kunfupay.com/')) throw new Error('caído');
      return real(url, init);
    });
    const g = await pedir('GET', '/api/kunfu-calendar');
    expect(g.codigo).toBe(200);
    expect(g.datos).toMatchObject({ conectado: false, sugerido: null });
  });
});
