// KunfuCalendar (el calendario de Kunfupay) dentro de InfoCRM.
//
// Kunfupay no nos dice si el vendedor tiene KunfuCalendar: el servidor guarda
// el link que conecta y, si no conectó nada, prueba su nombre y SUGIERE uno
// (nunca lo guarda solo). Si no tiene, le decimos que se lo cree.
import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import { Boton, Entrada, useAviso } from '../ui';
import Icono from '../componentes/Iconos';
import { irEnPanel } from './sdk';

export interface ServicioKC { title: string; slug: string; durationMin: number | null; priceCents: number | null; currency: string | null; link: string }
export interface PerfilKC { slug?: string; displayName: string; avatarUrl: string | null; link: string; services: ServicioKC[] }
export interface EstadoKC {
  origen: string; panel: string; conectado: boolean; slug: string | null; link: string | null;
  perfil: PerfilKC | null; sugerido: PerfilKC | null; perdido: boolean;
}

export function useKunfuCalendar() {
  const [estado, setEstado] = useState<EstadoKC | null>(null);
  const [error, setError] = useState<string | null>(null);
  const cargar = useCallback(() => {
    setError(null);
    api<EstadoKC>('/kunfu-calendar').then(setEstado).catch((e) => { setError(e?.message ?? 'No pudimos revisar tu KunfuCalendar.'); setEstado(null); });
  }, []);
  useEffect(() => { cargar(); }, [cargar]);
  const conectar = useCallback(async (link: string) => {
    const r = await api<EstadoKC>('/kunfu-calendar', { method: 'POST', json: { link } });
    setEstado(r);
    return r;
  }, []);
  const desconectar = useCallback(async () => {
    const r = await api<EstadoKC>('/kunfu-calendar', { method: 'DELETE' });
    setEstado(r);
  }, []);
  return { estado, error, cargando: !estado && !error, recargar: cargar, conectar, desconectar };
}

export const duracionPrecio = (s: ServicioKC) => [
  s.durationMin ? `${s.durationMin} min` : '',
  s.priceCents ? new Intl.NumberFormat(undefined, { style: 'currency', currency: s.currency || 'USD', maximumFractionDigits: 2 }).format(s.priceCents / 100) : 'Gratis',
].filter(Boolean).join(' · ');

function Avatar({ p, tam = 44 }: { p: PerfilKC; tam?: number }) {
  return p.avatarUrl
    ? <img src={p.avatarUrl} alt="" className="shrink-0 rounded-full object-cover" style={{ width: tam, height: tam }} />
    : (
      <span className="flex shrink-0 items-center justify-center rounded-full" style={{ width: tam, height: tam, background: 'color-mix(in srgb, var(--accion) 12%, transparent)', color: 'var(--accion)' }}>
        <Icono nombre="calendario" tam={Math.round(tam / 2)} />
      </span>
    );
}

/** «¿Ya lo tenés? Pegá tu link». */
function PegarLink({ conectar, foco }: { conectar: (l: string) => Promise<any>; foco?: boolean }) {
  const aviso = useAviso();
  const [link, setLink] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function enviar() {
    if (!link.trim()) return;
    setEnviando(true); setError(null);
    try { await conectar(link.trim()); aviso.exito('KunfuCalendar conectado'); setLink(''); }
    catch (e: any) { setError(e?.message ?? 'No pudimos conectarlo.'); }
    finally { setEnviando(false); }
  }
  return (
    <div className="space-y-1.5">
      <div className="text-[13px] font-medium text-[var(--text-secondary)]">¿Ya lo tenés? Pegá tu link</div>
      <div className="flex gap-2">
        <Entrada value={link} onChange={(e) => setLink(e.target.value)} placeholder="calendar.kunfupay.com/u/tu-nombre" aria-label="Link de tu KunfuCalendar"
          autoFocus={foco} className="min-w-0 flex-1" onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); enviar(); } }} />
        <Boton variante="secundario" onClick={enviar} cargando={enviando} disabled={!link.trim()}>Conectar</Boton>
      </div>
      {error && <p className="text-[12.5px]" role="alert" style={{ color: 'var(--status-critical)' }}>{error}</p>}
    </div>
  );
}

/**
 * Estado del KunfuCalendar: conectado (con sus reservas), sugerido («¿es este?»)
 * o «Debés crearte un KunfuCalendar para tenerlo conectado».
 * `alElegir` (en la pizarra) hace que las reservas se puedan tocar para mandar ese link.
 */
export function PanelKunfuCalendar({ kc, compacto, elegido, alElegir }: {
  kc: ReturnType<typeof useKunfuCalendar>; compacto?: boolean; elegido?: string; alElegir?: (link: string, titulo: string) => void;
}) {
  const { estado, error, cargando, recargar, conectar, desconectar } = kc;
  const aviso = useAviso();
  const [noEsMio, setNoEsMio] = useState(false);
  const pad = compacto ? 'p-3' : 'p-6';
  const crear = () => irEnPanel(estado?.panel || '/home/kunfuapps/embed/dev-oneandone-sllti3');

  if (cargando) {
    return <div className={`tarjeta ${pad} text-[13px] text-[var(--text-muted)]`}>Buscando tu KunfuCalendar…</div>;
  }
  if (error || !estado) {
    return (
      <div className={`tarjeta ${pad} space-y-2 text-[13px]`}>
        <p>{error ?? 'No pudimos revisar tu KunfuCalendar.'}</p>
        <Boton tamano="sm" onClick={recargar}>Reintentar</Boton>
      </div>
    );
  }

  if (estado.conectado && estado.perfil) {
    const p = estado.perfil;
    const opciones = [{ link: p.link, titulo: 'Mi página de reservas', detalle: 'Elige el servicio y el horario' }, ...p.services.map((s) => ({ link: s.link, titulo: s.title, detalle: duracionPrecio(s) }))];
    return (
      <div className={`tarjeta ${pad} space-y-3`}>
        <div className="flex items-center gap-3">
          <Avatar p={p} tam={compacto ? 36 : 48} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`${compacto ? 'text-[14px]' : 'text-[16px]'} font-semibold`}>KunfuCalendar</span>
              <span className="rounded-full px-2 py-0.5 text-[11px] font-semibold" style={{ background: 'color-mix(in srgb, var(--status-good) 14%, transparent)', color: 'var(--status-good)' }}>Conectado</span>
            </div>
            <a href={p.link} target="_blank" rel="noreferrer" className="block truncate text-[12.5px] text-[var(--text-muted)] underline">{p.link.replace(/^https?:\/\//, '')}</a>
          </div>
        </div>
        {alElegir ? (
          <div className="space-y-1.5">
            <div className="text-[12.5px] font-medium text-[var(--text-secondary)]">¿Qué link le mando?</div>
            {opciones.map((o) => {
              const on = elegido === o.link;
              return (
                <button key={o.link} type="button" onClick={() => alElegir(o.link, o.titulo)} aria-pressed={on}
                  className="ui-foco flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left"
                  style={{ borderColor: on ? 'var(--accion)' : 'var(--border-hairline)', background: on ? 'color-mix(in srgb, var(--accion) 7%, var(--surface-1))' : 'var(--surface-1)' }}>
                  <span className="min-w-0 flex-1"><span className="block truncate text-[13.5px] font-medium">{o.titulo}</span><span className="block text-[12px] text-[var(--text-muted)]">{o.detalle}</span></span>
                  {on && <span style={{ color: 'var(--accion)' }}>✓</span>}
                </button>
              );
            })}
          </div>
        ) : (
          <>
            {p.services.length > 0 ? (
              <div className="space-y-1.5">
                {p.services.map((s) => (
                  <div key={s.slug} className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-hairline)] px-3 py-2.5">
                    <span className="min-w-0 truncate text-[14px] font-medium">{s.title}</span>
                    <span className="shrink-0 text-[12.5px] text-[var(--text-muted)]">{duracionPrecio(s)}</span>
                  </div>
                ))}
              </div>
            ) : <p className="text-[13px] text-[var(--text-muted)]">Todavía no tiene servicios. Creálos en KunfuCalendar para que te puedan reservar.</p>}
            <p className="text-[12.5px] text-[var(--text-muted)]">En tus automatizaciones, el bloque «Calendario» manda este link para que agenden.</p>
            <div className="flex flex-wrap gap-2">
              <Boton tamano="sm" variante="primario" onClick={crear}>Configurar mi KunfuCalendar</Boton>
              <Boton tamano="sm" variante="fantasma" onClick={async () => { await desconectar(); aviso.exito('KunfuCalendar desconectado'); }}>Desconectar</Boton>
            </div>
          </>
        )}
      </div>
    );
  }

  const sug = !noEsMio ? estado.sugerido : null;
  return (
    <div className={`tarjeta ${pad} space-y-4`}>
      {estado.perdido && (
        <p className="rounded-lg p-2.5 text-[12.5px]" role="alert" style={{ background: 'color-mix(in srgb, var(--status-warning) 12%, var(--surface-1))' }}>
          Tu KunfuCalendar conectado ({estado.link?.replace(/^https?:\/\//, '')}) ya no aparece. Revisá que siga activo o conectá el link nuevo.
        </p>
      )}
      {sug ? (
        <div className="space-y-3">
          <div className={`${compacto ? 'text-[14px]' : 'text-[16px]'} font-semibold`}>¿Es este tu KunfuCalendar?</div>
          <div className="flex items-center gap-3 rounded-xl border border-[var(--border-hairline)] p-3">
            <Avatar p={sug} tam={40} />
            <div className="min-w-0 flex-1">
              <div className="truncate text-[14px] font-medium">{sug.displayName}</div>
              <a href={sug.link} target="_blank" rel="noreferrer" className="block truncate text-[12.5px] text-[var(--text-muted)] underline">{sug.link.replace(/^https?:\/\//, '')}</a>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Boton tamano="sm" variante="primario" onClick={async () => { try { await conectar(sug.link); aviso.exito('KunfuCalendar conectado'); } catch (e: any) { aviso.error(e?.message ?? 'No pudimos conectarlo.'); } }}>Sí, conectarlo</Boton>
            <Boton tamano="sm" variante="fantasma" onClick={() => setNoEsMio(true)}>No es el mío</Boton>
          </div>
        </div>
      ) : (
        <div className="flex items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl" style={{ background: 'color-mix(in srgb, var(--accion) 12%, transparent)', color: 'var(--accion)' }}>
            <Icono nombre="calendario" tam={22} />
          </span>
          <div className="min-w-0 flex-1 space-y-2">
            <div className={`${compacto ? 'text-[14px]' : 'text-[16px]'} font-semibold`}>Debés crearte un KunfuCalendar para tenerlo conectado</div>
            <p className="text-[13px] text-[var(--text-muted)]">Es el calendario de Kunfupay: tus contactos eligen día y hora y la reunión queda agendada.</p>
            <Boton tamano="sm" variante="primario" onClick={crear}>Crear mi KunfuCalendar</Boton>
          </div>
        </div>
      )}
      <PegarLink conectar={conectar} />
    </div>
  );
}

/** La pestaña «Calendario» de Ajustes dentro de Kunfupay. */
export default function KunfuCalendarAjustes() {
  const kc = useKunfuCalendar();
  return <PanelKunfuCalendar kc={kc} />;
}
