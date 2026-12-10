// Contrato con el panel de Kunfupay (el mismo que usa Auto DM,
// Tool-AutoDM/src/lib/kunfupay-embed-sdk.ts):
//
//   El panel abre el iframe con  …?kunfupay_theme=light|dark&embed_token=…
//   iframe → panel:  kunfupay:ready · kunfupay:ready-done · kunfupay:resize {height} · kunfupay:navigate {path}
//   panel → iframe:  kunfupay:token {token, expiresAt} · kunfupay:theme {theme|mode}
//                    kunfupay:locale {locale}
//
// Solo se aceptan mensajes de los orígenes permitidos (VITE_KUNFUPAY_HOST_ORIGINS).

declare const process: any;
const env = (import.meta as any).env ?? {};
const ORIGENES: string[] = String(env.VITE_KUNFUPAY_HOST_ORIGINS ?? (typeof process !== 'undefined' ? process.env.NEXT_PUBLIC_KUNFUPAY_HOST_ORIGINS : undefined) ?? 'https://business.kunfupay.com,http://localhost:3000')
  .split(',').map((o: string) => o.trim()).filter(Boolean);

let origenPanel = '*';
let ultimoToken: { token: string; expiresAt?: number } | null = null;

export const enIframe = () => { try { return window.self !== window.top; } catch { return true; } };

function alPanel(type: string, payload: Record<string, unknown> = {}) {
  if (!enIframe()) return;
  // Solo datos no sensibles: nunca se manda el token de vuelta.
  window.parent.postMessage({ type, payload }, origenPanel);
}

/** Lee el embed_token de la URL y lo saca de la barra (que no quede en el historial). */
export function tokenDeUrl(): string | null {
  const url = new URL(window.location.href);
  const t = url.searchParams.get('embed_token');
  if (t) {
    url.searchParams.delete('embed_token');
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
    ultimoToken = { token: t };
  }
  return t ?? ultimoToken?.token ?? null;
}

export function temaDeUrl(): 'claro' | 'oscuro' | null {
  const p = new URLSearchParams(window.location.search);
  const t = p.get('kunfupay_theme') ?? p.get('theme');
  return t === 'dark' ? 'oscuro' : t === 'light' ? 'claro' : null;
}

type Oyentes = { token?: (t: string) => void; tema?: (t: 'claro' | 'oscuro') => void };
const oyentes = new Set<Oyentes>();

window.addEventListener('message', (e: MessageEvent) => {
  if (!ORIGENES.includes(e.origin)) return;
  const m = e.data;
  if (typeof m?.type !== 'string' || !m.type.startsWith('kunfupay:')) return;
  origenPanel = e.origin;
  if (m.type === 'kunfupay:token' && typeof m.payload?.token === 'string') {
    ultimoToken = { token: m.payload.token, expiresAt: m.payload.expiresAt };
    oyentes.forEach((o) => o.token?.(m.payload.token));
  }
  if (m.type === 'kunfupay:theme') {
    const t = m.payload?.theme ?? m.payload?.mode;
    const r = t === 'dark' ? 'oscuro' : t === 'light' ? 'claro' : null;
    if (r) oyentes.forEach((o) => o.tema?.(r));
  }
});

export function escucharPanel(o: Oyentes) { oyentes.add(o); return () => { oyentes.delete(o); }; }
export const ultimoTokenPanel = () => ultimoToken?.token ?? null;

/** «Ya cargué»: el panel responde con el token y el tema. */
export const avisarListo = () => alPanel('kunfupay:ready');
/** «Ya se ve»: el panel saca su pantalla de carga. */
export const avisarMostrado = () => alPanel('kunfupay:ready-done');
/** Llevar al vendedor a otra pantalla del panel (ruta relativa, ej. /home/sales). */
export function irEnPanel(ruta: string) {
  if (!ruta.startsWith('/') || ruta.startsWith('//') || /^[a-z]+:/i.test(ruta)) return;
  alPanel('kunfupay:navigate', { path: ruta });
}

/** Le dice al panel cuánto mide el contenido (como Auto DM: ResizeObserver sobre <html>, sin scrollHeight). */
export function avisarAltura(): () => void {
  if (!enIframe() || typeof ResizeObserver === 'undefined') return () => {};
  let ultima = 0;
  const ro = new ResizeObserver(() => {
    const h = Math.ceil(document.documentElement.getBoundingClientRect().height);
    if (h > 0 && Math.abs(h - ultima) >= 2) { ultima = h; alPanel('kunfupay:resize', { height: h }); }
  });
  ro.observe(document.documentElement);
  return () => ro.disconnect();
}
