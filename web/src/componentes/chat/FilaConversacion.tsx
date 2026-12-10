import { memo, useEffect, useState } from 'react';
import { Avatar, BotonIcono, FilaDeslizable, nombreVisible, type AccionFila } from '../../ui';
import { IconoChat } from './iconos';
import { cuandoCorto, ventanaRestante, vistaPrevia } from './util';
import type { Conversacion } from './tipos';
import { colorEtiqueta, estiloEtiqueta, iconoEtiqueta, ETIQUETA_AGENDA, ETIQUETA_REUNION } from '../../etiquetas';
import { EN_KUNFUPAY } from '../../modo';

// Una conversación en la bandeja, como en WhatsApp: avatar, nombre y @usuario,
// la hora a la derecha y, abajo, el último mensaje (o el borrador) con el
// contador de no leídos o el ⏳ si la ventana de Instagram se está por cerrar.
// En el celular se desliza para marcar leído, asignarse o archivar.

export interface AccionesFila {
  alternarLeido: (c: Conversacion) => void;
  asignarme: (c: Conversacion) => void;
  archivar: (c: Conversacion) => void;
}

export const FilaConversacion = memo(function FilaConversacion({
  c, activa, borrador, resaltar, yoId, acciones, onAbrir, escritorio,
}: {
  c: Conversacion; activa: boolean; borrador: string; resaltar: boolean; yoId: string | null;
  acciones: AccionesFila; onAbrir: (id: string) => void;
  /** Escritorio: acciones como íconos al pasar el mouse (en el celular, deslizando). */
  escritorio?: boolean;
}) {
  const [brillo, setBrillo] = useState(resaltar);
  useEffect(() => {
    if (!resaltar) return;
    setBrillo(true);
    const t = window.setTimeout(() => setBrillo(false), 1100);
    return () => window.clearTimeout(t);
  }, [resaltar]);

  const nombre = nombreVisible(c.nombre, c.ig_username);
  // Las de agenda primero; sin repetir la que ya dice la etapa.
  const etiquetas = [...(c.etiquetas ?? [])]
    .filter((e) => e && e.trim().toLowerCase() !== String(c.etapa ?? '').trim().toLowerCase())
    .sort((a, b) => Number([ETIQUETA_AGENDA, ETIQUETA_REUNION].includes(b)) - Number([ETIQUETA_AGENDA, ETIQUETA_REUNION].includes(a)));
  const usuario = c.nombre?.trim() && c.ig_username ? `@${c.ig_username}` : null;
  const sinLeer = Number(c.mensajes_sin_leer) || 0;
  const pendiente = c.ultimo_dir === 'entrante' && !c.archivado;
  const prev = vistaPrevia(c);
  const ventana = pendiente ? ventanaRestante(c.ventana_cierra_en) : null;
  const urgente = ventana && ventana.tono !== 'verde';
  const cuando = cuandoCorto(c.ultimo_en ?? c.actividad);

  const lista: AccionFila[] = [
    sinLeer > 0
      ? { etiqueta: 'Marcar leído', icono: <IconoChat nombre="leido" tam={16} />, color: 'var(--series-1)', onClick: () => acciones.alternarLeido(c) }
      : { etiqueta: 'No leído', icono: <IconoChat nombre="noleido" tam={12} />, color: 'var(--series-1)', onClick: () => acciones.alternarLeido(c) },
  ];
  if (yoId && c.propietario_id !== yoId) {
    lista.push({ etiqueta: 'Asignarme', icono: <IconoChat nombre="usuario" tam={16} />, color: 'var(--series-2)', onClick: () => acciones.asignarme(c) });
  }
  if (c.con_conversacion || c.archivado) {
    lista.push({ etiqueta: c.archivado ? 'Desarchivar' : 'Archivar', icono: <IconoChat nombre="archivar" tam={16} />, color: 'var(--status-good)', onClick: () => acciones.archivar(c) });
  }

  const fondo = activa
    ? 'color-mix(in srgb, var(--series-1) 11%, var(--page-plane))'
    : brillo ? 'color-mix(in srgb, var(--series-1) 18%, var(--page-plane))' : 'var(--page-plane)';

  let segunda: React.ReactNode;
  if (borrador) {
    segunda = <><span className="font-medium" style={{ color: 'var(--series-1)' }}>Borrador:</span> {borrador}</>;
  } else if (!c.con_conversacion && c.contenido) {
    segunda = <>Vino de «{c.contenido}»</>;
  } else {
    segunda = (
      <>
        {prev.fallo && <span className="font-semibold" style={{ color: 'var(--status-critical)' }} title="No le llegó">! </span>}
        {prev.prefijo && <span className={prev.prefijo === '🤖' ? '' : 'text-[var(--text-secondary)]'}>{prev.prefijo} </span>}
        {prev.texto}
      </>
    );
  }

  // Chip suave con el color de la etapa o de la etiqueta (sobre el gris de la lista se lee bien).
  const tinte = (color: string): React.CSSProperties => ({
    background: `color-mix(in srgb, ${color} 13%, var(--surface-1))`,
    borderColor: `color-mix(in srgb, ${color} 30%, transparent)`,
    color: `color-mix(in srgb, ${color} 78%, var(--text-primary))`,
  });

  // Dentro de Kunfupay: como la fila de Auto DM (foto 40 px, nombre 14, vista previa 12,
  // punto de no leído) más una línea fina con la etapa y las etiquetas.
  const filaKfp = (
    <button type="button" data-abrir onClick={() => onAbrir(c.id)} aria-current={activa ? 'true' : undefined}
      className="kfp-fila ui-foco relative flex w-full items-start gap-3 px-3 py-2.5 text-left"
      style={brillo && !activa ? { background: 'var(--tint)' } : undefined}>
      <Avatar id={c.id} nombre={c.nombre} usuario={c.ig_username} foto={c.avatar_url} tam={40} />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          <span className={`kfp-fila-nombre kfp-fs-14 min-w-0 flex-1 truncate text-[var(--text-primary)] ${pendiente || sinLeer ? 'font-bold' : 'font-semibold'}`}
            title={usuario ?? undefined}>{nombre}</span>
          <span className="kfp-fs-11 shrink-0 tabular-nums"
            style={{ color: pendiente || sinLeer ? 'var(--accion)' : 'var(--text-muted)', fontWeight: pendiente || sinLeer ? 600 : 400 }}>{cuando}</span>
        </span>
        <span className="mt-0.5 flex items-center gap-1.5">
          {sinLeer > 0 && <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: 'var(--accion)' }} role="img" aria-label={`${sinLeer} sin leer`} />}
          <span className={`kfp-fs-12 min-w-0 flex-1 truncate ${sinLeer ? 'font-semibold text-[var(--text-primary)]' : 'text-[var(--text-muted)]'}`}>{segunda}</span>
          {urgente && (
            <span className="kfp-fs-11 inline-flex shrink-0 items-center gap-0.5 rounded-md px-1.5 font-semibold leading-[18px]"
              style={ventana!.tono === 'rojo'
                ? { background: 'color-mix(in srgb, var(--status-critical) 14%, transparent)', color: 'var(--status-critical)' }
                : { background: 'color-mix(in srgb, var(--status-warning) 22%, transparent)', color: 'color-mix(in srgb, var(--status-warning) 55%, var(--text-primary))' }}
              title="La ventana de 24 h de Instagram se está por cerrar">⏳ {ventana!.corto}</span>
          )}
          {c.flujo_esperando && !urgente && (
            <span className="shrink-0" style={{ color: 'var(--text-secondary)' }} title="Una automatización espera su respuesta" aria-label="En automatización" role="img">
              <IconoChat nombre="pausa" tam={12} />
            </span>
          )}
        </span>
        {(c.etapa || etiquetas.length > 0) && (
          <span className="mt-1.5 flex min-w-0 items-center gap-1 overflow-hidden">
            {c.etapa && (
              <span className="kfp-chip shrink-0 font-semibold" title={`Etapa: ${c.etapa}`} style={tinte(c.etapa_color || '#71717a')}>
                <span className="truncate">{c.etapa}</span>
              </span>
            )}
            {etiquetas.slice(0, 2).map((e) => (
              <span key={e} className="kfp-chip min-w-0" title={`Etiqueta: ${e}`} style={tinte(colorEtiqueta(e))}>
                {iconoEtiqueta(e) && <span aria-hidden>{iconoEtiqueta(e)}</span>}
                <span className="truncate">{e}</span>
              </span>
            ))}
            {etiquetas.length > 2 && <span className="kfp-fs-11 shrink-0 text-[var(--text-muted)]" title={etiquetas.slice(2).join(', ')}>+{etiquetas.length - 2}</span>}
          </span>
        )}
      </span>
    </button>
  );

  const fila = EN_KUNFUPAY ? filaKfp : (
        <button type="button" data-abrir onClick={() => onAbrir(c.id)} aria-current={activa ? 'true' : undefined}
          className="ui-foco relative flex w-full items-center gap-3 py-2.5 pl-3 pr-3 text-left transition-colors duration-700 hover:brightness-[0.98]"
          style={{ background: fondo }}>
          {activa && <span className="absolute inset-y-0 left-0 w-[3px]" style={{ background: 'var(--series-1)' }} aria-hidden />}
          <Avatar id={c.id} nombre={c.nombre} usuario={c.ig_username} foto={c.avatar_url} tam={42} />
          <span className="min-w-0 flex-1">
            <span className="flex items-baseline gap-1.5">
              <span className={`min-w-0 shrink-[0.25] truncate text-[14px] md:text-[13px] ${pendiente || sinLeer ? 'font-semibold' : 'font-medium'}`}>{nombre}</span>
              {usuario && <span className="min-w-0 flex-1 truncate text-[12px] text-[var(--text-muted)]">{usuario}</span>}
              <span className="ml-auto shrink-0 pl-1 text-[11px]"
                style={{ color: sinLeer || pendiente ? 'var(--series-1)' : 'var(--text-muted)', fontWeight: sinLeer ? 600 : 400 }}>
                {cuando}
              </span>
            </span>
            <span className="mt-0.5 flex items-center gap-1.5">
              <span className={`min-w-0 flex-1 truncate text-[13px] md:text-[12px] ${sinLeer ? 'text-[var(--text-primary)]' : 'text-[var(--text-muted)]'}`}>
                {segunda}
              </span>
              {urgente && (
                <span className="inline-flex shrink-0 items-center gap-0.5 rounded px-1.5 py-[1px] text-[10px] font-semibold"
                  style={ventana!.tono === 'rojo'
                    ? { background: 'color-mix(in srgb, var(--status-critical) 14%, transparent)', color: 'var(--status-critical)' }
                    : { background: 'color-mix(in srgb, var(--status-warning) 22%, transparent)', color: 'color-mix(in srgb, var(--status-warning) 55%, var(--text-primary))' }}
                  title="La ventana de 24 h de Instagram se está por cerrar">
                  ⏳ {ventana!.corto}
                </span>
              )}
              {c.flujo_esperando && !urgente && (
                <span className="shrink-0" style={{ color: 'var(--text-secondary)' }} title="Una automatización espera su respuesta" aria-label="En automatización" role="img">
                  <IconoChat nombre="pausa" tam={12} />
                </span>
              )}
              {sinLeer > 0 && (
                <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded px-1.5 text-[11px] font-semibold text-white"
                  style={{ background: 'var(--series-1)' }} aria-label={`${sinLeer} sin leer`}>
                  {sinLeer > 99 ? '99+' : sinLeer}
                </span>
              )}
            </span>
            {(c.etapa || etiquetas.length > 0) && (
              <span className="mt-1.5 flex min-w-0 flex-wrap items-center gap-1 overflow-hidden" style={{ maxHeight: 40 }}>
                {c.etapa && (
                  <span className="inline-flex max-w-[160px] items-center gap-1 rounded px-1.5 text-[10.5px] font-semibold leading-[18px]"
                    title={`Etapa: ${c.etapa}`}
                    style={{ background: c.etapa_color || 'var(--baseline)', color: '#fff' }}>
                    <span className="truncate">{c.etapa}</span>
                  </span>
                )}
                {etiquetas.slice(0, 3).map((e) => (
                  <span key={e} className="inline-flex max-w-[130px] items-center gap-0.5 rounded border px-1.5 text-[10.5px] leading-[16px]"
                    title={`Etiqueta: ${e}`} style={estiloEtiqueta(e)}>
                    {iconoEtiqueta(e) && <span aria-hidden>{iconoEtiqueta(e)}</span>}
                    <span className="truncate">{e}</span>
                  </span>
                ))}
                {etiquetas.length > 3 && <span className="text-[10.5px] text-[var(--text-muted)]" title={etiquetas.slice(3).join(', ')}>+{etiquetas.length - 3}</span>}
              </span>
            )}
          </span>
        </button>
  );

  const borde = EN_KUNFUPAY ? 'py-px' : 'border-b border-[var(--border-hairline)]';
  if (escritorio) {
    return (
      <li className={`group relative ${borde}`} data-fila={c.id}>
        {fila}
        <div className="pointer-events-none absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-0.5 rounded-lg p-0.5 opacity-0 shadow-md transition-opacity group-focus-within:pointer-events-auto group-focus-within:opacity-100 group-hover:pointer-events-auto group-hover:opacity-100"
          style={{ background: 'var(--surface-1)', border: '1px solid var(--border-hairline)' }}>
          {lista.map((a) => (
            <BotonIcono key={a.etiqueta} etiqueta={a.etiqueta} tamano="xs" onClick={(e) => { e.stopPropagation(); a.onClick(); }}>
              {a.icono}
            </BotonIcono>
          ))}
        </div>
      </li>
    );
  }
  return (
    <li className={borde} data-fila={c.id}>
      <FilaDeslizable acciones={lista}>{fila}</FilaDeslizable>
    </li>
  );
});
