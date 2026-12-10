// KunfuCalendar: el calendario de Kunfupay (otra KunfuApp).
//
// Kunfupay no nos dice si el vendedor tiene KunfuCalendar (embed/verify no lo
// trae y los alias «va_…» son distintos por app). Lo único público es su
// página: GET {origen}/api/public/vendors/{slug} → 200 con su perfil y
// servicios, o 404. Por eso:
//   - el vendedor conecta SU link (calendar.kunfupay.com/u/<slug>) y lo guardamos;
//   - si no conectó nada, probamos slugs probables (su nombre) y solo lo
//     SUGERIMOS: nunca se guarda solo (podría ser el de otra persona).
import { query, queryOne } from '../db/pool.js';
import { peticionInvalida } from '../lib/errores.js';

export const kunfuCalendarConfig = () => ({
  origen: (process.env.KUNFU_CALENDAR_ORIGIN || 'https://calendar.kunfupay.com').replace(/\/+$/, ''),
  // Ruta del panel de Kunfupay donde el vendedor crea/configura su KunfuCalendar.
  panel: process.env.KUNFU_CALENDAR_PANEL || '/home/kunfuapps/embed/dev-oneandone-sllti3',
});

export interface ServicioKC { title: string; slug: string; durationMin: number | null; priceCents: number | null; currency: string | null; link: string }
export interface PerfilKC { slug: string; displayName: string; avatarUrl: string | null; link: string; services: ServicioKC[] }

/** «Benjamín Elías» → «benjamin-elias» (como el onboarding de KunfuCalendar). */
export function slugificar(s: string): string {
  return String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
}

const SLUG = /^[a-z0-9][a-z0-9-]{0,79}$/i;

/** Saca el slug de un link (…/u/<slug>[/<servicio>], con o sin /en, /fr…) o de un slug suelto. */
export function slugDeLink(entrada: string): string | null {
  const t = String(entrada ?? '').trim();
  if (!t) return null;
  if (SLUG.test(t)) return t.toLowerCase();
  let url: URL;
  try { url = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`); } catch { return null; }
  const { origen } = kunfuCalendarConfig();
  if (url.host.toLowerCase() !== new URL(origen).host.toLowerCase()) return null;
  const partes = url.pathname.split('/').filter(Boolean);
  const i = partes.indexOf('u');
  const slug = i >= 0 ? partes[i + 1] : undefined;
  return slug && SLUG.test(slug) ? slug.toLowerCase() : null;
}

const cache = new Map<string, { hasta: number; perfil: PerfilKC | null }>();
const CACHE_MS = 5 * 60_000;
export const limpiarCacheKunfuCalendar = () => cache.clear();

/** Pregunta a KunfuCalendar por ese slug. null = no existe (o no respondió). */
export async function perfilKunfuCalendar(slug: string): Promise<PerfilKC | null> {
  const s = String(slug ?? '').toLowerCase();
  if (!SLUG.test(s)) return null;
  const guardado = cache.get(s);
  if (guardado && guardado.hasta > Date.now()) return guardado.perfil;
  const { origen } = kunfuCalendarConfig();
  let perfil: PerfilKC | null = null;
  try {
    const r = await fetch(`${origen}/api/public/vendors/${encodeURIComponent(s)}`, {
      headers: { accept: 'application/json' }, signal: AbortSignal.timeout(4_000),
    });
    if (r.ok) {
      const j: any = await r.json().catch(() => null);
      if (j && typeof j === 'object') {
        const real = typeof j.slug === 'string' && SLUG.test(j.slug) ? j.slug.toLowerCase() : s;
        const link = `${origen}/u/${real}`;
        perfil = {
          slug: real,
          displayName: String(j.displayName ?? real),
          avatarUrl: typeof j.avatarUrl === 'string' ? j.avatarUrl : null,
          link,
          services: (Array.isArray(j.services) ? j.services : [])
            .filter((x: any) => x && typeof x.slug === 'string')
            .map((x: any) => ({
              title: String(x.title ?? x.slug),
              slug: String(x.slug),
              durationMin: Number.isFinite(Number(x.durationMin)) ? Number(x.durationMin) : null,
              priceCents: Number.isFinite(Number(x.priceCents)) ? Number(x.priceCents) : null,
              currency: typeof x.currency === 'string' ? x.currency : null,
              link: `${link}/${encodeURIComponent(String(x.slug))}`,
            })),
        };
      }
    }
  } catch { perfil = null; }
  cache.set(s, { hasta: Date.now() + CACHE_MS, perfil });
  return perfil;
}

/** Estado del KunfuCalendar de la cuenta (lo que ve el panel). */
export async function estadoKunfuCalendar(cuentaId: string) {
  const { origen, panel } = kunfuCalendarConfig();
  const cuenta = await queryOne(`SELECT nombre, kunfu_calendar_slug FROM cuentas WHERE id = $1`, [cuentaId]);
  const slug: string | null = cuenta?.kunfu_calendar_slug ?? null;
  const base = { origen, panel };
  if (slug) {
    const perfil = await perfilKunfuCalendar(slug);
    return {
      ...base, conectado: !!perfil, slug, link: `${origen}/u/${slug}`,
      perfil: perfil ? sinSlug(perfil) : null, sugerido: null, perdido: !perfil,
    };
  }
  const owner = await queryOne(`SELECT nombre FROM usuarios WHERE cuenta_id = $1 AND rol = 'owner' ORDER BY creado_en ASC LIMIT 1`, [cuentaId]);
  const candidatos = [...new Set([slugificar(cuenta?.nombre ?? ''), slugificar(owner?.nombre ?? '')].filter((x) => x && SLUG.test(x)))];
  let sugerido: PerfilKC | null = null;
  for (const c of candidatos) {
    sugerido = await perfilKunfuCalendar(c);
    if (sugerido) break;
  }
  return { ...base, conectado: false, slug: null, link: null, perfil: null, sugerido, perdido: false };
}

const sinSlug = ({ slug: _s, ...resto }: PerfilKC) => resto;

/** Conecta el KunfuCalendar a partir de su link (o slug). */
export async function conectarKunfuCalendar(cuentaId: string, link: string) {
  const slug = slugDeLink(link);
  const perfil = slug ? await perfilKunfuCalendar(slug) : null;
  if (!slug || !perfil) throw peticionInvalida('No encontramos ese KunfuCalendar. Revisá el link (calendar.kunfupay.com/u/tu-nombre).');
  await query(`UPDATE cuentas SET kunfu_calendar_slug = $2, actualizado_en = now() WHERE id = $1`, [cuentaId, perfil.slug]);
  return estadoKunfuCalendar(cuentaId);
}

export async function desconectarKunfuCalendar(cuentaId: string) {
  await query(`UPDATE cuentas SET kunfu_calendar_slug = NULL, actualizado_en = now() WHERE id = $1`, [cuentaId]);
  return estadoKunfuCalendar(cuentaId);
}
