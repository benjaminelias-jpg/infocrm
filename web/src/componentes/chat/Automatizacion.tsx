import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, fmtFecha } from '../../api';
import { Boton, BotonConfirmar, Dialogo, ErrorCarga, Esqueleto, Insignia, ItemMenu, Menu, useAviso } from '../../ui';
import { IconoChat } from './iconos';
import { ventanaRestante } from './util';
import type { Espera, Hilo } from './tipos';

// Poner al lead en una automatización desde el chat. Ejemplo: el setter le
// manda el calendario, sigue la charla a mano y lo deja en un seguimiento
// «por si no contesta». Corre aunque le escribas vos; si te contesta, se
// corta solo y seguís vos.

export interface OpcionAutomatizacion {
  id: string; nombre: string; disparo: string; activo: boolean; palabra_clave: string | null;
  pasos: number; mensajes: number; primer_paso: string | null; problema: string | null; veces_a_mano: number;
}
export interface ResultadoPoner { flujo: string; estado: string | null; cortados: string[]; esperas: Espera[] }

const CHIP = 'ui-foco inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-[var(--border-hairline)] px-2.5 text-[12px] hover:bg-[var(--surface-1)]';

/** «espera su respuesta; si no contesta, sigue el 3 dic, 18:30» */
export function estadoEspera(e: Espera): string {
  const cuando = e.reanudar_en ? fmtFecha(e.reanudar_en, true) : null;
  if (e.esperando === 'tiempo') return cuando ? `sigue solo el ${cuando}` : 'sigue solo en un rato';
  if (e.esperando === 'agenda') return cuando ? `espera a que agende; si no, sigue el ${cuando}` : 'espera a que agende';
  return cuando ? `espera su respuesta; si no contesta, sigue el ${cuando}` : 'espera su respuesta';
}

/** Las ramas «Y también» de un misma automatización son varias esperas: se muestran como una. */
function agrupar(esperas: Espera[]): Espera[][] {
  const m = new Map<string, Espera[]>();
  for (const e of esperas) {
    const k = String(e.flujo_id ?? e.flujo);
    m.set(k, [...(m.get(k) ?? []), e]);
  }
  return [...m.values()];
}

/** Chip de la cabecera: «⚡ Automatización» o la automatización en el que está. */
export function ChipAutomatizacion({ esperas, nombre, onPoner, onSacar }: {
  esperas: Espera[]; nombre: string; onPoner: () => void; onSacar: (flujoId?: string | null) => Promise<void> | void;
}) {
  if (!esperas.length) {
    return (
      <button type="button" onClick={onPoner} className={CHIP} aria-label={`Poner a ${nombre} en una automatización`}>
        <IconoChat nombre="rayo" tam={14} /> Automatización
      </button>
    );
  }
  const grupos = agrupar(esperas);
  const titulo = grupos.length === 1 ? grupos[0][0].flujo : `${grupos.length} automatizaciones`;
  return (
    <Menu titulo="Automatización" ancho={310} disparador={({ alternar, abierto }) => (
      <button type="button" onClick={alternar} aria-expanded={abierto} aria-haspopup="menu" className="ui-foco shrink-0 rounded-full"
        aria-label={`En automatización: ${titulo}. Ver, sacar o cambiar`}>
        <Insignia tono="azul" className="!h-8 !px-2.5 !text-[12px]">
          <IconoChat nombre="rayo" tam={12} /> <span className="max-w-[170px] truncate">{titulo}</span>
        </Insignia>
      </button>
    )}>
      <div className="space-y-3 px-2.5 pb-2 pt-1 text-[13px]">
        {grupos.map((g) => {
          const e = g[0];
          return (
            <div key={String(e.flujo_id ?? e.flujo)}>
              <div className="font-semibold">«{e.flujo}»</div>
              <div className="text-[12px] text-[var(--text-secondary)]">{estadoEspera(e)}.</div>
              {e.manual && (
                <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                  {e.puesto_por ? `Lo puso ${e.puesto_por}` : 'Puesto desde el chat'} · si te contesta, se corta solo.
                </div>
              )}
              <BotonConfirmar onConfirmar={() => onSacar(e.flujo_id ?? null)} className="mt-1.5 w-full" confirmar="¿Sacarlo? Tocá de nuevo">
                Sacar de «{e.flujo}»
              </BotonConfirmar>
            </div>
          );
        })}
      </div>
      <ItemMenu icono={<IconoChat nombre="rayo" tam={15} />} onClick={onPoner}>Ponerlo en otra…</ItemMenu>
    </Menu>
  );
}

/** Elegir la automatización y ponerlo. */
export function DialogoAutomatizacion({ abierto, onCerrar, leadId, nombre, ventana, actual, onPuesto }: {
  abierto: boolean; onCerrar: () => void; leadId: string; nombre: string; ventana: Hilo['ventana'] | null;
  actual: Espera[]; onPuesto: (r: ResultadoPoner) => void;
}) {
  const navegar = useNavigate();
  const aviso = useAviso();
  const [lista, setLista] = useState<OpcionAutomatizacion[] | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [poniendo, setPoniendo] = useState<string | null>(null);
  const [verOtros, setVerOtros] = useState(false);

  const cargar = useCallback(() => {
    setError(null);
    api<OpcionAutomatizacion[]>('/ux/chat/automatizaciones').then(setLista).catch((e) => setError(e));
  }, []);
  useEffect(() => { if (abierto) cargar(); }, [abierto, cargar]);

  async function poner(f: OpcionAutomatizacion) {
    setPoniendo(f.id);
    try {
      const r = await api<ResultadoPoner>(`/ux/chat/${leadId}/automatizacion`, { method: 'POST', json: { flujo_id: f.id } });
      onPuesto(r);
      onCerrar();
    } catch (e: any) {
      aviso.error(e.message);
      cargar();
    } finally {
      setPoniendo(null);
    }
  }

  // Los que están listos para usar primero; los incompletos (con «Arreglar») al final.
  const listos = (a: OpcionAutomatizacion, b: OpcionAutomatizacion) => Number(!!a.problema) - Number(!!b.problema);
  const manuales = (lista ?? []).filter((f) => f.disparo === 'manual').sort(listos);
  const otros = (lista ?? []).filter((f) => f.disparo !== 'manual').sort(listos);
  const enCurso = new Set(actual.map((e) => String(e.flujo_id ?? '')));
  const resta = ventana?.abierta ? ventanaRestante(ventana.cierra_en) : null;

  const fila = (f: OpcionAutomatizacion) => {
    const esta = enCurso.has(f.id);
    return (
      <div key={f.id} className="flex items-center gap-3 rounded-lg border border-[var(--border-hairline)] px-3 py-2.5" style={{ background: 'var(--surface-1)' }}>
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="truncate text-[14px] font-semibold md:text-[13px]">{f.nombre}</span>
            {esta && <Insignia tono="azul">Está acá</Insignia>}
          </div>
          <div className="mt-0.5 text-[12px] leading-snug text-[var(--text-muted)]">
            {f.problema
              ? <span style={{ color: 'var(--status-critical)' }}>{f.problema}</span>
              : <>{f.primer_paso ?? 'Arranca con su primer paso'} · {f.mensajes === 0 ? 'no le escribe' : f.mensajes === 1 ? '1 mensaje' : `hasta ${f.mensajes} mensajes`}</>}
          </div>
        </div>
        {f.problema
          ? <Boton tamano="sm" onClick={() => { onCerrar(); navegar(`/flujos/${f.id}`); }}>Arreglar</Boton>
          : <Boton tamano="sm" variante={esta ? 'secundario' : 'primario'} cargando={poniendo === f.id} disabled={!!poniendo && poniendo !== f.id}
              onClick={() => poner(f)}>{esta ? 'Empezar de nuevo' : 'Poner'}</Boton>}
      </div>
    );
  };

  return (
    <Dialogo abierto={abierto} onCerrar={onCerrar} ancho={520} autoFoco={false}
      titulo={`Poner a ${nombre} en una automatización`}
      descripcion="Arranca ya, desde su primer paso. Corre aunque le estés escribiendo vos; si te contesta, se corta solo y seguís vos."
      pie={<Boton onClick={onCerrar}>Cerrar</Boton>}>
      <div className="space-y-4">
        {ventana && !ventana.abierta && (
          <p className="rounded-lg px-3 py-2 text-[12px]" style={{ background: 'color-mix(in srgb, var(--status-warning) 14%, var(--surface-1))' }}>
            {ventana.nunca_escribio
              ? `${nombre} todavía no te escribió por DM: Instagram no deja mandarle mensajes hasta que te escriba.`
              : 'Pasaron más de 24 h desde su último mensaje: lo que mande la automatización no le va a llegar hasta que te vuelva a escribir.'}
          </p>
        )}
        {resta && ventana?.cierra_en && (
          <p className="rounded-lg px-3 py-2 text-[12px] text-[var(--text-secondary)]" style={{ background: 'var(--gridline)' }}>
            Instagram deja escribirle hasta el {fmtFecha(ventana.cierra_en, true)} (quedan {resta.largo}). Lo que la automatización mande después, no le llega.
          </p>
        )}

        {error && <ErrorCarga error={error} onReintentar={cargar} titulo="No pudimos traer tus automatizaciones" compacto />}
        {!lista && !error && (
          <div className="space-y-2" aria-busy="true" aria-label="Cargando automatizaciones">
            {[0, 1, 2].map((i) => <Esqueleto key={i} alto={54} className="!rounded-lg" />)}
          </div>
        )}

        {lista && (
          <>
            <section className="space-y-2">
              <h3 className="text-[12px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Para poner desde el chat</h3>
              {manuales.length ? manuales.map(fila) : (
                <div className="rounded-lg border border-dashed border-[var(--border-hairline)] px-3 py-3 text-[13px] text-[var(--text-secondary)]">
                  <p>Todavía no tenés automatizaciones para poner a mano. Armá una de seguimiento: si no te contesta en unas horas, le escribe sola.</p>
                  <Boton tamano="sm" className="mt-2" onClick={() => { onCerrar(); navegar('/flujos/nuevo?plantilla=seguimiento-chat'); }}>
                    Crear una de seguimiento
                  </Boton>
                </div>
              )}
            </section>
            {otros.length > 0 && (
              <section className="space-y-2">
                <button type="button" onClick={() => setVerOtros((v) => !v)} aria-expanded={verOtros}
                  className="ui-foco flex w-full items-center gap-1.5 rounded-md text-left text-[12px] font-semibold uppercase tracking-wide text-[var(--text-muted)] hover:text-[var(--text-primary)]">
                  <IconoChat nombre={verOtros ? 'chevronAbajo' : 'chevronDerecha'} tam={13} /> Otros automatizaciones ({otros.length})
                </button>
                {verOtros && (
                  <>
                    <p className="text-[12px] text-[var(--text-muted)]">Arrancan desde su primer paso, sin esperar la palabra clave.</p>
                    {otros.map(fila)}
                  </>
                )}
              </section>
            )}
          </>
        )}
      </div>
    </Dialogo>
  );
}
