import { REPLICA_KUNFUPAY } from '../../modo';

// Portadas de mentira (mock-up) para publicaciones sin imagen: parecen la tapa
// de un reel, un carrusel, una historia o un post de Instagram, con el gancho
// del título en grande. Son SVG generados al vuelo (no pesan ni se descargan)
// y siempre salen iguales para el mismo título. Solo en la demo de Kunfupay: ahí
// tiene que verse llena. En producción nunca se inventa una portada: se ve el ícono del tipo.

const PALETAS: Array<[string, string, string]> = [
  // [color 1, color 2, color del resaltado]
  ['#7c3aed', '#db2777', '#fde047'],
  ['#0f172a', '#334155', '#a3e635'],
  ['#ea580c', '#f43f5e', '#fff7ed'],
  ['#0e7490', '#22c55e', '#fef08a'],
  ['#1e3a8a', '#6366f1', '#f9a8d4'],
  ['#be123c', '#7c2d12', '#fde68a'],
  ['#065f46', '#0f766e', '#fcd34d'],
  ['#18181b', '#3f3f46', '#f472b6'],
  ['#9333ea', '#4f46e5', '#67e8f9'],
  ['#b45309', '#d97706', '#1c1917'],
];
const PIEL = ['#f1c7a5', '#d9a27e', '#b07855', '#8a5a3c', '#f5d6bf'];
const PELO = ['#1f1a17', '#3b2a20', '#6b4a2f', '#a1683a', '#2d2d2d'];
const EMOJIS = ['💸', '🚀', '🔥', '🎯', '📈', '💡', '🧠', '✨', '📲', '🏆'];

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** El gancho limpio: sin «Reel:», «Story:», etc. */
function gancho(titulo: string): string {
  const g = titulo.replace(/^\s*(reel|story|historia|carrusel|post|vivo|live)\s*[:\-–]\s*/i, '').trim() || titulo;
  return g.charAt(0).toUpperCase() + g.slice(1);
}

/** Corta en líneas de ~max letras (máx. 4 líneas, con «…» si sobra). */
function lineas(texto: string, max: number, tope = 4): string[] {
  const out: string[] = [];
  let actual = '';
  for (const p of texto.split(/\s+/)) {
    if ((actual + ' ' + p).trim().length > max && actual) { out.push(actual); actual = p; } else actual = (actual + ' ' + p).trim();
  }
  if (actual) out.push(actual);
  if (out.length > tope) { const r = out.slice(0, tope); r[tope - 1] = `${r[tope - 1].replace(/[.,;:]$/, '')}…`; return r; }
  return out;
}

const FUENTE = "font-family='Arial Black, Helvetica Neue, Arial, sans-serif' font-weight='900'";
const SANS = "font-family='Helvetica Neue, Arial, sans-serif'";
const USUARIOS = ['@tumarca', '@sofi.vende', '@mate.digital', '@lucia.mentora', '@tomas.crea'];

/** Filtros y degradados compartidos: desenfoque para las luces, sombra del texto, viñeta. */
function defs(c1: string, c2: string, vertical = false): string {
  return `<defs>
    <linearGradient id='g' x1='0' y1='0' x2='${vertical ? 0 : 1}' y2='1'><stop offset='0' stop-color='${c1}'/><stop offset='1' stop-color='${c2}'/></linearGradient>
    <linearGradient id='osc' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#000' stop-opacity='0'/><stop offset='1' stop-color='#000' stop-opacity='.6'/></linearGradient>
    <linearGradient id='osc2' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#000' stop-opacity='.35'/><stop offset='1' stop-color='#000' stop-opacity='0'/></linearGradient>
    <radialGradient id='luz' cx='.5' cy='.5' r='.5'><stop offset='0' stop-color='#fff' stop-opacity='.55'/><stop offset='1' stop-color='#fff' stop-opacity='0'/></radialGradient>
    <filter id='bl' x='-50%' y='-50%' width='200%' height='200%'><feGaussianBlur stdDeviation='38'/></filter>
    <filter id='so' x='-20%' y='-20%' width='140%' height='160%'><feDropShadow dx='0' dy='3' stdDeviation='4' flood-color='#000' flood-opacity='.35'/></filter>
    <filter id='sc' x='-20%' y='-20%' width='140%' height='160%'><feDropShadow dx='0' dy='10' stdDeviation='14' flood-color='#000' flood-opacity='.28'/></filter>
  </defs>`;
}

/** Persona hablando a cámara, con algo de volumen (sombra en el cuello, cejas, brillo en el pelo). */
function persona(h: number, x = 180, dy = 0, peloLargo?: boolean): string {
  const piel = PIEL[h % PIEL.length], pelo = PELO[(h >>> 3) % PELO.length];
  const remera = ['#111827', '#f8fafc', '#1d4ed8', '#be185d', '#065f46', '#f59e0b'][(h >>> 5) % 6];
  const largo = peloLargo ?? (h >>> 7) % 2 === 0;
  return `<g transform='translate(0 ${dy})' filter='url(#sc)'>
    <path d='M${x - 150} 640 C${x - 146} 528 ${x - 86} 482 ${x} 478 C${x + 86} 482 ${x + 146} 528 ${x + 150} 640 Z' fill='${remera}'/>
    <path d='M${x - 150} 640 C${x - 146} 528 ${x - 86} 482 ${x} 478 L${x} 640 Z' fill='#000' opacity='.12'/>
    <path d='M${x - 34} 478 Q${x} 512 ${x + 34} 478 L${x + 24} 470 L${x - 24} 470 Z' fill='${piel}'/>
    ${largo ? `<path d='M${x - 70} 352 C${x - 82} 280 ${x + 82} 280 ${x + 70} 352 L${x + 78} 486 Q${x + 50} 500 ${x + 40} 470 L${x - 40} 470 Q${x - 50} 500 ${x - 78} 486 Z' fill='${pelo}'/>` : ''}
    <rect x='${x - 24}' y='418' width='48' height='66' rx='20' fill='${piel}'/>
    <rect x='${x - 24}' y='430' width='48' height='26' fill='#000' opacity='.14'/>
    <circle cx='${x - 58}' cy='376' r='11' fill='${piel}'/><circle cx='${x + 58}' cy='376' r='11' fill='${piel}'/>
    <ellipse cx='${x}' cy='368' rx='58' ry='68' fill='${piel}'/>
    <ellipse cx='${x - 30}' cy='394' rx='11' ry='7' fill='#e11d48' opacity='.16'/><ellipse cx='${x + 30}' cy='394' rx='11' ry='7' fill='#e11d48' opacity='.16'/>
    <path d='M${x - 61} 362 C${x - 68} 282 ${x + 68} 282 ${x + 61} 362 C${x + 44} 322 ${x + 4} 322 ${x - 14} 326 C${x - 36} 330 ${x - 52} 342 ${x - 61} 362 Z' fill='${pelo}'/>
    <path d='M${x - 30} 306 Q${x + 6} 294 ${x + 36} 312' stroke='#fff' stroke-width='5' fill='none' opacity='.16' stroke-linecap='round'/>
    <path d='M${x - 30} 356 q10 -6 20 0 M${x + 10} 356 q10 -6 20 0' stroke='${pelo}' stroke-width='4' fill='none' stroke-linecap='round'/>
    <circle cx='${x - 20}' cy='372' r='5.5' fill='#1f1a17'/><circle cx='${x + 20}' cy='372' r='5.5' fill='#1f1a17'/>
    <circle cx='${x - 18}' cy='370' r='1.8' fill='#fff'/><circle cx='${x + 22}' cy='370' r='1.8' fill='#fff'/>
    <path d='M${x - 18} 400 Q${x} 420 ${x + 18} 400 Q${x} 410 ${x - 18} 400 Z' fill='#fff' stroke='#7a3b2e' stroke-width='3.5' stroke-linejoin='round'/>
  </g>`;
}

/** Fondo con luces desenfocadas: se ve como una foto con profundidad, no un color plano. */
function fondo(c2: string, res: string): string {
  return `<rect width='360' height='640' fill='url(#g)'/>
    <circle cx='310' cy='120' r='130' fill='${c2}' filter='url(#bl)' opacity='.9'/>
    <circle cx='30' cy='430' r='120' fill='${res}' filter='url(#bl)' opacity='.28'/>
    <circle cx='180' cy='330' r='190' fill='url(#luz)' opacity='.5'/>`;
}

function reel(titulo: string, h: number): string {
  const [c1, c2, res] = PALETAS[h % PALETAS.length];
  const ls = lineas(gancho(titulo), 13, 4);
  const resaltada = (h >>> 4) % ls.length;
  const y0 = 96;
  const texto = ls.map((l, i) => {
    const y = y0 + i * 50;
    const ancho = Math.min(336, l.length * 23 + 30);
    return i === resaltada
      ? `<g transform='rotate(-2 180 ${y - 12})'><rect x='${180 - ancho / 2}' y='${y - 37}' width='${ancho}' height='50' rx='12' fill='${res}' filter='url(#so)'/><text x='180' y='${y}' text-anchor='middle' font-size='34' ${FUENTE} fill='${res === '#1c1917' ? '#fff' : '#111827'}'>${esc(l)}</text></g>`
      : `<text x='180' y='${y}' text-anchor='middle' font-size='34' ${FUENTE} fill='#fff' filter='url(#so)'>${esc(l)}</text>`;
  }).join('');
  const vistas = ['48,2 mil', '12,5 mil', '103 mil', '7.904', '31 mil'][(h >>> 9) % 5];
  return `${defs(c1, c2)}${fondo(c2, res)}
    <rect width='360' height='200' fill='url(#osc2)'/>
    ${persona(h, 180, 8)}
    <rect y='440' width='360' height='200' fill='url(#osc)'/>
    ${texto}
    <g fill='none' stroke='#fff' stroke-width='3' opacity='.95'><rect x='306' y='22' width='32' height='32' rx='9'/><path d='M306 33h32M317 22l6 11M327 22l6 11'/></g><path d='M318 40l9 5-9 5z' fill='#fff'/>
    <path d='M24 603l15 9-15 9z' fill='#fff'/><text x='46' y='620' font-size='22' ${SANS} font-weight='700' fill='#fff'>${vistas}</text>`;
}

function carrusel(titulo: string, h: number): string {
  const [c1, c2, res] = PALETAS[h % PALETAS.length];
  // Número grande solo si el gancho empieza con uno («7 hooks…»); si no, un emoji.
  const g = gancho(titulo);
  const num = g.match(/^\d+(?=\s)/)?.[0];
  const ls = lineas(num ? g.slice(num.length).trim() : g, 14, 4);
  const acento = res === '#1c1917' ? '#f59e0b' : res;
  return `${defs(c1, c2)}
    <rect width='360' height='640' fill='#fafaf9'/>
    <circle cx='330' cy='70' r='150' fill='${c1}' filter='url(#bl)' opacity='.22'/>
    <circle cx='20' cy='600' r='140' fill='${c2}' filter='url(#bl)' opacity='.2'/>
    <g fill='#111827' opacity='.07'>${Array.from({ length: 6 }, (_, f) => Array.from({ length: 5 }, (_, c) => `<circle cx='${200 + c * 30}' cy='${390 + f * 30}' r='2.5'/>`).join('')).join('')}</g>
    <circle cx='46' cy='48' r='18' fill='url(#g)'/><text x='74' y='55' font-size='19' ${SANS} font-weight='700' fill='#111827'>${USUARIOS[(h >>> 8) % USUARIOS.length]}</text>
    <rect x='278' y='30' width='58' height='34' rx='17' fill='#111827'/><text x='307' y='54' text-anchor='middle' font-size='18' ${SANS} font-weight='700' fill='#fff'>1/${num && Number(num) < 13 ? Number(num) + 2 : 7}</text>
    ${num ? `<text x='30' y='270' font-size='200' ${FUENTE} fill='url(#g)'>${esc(num)}</text>` : `<text x='30' y='240' font-size='130'>${EMOJIS[(h >>> 6) % EMOJIS.length]}</text>`}
    <rect x='34' y='296' width='84' height='12' rx='6' fill='${acento}'/>
    ${ls.map((l, i) => `<text x='34' y='${364 + i * 46}' font-size='33' ${FUENTE} fill='#111827'>${esc(l)}</text>`).join('')}
    <circle cx='306' cy='576' r='30' fill='url(#g)' filter='url(#so)'/><path d='M294 576h24m-9-9l9 9-9 9' stroke='#fff' stroke-width='4' fill='none' stroke-linecap='round' stroke-linejoin='round'/>
    <text x='34' y='584' font-size='22' ${SANS} font-weight='700' fill='${c1}'>Deslizá</text>
    <g fill='#111827'><circle cx='153' cy='622' r='5'/><circle cx='171' cy='622' r='5' opacity='.2'/><circle cx='189' cy='622' r='5' opacity='.2'/><circle cx='207' cy='622' r='5' opacity='.2'/></g>`;
}

function historia(titulo: string, h: number): string {
  const [c1, c2, res] = PALETAS[h % PALETAS.length];
  const ls = lineas(gancho(titulo), 16, 3);
  const alto = 52 + ls.length * 38;
  return `${defs(c2, c1, true)}${fondo(c2, res)}
    <rect width='360' height='160' fill='url(#osc2)'/>
    <g fill='#fff'><rect x='16' y='16' width='106' height='4' rx='2'/><rect x='127' y='16' width='106' height='4' rx='2' opacity='.45'/><rect x='238' y='16' width='106' height='4' rx='2' opacity='.45'/></g>
    <circle cx='38' cy='50' r='16' fill='#fff'/><circle cx='38' cy='50' r='13' fill='${c1}'/>
    <text x='64' y='57' font-size='18' ${SANS} font-weight='700' fill='#fff'>${USUARIOS[(h >>> 8) % USUARIOS.length]}</text><text x='${70 + USUARIOS[(h >>> 8) % USUARIOS.length].length * 10.5}' y='57' font-size='17' ${SANS} fill='#fff' opacity='.75'>3 h</text>
    ${persona(h, 180, 10)}
    <rect y='460' width='360' height='180' fill='url(#osc)'/>
    <g transform='rotate(-2 180 150)' filter='url(#sc)'><rect x='36' y='92' width='288' height='${alto}' rx='22' fill='#fff'/>
    ${ls.map((l, i) => `<text x='180' y='${140 + i * 38}' text-anchor='middle' font-size='27' ${FUENTE} fill='#111827'>${esc(l)}</text>`).join('')}</g>
    <g filter='url(#sc)'><rect x='50' y='540' width='260' height='62' rx='18' fill='#fff'/><rect x='50' y='540' width='150' height='62' rx='18' fill='${c1}' opacity='.14'/>
    <path d='M180 548v46' stroke='#111827' opacity='.12' stroke-width='2'/>
    <text x='115' y='580' text-anchor='middle' font-size='24' ${FUENTE} fill='${c1}'>SÍ</text><text x='245' y='580' text-anchor='middle' font-size='24' ${FUENTE} fill='#111827'>NO</text></g>`;
}

function post(titulo: string, h: number): string {
  const [c1, c2, res] = PALETAS[h % PALETAS.length];
  const ls = lineas(gancho(titulo), 14, 5);
  const emoji = EMOJIS[(h >>> 6) % EMOJIS.length];
  const alto = 190 + ls.length * 42;
  const y = (640 - alto) / 2;
  return `${defs(c1, c2)}${fondo(c2, res)}
    <g filter='url(#sc)'><rect x='26' y='${y}' width='308' height='${alto}' rx='30' fill='#fff'/></g>
    <circle cx='180' cy='${y}' r='40' fill='#fff'/><text x='180' y='${y + 18}' text-anchor='middle' font-size='48'>${emoji}</text>
    <text x='52' y='${y + 112}' font-size='110' font-family='Georgia, serif' font-weight='700' fill='${c1}' opacity='.18'>“</text>
    ${ls.map((l, i) => `<text x='180' y='${y + 112 + i * 42}' text-anchor='middle' font-size='30' ${FUENTE} fill='${i === 0 ? c1 : '#111827'}'>${esc(l)}</text>`).join('')}
    <rect x='140' y='${y + alto - 62}' width='80' height='6' rx='3' fill='${res === '#1c1917' || res === '#fff7ed' ? c2 : res}'/>
    <text x='180' y='${y + alto - 24}' text-anchor='middle' font-size='18' ${SANS} font-weight='700' fill='#52525b'>${USUARIOS[(h >>> 8) % USUARIOS.length]}</text>`;
}

const cache = new Map<string, string>();

/** URL (data:) de una portada inventada para esta publicación. */
// Fondos suaves para las fotos de perfil de mentira (como una foto con luz de ventana).
const FONDOS_PERFIL: Array<[string, string]> = [
  ['#e0e7ff', '#c7d2fe'], ['#fce7f3', '#fbcfe8'], ['#dcfce7', '#bbf7d0'], ['#fef3c7', '#fde68a'],
  ['#e0f2fe', '#bae6fd'], ['#ede9fe', '#ddd6fe'], ['#ffedd5', '#fed7aa'], ['#f1f5f9', '#e2e8f0'],
];

/**
 * Foto de perfil de mentira (solo demo de Kunfupay): una persona de frente sobre
 * un fondo suave, siempre igual para el mismo lead. Pelo largo si el nombre
 * termina en «a» (Sofía, Lucía…), para que se vea creíble.
 */
export function fotoPerfilMock(clave: string, nombre?: string | null): string {
  const h = hash(clave);
  const [a, b] = FONDOS_PERFIL[(h >>> 9) % FONDOS_PERFIL.length];
  const primero = (nombre ?? '').trim().split(/\s+/)[0]?.toLowerCase() ?? '';
  const largo = primero ? /a$/.test(primero.normalize('NFD').replace(/[\u0300-\u036f]/g, '')) : undefined;
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='54 258 252 252'>
    <defs><linearGradient id='f' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='${a}'/><stop offset='1' stop-color='${b}'/></linearGradient>
    <filter id='sc' x='-20%' y='-20%' width='140%' height='160%'><feDropShadow dx='0' dy='6' stdDeviation='8' flood-color='#000' flood-opacity='.18'/></filter></defs>
    <rect x='54' y='258' width='252' height='252' fill='url(#f)'/>
    ${persona(h, 180, 0, largo)}
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.replace(/\s{2,}/g, ' '))}`;
}

export function portadaMock(titulo: string, tipo?: string | null): string {
  const clave = `${tipo}|${titulo}`;
  const hecha = cache.get(clave);
  if (hecha) return hecha;
  const h = hash(titulo || 'contenido');
  const cuerpo = tipo === 'carrusel' ? carrusel(titulo, h)
    : tipo === 'historia' ? historia(titulo, h)
    : tipo === 'post' || tipo === 'otro' ? post(titulo, h)
    : reel(titulo, h);
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 360 640' width='360' height='640'>${cuerpo}</svg>`;
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.replace(/\s+/g, ' '))}`;
  cache.set(clave, url);
  return url;
}

/** La imagen a mostrar: la real si la hay; si no, dentro de Kunfupay, la inventada. */
export function miniaturaDe(c: { thumbnail_url?: string | null; titulo?: string | null; tipo?: string | null } | null | undefined): string | null {
  if (!c) return null;
  if (c.thumbnail_url) return c.thumbnail_url;
  return REPLICA_KUNFUPAY && c.titulo ? portadaMock(c.titulo, c.tipo) : null;
}
