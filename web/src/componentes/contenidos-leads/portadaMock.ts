import { EN_KUNFUPAY } from '../../modo';

// Portadas de mentira (mock-up) para publicaciones sin imagen: parecen la tapa
// de un reel, un carrusel, una historia o un post de Instagram, con el gancho
// del título en grande. Son SVG generados al vuelo (no pesan ni se descargan)
// y siempre salen iguales para el mismo título. Solo dentro de Kunfupay: ahí
// la demo tiene que verse llena; en la app propia se ve el ícono del tipo.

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

/** Persona hablando a cámara (silueta simple), abajo de la portada. */
function persona(h: number, x = 180): string {
  const piel = PIEL[h % PIEL.length], pelo = PELO[(h >>> 3) % PELO.length];
  const remera = ['#111827', '#f8fafc', '#1d4ed8', '#be185d', '#065f46'][(h >>> 5) % 5];
  const largo = (h >>> 7) % 2 === 0;
  return `
    <path d='M${x - 120} 640 C${x - 115} 520 ${x - 70} 470 ${x} 468 C${x + 70} 470 ${x + 115} 520 ${x + 120} 640 Z' fill='${remera}'/>
    <rect x='${x - 22}' y='420' width='44' height='60' rx='18' fill='${piel}'/>
    ${largo ? `<path d='M${x - 62} 360 C${x - 70} 300 ${x + 70} 300 ${x + 62} 360 L${x + 66} 470 L${x - 66} 470 Z' fill='${pelo}'/>` : ''}
    <ellipse cx='${x}' cy='370' rx='56' ry='66' fill='${piel}'/>
    <path d='M${x - 58} 358 C${x - 60} 296 ${x + 60} 296 ${x + 58} 358 C${x + 40} 330 ${x - 40} 330 ${x - 58} 358 Z' fill='${pelo}'/>
    <circle cx='${x - 20}' cy='374' r='5' fill='#1f1a17'/><circle cx='${x + 20}' cy='374' r='5' fill='#1f1a17'/>
    <path d='M${x - 16} 402 Q${x} 416 ${x + 16} 402' stroke='#7a3b2e' stroke-width='5' fill='none' stroke-linecap='round'/>`;
}

function reel(titulo: string, h: number): string {
  const [c1, c2, res] = PALETAS[h % PALETAS.length];
  const ls = lineas(gancho(titulo), 13, 4);
  const resaltada = (h >>> 4) % ls.length;
  const y0 = 92;
  const texto = ls.map((l, i) => {
    const y = y0 + i * 50;
    const ancho = Math.min(330, l.length * 23 + 28);
    return i === resaltada
      ? `<rect x='${180 - ancho / 2}' y='${y - 36}' width='${ancho}' height='48' rx='10' fill='${res}'/><text x='180' y='${y}' text-anchor='middle' font-size='34' ${FUENTE} fill='${c1}'>${esc(l)}</text>`
      : `<text x='180' y='${y}' text-anchor='middle' font-size='34' ${FUENTE} fill='#fff' stroke='rgba(0,0,0,.25)' stroke-width='1'>${esc(l)}</text>`;
  }).join('');
  return `
    <defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='${c1}'/><stop offset='1' stop-color='${c2}'/></linearGradient></defs>
    <rect width='360' height='640' fill='url(#g)'/>
    <circle cx='300' cy='520' r='150' fill='#fff' opacity='.08'/><circle cx='40' cy='300' r='90' fill='#fff' opacity='.06'/>
    ${persona(h)}
    ${texto}
    <text x='22' y='620' font-size='22' fill='#fff' font-family='Arial, sans-serif' opacity='.9'>▶ ${['48,2 mil', '12,5 mil', '103 mil', '7.904', '31 mil'][(h >>> 9) % 5]}</text>`;
}

function carrusel(titulo: string, h: number): string {
  const [c1, , res] = PALETAS[h % PALETAS.length];
  const fondo = ['#fff7ed', '#f0fdf4', '#eef2ff', '#fdf2f8', '#f8fafc'][(h >>> 2) % 5];
  // Número grande solo si el gancho empieza con uno («7 hooks…»); si no, un emoji.
  const g = gancho(titulo);
  const num = g.match(/^\d+(?=\s)/)?.[0];
  const ls = lineas(num ? g.slice(num.length).trim() : g, 14, 4);
  return `
    <rect width='360' height='640' fill='${fondo}'/>
    <rect x='0' y='0' width='360' height='14' fill='${c1}'/>
    ${num ? `<text x='34' y='230' font-size='190' ${FUENTE} fill='${c1}'>${esc(num)}</text>` : `<text x='34' y='215' font-size='130'>${EMOJIS[(h >>> 6) % EMOJIS.length]}</text>`}
    <rect x='34' y='262' width='70' height='10' rx='5' fill='${res === '#1c1917' ? '#f59e0b' : res}' stroke='${c1}' stroke-width='2'/>
    ${ls.map((l, i) => `<text x='34' y='${330 + i * 44}' font-size='32' ${FUENTE} fill='#111827'>${esc(l)}</text>`).join('')}
    <text x='326' y='600' text-anchor='end' font-size='26' font-family='Arial, sans-serif' font-weight='700' fill='${c1}'>Deslizá →</text>
    <g fill='#111827'><circle cx='150' cy='620' r='5'/><circle cx='168' cy='620' r='5' opacity='.25'/><circle cx='186' cy='620' r='5' opacity='.25'/><circle cx='204' cy='620' r='5' opacity='.25'/></g>`;
}

function historia(titulo: string, h: number): string {
  const [c1, c2] = PALETAS[h % PALETAS.length];
  const ls = lineas(gancho(titulo), 16, 3);
  return `
    <defs><linearGradient id='g' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='${c2}'/><stop offset='1' stop-color='${c1}'/></linearGradient></defs>
    <rect width='360' height='640' fill='url(#g)'/>
    <rect x='20' y='18' width='320' height='5' rx='2.5' fill='#fff' opacity='.5'/><rect x='20' y='18' width='140' height='5' rx='2.5' fill='#fff'/>
    ${persona(h, 180)}
    <rect x='36' y='56' width='288' height='${46 + ls.length * 38}' rx='22' fill='#fff'/>
    ${ls.map((l, i) => `<text x='180' y='${100 + i * 38}' text-anchor='middle' font-size='27' ${FUENTE} fill='#111827'>${esc(l)}</text>`).join('')}
    <rect x='70' y='546' width='220' height='54' rx='27' fill='#fff' opacity='.95'/>
    <text x='180' y='581' text-anchor='middle' font-size='22' font-family='Arial, sans-serif' font-weight='700' fill='${c1}'>Respondé 👇</text>`;
}

function post(titulo: string, h: number): string {
  const [c1, c2, res] = PALETAS[h % PALETAS.length];
  const ls = lineas(gancho(titulo), 14, 5);
  const emoji = EMOJIS[(h >>> 6) % EMOJIS.length];
  return `
    <rect width='360' height='640' fill='${c1}'/>
    <rect x='24' y='120' width='312' height='400' rx='28' fill='${c2}' opacity='.55'/>
    <text x='180' y='200' text-anchor='middle' font-size='64'>${emoji}</text>
    ${ls.map((l, i) => `<text x='180' y='${270 + i * 42}' text-anchor='middle' font-size='31' ${FUENTE} fill='${i === 0 ? res : '#fff'}'>${esc(l)}</text>`).join('')}`;
}

const cache = new Map<string, string>();

/** URL (data:) de una portada inventada para esta publicación. */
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
  return EN_KUNFUPAY && c.titulo ? portadaMock(c.titulo, c.tipo) : null;
}
