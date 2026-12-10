// Modelo de la pizarra de automatizaciones (sin la librería del lienzo): tipos,
// pasos disponibles, disparadores y funciones puras. Así la LISTA de
// automatizaciones no descarga React Flow; el lienzo se baja al abrir uno.

export type Paso = { id: string; tipo: string; x?: number; y?: number; siguiente?: string | null; [k: string]: any };
export interface Ctx {
  generarAgenda?: (nodoId: string) => void; recursos: any[]; etapas: any[]; etiquetas: string[]; contenidos: any[]; campos?: string[]; recargarRecursos?: () => Promise<any[]>;
  /** Campos de usuario con tipo (texto, número, verdadero/falso, lista). */
  camposUsuario?: CampoUsuario[];
  crearCampoUsuario?: (c: CampoUsuario) => Promise<void>;
  /** Las otras automatizaciones (para «Iniciar otra automatización»). */
  flujos?: Array<{ id: string; nombre: string }>;
  /** La automatización que se está editando. */
  flujoActual?: string;
}

export const uid = () => Math.random().toString(36).slice(2, 10);
export const MAX_TEXTO = 1000;
export const MAX_BOTONES = 13;
export const MAX_TITULO = 20;

export const NODOS: Record<string, { etiqueta: string; icono: string; color: string; grupo: 'Mensajes' | 'Lógica' | 'El lead'; ayuda: string }> = {
  mensaje: { etiqueta: 'Mensaje', icono: '💬', color: '#2a78d6', grupo: 'Mensajes', ayuda: 'Texto, botones, imágenes, audios, archivos y enlaces' },
  acciones: { etiqueta: 'Acciones', icono: '⚡', color: '#f4a261', grupo: 'El lead', ayuda: 'Etiquetas, campos de usuario, puntos, asignar, avisar' },
  enviar_dm: { etiqueta: 'Mandar mensaje', icono: '💬', color: '#2a78d6', grupo: 'Mensajes', ayuda: 'Un mensaje de texto por DM' },
  enviar_recurso: { etiqueta: 'Mandar audio o recurso', icono: '🎙️', color: '#0d9488', grupo: 'Mensajes', ayuda: 'Le llega como nota de voz / archivo' },
  enviar_calendario: { etiqueta: 'Mandar calendario', icono: '📅', color: '#dc2626', grupo: 'Mensajes', ayuda: 'Manda tu link de agenda y marca al lead en rojo «Calendario enviado»' },
  responder_comentario: { etiqueta: 'Responder el comentario', icono: '💭', color: '#2a78d6', grupo: 'Mensajes', ayuda: 'Respuesta pública debajo del reel' },
  pregunta: { etiqueta: 'Pregunta con botones', icono: '❓', color: '#e76f51', grupo: 'Lógica', ayuda: 'Cada botón sale por su propia flecha' },
  condicion: { etiqueta: 'Condición (sí / no)', icono: '🔀', color: '#264653', grupo: 'Lógica', ayuda: 'Una flecha si se cumple y otra si no' },
  router: { etiqueta: 'Aleatorizador', icono: '🎲', color: '#5c6b7a', grupo: 'Lógica', ayuda: 'Manda a cada uno por una rama distinta, al azar o con el % que elijas' },
  esperar_agenda: { etiqueta: 'Esperar a que agende', icono: '📅', color: '#16a34a', grupo: 'Lógica', ayuda: 'Pausa hasta que agende en tu calendario (y si no, sigue por el seguimiento)' },
  esperar_respuesta: { etiqueta: 'Esperar su respuesta', icono: '✍️', color: '#8d99ae', grupo: 'Lógica', ayuda: 'Pausa hasta que escriba (y guarda lo que dice)' },
  esperar: { etiqueta: 'Pausa inteligente', icono: '⏳', color: '#8d99ae', grupo: 'Lógica', ayuda: 'Sigue solo después de minutos, horas o días' },
  etiquetar: { etiqueta: 'Poner etiqueta', icono: '🏷️', color: '#f4a261', grupo: 'El lead', ayuda: 'Para filtrarlo después' },
  quitar_etiqueta: { etiqueta: 'Quitar etiqueta', icono: '🏷️', color: '#f4a261', grupo: 'El lead', ayuda: '' },
  sumar: { etiqueta: 'Sumar puntos', icono: '➕', color: '#0d9488', grupo: 'El lead', ayuda: 'Lead scoring: suma (o resta) puntos al lead' },
  mover_etapa: { etiqueta: 'Mover de etapa', icono: '➡️', color: '#2a9d8f', grupo: 'El lead', ayuda: 'Lo mueve en tu pipeline' },
  asignar: { etiqueta: 'Asignar al equipo', icono: '👤', color: '#2a9d8f', grupo: 'El lead', ayuda: 'Al setter o closer con menos carga' },
  notificar: { etiqueta: 'Avisar al equipo', icono: '🔔', color: '#e9c46a', grupo: 'El lead', ayuda: 'Lo marca en el Chat para que lo atiendan' },
  webhook: { etiqueta: 'Avisar a otra app', icono: '🔗', color: '#8d99ae', grupo: 'El lead', ayuda: 'Zapier, Make, tu email… (webhook)' },
};
export const GRUPOS = ['Mensajes', 'Lógica', 'El lead'] as const;

/**
 * Lo que se ofrece al agregar un paso (estilo ManyChat: pocas opciones y cada
 * una se personaliza adentro). Los tipos viejos siguen funcionando en los
 * flujos guardados, pero ya no se ofrecen. «Mover de etapa» queda archivado.
 */
export const PALETA: Array<{ clave: string; etiqueta: string; icono: string; color: string; ayuda: string }> = [
  { clave: 'mensaje', etiqueta: 'Mensaje', icono: '💬', color: '#2a78d6', ayuda: 'Texto, botones, imagen, audio, archivo, enlace… todo en un paso' },
  { clave: 'pregunta_abierta', etiqueta: 'Pregunta', icono: '❓', color: '#e76f51', ayuda: 'Pregunta y espera: si responde sigue; si no, viene con su seguimiento' },
  { clave: 'acciones', etiqueta: 'Acciones', icono: '⚡', color: '#f4a261', ayuda: 'Etiquetas, campos de usuario, puntos, asignar, avisar, otra app' },
  { clave: 'condicion', etiqueta: 'Condición', icono: '🔀', color: '#264653', ayuda: 'Sí / No según etiquetas, campos de usuario, horario…' },
  { clave: 'router', etiqueta: 'Aleatorizador', icono: '🎲', color: '#5c6b7a', ayuda: 'Reparte al azar o por % (para probar mensajes)' },
  { clave: 'esperar', etiqueta: 'Pausa inteligente', icono: '⏳', color: '#8d99ae', ayuda: 'Espera minutos, horas o días y sigue' },
  { clave: 'esperar_agenda', etiqueta: 'Esperar a que agende', icono: '📅', color: '#16a34a', ayuda: 'Pausa hasta que agende en tu calendario' },
];

/** Bloques de contenido de un «Mensaje» (se mandan en orden). */
export const BLOQUES: Array<{ tipo: string; etiqueta: string; icono: string; ayuda: string }> = [
  { tipo: 'texto', etiqueta: 'Texto', icono: '📝', ayuda: 'Un mensaje de texto (podés poner varios: «Hola» y aparte «¿cómo estás?»)' },
  { tipo: 'imagen', etiqueta: 'Imagen', icono: '🖼️', ayuda: 'Una foto o captura' },
  { tipo: 'archivo', etiqueta: 'Archivo / PDF', icono: '📄', ayuda: 'Una guía, PDF u otro archivo' },
  { tipo: 'audio', etiqueta: 'Audio', icono: '🎙️', ayuda: 'Le llega como nota de voz' },
  { tipo: 'video', etiqueta: 'Video', icono: '🎬', ayuda: 'Un video corto' },
  { tipo: 'enlace', etiqueta: 'Enlace', icono: '🔗', ayuda: 'Un link con su título' },
  { tipo: 'calendario', etiqueta: 'Calendario', icono: '📅', ayuda: 'Tu link para agendar (personal por lead)' },
  { tipo: 'retraso', etiqueta: 'Retraso', icono: '⏱️', ayuda: '«Escribiendo…» unos segundos entre mensajes' },
];

/** Acciones de un paso «Acciones», por grupo (como el menú de ManyChat). */
export const GRUPOS_ACCION = ['Datos de contacto', 'Automatización', 'Bandeja de entrada', 'Otras apps'] as const;
export const ACCIONES: Array<{ tipo: string; etiqueta: string; icono: string; grupo: typeof GRUPOS_ACCION[number]; ayuda: string }> = [
  { tipo: 'campo', etiqueta: 'Establecer campo de usuario', icono: '📥', grupo: 'Datos de contacto', ayuda: 'Guarda un dato: verdadero/falso, texto, número, fecha o una opción' },
  { tipo: 'etiquetar', etiqueta: 'Añadir etiqueta', icono: '🏷️', grupo: 'Datos de contacto', ayuda: 'Etiqueta al contacto para organizarlo y segmentarlo' },
  { tipo: 'quitar_etiqueta', etiqueta: 'Eliminar etiqueta', icono: '🏷️', grupo: 'Datos de contacto', ayuda: 'Cuando ya no le corresponde' },
  { tipo: 'sumar', etiqueta: 'Sumar puntos', icono: '➕', grupo: 'Datos de contacto', ayuda: 'Lead scoring: suma o resta puntos' },
  { tipo: 'nota', etiqueta: 'Agregar una nota', icono: '📝', grupo: 'Datos de contacto', ayuda: 'Queda escrita en la ficha del contacto' },
  { tipo: 'iniciar_flujo', etiqueta: 'Iniciar otra automatización', icono: '▶️', grupo: 'Automatización', ayuda: 'Lo mete en otra automatización desde el principio' },
  { tipo: 'detener_flujo', etiqueta: 'Sacar de automatizaciones', icono: '⏹️', grupo: 'Automatización', ayuda: 'Corta las otras automatizaciones que lo estaban esperando' },
  { tipo: 'asignar', etiqueta: 'Asignar conversación', icono: '👤', grupo: 'Bandeja de entrada', ayuda: 'Al setter o closer con menos carga' },
  { tipo: 'notificar', etiqueta: 'Avisar al equipo', icono: '🔔', grupo: 'Bandeja de entrada', ayuda: 'Lo marca en la Bandeja para que lo atiendan' },
  { tipo: 'webhook', etiqueta: 'Avisar a otra app', icono: '🔗', grupo: 'Otras apps', ayuda: 'Zapier, Make, Google Sheets… (webhook)' },
];

/** Campos de usuario con tipo (como ManyChat). La clave es el nombre visible. */
export type CampoUsuario = { clave: string; nombre: string; tipo: 'texto' | 'numero' | 'si_no' | 'lista' | 'fecha'; opciones?: string[] };
export const TIPOS_CAMPO: Record<CampoUsuario['tipo'], string> = { si_no: 'Verdadero / Falso', texto: 'Texto', numero: 'Número', fecha: 'Fecha', lista: 'Lista de opciones' };
/** Datos propios del contacto que también se pueden establecer. */
export const CAMPOS_SISTEMA: CampoUsuario[] = [
  { clave: '@nombre', nombre: 'Nombre', tipo: 'texto' },
  { clave: '@email', nombre: 'Email', tipo: 'texto' },
  { clave: '@telefono', nombre: 'Teléfono', tipo: 'texto' },
];
/** Botones que siguen el flujo (los de link solo abren el link). */
/** Botón que abre un link (no sigue el flujo). Con `url` vacío también: así se avisa que falta el link. */
/** Lo que sale antes del primer mensaje tras un comentario (si no se cambia). Igual que en el servidor. */
export const APERTURA_TEXTO = '¡Hola! 👋 Gracias por tu comentario. Tocá el botón y te lo mando por acá 👇';
export const APERTURA_BOTON = '¡Sí, quiero!';
/** «GUIA, QUIERO» → ['GUIA', 'QUIERO'] (las palabras clave van separadas por coma). */
export const palabrasDe = (s: any): string[] => String(s ?? '').split(',').map((x) => x.trim()).filter(Boolean);
/** Igual que el servidor: sin mayúsculas, tildes ni signos («Guía!» = «guia»). */
export const claveDePalabra = (s: string) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
export const esLink = (b: any): boolean => typeof b?.url === 'string';
export const botonesFlujo = (n: Paso): any[] => (Array.isArray(n.botones) ? n.botones.filter((b: any) => !esLink(b)) : []);
/** Un solo texto con botones (sin links): sirve de primer mensaje tras un comentario sin necesitar apertura. */
export const esApertura = (n: Paso): boolean => Array.isArray(n.bloques) && n.bloques.length === 1 && n.bloques[0]?.tipo === 'texto'
  && botonesFlujo(n).length >= 1 && !(n.botones ?? []).some(esLink);
/** Cómo se ve un valor guardado (verdadero/falso en vez de true/false). */
export function verValor(v: any): string {
  const t = String(v ?? '').trim();
  if (/^(true|si|sí|verdadero)$/i.test(t)) return 'Verdadero';
  if (/^(false|no|falso)$/i.test(t)) return 'Falso';
  return t;
}

export const DISPAROS: Array<{ v: string; t: string; icono: string; palabra: boolean; ph: string; ayuda: string }> = [
  { v: 'comentario', t: 'Comenta en un reel, post o vivo', icono: '💭', palabra: true, ph: 'ej. GUIA', ayuda: 'Varias palabras separadas por coma. Vacío = cualquier comentario.' },
  { v: 'dm', t: 'Te escribe por DM', icono: '✉️', palabra: true, ph: 'ej. INFO', ayuda: 'Vacío = cualquier mensaje (respuesta automática de bienvenida).' },
  { v: 'historia', t: 'Responde a una historia', icono: '⭕', palabra: true, ph: 'opcional', ayuda: 'Vacío = cualquier respuesta a tus historias.' },
  { v: 'mencion', t: 'Te menciona en su historia', icono: '@', palabra: false, ph: '', ayuda: 'Cada vez que alguien te etiqueta en una historia.' },
  { v: 'reaccion', t: 'Reacciona a un mensaje', icono: '❤️', palabra: false, ph: '', ayuda: 'Cuando reacciona con un emoji a un mensaje tuyo.' },
  { v: 'boton', t: 'Toca un botón', icono: '👉', palabra: true, ph: 'texto o código del botón', ayuda: 'Botones de Instagram (menú, rompehielos).' },
  { v: 'anuncio', t: 'Entra por un link de DM o un anuncio', icono: '🔗', palabra: true, ph: 'ej. GUIA (el ref del link)', ayuda: 'Tu link: ig.me/m/TU_USUARIO?ref=GUIA — ponelo en la bio, historias o anuncios. Cada ref dispara su automatización.' },
  { v: 'por_defecto', t: 'Respuesta por defecto', icono: '💤', palabra: false, ph: '', ayuda: 'Cuando escribe algo que no coincide con ningún otra automatización (máx. 1 vez cada 24 h por persona).' },
  { v: 'manual', t: 'Lo pongo yo desde el chat', icono: '⚡', palabra: false, ph: '', ayuda: 'No arranca solo: lo ponés vos desde la conversación (botón «Automatización»). Ideal para un seguimiento por si no contesta: sigue aunque le escribas vos, y si te contesta se corta solo.' },
];

// ---------------------------------------------------------------------
// Grafo: utilidades (mismo modelo que el motor del servidor)
// ---------------------------------------------------------------------

/** Salidas de un paso: [id de la salida, paso al que apunta]. */
export function salidas(n: Paso): Array<[string, string | null | undefined]> {
  const sin: Array<[string, string]> = (n.tipo === 'pregunta' || n.tipo === 'esperar_respuesta' || n.tipo === 'esperar_agenda') && n.limite_min ? [['sin', n.siguiente_sin_respuesta]] : [];
  if (n.tipo === 'pregunta') return [...(n.opciones ?? []).map((o: any) => [`op:${o.id}`, o.siguiente] as [string, string]), ...sin];
  if (n.tipo === 'esperar_respuesta' || n.tipo === 'esperar_agenda') {
    return [['out', n.siguiente], ...sin, ...(Array.isArray(n.tambien) ? n.tambien : []).map((d: string) => [`y:${d}`, d] as [string, string])];
  }
  if (n.tipo === 'condicion') return [['si', n.siguiente_si], ['no', n.siguiente_no]];
  const extra: Array<[string, string]> = (Array.isArray(n.tambien) ? n.tambien : []).map((d: string) => [`y:${d}`, d]);
  if (n.tipo === 'mensaje') {
    const bot = botonesFlujo(n);
    const sinM: Array<[string, string]> = n.limite_min && (bot.length || n.espera === 'respuesta') ? [['sin', n.siguiente_sin_respuesta]] : [];
    if (bot.length) return [...bot.flatMap((b: any) => [[`bo:${b.id}`, b.siguiente], [`ba:${b.id}`, b.acciones]] as Array<[string, string]>), ...sinM];
    return [['out', n.siguiente], ...sinM, ...extra];
  }
  if (n.tipo === 'router') return [...(n.ramas ?? []).map((r: any) => [`ra:${r.id}`, r.siguiente] as [string, string]), ...extra];
  return [['out', n.siguiente], ...extra];
}

export function conectar(nodos: Paso[], origen: string, salida: string, destino: string | null): Paso[] {
  return nodos.map((n) => {
    if (n.id !== origen) return n;
    if (salida.startsWith('bo:')) {
      const bId = salida.slice(3);
      return { ...n, botones: (n.botones ?? []).map((b: any) => (b.id === bId ? { ...b, siguiente: destino } : b)) };
    }
    if (salida.startsWith('ba:')) {
      // Conector ⚡ del botón: las acciones que se hacen al tocarlo.
      const bId = salida.slice(3);
      return { ...n, botones: (n.botones ?? []).map((b: any) => (b.id === bId ? { ...b, acciones: destino } : b)) };
    }
    if (salida.startsWith('op:')) {
      const opId = salida.slice(3);
      return { ...n, opciones: (n.opciones ?? []).map((o: any) => (o.id === opId ? { ...o, siguiente: destino } : o)) };
    }
    if (salida.startsWith('y:')) {
      // «Y también»: quitar esa flecha extra (o cambiar su destino).
      const viejo = salida.slice(2);
      const lista = (n.tambien ?? []).filter((x: string) => x !== viejo);
      return { ...n, tambien: destino ? [...lista, destino] : lista };
    }
    if (salida === 'mas') {
      // Agregar otra flecha desde el mismo punto (hace esto Y esto).
      return { ...n, tambien: destino && !(n.tambien ?? []).includes(destino) ? [...(n.tambien ?? []), destino] : (n.tambien ?? []) };
    }
    if (salida.startsWith('ra:')) {
      const rId = salida.slice(3);
      return { ...n, ramas: (n.ramas ?? []).map((r: any) => (r.id === rId ? { ...r, siguiente: destino } : r)) };
    }
    if (salida === 'sin') return { ...n, siguiente_sin_respuesta: destino };
    if (salida === 'si') return { ...n, siguiente_si: destino };
    if (salida === 'no') return { ...n, siguiente_no: destino };
    return { ...n, siguiente: destino };
  });
}

export function quitarNodo(nodos: Paso[], id: string): Paso[] {
  const limpiar = (v: any) => (v === id ? null : v);
  return nodos.filter((n) => n.id !== id).map((n) => ({
    ...n,
    ...('siguiente' in n ? { siguiente: limpiar(n.siguiente) } : {}),
    ...(n.tipo === 'condicion' ? { siguiente_si: limpiar(n.siguiente_si), siguiente_no: limpiar(n.siguiente_no) } : {}),
    ...('siguiente_sin_respuesta' in n ? { siguiente_sin_respuesta: limpiar(n.siguiente_sin_respuesta) } : {}),
    ...(n.tipo === 'pregunta' ? { opciones: (n.opciones ?? []).map((o: any) => ({ ...o, siguiente: limpiar(o.siguiente) })) } : {}),
    ...(Array.isArray(n.botones) ? { botones: n.botones.map((b: any) => ({ ...b, siguiente: limpiar(b.siguiente), ...(b.acciones ? { acciones: limpiar(b.acciones) } : {}) })) } : {}),
    ...(n.tipo === 'router' ? { ramas: (n.ramas ?? []).map((r: any) => ({ ...r, siguiente: limpiar(r.siguiente) })) } : {}),
    ...(Array.isArray(n.tambien) ? { tambien: n.tambien.filter((x: string) => x !== id) } : {}),
  }));
}

/** Borra un paso y, si tenía una sola entrada y una sola salida, une lo de antes con lo de después (como n8n). */
export function quitarYUnir(nodos: Paso[], id: string): Paso[] {
  const borrado = nodos.find((n) => n.id === id);
  if (!borrado || borrado.tipo === 'inicio') return nodos;
  const sale = salidas(borrado).map(([, d]) => d).filter((d): d is string => !!d && d !== id);
  const entradas: Array<[string, string]> = [];
  for (const n of nodos) for (const [salida, destino] of salidas(n)) if (destino === id && n.id !== id) entradas.push([n.id, salida]);
  let r = quitarNodo(nodos, id);
  if (entradas.length === 1 && sale.length === 1 && borrado.tipo !== 'pregunta' && borrado.tipo !== 'condicion' && borrado.tipo !== 'router') {
    r = conectar(r, entradas[0][0], entradas[0][1], sale[0]);
  }
  return r;
}

export function alcanzables(nodos: Paso[]): Set<string> {
  const mapa = new Map(nodos.map((n) => [n.id, n]));
  const vistos = new Set<string>();
  const pila = ['inicio'];
  while (pila.length) {
    const id = pila.pop()!;
    if (vistos.has(id) || !mapa.has(id)) continue;
    vistos.add(id);
    for (const [, s] of salidas(mapa.get(id)!)) if (s) pila.push(s);
  }
  return vistos;
}

export function nuevoPaso(tipo: string, datos: Record<string, any> = {}): Paso {
  const base: Paso = { id: uid(), tipo, ...datos };
  if (tipo === 'pregunta' && !base.opciones) base.opciones = [{ id: uid(), titulo: '', siguiente: null }];
  if (tipo === 'mensaje') {
    if (!Array.isArray(base.bloques)) base.bloques = [{ id: uid(), tipo: 'texto', texto: '' }];
    if (!Array.isArray(base.botones)) base.botones = [];
  }
  if (tipo === 'acciones' && !Array.isArray(base.acciones)) base.acciones = [];
  if (tipo === 'router' && !base.ramas) {
    base.modo = 'azar';
    base.ramas = [{ id: uid(), nombre: 'A', peso: 50, siguiente: null }, { id: uid(), nombre: 'B', peso: 50, siguiente: null }];
  }
  // Esperar su respuesta: viene con seguimiento (2 h) ya activado.
  if ((tipo === 'esperar_respuesta' || tipo === 'esperar_agenda') && base.limite_min === undefined) { base.limite_min = 120; base.siguiente_sin_respuesta = null; }
  if (tipo === 'condicion') { base.campo = base.campo ?? 'etiqueta'; base.siguiente_si = null; base.siguiente_no = null; }
  else if (tipo !== 'pregunta' && tipo !== 'router' && !(tipo === 'mensaje' && base.botones?.length) && !('siguiente' in base)) base.siguiente = null;
  return base;
}

/** Botón nuevo de un «Mensaje». */
export const nuevoBoton = (titulo = '') => ({ id: uid(), titulo, siguiente: null as string | null });

/**
 * «Pregunta»: un mensaje que espera que escriba (si responde → sigue) y que
 * ya viene con su seguimiento conectado en «Si no responde».
 */
export function nuevaPregunta(pos: { x: number; y: number }): Paso[] {
  const seguimiento = nuevoPaso('mensaje', {
    x: Math.round(pos.x + 340), y: Math.round(pos.y + 190),
    bloques: [{ id: uid(), tipo: 'texto', texto: '¿Pudiste verlo? 🙌' }],
  });
  const pregunta = nuevoPaso('mensaje', {
    x: Math.round(pos.x), y: Math.round(pos.y), espera: 'respuesta', guardar_en: '',
    bloques: [{ id: uid(), tipo: 'texto', texto: '' }], limite_min: 60, siguiente_sin_respuesta: seguimiento.id,
  });
  return [pregunta, seguimiento];
}

/** ¿Este paso manda algo por DM? (para la regla del primer mensaje). */
export const MANDAN = new Set(['mensaje', 'enviar_dm', 'entregar_recurso', 'enviar_recurso', 'enviar_calendario', 'pregunta']);

/** Ids de los primeros pasos que mandan un mensaje (el «primer mensaje» de cada camino). */
export function primerosMensajes(nodos: Paso[]): Set<string> {
  const mapa = new Map(nodos.map((n) => [n.id, n]));
  const out = new Set<string>();
  const vistos = new Set<string>();
  const pila = [...salidas(mapa.get('inicio') ?? { id: 'inicio', tipo: 'inicio' }).map(([, d]) => d)];
  while (pila.length) {
    const id = pila.pop();
    if (!id || vistos.has(id)) continue;
    vistos.add(id);
    const n = mapa.get(id);
    if (!n) continue;
    if (MANDAN.has(n.tipo)) { out.add(n.id); continue; }
    for (const [, d] of salidas(n)) pila.push(d);
  }
  return out;
}

/** Plantillas escritas como árbol → grafo con posiciones. */
export function arbolAGrafo(pasos: any[]): Paso[] {
  const nodos: Paso[] = [];
  const secuencia = (lista: any[], continuacion: string | null): string | null => {
    const validos = (lista ?? []).filter((p) => p && p.tipo);
    const ids = validos.map((p) => String(p.id ?? uid()));
    validos.forEach((p, i) => {
      const despues = i + 1 < validos.length ? ids[i + 1] : continuacion;
      const { si, no, opciones, sin, pasos: _p, ...resto } = p;
      const n: Paso = { ...resto, id: ids[i], tipo: p.tipo };
      if (p.tipo === 'pregunta') {
        n.opciones = (opciones ?? []).map((o: any) => ({ id: String(o.id ?? uid()), titulo: o.titulo ?? '', siguiente: secuencia(o.pasos ?? [], despues) }));
      } else if (p.tipo === 'condicion') {
        n.siguiente_si = secuencia(si ?? [], despues);
        n.siguiente_no = secuencia(no ?? [], despues);
      } else n.siguiente = despues;
      // «Si no responde en X»: su propio camino (termina ahí).
      if ((p.tipo === 'pregunta' || p.tipo === 'esperar_respuesta' || p.tipo === 'esperar_agenda') && Number(p.limite_min) > 0) {
        n.siguiente_sin_respuesta = secuencia(sin ?? [], null);
      }
      nodos.push(n);
    });
    return ids[0] ?? continuacion;
  };
  const inicio: Paso = { id: 'inicio', tipo: 'inicio', siguiente: null };
  inicio.siguiente = secuencia(pasos, null);
  return ordenar([inicio, ...nodos]);
}

/** Acomoda en columnas de izquierda a derecha según la distancia al disparador. */
/** Alto aproximado de cada paso en la pizarra (cuando todavía no se midió en pantalla). */
export function altoEstimado(n: Paso): number {
  if (n.tipo === 'inicio') return 190;
  if (n.tipo === 'mensaje') {
    const bloques: any[] = n.bloques ?? [];
    const cuerpo = bloques.reduce((t, b) => t + (b.tipo === 'texto' ? 34 + Math.min(4, Math.ceil(String(b.texto ?? '').length / 34)) * 20 : 52), 0);
    const botones: any[] = n.botones ?? [];
    const pie = botones.reduce((t, b) => t + (esLink(b) ? 50 : 72), 0)
      + (botonesFlujo(n).length ? (n.limite_min ? 40 : 0) : 40 + (n.espera ? 80 : 0));
    return 86 + Math.max(cuerpo, 34) + pie;
  }
  if (n.tipo === 'acciones') return 100 + Math.max(1, (n.acciones ?? []).length) * 54;
  if (n.tipo === 'condicion' || n.tipo === 'router' || n.tipo === 'pregunta') return 190;
  return 150;
}

/** Ancho de cada paso en la pizarra (como ManyChat: tarjetas grandes y legibles). */
export const ANCHO_NODO = 300;
const COLUMNA = 420;

export function ordenar(nodos: Paso[], alto: (n: Paso) => number = altoEstimado): Paso[] {
  const mapa = new Map(nodos.map((n) => [n.id, n]));
  const nivel = new Map<string, number>([['inicio', 0]]);
  // Orden en que se descubre cada paso siguiendo las salidas en orden (botón 1, botón 2…;
  // «Si responde» antes que «Si no responde»): así cada columna respeta ese orden y las flechas no se cruzan.
  const descubierto = new Map<string, number>([['inicio', 0]]);
  const cola = ['inicio'];
  while (cola.length) {
    const id = cola.shift()!;
    const n = mapa.get(id);
    if (!n) continue;
    for (const [, s] of salidas(n)) {
      if (s && mapa.has(s) && !nivel.has(s)) { nivel.set(s, nivel.get(id)! + 1); descubierto.set(s, descubierto.size); cola.push(s); }
    }
  }
  const columnas = new Map<number, Paso[]>();
  const sueltos: Paso[] = [];
  const enOrden = [...nodos].sort((a, b) => (descubierto.get(a.id) ?? Infinity) - (descubierto.get(b.id) ?? Infinity));
  for (const n of enOrden) {
    const nv = nivel.get(n.id);
    if (nv === undefined) sueltos.push(n);
    else { if (!columnas.has(nv)) columnas.set(nv, []); columnas.get(nv)!.push(n); }
  }
  const pos = new Map<string, { x: number; y: number }>();
  const ESPACIO = 56;
  let maxY = 0;
  for (const [nv, col] of columnas) {
    // Cada columna se apila con el alto real de sus pasos (un mensaje con botones es más alto que una pausa)
    // y queda centrada en la altura del disparador.
    const altos = col.map((n) => alto(n));
    const total = altos.reduce((t, h) => t + h, 0) + ESPACIO * (col.length - 1);
    let y = -total / 2 + (altos[0] ?? 0) / 2 - 40;
    if (col.length === 1) y = -40;
    col.forEach((n, i) => {
      pos.set(n.id, { x: nv * COLUMNA, y: Math.round(y) });
      maxY = Math.max(maxY, y + altos[i]);
      y += altos[i] + ESPACIO;
    });
  }
  sueltos.forEach((n, i) => pos.set(n.id, { x: i * COLUMNA, y: Math.round(maxY + 160) }));
  return nodos.map((n) => ({ ...n, ...pos.get(n.id) }));
}

/** Busca un lugar donde el paso nuevo no tape a otro (baja hasta encontrar hueco). */
export function lugarLibre(nodos: Paso[], p: { x: number; y: number }, alto: (n: Paso) => number = altoEstimado, altoNuevo = 170) {
  let q = { x: Math.round(p.x), y: Math.round(p.y) };
  for (let i = 0; i < 60; i++) {
    const choca = nodos.find((n) => Math.abs((n.x ?? 0) - q.x) < ANCHO_NODO + 20 && q.y < (n.y ?? 0) + alto(n) + 24 && q.y + altoNuevo + 24 > (n.y ?? 0));
    if (!choca) return q;
    q = { x: q.x, y: Math.round((choca.y ?? 0) + alto(choca) + 40) };
  }
  return q;
}

export function fmtMin(min: number) {
  if (!min) return '—';
  if (min % 1440 === 0) return `${min / 1440} día${min === 1440 ? '' : 's'}`;
  if (min % 60 === 0) return `${min / 60} h`;
  return `${min} min`;
}

/** Contadores que el CRM lleva solo de cada lead (para condiciones y etiquetas dinámicas). */
export const CONTADORES: Array<{ v: string; t: string }> = [
  { v: 'recursos', t: 'Recursos que recibió' },
  { v: 'reels', t: 'Publicaciones distintas que comentó' },
  { v: 'comentarios', t: 'Comentarios que hizo' },
  { v: 'automensajes', t: 'Automatizaciones distintas que recorrió' },
  { v: 'mensajes', t: 'Mensajes que te escribió' },
  { v: 'calendarios', t: 'Veces que le mandaste el calendario' },
  { v: 'reuniones', t: 'Reuniones que agendó' },
  { v: 'puntos', t: 'Puntos (lead scoring)' },
  { v: 'dias', t: 'Días desde que llegó' },
];
export const OPERADORES: Record<string, string> = { mayor_igual: '≥', menor_igual: '≤', igual: '=', mayor: '>', menor: '<' };

export function describirCondicion(p: Paso) {
  switch (p.campo) {
    case 'etiqueta': return `¿Tiene la etiqueta «${p.valor || '…'}»?`;
    case 'etapa': return `¿Está en la etapa «${p.valor || '…'}»?`;
    case 'email': return '¿Ya tenemos su email?';
    case 'telefono': return '¿Ya tenemos su teléfono?';
    case 'texto': return `¿Su mensaje dice «${p.valor || '…'}»?`;
    case 'sigue': return '¿Te sigue en Instagram?';
    case 'agendo': return '¿Agendó la llamada?';
    case 'contador': return `¿${CONTADORES.find((x) => x.v === p.contador)?.t ?? 'Contador'} ${OPERADORES[p.operador ?? 'mayor_igual'] ?? '≥'} ${Number(p.valor) || 0}?`;
    case 'campo': {
      const c = `«${p.campo_nombre || '…'}»`;
      switch (p.operador) {
        case 'verdadero': return `¿${c} es verdadero?`;
        case 'falso': return `¿${c} es falso?`;
        case 'vacio': return `¿${c} está vacío?`;
        case 'distinto': return `¿${c} no es «${p.valor || '…'}»?`;
        case 'igual': return `¿${c} es «${p.valor || '…'}»?`;
        case 'contiene': return `¿${c} dice «${p.valor || '…'}»?`;
        default: return OPERADORES[p.operador] ? `¿${c} ${OPERADORES[p.operador]} ${Number(p.valor) || 0}?` : `¿Ya tenemos ${c}?`;
      }
    }
    case 'horario': return `¿Es horario de atención (${p.desde ?? '09:00'}–${p.hasta ?? '18:00'})?`;
    default: return '¿Se cumple?';
  }
}

/** {{nombre}} → [Nombre] para leerlo como persona (en la pizarra y la prueba). */
export function conVariables(t: string) {
  return t.replace(/\{\{\s*nombre\s*\}\}/gi, '[Nombre]').replace(/\{\{\s*usuario\s*\}\}/gi, '[@usuario]');
}


/**
 * Calendario nativo: después de «Mandar calendario» crea los pasos visibles
 * (y borrables) que antes pasaban por detrás: etiqueta roja al mandarlo,
 * esperar a que agende y, si agenda, sacar la roja + poner la verde + mover
 * de etapa. Lo que seguía después del calendario queda tras «Si agenda».
 */
export function cadenaAgenda(nodos: Paso[], nodoId: string, _etapas?: Array<{ slug: string; nombre: string }>): Paso[] {
  const n = nodos.find((x) => x.id === nodoId);
  if (!n || nodos.some((x) => x.auto_de === nodoId)) return nodos;
  const x = n.x ?? 0, y = n.y ?? 0;
  // «Mover de etapa» está archivado (todavía no hay pipeline): la cadena solo etiqueta y espera.
  const despues = n.siguiente ?? null;
  const verde = nuevoPaso('etiquetar', { etiqueta: 'Reunión agendada', auto_de: nodoId, x: x + 1360, y: y - 60, siguiente: despues });
  const sacar = nuevoPaso('quitar_etiqueta', { etiqueta: 'Calendario enviado', auto_de: nodoId, x: x + 1020, y: y - 60, siguiente: verde.id });
  const espera = nuevoPaso('esperar_agenda', { limite_min: 120, siguiente_sin_respuesta: null, auto_de: nodoId, x: x + 680, y, siguiente: sacar.id });
  const roja = nuevoPaso('etiquetar', { etiqueta: 'Calendario enviado', auto_de: nodoId, x: x + 340, y, siguiente: espera.id });
  return [...nodos.map((m) => (m.id === nodoId ? { ...m, siguiente: roja.id } : m)), roja, espera, sacar, verde];
}

/**
 * Deja el grafo sano: borra flechas a pasos que ya no existen y, si un paso
 * se quedó sin «siguiente» pero tiene flechas «Y también», la primera pasa a
 * ser la principal (así el disparador nunca queda «sin conectar» con una
 * flecha dibujada).
 */
export function sanear(nodos: Paso[]): Paso[] {
  const ids = new Set(nodos.map((n) => n.id));
  const ok = (v: any) => (v && ids.has(v) ? v : null);
  let cambio = false;
  const r = nodos.map((n) => {
    const m: Paso = { ...n };
    const fijar = (k: string) => { if (k in m && m[k] !== ok(m[k])) { m[k] = ok(m[k]); cambio = true; } };
    fijar('siguiente'); fijar('siguiente_si'); fijar('siguiente_no'); fijar('siguiente_sin_respuesta');
    if (Array.isArray(m.opciones)) m.opciones = m.opciones.map((o: any) => (o.siguiente && !ids.has(o.siguiente) ? ((cambio = true), { ...o, siguiente: null }) : o));
    if (Array.isArray(m.botones)) {
      m.botones = m.botones.map((o: any) => {
        let b = o;
        if (b.siguiente && !ids.has(b.siguiente)) { cambio = true; b = { ...b, siguiente: null }; }
        if (b.acciones && !ids.has(b.acciones)) { cambio = true; b = { ...b, acciones: null }; }
        return b;
      });
    }
    if (Array.isArray(m.ramas)) m.ramas = m.ramas.map((o: any) => (o.siguiente && !ids.has(o.siguiente) ? ((cambio = true), { ...o, siguiente: null }) : o));
    if (Array.isArray(m.tambien)) {
      const t = m.tambien.filter((x: string) => ids.has(x) && x !== m.siguiente);
      if (t.length !== m.tambien.length) cambio = true;
      m.tambien = t;
      if (!m.siguiente && t.length && m.tipo !== 'pregunta' && m.tipo !== 'condicion' && m.tipo !== 'router' && !(m.tipo === 'mensaje' && botonesFlujo(m).length)) {
        m.siguiente = t[0]; m.tambien = t.slice(1); cambio = true;
      }
    }
    return m;
  });
  const conv = campoDeBotonANodo(cambio ? r : nodos);
  return conv ?? (cambio ? r : nodos);
}

/**
 * Antes el campo de usuario se guardaba adentro del botón. Ahora va en su
 * propio nodo de Acciones, unido al conector ⚡ del botón (como ManyChat).
 * Devuelve null si no había nada para convertir.
 */
export function campoDeBotonANodo(nodos: Paso[]): Paso[] | null {
  if (!nodos.some((n) => Array.isArray(n.botones) && n.botones.some((b: any) => b.campo))) return null;
  const nuevos: Paso[] = [];
  const r = nodos.map((n) => {
    if (!Array.isArray(n.botones) || !n.botones.some((b: any) => b.campo)) return n;
    let k = 0;
    const botones = n.botones.map((b: any) => {
      if (!b.campo) return b;
      const { campo, valor, ...resto } = b;
      const a: Paso = {
        id: uid(), tipo: 'acciones', x: Math.round((n.x ?? 0) + 30 + k * 40), y: Math.round((n.y ?? 0) + altoEstimado(n) + 50 + k * 120),
        acciones: [{ id: uid(), tipo: 'campo', campo, valor: valor ?? '' }], siguiente: null,
      };
      k++;
      nuevos.push(a);
      return { ...resto, acciones: a.id };
    });
    return { ...n, botones };
  });
  return [...r, ...nuevos];
}


// ---------------------------------------------------------------------
// Plantillas viejas → pasos nuevos (Mensaje / Acciones), estilo ManyChat
// ---------------------------------------------------------------------

const A_ACCION = new Set(['etiquetar', 'quitar_etiqueta', 'sumar', 'asignar', 'notificar', 'webhook']);
const BLOQUE_DE_RECURSO: Record<string, string> = { audio: 'audio', pdf: 'archivo', imagen: 'imagen', video: 'video', link: 'enlace' };

function entradas(nodos: Paso[], id: string): Array<[Paso, string]> {
  const out: Array<[Paso, string]> = [];
  for (const n of nodos) for (const [salida, d] of salidas(n)) if (d === id) out.push([n, salida]);
  return out;
}

/**
 * Convierte pasos viejos (mandar mensaje, pregunta con botones, etiquetar…)
 * en los nuevos y junta los que van seguidos: varios mensajes en un solo
 * «Mensaje» con bloques, varias acciones en un solo «Acciones», y la espera
 * de respuesta adentro del mensaje que la pregunta. «Mover de etapa» se quita
 * (archivado) y la respuesta al comentario pasa al disparador.
 */
/** Saca un paso de una sola salida y une TODAS sus entradas con el paso que venía después. */
function saltear(nodos: Paso[], id: string): Paso[] {
  const b = nodos.find((n) => n.id === id);
  if (!b || b.tipo === 'inicio') return nodos;
  const sale = salidas(b).map(([, d]) => d).filter((d): d is string => !!d && d !== id);
  const llegan: Array<[string, string]> = [];
  for (const n of nodos) for (const [salida, destino] of salidas(n)) if (destino === id && n.id !== id) llegan.push([n.id, salida]);
  let r = quitarNodo(nodos, id);
  if (sale.length === 1) for (const [de, salida] of llegan) r = conectar(r, de, salida, sale[0]);
  return r;
}

export function modernizar(nodosIn: Paso[], recursos: any[] = []): Paso[] {
  let nodos: Paso[] = nodosIn.map((n) => ({ ...n }));
  const inicio = nodos.find((n) => n.tipo === 'inicio');
  // 1) Respuesta pública al comentario → en el disparador.
  const primero = inicio ? nodos.find((n) => n.id === inicio.siguiente) : undefined;
  if (inicio && primero?.tipo === 'responder_comentario') {
    const versiones = [primero.texto, ...(primero.variantes ?? [])].map((x: any) => String(x ?? '').trim()).filter(Boolean);
    nodos = quitarYUnir(nodos, primero.id).map((n) => (n.tipo === 'inicio' ? { ...n, respuesta_publica: versiones } : n));
  }
  // 2) «Mover de etapa» archivado: se saltea y todo lo que llegaba a ese paso sigue al de después
  //    (aunque le lleguen varias flechas, ej. las dos ramas de una pregunta).
  for (const n of nodos.filter((x) => x.tipo === 'mover_etapa')) nodos = saltear(nodos, n.id);
  // 3) Cada paso viejo → su equivalente.
  nodos = nodos.map((n) => {
    const { id, x, y, siguiente, tambien } = n;
    const base = { id, x, y, ...(tambien?.length ? { tambien } : {}) };
    if (n.tipo === 'enviar_dm' || n.tipo === 'entregar_recurso') {
      return { ...base, tipo: 'mensaje', siguiente, bloques: [{ id: uid(), tipo: 'texto', texto: String(n.texto ?? n.recurso ?? '') }], botones: [] };
    }
    if (n.tipo === 'pregunta') {
      return {
        id, x, y, tipo: 'mensaje', bloques: [{ id: uid(), tipo: 'texto', texto: String(n.texto ?? '') }],
        botones: (n.opciones ?? []).map((o: any) => ({ id: o.id, titulo: o.titulo ?? '', siguiente: o.siguiente ?? null })),
        ...(n.limite_min ? { limite_min: n.limite_min, siguiente_sin_respuesta: n.siguiente_sin_respuesta ?? null } : {}),
      };
    }
    if (n.tipo === 'enviar_recurso') {
      const r = recursos.find((q) => q.id === n.recurso_id);
      return { ...base, tipo: 'mensaje', siguiente, bloques: [{ id: uid(), tipo: BLOQUE_DE_RECURSO[r?.tipo] ?? 'archivo', recurso_id: n.recurso_id ?? '' }], botones: [] };
    }
    if (n.tipo === 'enviar_calendario') {
      return { ...base, tipo: 'mensaje', siguiente, bloques: [{ id: uid(), tipo: 'calendario', calendario_id: n.calendario_id, url: n.url, texto: n.texto }], botones: [] };
    }
    if (A_ACCION.has(n.tipo)) {
      const { id: _i, x: _x, y: _y, siguiente: _s, tambien: _t, ...datos } = n;
      return { ...base, tipo: 'acciones', siguiente, acciones: [{ ...datos, id: uid() }] };
    }
    return n;
  });
  // 4) Juntar lo que va seguido (hasta que no haya nada más para juntar).
  for (let vuelta = 0; vuelta < 200; vuelta++) {
    let junto = false;
    for (const a of nodos) {
      // «Esperar su respuesta» después de un mensaje → el mensaje pasa a ser una pregunta.
      const b = a.siguiente ? nodos.find((n) => n.id === a.siguiente) : undefined;
      if (!b || a.tambien?.length) continue;
      const unica = entradas(nodos, b.id).length === 1;
      if (!unica) continue;
      const simple = a.tipo === 'mensaje' && !a.botones?.length && !a.espera && !a.limite_min;
      let nuevo: Paso | null = null;
      if (simple && b.tipo === 'esperar_respuesta') {
        nuevo = { ...a, espera: 'respuesta', guardar_en: b.guardar_en ?? '', siguiente: b.siguiente ?? null, ...(b.limite_min ? { limite_min: b.limite_min, siguiente_sin_respuesta: b.siguiente_sin_respuesta ?? null } : {}), ...(b.tambien?.length ? { tambien: b.tambien } : {}) };
      } else if (simple && b.tipo === 'mensaje' && (a.bloques?.length ?? 0) + (b.bloques?.length ?? 0) <= 10) {
        const { id: _i, x: _x, y: _y, titulo: _t, ...resto } = b;
        nuevo = { ...a, ...resto, bloques: [...(a.bloques ?? []), ...(b.bloques ?? [])] };
        if (b.botones?.length) delete nuevo.siguiente;
      } else if (a.tipo === 'acciones' && b.tipo === 'acciones' && (a.acciones?.length ?? 0) + (b.acciones?.length ?? 0) <= 20) {
        nuevo = { ...a, acciones: [...(a.acciones ?? []), ...(b.acciones ?? [])], siguiente: b.siguiente ?? null, ...(b.tambien?.length ? { tambien: b.tambien } : {}) };
      }
      if (nuevo) {
        nodos = nodos.filter((n) => n.id !== b.id).map((n) => (n.id === a.id ? nuevo! : n));
        junto = true;
        break;
      }
    }
    if (!junto) break;
  }
  return nodos;
}
