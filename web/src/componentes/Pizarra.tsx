import { miniaturaDe } from './contenidos-leads/portadaMock';
import { memo, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  ReactFlow, ReactFlowProvider, Background, BackgroundVariant, Controls, MiniMap, Panel,
  Handle, Position, MarkerType, BaseEdge, EdgeLabelRenderer, getBezierPath, applyNodeChanges, useReactFlow, useNodesInitialized,
  type Node, type Edge, type NodeChange, type EdgeChange, type Connection, type NodeProps, type EdgeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { AreaTexto, Boton, BotonConfirmar, Campo, Chip, Dialogo, Entrada, FilaChips, Interruptor, Seleccion, useAviso, useEsMovil } from '../ui';
import { FormNuevo, type TipoNuevo } from './GestorRecursos';
import TextoConVariables from './TextoConVariables';
import Icono from './Iconos';
import { api } from '../api';
import { EN_KUNFUPAY } from '../modo';
import { PanelKunfuCalendar, useKunfuCalendar } from '../kunfupay/KunfuCalendar';

// =====================================================================
// Pizarra libre de automatizaciones, estilo n8n: lienzo infinito punteado,
// cajas que se mueven a cualquier lado y flechas que se conectan
// arrastrando desde el punto de salida de un paso hasta otro.
//   - pasos normales:  siguiente
//   - pregunta:        opciones[].siguiente (una salida por botón)
//   - condición:       siguiente_si / siguiente_no
// =====================================================================

import {
  CONTADORES, OPERADORES, DISPAROS, MAX_BOTONES, MAX_TEXTO, MAX_TITULO, NODOS, alcanzables, altoEstimado, conVariables, conectar, describirCondicion, fmtMin, lugarLibre, nuevoPaso, ordenar, quitarYUnir, salidas, uid,
  PALETA, BLOQUES, ACCIONES, GRUPOS_ACCION, TIPOS_CAMPO, CAMPOS_SISTEMA, ANCHO_NODO, esApertura, botonesFlujo, esLink, APERTURA_TEXTO, APERTURA_BOTON, palabrasDe, claveDePalabra, verValor, nuevoBoton, nuevaPregunta, primerosMensajes,
  type Ctx, type Paso, type CampoUsuario,
  cadenaAgenda, sanear,
} from './pizarra/modelo';
export * from './pizarra/modelo';

function resumen(p: Paso, ctx: Ctx): string {
  switch (p.tipo) {
    case 'enviar_dm': case 'entregar_recurso': return conVariables(String(p.texto ?? p.recurso ?? '')) || 'Escribí el mensaje…';
    case 'responder_comentario': case 'notificar': return conVariables(String(p.texto ?? '')) || 'Escribí el texto…';
    case 'enviar_calendario': return p.calendario_id ? '📅 Mi calendario (link personal)' : p.url ? `📅 ${String(p.url)}` : 'Falta elegir el calendario…';
    case 'enviar_recurso': return p.recurso_id ? (ctx.recursos.find((r) => r.id === p.recurso_id)?.nombre ?? '⚠ Ese recurso ya no existe') : 'Falta elegir qué mandar…';
    case 'etiquetar': case 'quitar_etiqueta': return p.etiqueta ? `«${p.etiqueta}»` : 'Escribí la etiqueta…';
    case 'mover_etapa': return p.etapa_slug ? (ctx.etapas.find((e) => e.slug === p.etapa_slug)?.nombre ?? '⚠ Esa etapa ya no existe') : 'Elegí la etapa…';
    case 'asignar': return p.rol === 'closer' ? 'A un closer' : p.rol === 'setter' ? 'A un setter' : 'A quien tenga menos leads';
    case 'webhook': return p.url ? String(p.url).replace(/^https?:\/\//, '').slice(0, 40) : 'Pegá la URL…';
    case 'esperar': return Number(p.segundos) > 0 ? fmtSeg(Number(p.segundos)) : fmtMin(Number(p.minutos) || 0);
    case 'mensaje': {
      const t = (p.bloques ?? []).find((b: any) => b.tipo === 'texto' && String(b.texto ?? '').trim());
      return t ? conVariables(String(t.texto)) : (p.bloques ?? []).map((b: any) => BLOQUES.find((x) => x.tipo === b.tipo)?.icono ?? '•').join(' ') || 'Mensaje vacío…';
    }
    case 'acciones': return (p.acciones ?? []).map((a: any) => describirAccion(a, ctx)).join(' · ') || 'Sin acciones todavía…';
    case 'esperar_agenda': return 'Pausa hasta que agende en tu calendario';
    case 'sumar': return `${Number(p.cantidad) >= 0 ? '+' : ''}${Number(p.cantidad) || 0} a «${p.campo || 'puntos'}»`;
    case 'esperar_respuesta': return p.guardar_en ? `y guardar como ${p.guardar_en}` : 'Pausa hasta que escriba';
    default: return '';
  }
}

/** «40 s», «2 min», «1 h». */
function fmtSeg(seg: number) {
  if (seg < 60) return `${seg} s`;
  if (seg % 3600 === 0) return `${seg / 3600} h`;
  if (seg % 60 === 0) return `${seg / 60} min`;
  return `${Math.floor(seg / 60)} min ${seg % 60} s`;
}

/** Cada acción en dos partes, como ManyChat: «Añadir etiqueta» / «cliente». */
export function partesAccion(a: any, ctx: Ctx): [string, string] {
  const m = ACCIONES.find((x) => x.tipo === a.tipo) ?? { icono: '•', etiqueta: NODOS[a.tipo]?.etiqueta ?? a.tipo };
  const campo = a.campo ? ([...(ctx.camposUsuario ?? []), ...CAMPOS_SISTEMA].find((c) => c.clave === a.campo)?.nombre ?? a.campo) : '';
  switch (a.tipo) {
    case 'etiquetar': case 'quitar_etiqueta': return [m.etiqueta, a.etiqueta || 'Elegí la etiqueta…'];
    case 'campo': {
      if (!a.campo) return [m.etiqueta, 'Elegí el campo…'];
      const modo = a.modo ?? 'fijar';
      const v = modo === 'borrar' ? 'borrar el valor'
        : modo === 'sumar' ? `+ ${Number(a.cantidad) || 0}` : modo === 'restar' ? `− ${Number(a.cantidad) || 0}`
        : modo === 'hoy' ? (Number(a.dias) ? `hoy ${Number(a.dias) > 0 ? '+' : '−'} ${Math.abs(Number(a.dias))} días` : 'la fecha de hoy')
        : modo === 'respuesta' ? 'lo último que escribió' : modo === 'copiar' ? `lo de «${a.desde || '…'}»`
        : (verValor(a.valor) ? conVariables(verValor(a.valor)) : '…');
      return [m.etiqueta, `${campo} = ${v}`];
    }
    case 'borrar_campo': return ['Borrar campo de usuario', campo || '…'];
    case 'sumar': return [m.etiqueta, `${Number(a.cantidad) >= 0 ? '+' : ''}${Number(a.cantidad) || 0} a «${a.campo || 'puntos'}»`];
    case 'nota': return [m.etiqueta, conVariables(String(a.texto ?? '')) || 'Escribí la nota…'];
    case 'iniciar_flujo': return [m.etiqueta, (ctx.flujos ?? []).find((f) => f.id === a.flujo_id)?.nombre ?? (a.flujo_id ? '⚠ Esa automatización ya no existe' : 'Elegí cuál…')];
    case 'detener_flujo': return [m.etiqueta, a.flujo_id ? ((ctx.flujos ?? []).find((f) => f.id === a.flujo_id)?.nombre ?? '⚠ Ya no existe') : 'Todas las demás'];
    default: return [m.etiqueta, resumen({ ...a, id: '' }, ctx)];
  }
}

/** Una línea por acción (para listas cortas). */
function describirAccion(a: any, ctx: Ctx): string {
  const [t, v] = partesAccion(a, ctx);
  return v ? `${t}: ${v}` : t;
}

// ---------------------------------------------------------------------
// Nodos y flechas
// ---------------------------------------------------------------------

type DatosNodo = {
  paso: Paso; ctx: Ctx; disparo?: string;
  marcado: boolean; advertido: boolean; enRecorrido: boolean; suelto: boolean;
  conectadas: string[]; onMas: (salida: string) => void;
  /** Estadística: a cuántas personas les pasó este paso (últimos 30 días). */
  conteo?: number;
  /** Es el primer mensaje del camino (tiene que ser texto + botones). */
  primero?: boolean;
  /** Disparador: miniatura de la publicación y versiones de la respuesta pública. */
  miniatura?: string | null;
  publicas?: number;
  /** Disparador: todavía no se eligió / detalle (palabra, publicación) / es de Instagram. */
  sinDisparo?: boolean;
  detalle?: string;
  ig?: boolean;
  /** Disparador: categoría («Comentarios de publicaciones o reels»). */
  cat?: string;
  /** Primer mensaje que, por venir de un comentario, sale después de un mensaje de apertura. */
  apertura?: boolean;
  /** Mostrar los avisos (solo después de intentar guardar o activar con algo mal). */
  avisos?: boolean;
};

/** Punto de conexión: lleno si ya sale una flecha, hueco si está libre (como ManyChat). */
const estiloPunto = (conectado = true, color = '#8a96a8'): React.CSSProperties => ({
  width: 14, height: 14, background: conectado ? color : 'var(--surface-1, #fff)', border: `2.5px solid ${conectado ? 'var(--surface-1, #fff)' : color}`,
  boxShadow: conectado ? '0 0 0 1px rgba(16,24,40,.08)' : 'none',
});
const estiloEntrada: React.CSSProperties = { width: 10, height: 10, background: '#8a96a8', border: '2px solid var(--surface-1, #fff)', left: 0 };

function BotonMas({ onClick, derecha = -40 }: { onClick: () => void; derecha?: number }) {
  return (
    <button onClick={(e) => { e.stopPropagation(); onClick(); }} title="Agregar el paso siguiente"
      className="nodrag nopan absolute top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-[15px] leading-none opacity-70 shadow-sm hover:scale-110 hover:opacity-100"
      style={{ right: derecha, background: 'var(--surface-1)', color: 'var(--text-secondary)', border: '1px solid var(--border-hairline)' }}>+</button>
  );
}

/** Rayo (disparador y acciones), dibujado como en ManyChat. */
function IconoRayo({ tam = 20, color = 'currentColor' }: { tam?: number; color?: string }) {
  return (
    <svg width={tam} height={tam} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" aria-hidden className="shrink-0">
      <path d="M13 2 4.5 13.5H11L10 22l8.5-11.5H12L13 2Z" />
    </svg>
  );
}

/** Tarjeta de un paso: blanca, sin bordes de color, grande y legible (como ManyChat). */
function Caja({ d, selected, ancho = ANCHO_NODO, children }: { d: DatosNodo; selected?: boolean; ancho?: number; children: React.ReactNode }) {
  const anillo = d.marcado ? 'var(--status-critical)' : d.advertido ? 'var(--status-warning)' : selected ? 'var(--series-1)' : null;
  return (
    <div className="relative text-[13.5px] leading-snug" style={{
      width: ancho, background: 'var(--surface-1)', borderRadius: 22,
      boxShadow: [
        anillo ? `0 0 0 2.5px ${anillo}` : null,
        d.enRecorrido ? '0 0 0 5px rgba(12,163,12,.28)' : null,
        '0 1px 2px rgba(16,24,40,.05)', '0 8px 24px rgba(16,24,40,.08)',
      ].filter(Boolean).join(', '),
      opacity: d.suelto ? 0.6 : 1,
    }}>
      {d.conteo !== undefined && (
        <div className="absolute -top-3 right-4 rounded-full px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)] shadow-sm cifras"
          style={{ background: 'var(--surface-1)', border: '1px solid var(--border-hairline)' }} title="Personas que pasaron por este paso (últimos 30 días)">👥 {d.conteo}</div>
      )}
      {children}
      {d.suelto && d.avisos && <div className="px-4 pb-3 text-[11.5px] text-[var(--text-muted)]">Sin conectar: ninguna flecha llega acá, no se ejecuta</div>}
      {d.advertido && !d.marcado && <div className="px-4 pb-3 text-[11.5px]" style={{ color: 'var(--status-warning)' }}>⚠ Revisá este paso (tocalo para ver por qué)</div>}
    </div>
  );
}

/** Cabecera con banda de color suave (Acciones, Condición, Pausa…), como ManyChat. */
const TINTE: Record<string, { fondo: string; tinta: string }> = {
  acciones: { fondo: '#f9c74f', tinta: '#c2410c' },
  condicion: { fondo: '#7cc4f4', tinta: '#1d6fb8' },
  router: { fondo: '#a8b4c4', tinta: '#475569' },
  espera: { fondo: '#c3cad4', tinta: '#4b5563' },
  pregunta: { fondo: '#f4a99a', tinta: '#c2410c' },
  paso: { fondo: '#c3cad4', tinta: '#4b5563' },
};
function Cabecera({ tipo, icono, titulo }: { tipo: keyof typeof TINTE | string; icono: React.ReactNode; titulo: string }) {
  const t = TINTE[tipo] ?? TINTE.paso;
  return (
    <div className="flex items-center gap-2.5 px-4 py-3" style={{ background: `color-mix(in srgb, ${t.fondo} 38%, var(--surface-1))`, borderRadius: '22px 22px 0 0', color: t.tinta }}>
      <span className="flex items-center text-[17px]">{icono}</span>
      <span className="truncate text-[15px] font-semibold text-[var(--text-primary)]">{titulo}</span>
    </div>
  );
}

/** Salida «Siguiente paso» (texto a la derecha y el punto en el borde). */
function FilaSalida({ d, id, children }: { d: DatosNodo; id: string; children: React.ReactNode }) {
  const libre = !d.conectadas.includes(id);
  return (
    <div className="relative flex min-h-[40px] items-center justify-end px-4 py-2 text-right text-[13px] text-[var(--text-secondary)]">
      {children}
      <Handle type="source" position={Position.Right} id={id} style={estiloPunto(!libre)} />
      {libre && <BotonMas onClick={() => d.onMas(id)} />}
    </div>
  );
}

const NodoInicio = memo(({ data, selected }: NodeProps<Node<DatosNodo>>) => {
  const d = data;
  return (
    <Caja d={{ ...d, suelto: false }} selected={selected}>
      <div className="flex items-center gap-2.5 px-4 pt-4">
        <IconoRayo tam={22} />
        <span className="text-[15px] font-semibold">Cuando…</span>
      </div>
      {d.sinDisparo ? (
        <div className="px-4 pt-2">
          <p className="text-[13px] leading-relaxed text-[var(--text-secondary)]">Un disparador es un evento que inicia tu automatización. Hacé clic para añadir uno.</p>
          <div className="mt-3 rounded-xl border-2 border-dashed py-3 text-center text-[14px] font-medium" style={{ borderColor: 'var(--series-1)', color: 'var(--series-1)' }}>+ Nuevo disparador</div>
        </div>
      ) : (
        <div className="px-4 pt-3">
          <div className="flex items-start gap-3 rounded-2xl p-3" style={{ background: 'var(--surface-2, #f4f4f2)' }}>
            {d.ig ? <LogoInstagram tam={30} /> : null}
            <div className="min-w-0 flex-1">
              {d.cat && <div className="text-[12px] text-[var(--text-muted)]">{d.cat}</div>}
              <div className="text-[14px] font-medium leading-snug">{d.disparo}</div>
              {d.detalle && <div className="mt-1 truncate text-[12.5px] text-[var(--text-secondary)]">{d.detalle}</div>}
            </div>
            {d.miniatura && <img src={d.miniatura} alt="" className="h-10 w-10 shrink-0 rounded-lg object-cover" />}
          </div>
          {!!d.publicas && <div className="mt-2 px-1 text-[12.5px] text-[var(--text-secondary)]">💭 Responde el comentario en público{d.publicas > 1 ? ` (${d.publicas} versiones)` : ''}</div>}
        </div>
      )}
      <FilaSalida d={d} id="out">Entonces</FilaSalida>
    </Caja>
  );
});

/** Logo de Instagram (como en ManyChat): círculo con degradé y la cámara en blanco. */
export function LogoInstagram({ tam = 28 }: { tam?: number }) {
  const id = `ig${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <svg width={tam} height={tam} viewBox="0 0 48 48" aria-hidden className="shrink-0">
      <defs>
        <linearGradient id={id} x1="0.9" y1="0" x2="0.15" y2="1">
          <stop offset="0" stopColor="#7a38f5" />
          <stop offset="0.35" stopColor="#d22ac2" />
          <stop offset="0.68" stopColor="#ff3d6e" />
          <stop offset="1" stopColor="#ffaa45" />
        </linearGradient>
      </defs>
      <circle cx="24" cy="24" r="24" fill={`url(#${id})`} />
      <rect x="13.5" y="13.5" width="21" height="21" rx="6.5" fill="none" stroke="#fff" strokeWidth="2.6" />
      <circle cx="24" cy="24" r="5" fill="none" stroke="#fff" strokeWidth="2.6" />
      <circle cx="30" cy="18" r="1.5" fill="#fff" />
    </svg>
  );
}

const NodoPaso = memo(({ data, selected }: NodeProps<Node<DatosNodo>>) => {
  const d = data;
  const m = NODOS[d.paso.tipo] ?? NODOS.enviar_dm;
  return (
    <div className="relative">
      <Handle type="target" position={Position.Left} id="in" style={estiloEntrada} />
      <Caja d={d} selected={selected}>
        <Cabecera tipo={d.paso.tipo === 'esperar' ? 'espera' : 'paso'} icono={m.icono} titulo={m.etiqueta} />
        <div className="px-4 pt-3"><div className="line-clamp-3 whitespace-pre-wrap text-[13.5px]">{resumen(d.paso, d.ctx)}</div></div>
        <FilaSalida d={d} id="out">Siguiente paso</FilaSalida>
      </Caja>
    </div>
  );
});

const NodoEspera = memo(({ data, selected }: NodeProps<Node<DatosNodo>>) => {
  const d = data;
  const p = d.paso;
  if (!p.limite_min) return <NodoPaso data={data} selected={selected} {...({} as any)} />;
  const m = NODOS[p.tipo] ?? NODOS.esperar_respuesta;
  const agenda = p.tipo === 'esperar_agenda';
  return (
    <div className="relative">
      <Handle type="target" position={Position.Left} id="in" style={estiloEntrada} />
      <Caja d={d} selected={selected}>
        <Cabecera tipo="espera" icono={m.icono} titulo={m.etiqueta} />
        <div className="px-4 pt-3 text-[13.5px]">{resumen(p, d.ctx)}</div>
        <FilaSalida d={d} id="out">{agenda ? '📅 Si agenda' : '✍️ Si responde'}</FilaSalida>
        <FilaSalida d={d} id="sin">⏰ Si no {agenda ? 'agenda' : 'responde'} en {fmtMin(Number(p.limite_min))}</FilaSalida>
      </Caja>
    </div>
  );
});

const NodoPregunta = memo(({ data, selected }: NodeProps<Node<DatosNodo>>) => {
  const d = data;
  const p = d.paso;
  return (
    <div className="relative">
      <Handle type="target" position={Position.Left} id="in" style={estiloEntrada} />
      <Caja d={d} selected={selected}>
        <Cabecera tipo="pregunta" icono="❓" titulo="Pregunta con botones" />
        <div className="px-4 pt-3"><div className="line-clamp-3 whitespace-pre-wrap rounded-xl px-3.5 py-2.5" style={{ background: 'var(--surface-2, #f4f4f2)' }}>{conVariables(p.texto || '') || 'Escribí la pregunta…'}</div></div>
        {(p.opciones ?? []).map((o: any, j: number) => (
          <FilaSalida key={o.id} d={d} id={`op:${o.id}`}>{o.titulo || `Botón ${j + 1}`}</FilaSalida>
        ))}
        {p.limite_min ? <FilaSalida d={d} id="sin">⏰ Si no toca nada en {fmtMin(Number(p.limite_min))}</FilaSalida> : null}
      </Caja>
    </div>
  );
});

const NodoCondicion = memo(({ data, selected }: NodeProps<Node<DatosNodo>>) => {
  const d = data;
  return (
    <div className="relative">
      <Handle type="target" position={Position.Left} id="in" style={estiloEntrada} />
      <Caja d={d} selected={selected}>
        <Cabecera tipo="condicion" icono="🔀" titulo="Condición" />
        <div className="px-4 pt-3 text-[13.5px]">{describirCondicion(d.paso)}</div>
        <FilaSalida d={d} id="si"><span style={{ color: 'var(--status-good)' }}>✓</span>&nbsp;Sí, se cumple</FilaSalida>
        <FilaSalida d={d} id="no"><span style={{ color: 'var(--status-critical)' }}>✕</span>&nbsp;No se cumple</FilaSalida>
      </Caja>
    </div>
  );
});

function FlechaBorrable({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, style, markerEnd, selected, data }: EdgeProps) {
  const [camino, lx, ly] = getBezierPath({ sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition });
  return (
    <>
      <BaseEdge id={id} path={camino} style={style} markerEnd={markerEnd} interactionWidth={24} />
      {selected && (
        <EdgeLabelRenderer>
          <button className="nodrag nopan absolute flex h-6 w-6 items-center justify-center rounded-full text-[11px] text-white shadow"
            style={{ transform: `translate(-50%,-50%) translate(${lx}px,${ly}px)`, background: 'var(--status-critical)', pointerEvents: 'all' }}
            onClick={() => (data as any)?.onBorrar?.()} title="Quitar flecha">✕</button>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

/** % que le toca a cada rama (iguales en modo azar). */
export function porcentajes(p: any): number[] {
  const ramas = p.ramas ?? [];
  if (!ramas.length) return [];
  if (p.modo !== 'pesos') return ramas.map(() => Math.round(100 / ramas.length));
  const total = ramas.reduce((a: number, r: any) => a + (Number(r.peso) || 0), 0);
  return ramas.map((r: any) => (total > 0 ? Math.round(((Number(r.peso) || 0) / total) * 100) : 0));
}

const NodoRouter = memo(({ data, selected }: NodeProps<Node<DatosNodo>>) => {
  const d = data;
  const p = d.paso;
  const pct = porcentajes(p);
  return (
    <div className="relative">
      <Handle type="target" position={Position.Left} id="in" style={estiloEntrada} />
      <Caja d={d} selected={selected}>
        <Cabecera tipo="router" icono="🎲" titulo="Aleatorizador" />
        <div className="px-4 pt-3 text-[13px] text-[var(--text-secondary)]">{p.modo === 'pesos' ? 'Reparte según el %' : 'Reparte al azar, parejo'}</div>
        {(p.ramas ?? []).map((r: any, j: number) => (
          <FilaSalida key={r.id} d={d} id={`ra:${r.id}`}>
            {r.nombre || `Rama ${j + 1}`}&nbsp;<span className="cifras text-[var(--text-muted)]">· {pct[j]} %</span>
          </FilaSalida>
        ))}
      </Caja>
    </div>
  );
});

/** Cómo se ve un bloque dentro de la caja del mensaje (como ManyChat). */
function VistaBloque({ b, ctx }: { b: any; ctx: Ctx }) {
  if (b.tipo === 'texto') {
    return <div className="line-clamp-5 whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2.5 text-[14px] leading-snug" style={{ background: 'var(--surface-2, #f4f4f2)' }}>{conVariables(String(b.texto ?? '')) || <span className="text-[var(--text-muted)]">Escribí el texto…</span>}</div>;
  }
  if (b.tipo === 'retraso') return <div className="py-0.5 text-center text-[12px] text-[var(--text-muted)]">⏱️ escribiendo… {Number(b.segundos) || 3} s</div>;
  const m = BLOQUES.find((x) => x.tipo === b.tipo);
  const rec = b.recurso_id ? ctx.recursos.find((r) => r.id === b.recurso_id) : null;
  const nombre = b.tipo === 'enlace' ? (b.titulo || b.url) : b.tipo === 'calendario' ? (b.calendario_id ? 'Mi calendario (link personal)' : (b.kunfu ? 'KunfuCalendar' : b.url)) : (rec?.nombre ?? b.nombre ?? b.url);
  return (
    <div className="flex items-center gap-2.5 rounded-2xl px-3.5 py-2.5 text-[13.5px]" style={{ background: 'var(--surface-2, #f4f4f2)' }}>
      <span className="text-[17px]">{m?.icono ?? '📎'}</span>
      <span className="min-w-0 flex-1 truncate">{nombre || <span className="text-[var(--text-muted)]">Elegí {m?.etiqueta.toLowerCase() ?? 'el archivo'}…</span>}</span>
    </div>
  );
}

const NodoMensaje = memo(({ data, selected }: NodeProps<Node<DatosNodo>>) => {
  const d = data;
  const p = d.paso;
  const botones: any[] = p.botones ?? [];
  const deFlujo = botones.filter((b) => !esLink(b));
  return (
    <div className="relative">
      <Handle type="target" position={Position.Left} id="in" style={estiloEntrada} />
      <Caja d={d} selected={selected}>
        <div className="flex items-center gap-3 px-4 pt-4">
          <LogoInstagram tam={34} />
          <div className="min-w-0 flex-1">
            <div className="text-[12px] text-[var(--text-muted)]">Instagram</div>
            <div className="truncate text-[15px] font-semibold">{p.espera === 'respuesta' ? 'Pregunta' : 'Enviar mensaje'}</div>
          </div>
          {d.primero && <span className="shrink-0 rounded-md px-2 py-0.5 text-[11px] font-medium" style={{ background: 'color-mix(in srgb, var(--series-1) 12%, transparent)', color: 'var(--series-1)' }}>1er mensaje</span>}
        </div>
        {d.apertura && <div className="px-4 pt-2 text-[12px] text-[var(--text-muted)]">👋 Antes va el mensaje de apertura con su botón</div>}
        <div className="space-y-2 px-4 pt-3">
          {(p.bloques ?? []).map((b: any) => <VistaBloque key={b.id} b={b} ctx={d.ctx} />)}
          {!(p.bloques ?? []).length && <div className="text-[13px] text-[var(--text-muted)]">Tocá para armar el mensaje…</div>}
          {p.espera === 'respuesta' && !deFlujo.length && (
            <div className="rounded-2xl border border-dashed px-3.5 py-2.5 text-[13px] text-[var(--text-secondary)]" style={{ borderColor: 'var(--border-hairline)' }}>
              ✍️ Esperando su respuesta{p.guardar_en ? ` (se guarda en ${String(p.guardar_en).replace(/^campo:/, '')})` : ''}…
            </div>
          )}
        </div>
        {botones.length > 0 && <div className="pt-1" />}
        {botones.map((b: any, j: number) => {
          const id = `bo:${b.id}`;
          const idAcc = `ba:${b.id}`;
          const libre = !d.conectadas.includes(id);
          const libreAcc = !d.conectadas.includes(idAcc);
          return (
            <div key={b.id} className="px-4 pt-2">
              <div className="relative">
                <div className="flex items-center justify-center gap-1.5 rounded-xl border-[1.5px] px-3 py-2 text-center text-[14px] font-medium" style={{ borderColor: 'var(--border-hairline)' }}>
                  {esLink(b) && <span title={b.url}>🔗</span>}<span className="truncate">{b.titulo || `Botón ${j + 1}`}</span>
                </div>
                {!esLink(b) && (
                  <>
                    <Handle type="source" position={Position.Right} id={id} style={{ ...estiloPunto(!libre), right: -16 }} />
                    {libre && <BotonMas derecha={-56} onClick={() => d.onMas(id)} />}
                  </>
                )}
              </div>
              {!esLink(b) && (
                <div className="relative flex items-center justify-end pt-1 text-[11.5px]" style={{ color: '#c2410c' }}>
                  <span className="flex items-center gap-1 opacity-80"><IconoRayo tam={12} color="#c2410c" /> {libreAcc ? 'Acciones al tocarlo' : 'Acciones'}</span>
                  <Handle type="source" position={Position.Right} id={idAcc} style={{ ...estiloPunto(!libreAcc, '#f59e0b'), width: 11, height: 11, right: -16 }} />
                </div>
              )}
            </div>
          );
        })}
        {botones.length > 0 && <div className="pt-1" />}
        {!deFlujo.length && <FilaSalida d={d} id="out">{p.espera === 'respuesta' ? '✅ Si responde' : 'Siguiente paso'}</FilaSalida>}
        {p.limite_min && (deFlujo.length || p.espera === 'respuesta')
          ? <FilaSalida d={d} id="sin">⏰ Si no {deFlujo.length ? 'toca ningún botón' : 'responde'} en {fmtMin(Number(p.limite_min))}</FilaSalida>
          : (deFlujo.length ? <div className="pb-3" /> : null)}
      </Caja>
    </div>
  );
});

const NodoAcciones = memo(({ data, selected }: NodeProps<Node<DatosNodo>>) => {
  const d = data;
  const p = d.paso;
  const acciones: any[] = p.acciones ?? [];
  return (
    <div className="relative">
      <Handle type="target" position={Position.Left} id="in" style={estiloEntrada} />
      <Caja d={d} selected={selected}>
        <Cabecera tipo="acciones" icono={<IconoRayo tam={20} color="#e8590c" />} titulo="Acciones" />
        <div className="px-4 pt-2">
          {acciones.map((a: any) => {
            const [t, v] = partesAccion(a, d.ctx);
            return (
              <div key={a.id} className="border-b py-2.5 last:border-b-0" style={{ borderColor: 'var(--border-hairline)' }}>
                <div className="text-[12.5px] text-[var(--text-muted)]">{t}</div>
                <div className="truncate text-[14px]">{v}</div>
              </div>
            );
          })}
          {!acciones.length && <div className="py-2.5 text-[13px] text-[var(--text-muted)]">Tocá para elegir las acciones…</div>}
        </div>
        <FilaSalida d={d} id="out">Siguiente paso</FilaSalida>
      </Caja>
    </div>
  );
});

const TIPOS_NODO = { inicio: NodoInicio, paso: NodoPaso, pregunta: NodoPregunta, condicion: NodoCondicion, router: NodoRouter, espera: NodoEspera, mensaje: NodoMensaje, acciones: NodoAcciones };
const TIPOS_FLECHA = { borrable: FlechaBorrable };
const tipoNodo = (t: string) => (t === 'esperar_respuesta' || t === 'esperar_agenda' ? 'espera' : t === 'inicio' || t === 'pregunta' || t === 'condicion' || t === 'router' || t === 'mensaje' || t === 'acciones' ? t : 'paso');

// ---------------------------------------------------------------------
// Pizarra
// ---------------------------------------------------------------------

export interface PropsPizarra {
  form: any;
  setForm: (f: (x: any) => any) => void;
  ctx: Ctx;
  marcados: string[];
  recorrido: string[];
  /** Pasos con un aviso (no error): borde amarillo. */
  advertidos?: string[];
  /** Textos de los problemas y avisos por paso (se muestran al tocarlo). */
  notas?: Record<string, string[]>;
  conteos?: Record<string, number> | null;
  /** Pedido de afuera para seleccionar y centrar un paso (n cambia en cada pedido). */
  enfocar?: { id: string; n: number } | null;
  /** Mostrar los avisos en los pasos (solo cuando la persona intentó guardar o activar con algo mal). */
  avisos?: boolean;
}

export default function Pizarra(props: PropsPizarra) {
  return <ReactFlowProvider><Lienzo {...props} /></ReactFlowProvider>;
}

function modoColor(): 'light' | 'dark' | 'system' {
  const t = document.documentElement.getAttribute('data-theme');
  return t === 'dark' ? 'dark' : t === 'light' ? 'light' : 'system';
}

/** Sigue el tema elegido en vivo (si lo cambiás con la pizarra abierta). */
function useModoColor() {
  const [modo, setModo] = useState(modoColor);
  useEffect(() => {
    const obs = new MutationObserver(() => setModo(modoColor()));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => obs.disconnect();
  }, []);
  return modo;
}

function Lienzo({ form, setForm, ctx, marcados, recorrido, advertidos = [], notas = {}, enfocar, conteos, avisos = false }: PropsPizarra) {
  const rf = useReactFlow();
  const aviso = useAviso();
  const movil = useEsMovil(768);
  const modo = useModoColor();
  const listos = useNodesInitialized();
  const caja = useRef<HTMLDivElement>(null);
  const [sel, setSel] = useState<string | null>(() => (form.disparo ? null : 'inicio'));
  const [selFlecha, setSelFlecha] = useState<string | null>(null);
  const [paleta, setPaleta] = useState<null | { desde?: { nodo: string; salida: string }; pos?: { x: number; y: number } }>(null);
  const nodos: Paso[] = form.pasos;

  const setNodos = useCallback((f: (n: Paso[]) => Paso[]) => setForm((x: any) => ({ ...x, pasos: sanear(f(x.pasos)) })), [setForm]);
  // Flujos guardados con flechas rotas (p. ej. a un paso borrado): se arreglan al abrir.
  useEffect(() => { if (sanear(nodos) !== nodos) setNodos((ns) => ns); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const sinDisparo = !form.disparo;
  const trigger = TRIGGERS.find((t) => t.v === form.disparo);
  const disp = DISPAROS.find((d) => d.v === form.disparo) ?? DISPAROS[0];
  const textoDisparo = sinDisparo ? '' : trigger ? trigger.t : `${disp.icono} ${disp.t}`;
  const vivos = useMemo(() => alcanzables(nodos), [nodos]);
  const enRecorrido = useMemo(() => new Set(recorrido), [recorrido]);
  const tramosRecorrido = useMemo(() => {
    const s = new Set<string>();
    const r = ['inicio', ...recorrido];
    for (let i = 0; i + 1 < r.length; i++) s.add(`${r[i]}>${r[i + 1]}`);
    return s;
  }, [recorrido]);
  const marcadosSet = useMemo(() => new Set(marcados), [marcados]);
  const advertidosSet = useMemo(() => new Set(advertidos), [advertidos]);
  // Regla de Instagram: el primer mensaje de cada camino es texto + botones (salvo los que pongo yo desde el chat).
  const primeros = useMemo(() => (form.disparo === 'manual' ? new Set<string>() : primerosMensajes(nodos)), [nodos, form.disparo]);
  const contenidoDisparo = form.contenido_id && (form.disparo === 'comentario' || form.disparo === 'historia') ? ctx.contenidos.find((c: any) => c.id === form.contenido_id) : null;
  const miniatura = contenidoDisparo ? miniaturaDe(contenidoDisparo) : null;
  const publicas = form.disparo === 'comentario' ? ((nodos.find((n) => n.tipo === 'inicio')?.respuesta_publica ?? []) as string[]).filter((x) => String(x).trim()).length : 0;
  const palabraDisparo = String(form.palabra_clave ?? '').trim();
  const detalleDisparo = sinDisparo ? '' : [
    palabraDisparo && disp.palabra ? palabrasDe(palabraDisparo).map((x) => `«${x}»`).join(' · ') : trigger ? CUALQUIERA[form.disparo] : '',
    contenidoDisparo ? 'en una publicación' : '',
  ].filter(Boolean).join(' · ');

  const desconectar = useCallback((origen: string, salida: string) => setNodos((ns) => conectar(ns, origen, salida, null)), [setNodos]);

  const flechas: Edge[] = useMemo(() => {
    const ids = new Set(nodos.map((n) => n.id));
    const out: Edge[] = [];
    for (const n of nodos) {
      for (const [salida, destino] of salidas(n)) {
        if (!destino || !ids.has(destino)) continue;
        const id = `${n.id}|${salida}`;
        const pintada = tramosRecorrido.has(`${n.id}>${destino}`);
        const deAccion = salida.startsWith('ba:');
        const color = pintada ? '#0ca30c' : deAccion ? '#f59e0b' : '#8a96a8';
        out.push({
          id, source: n.id, sourceHandle: salida.startsWith('y:') ? 'out' : salida, target: destino, targetHandle: 'in', type: 'borrable',
          selected: selFlecha === id, animated: pintada,
          style: { stroke: color, strokeWidth: pintada ? 2.6 : 2, ...(deAccion && !pintada ? { strokeDasharray: '6 5' } : {}) },
          markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16, color },
          data: { onBorrar: () => { desconectar(n.id, salida); setSelFlecha(null); } },
        });
      }
    }
    return out;
  }, [nodos, tramosRecorrido, selFlecha, desconectar]);

  const conectadasDe = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const e of flechas) m.set(e.source, [...(m.get(e.source) ?? []), String(e.sourceHandle)]);
    return m;
  }, [flechas]);

  const datos = useCallback((n: Paso): DatosNodo => ({
    paso: n, ctx, disparo: textoDisparo,
    marcado: marcadosSet.has(n.id), advertido: advertidosSet.has(n.id),
    enRecorrido: enRecorrido.has(n.id) || (n.tipo === 'inicio' && recorrido.length > 0),
    suelto: n.tipo !== 'inicio' && !vivos.has(n.id),
    conectadas: conectadasDe.get(n.id) ?? [],
    onMas: (salida: string) => { if (salida.startsWith('ba:')) agregarRef.current('acciones', undefined, { nodo: n.id, salida }); else { setPaleta({ desde: { nodo: n.id, salida } }); setSel(null); } },
    conteo: conteos ? (n.tipo === 'inicio' ? (conteos.__total ?? 0) : (conteos[n.id] ?? 0)) : undefined,
    primero: primeros.has(n.id),
    avisos,
    ...(n.tipo === 'inicio' ? { miniatura, publicas, sinDisparo, detalle: detalleDisparo, ig: !!trigger, cat: trigger?.cat } : {}),
    apertura: n.tipo === 'mensaje' && primeros.has(n.id) && form.disparo === 'comentario' && !esApertura(n),
  }), [ctx, textoDisparo, marcadosSet, advertidosSet, enRecorrido, recorrido.length, vivos, conectadasDe, conteos, primeros, miniatura, publicas, avisos, sinDisparo, detalleDisparo, trigger]);

  // Estado propio de React Flow (medidas, arrastre, selección) sincronizado
  // con los pasos del flujo, que son la fuente de verdad.
  const [rfNodos, setRfNodos] = useState<Node[]>([]);
  useEffect(() => {
    setRfNodos((prev) => {
      const ant = new Map(prev.map((p) => [p.id, p]));
      return nodos.map((n) => {
        const p = ant.get(n.id);
        return {
          id: n.id, type: tipoNodo(n.tipo), position: p?.dragging ? p.position : { x: n.x ?? 0, y: n.y ?? 0 },
          deletable: n.tipo !== 'inicio', data: datos(n) as any,
          ...(p ? { measured: p.measured, dragging: p.dragging } : {}),
          selected: sel === n.id,
        } as Node;
      });
    });
  }, [nodos, datos, sel]);

  const nodosRef = useRef<Paso[]>(nodos);
  nodosRef.current = nodos;

  /** Encuadra el comienzo del flujo en un zoom legible (como n8n): el
   *  disparador y las primeras columnas; el resto se recorre arrastrando. */
  const encuadrar = useCallback((duracion = 0) => {
    const angosta = (caja.current?.clientWidth ?? 1000) < 700;
    const minimo = angosta ? 0.6 : 0.7;
    // Si entra todo con un zoom legible, se ve todo; si no, el comienzo
    // (disparador y primeras columnas) sin cortar ninguna caja.
    const ancho = caja.current?.clientWidth ?? 1000;
    const xs = nodosRef.current.map((n) => n.x ?? 0);
    const minX = xs.length ? Math.min(...xs) : 0;
    const maxX = xs.length ? Math.max(...xs) : 0;
    const entraTodo = ((maxX - minX) + 300) * minimo <= ancho * 0.92;
    const primeros = nodosRef.current
      .filter((n) => entraTodo || (n.x ?? 0) <= minX + (ancho / minimo) - 340)
      .map((n) => ({ id: n.id }));
    rf.fitView({ nodes: primeros.length ? primeros : undefined, padding: 0.2, maxZoom: 1, minZoom: minimo, duration: duracion });
  }, [rf]);
  const encuadrado = useRef(false);
  useEffect(() => {
    if (!listos || encuadrado.current) return;
    encuadrado.current = true;
    encuadrar();
  }, [listos, encuadrar]);

  // El paso elegido queda a la vista: en escritorio a la izquierda del panel,
  // en el celular arriba de la hoja.
  const centrarEn = useCallback((id: string) => {
    const n = nodosRef.current.find((x) => x.id === id);
    if (!n) return;
    const z = Math.max(rf.getZoom(), movil ? 0.7 : 0.85);
    const corrX = movil ? 0 : 160 / z;
    const corrY = movil ? (window.innerHeight * 0.22) / z : 0;
    rf.setCenter((n.x ?? 0) + 130 + corrX, (n.y ?? 0) + 50 + corrY, { zoom: z, duration: 250 });
  }, [rf, movil]);
  useEffect(() => {
    if (!enfocar) return;
    setSel(enfocar.id); setPaleta(null);
    setTimeout(() => centrarEn(enfocar.id), 30);
  }, [enfocar, centrarEn]);

  const onNodesChange = useCallback((cambios: NodeChange[]) => {
    if (cambios.some((c) => c.type === 'remove')) fotoAntesDeBorrar.current = nodosRef.current;
    setRfNodos((nds) => applyNodeChanges(cambios.filter((c) => !(c.type === 'remove' && c.id === 'inicio')), nds));
    const fin = cambios.filter((c): c is Extract<NodeChange, { type: 'position' }> => c.type === 'position' && !!c.position && c.dragging === false);
    const borrar = cambios.filter((c) => c.type === 'remove' && c.id !== 'inicio').map((c: any) => c.id as string);
    if (fin.length || borrar.length) {
      setNodos((ns) => {
        let r = ns.map((n) => {
          const c = fin.find((x) => x.id === n.id);
          return c ? { ...n, x: Math.round(c.position!.x), y: Math.round(c.position!.y) } : n;
        });
        for (const id of borrar) r = quitarYUnir(r, id);
        return r;
      });
      if (borrar.length) avisarBorrado();
      if (borrar.includes(sel ?? '')) setSel(null);
    }
  }, [setNodos, sel]); // eslint-disable-line react-hooks/exhaustive-deps

  // Antes de borrar se guarda una foto para "Deshacer".
  const fotoAntesDeBorrar = useRef<Paso[] | null>(null);
  function avisarBorrado() {
    const foto = fotoAntesDeBorrar.current;
    aviso.exito('Paso eliminado', foto ? { texto: 'Deshacer', onClick: () => setNodos(() => foto) } : undefined);
  }
  function eliminarPaso(id: string) {
    fotoAntesDeBorrar.current = nodos;
    setNodos((ns) => quitarYUnir(ns, id));
    setSel(null);
    avisarBorrado();
  }

  const onEdgesChange = useCallback((cambios: EdgeChange[]) => {
    for (const c of cambios) {
      if (c.type === 'select') setSelFlecha(c.selected ? c.id : null);
      if (c.type === 'remove') {
        const [origen, salida] = c.id.split('|');
        desconectar(origen, salida);
      }
    }
  }, [desconectar]);

  const onConnect = useCallback((c: Connection) => {
    if (!c.source || !c.target || !c.sourceHandle || c.target === 'inicio') return;
    setNodos((ns) => {
      const origen = ns.find((n) => n.id === c.source);
      // Ya sale una flecha de ese punto: la nueva se suma («hace esto Y esto»), no reemplaza.
      // (Si apuntaba a un paso que ya no existe, la nueva la reemplaza.)
      if (c.sourceHandle === 'out' && origen?.siguiente && origen.siguiente !== c.target && ns.some((n) => n.id === origen.siguiente)) return conectar(ns, c.source!, 'mas', c.target);
      return conectar(ns, c.source!, c.sourceHandle!, c.target);
    });
  }, [setNodos]);

  function centroVisible() {
    const r = caja.current?.getBoundingClientRect();
    return rf.screenToFlowPosition({ x: (r?.left ?? 0) + (r?.width ?? 800) / 2 - 130, y: (r?.top ?? 0) + (r?.height ?? 600) / 2 - 50 });
  }

  /** Alto medido en pantalla (o estimado si todavía no se dibujó). */
  function altoReal(n: Paso) {
    return rf.getNode(n.id)?.measured?.height ?? altoEstimado(n);
  }

  function agregar(tipo: string, pos?: { x: number; y: number }, desdeDado?: { nodo: string; salida: string }) {
    const desde = desdeDado ?? paleta?.desde;
    let p = pos ?? paleta?.pos;
    if (!p) {
      if (desde) {
        const o = nodos.find((n) => n.id === desde.nodo);
        const i = Math.max(0, salidas(o ?? { id: '', tipo: 'x' }).findIndex(([s]) => s === desde.salida));
        // Las acciones de un botón van abajo y a la derecha del mensaje, cerca del botón.
        p = desde.salida.startsWith('ba:')
          ? lugarLibre(nodos, { x: (o?.x ?? 0) + ANCHO_NODO + 100, y: (o?.y ?? 0) + altoReal(o!) + 40 }, altoReal)
          : lugarLibre(nodos, { x: (o?.x ?? 0) + 420, y: (o?.y ?? 0) + i * 70 }, altoReal);
      } else {
        p = lugarLibre(nodos, centroVisible(), altoReal);
      }
    }
    const nuevos = tipo === 'pregunta_abierta' ? nuevaPregunta(p) : [nuevoPaso(tipo, { x: Math.round(p.x), y: Math.round(p.y) })];
    const n = nuevos[0];
    setNodos((ns) => {
      let r = [...ns, ...nuevos];
      if (desde) r = conectar(r, desde.nodo, desde.salida, n.id);
      return r;
    });
    setPaleta(null);
    setSel(n.id);
    // Que el paso nuevo quede a la vista (no escondido detrás del panel).
    setTimeout(() => rf.setCenter((n.x ?? 0) + 130, (n.y ?? 0) + 50, { zoom: Math.max(rf.getZoom(), 0.85), duration: 300 }), 40);
  }

  const agregarRef = useRef(agregar);
  agregarRef.current = agregar;

  /** «⚡ Acciones al tocarlo»: abre las acciones del botón (o crea el nodo de acciones conectado a él). */
  function accionesDeBoton(nodoId: string, botonId: string) {
    const m = nodos.find((n) => n.id === nodoId);
    const b = (m?.botones ?? []).find((x: any) => x.id === botonId);
    const existente = b?.acciones && nodos.find((n) => n.id === b.acciones);
    if (existente) { setSel(existente.id); setPaleta(null); centrarEn(existente.id); return; }
    agregar('acciones', undefined, { nodo: nodoId, salida: `ba:${botonId}` });
  }

  function onDrop(e: React.DragEvent) {
    e.preventDefault();
    const tipo = e.dataTransfer.getData('application/infocrm-paso');
    if (!tipo || !PALETA.some((x) => x.clave === tipo)) return;
    const p = rf.screenToFlowPosition({ x: e.clientX, y: e.clientY });
    agregar(tipo, { x: p.x - 130, y: p.y - 30 });
  }

  function acomodar() {
    setNodos((ns) => ordenar(ns, altoReal));
    setTimeout(() => encuadrar(300), 60);
  }

  function duplicar(id: string) {
    const o = nodos.find((n) => n.id === id);
    if (!o || o.tipo === 'inicio') return;
    const copia: Paso = {
      ...JSON.parse(JSON.stringify(o)), id: uid(), x: (o.x ?? 0) + 40, y: (o.y ?? 0) + 60,
      ...(o.tipo === 'pregunta' ? { opciones: (o.opciones ?? []).map((x: any) => ({ ...x, id: uid(), siguiente: null })) } : {}),
      ...(o.tipo === 'router' ? { ramas: (o.ramas ?? []).map((x: any) => ({ ...x, id: uid(), siguiente: null })) } : {}),
      ...(o.tipo === 'mensaje' ? { bloques: (o.bloques ?? []).map((x: any) => ({ ...x, id: uid() })), botones: (o.botones ?? []).map((x: any) => ({ ...x, id: uid(), siguiente: null })), siguiente_sin_respuesta: null } : {}),
      ...(o.tipo === 'acciones' ? { acciones: (o.acciones ?? []).map((x: any) => ({ ...x, id: uid() })) } : {}),
      ...(o.tipo === 'condicion' ? { siguiente_si: null, siguiente_no: null } : { siguiente: null }),
    };
    if (o.tipo === 'pregunta' || o.tipo === 'router' || (o.tipo === 'mensaje' && o.botones?.length)) delete copia.siguiente;
    setNodos((ns) => [...ns, copia]);
    setSel(copia.id);
  }

  const seleccionado = nodos.find((n) => n.id === sel) ?? null;
  const actualizar = (p: Paso) => setNodos((ns) => ns.map((n) => (n.id === p.id ? p : n)));
  const panelAbierto = !!paleta || !!seleccionado;

  return (
    <div className="flex h-full min-h-0">
      <div ref={caja} className="relative min-w-0 flex-1" onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }} onDrop={onDrop}>
        <ReactFlow
          nodes={rfNodos} edges={flechas} nodeTypes={TIPOS_NODO} edgeTypes={TIPOS_FLECHA}
          onNodesChange={onNodesChange} onEdgesChange={onEdgesChange} onConnect={onConnect}
          onConnectEnd={(ev, estado: any) => {
            // Soltaste la flecha en el vacío: elegí qué paso crear ahí (como n8n).
            if (estado?.isValid || !estado?.fromNode || estado?.fromHandle?.type !== 'source') return;
            const origen = nodos.find((n) => n.id === estado.fromNode.id);
            if (!origen) return;
            let salida = String(estado.fromHandle.id ?? 'out');
            if (salida === 'out' && origen.siguiente) salida = 'mas';
            const t = 'changedTouches' in ev ? (ev as TouchEvent).changedTouches[0] : (ev as MouseEvent);
            const pos = rf.screenToFlowPosition({ x: t.clientX, y: t.clientY });
            // Desde el conector ⚡ de un botón sale directo un nodo de acciones.
            if (salida.startsWith('ba:')) { agregar('acciones', { x: pos.x, y: pos.y - 40 }, { nodo: origen.id, salida }); return; }
            setSel(null);
            setPaleta({ desde: { nodo: origen.id, salida }, pos: { x: pos.x, y: pos.y - 40 } });
          }}
          onNodeClick={(_, n) => { setSel(n.id); setPaleta(null); setSelFlecha(null); centrarEn(n.id); }}
          onPaneClick={() => { setSel(null); setPaleta(null); setSelFlecha(null); }}
          isValidConnection={(c) => c.target !== 'inicio' && c.source !== c.target}
          deleteKeyCode={['Backspace', 'Delete']} snapToGrid snapGrid={[20, 20]}
          minZoom={0.15} maxZoom={1.8} colorMode={modo}
          // Trackpad: dos dedos mueven la pizarra; pellizcar hace zoom (como Figma/n8n).
          panOnScroll zoomOnScroll={false} zoomOnPinch panOnDrag
          defaultEdgeOptions={{ type: 'borrable' }} connectionRadius={36} proOptions={{ hideAttribution: true }}
        >
          <Background variant={BackgroundVariant.Dots} gap={20} size={1.6} />
          <Controls showInteractive={false} position="bottom-left" />
          {nodos.length > 8 && (
            <MiniMap pannable zoomable position="bottom-right" className="!hidden md:!block" style={{ width: 140, height: 90 }}
              nodeColor={(n) => (n.id === 'inicio' ? '#0ca30c' : NODOS[(n.data as any)?.paso?.tipo]?.color ?? '#999')} />
          )}
          <Panel position="top-left">
            <div className="flex flex-wrap gap-1.5">
              <button onClick={() => { setPaleta({}); setSel(null); }} className="rounded-md px-3 py-1.5 text-[12px] font-medium text-white shadow" style={{ background: 'var(--series-1)' }}>+ Paso</button>
              <button onClick={acomodar} className="rounded-md border border-[var(--border-hairline)] px-3 py-1.5 text-[12px] shadow-sm" style={{ background: 'var(--surface-1)' }}>✨ Ordenar</button>
            </div>
          </Panel>
        </ReactFlow>
      </div>

      {/* Panel lateral (abajo en el celular) */}
      <aside className={`${panelAbierto ? 'fixed inset-x-0 bottom-0 z-40 max-h-[60vh] rounded-t-xl shadow-2xl md:static md:max-h-none md:rounded-none md:shadow-none' : 'hidden'} w-full overflow-y-auto border-l border-[var(--border-hairline)] md:w-[320px] md:shrink-0`}
        style={{ background: 'var(--page-plane)' }}>
        {paleta || !seleccionado ? (
          <Paleta titulo={paleta?.desde ? '¿Qué pasa después?' : 'Agregar paso'} alElegir={(t) => agregar(t)}
            alCerrar={() => setPaleta(null)} />
        ) : (
          <div className="p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="text-[13px] font-semibold">
                {seleccionado.tipo === 'inicio' ? (sinDisparo ? 'Elegí el disparador' : 'Cuando… (disparador)') : seleccionado.tipo === 'mensaje' ? `💬 ${seleccionado.espera === 'respuesta' ? 'Pregunta' : 'Mensaje'} de Instagram` : `${NODOS[seleccionado.tipo]?.icono ?? ''} ${NODOS[seleccionado.tipo]?.etiqueta ?? seleccionado.tipo}`}
              </div>
              <button onClick={() => setSel(null)} className="ui-foco flex h-8 w-8 items-center justify-center rounded-full text-[13px] hover:bg-[var(--surface-1)]" aria-label="Cerrar">✕</button>
            </div>
            {(notas[seleccionado.id] ?? []).length > 0 && (
              <div className="mb-3 space-y-1 rounded-lg p-2.5 text-[12px]" role="alert"
                style={{ background: `color-mix(in srgb, ${marcadosSet.has(seleccionado.id) ? 'var(--status-critical)' : 'var(--status-warning)'} 12%, var(--surface-1))` }}>
                {(notas[seleccionado.id] ?? []).map((t, i) => <div key={i}>⚠ {t}</div>)}
              </div>
            )}
            {seleccionado.tipo === 'inicio'
              ? <PanelDisparador form={form} setForm={setForm} ctx={ctx} />
              : <CamposPaso p={seleccionado} onChange={actualizar} primero={primeros.has(seleccionado.id)} disparo={form.disparo}
                ctx={{ ...ctx, generarAgenda: (id) => setNodos((ns) => cadenaAgenda(ns, id, ctx.etapas)), accionesDeBoton }} />}
            {/* En compu las flechas se hacen en el lienzo; los desplegables solo en el celular (ahí no se puede arrastrar bien). */}
            {movil && (
              <SiguientePaso p={seleccionado} nodos={nodos} ctx={ctx}
                onConectar={(salida, destino) => setNodos((ns) => conectar(ns, seleccionado.id, salida, destino))}
                onNuevo={(salida) => { setPaleta({ desde: { nodo: seleccionado.id, salida } }); setSel(null); }} />
            )}
            {seleccionado.tipo !== 'inicio' && (
              <div className="mt-4 flex flex-wrap gap-2 border-t border-[var(--border-hairline)] pt-3">
                <button onClick={() => duplicar(seleccionado.id)} className="ui-foco h-9 rounded-lg border border-[var(--border-hairline)] px-3 text-[12px] hover:bg-[var(--surface-1)]">⧉ Duplicar</button>
                <BotonConfirmar tamano="sm" onConfirmar={() => eliminarPaso(seleccionado.id)} confirmar="¿Eliminar? Tocá de nuevo">Eliminar paso</BotonConfirmar>
              </div>
            )}
          </div>
        )}
      </aside>
      <datalist id="etiquetas-existentes">{ctx.etiquetas.map((e) => <option key={e} value={e} />)}</datalist>
      <datalist id="campos-existentes">{(ctx.campos ?? []).map((e) => <option key={e} value={e} />)}</datalist>
    </div>
  );
}

function Paleta({ titulo, alElegir, alCerrar }: { titulo: string; alElegir: (t: string) => void; alCerrar?: () => void }) {
  return (
    <div className="p-3">
      <div className="mb-1 flex items-center justify-between">
        <div className="text-[13px] font-semibold">{titulo}</div>
        {alCerrar && <button onClick={alCerrar} className="rounded px-2 py-1 text-[12px] hover:bg-[var(--surface-1)]" aria-label="Cerrar">✕</button>}
      </div>
      <div className="overflow-hidden rounded-xl border border-[var(--border-hairline)]" style={{ background: 'var(--surface-1)' }}>
        {PALETA.map((m, i) => (
          <button key={m.clave} draggable onDragStart={(e) => { e.dataTransfer.setData('application/infocrm-paso', m.clave); e.dataTransfer.effectAllowed = 'move'; }}
            onClick={() => alElegir(m.clave)}
            className={`ui-foco flex w-full cursor-grab items-center gap-3 px-3 py-2.5 text-left hover:bg-[var(--page-plane)] active:cursor-grabbing ${i ? 'border-t border-dashed border-[var(--border-hairline)]' : ''}`}>
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[15px]" style={{ background: `color-mix(in srgb, ${m.color} 14%, transparent)` }}>{m.icono}</span>
            <span className="min-w-0">
              <span className="block text-[13px] font-medium" style={{ color: 'var(--series-1)' }}>+ {m.etiqueta}</span>
              <span className="block text-[11px] text-[var(--text-muted)]">{m.ayuda}</span>
            </span>
          </button>
        ))}
      </div>
      {alCerrar && <button onClick={alCerrar} className="mt-2 w-full rounded-lg py-2 text-center text-[12px] text-[var(--text-muted)] hover:bg-[var(--surface-1)]">Cancelar</button>}
    </div>
  );
}

// ---------------------------------------------------------------------
// Campos del panel (kit: 16 px en el celular → sin zoom en iPhone)
// ---------------------------------------------------------------------

/** Los únicos disparadores que se pueden elegir (como ManyChat). */
export const TRIGGERS: Array<{ v: string; cat: string; t: string }> = [
  { v: 'comentario', cat: 'Comentarios de publicaciones o reels', t: 'El usuario comenta tu publicación o Reel' },
  { v: 'historia', cat: 'Respuesta a las historias', t: 'El usuario responde a tu historia' },
  { v: 'dm', cat: 'Mensaje de Instagram', t: 'El usuario envía un mensaje' },
];
const CUALQUIERA: Record<string, string> = { comentario: 'Cualquier comentario', historia: 'Cualquier respuesta', dm: 'Cualquier mensaje' };
type PasoDisparo = 'publicacion' | 'palabra' | 'respuesta';
const PASOS_DISPARO: Record<string, PasoDisparo[]> = {
  comentario: ['publicacion', 'palabra', 'respuesta'],
  historia: ['publicacion', 'palabra'],
  dm: ['palabra'],
};
const TITULO_PASO: Record<string, Record<PasoDisparo, string>> = {
  comentario: { publicacion: '¿En qué publicación?', palabra: '¿Qué tienen que comentar?', respuesta: 'Respuesta en comentarios' },
  historia: { publicacion: '¿En qué historia?', palabra: '¿Qué tienen que responder?', respuesta: '' },
  dm: { publicacion: '', palabra: '¿Qué tienen que escribir?', respuesta: '' },
};

/**
 * Panel del disparador: primero se elige cuál (lista), después cada uno tiene
 * su propio asistente paso a paso (con transición) y al final un resumen.
 */
function PanelDisparador({ form, setForm, ctx }: { form: any; setForm: (f: (x: any) => any) => void; ctx: Ctx }) {
  const pasos = PASOS_DISPARO[form.disparo] ?? [];
  const [vista, setVista] = useState<'lista' | 'asistente' | 'resumen'>(() => (!form.disparo ? 'lista' : 'resumen'));
  const [i, setI] = useState(0);
  const [dir, setDir] = useState<'der' | 'izq'>('der');
  const ir = (n: number, d: 'der' | 'izq' = 'der') => { setDir(d); setI(n); setVista('asistente'); };
  const siguiente = () => (i + 1 < pasos.length ? ir(i + 1) : (setDir('der'), setVista('resumen')));
  const atras = () => (i > 0 ? ir(i - 1, 'izq') : (setDir('izq'), setVista(form.disparo ? 'resumen' : 'lista')));

  function elegir(v: string) {
    const cambia = v !== form.disparo;
    setForm((f) => ({
      ...f, disparo: v,
      ...(cambia ? { palabra_clave: '', contenido_id: '' } : {}),
      ...(cambia && v !== 'comentario' ? { pasos: f.pasos.map((n: Paso) => (n.tipo === 'inicio' ? { ...n, respuesta_publica: [] } : n)) } : {}),
    }));
    const ps = PASOS_DISPARO[v] ?? [];
    if (ps.length) { setDir('der'); setI(0); setVista('asistente'); } else setVista('resumen');
  }

  if (vista === 'lista') {
    return (
      <div key="lista" className={`space-y-2.5 paso-${dir}`}>
        {TRIGGERS.map((t) => {
          const activo = t.v === form.disparo;
          return (
            <button key={t.v} type="button" onClick={() => elegir(t.v)} aria-pressed={activo}
              className="ui-foco flex w-full items-center gap-3 rounded-xl border px-3.5 py-3.5 text-left transition-colors hover:border-[var(--series-1)]"
              style={{ borderColor: activo ? 'var(--series-1)' : 'var(--border-hairline)', background: 'var(--surface-1)' }}>
              <LogoInstagram tam={30} />
              <span className="min-w-0">
                <span className="block text-[11.5px] text-[var(--text-muted)]">{t.cat}</span>
                <span className="block text-[14px] font-medium leading-snug">{t.t}</span>
              </span>
            </button>
          );
        })}
      </div>
    );
  }

  const trigger = TRIGGERS.find((t) => t.v === form.disparo);
  const legado = DISPAROS.find((d) => d.v === form.disparo);
  const cabecera = (
    <div className="flex items-center gap-3 rounded-xl border border-[var(--border-hairline)] px-3 py-2.5" style={{ background: 'var(--surface-1)' }}>
      {trigger ? <LogoInstagram tam={28} /> : <span className="w-7 text-center text-[18px]">{legado?.icono}</span>}
      <span className="min-w-0 flex-1">
        {trigger && <span className="block text-[11px] text-[var(--text-muted)]">{trigger.cat}</span>}
        <span className="block text-[13px] font-medium leading-snug">{trigger?.t ?? legado?.t}</span>
      </span>
      <button type="button" onClick={() => { setDir('izq'); setVista('lista'); }} className="ui-foco shrink-0 rounded-md px-2 py-1 text-[12px] font-medium hover:bg-[var(--page-plane)]" style={{ color: 'var(--series-1)' }}>Cambiar</button>
    </div>
  );

  if (vista === 'asistente' && pasos[i]) {
    const paso = pasos[i];
    const ultimo = i === pasos.length - 1;
    return (
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <button type="button" onClick={atras} className="ui-foco flex h-8 w-8 items-center justify-center rounded-full hover:bg-[var(--surface-1)]" aria-label="Atrás"><Icono nombre="volver" tam={18} /></button>
          <div className="flex flex-1 gap-1" aria-label={`Paso ${i + 1} de ${pasos.length}`}>
            {pasos.map((_, j) => <span key={j} className="h-1 flex-1 rounded-full transition-colors" style={{ background: j <= i ? 'var(--series-1)' : 'var(--border-hairline)' }} />)}
          </div>
          <span className="cifras text-[11px] text-[var(--text-muted)]">{i + 1}/{pasos.length}</span>
        </div>
        <div key={`${form.disparo}-${paso}`} className={`space-y-3 paso-${dir}`}>
          <div className="text-[16px] font-semibold leading-snug">{TITULO_PASO[form.disparo]?.[paso]}</div>
          {paso === 'publicacion' && (
            <SelectorPublicacion valor={form.contenido_id ?? ''} inicial={ctx.contenidos} soloHistorias={form.disparo === 'historia'} fijo
              onElegir={(id) => { setForm((f) => ({ ...f, contenido_id: id })); window.setTimeout(siguiente, 220); }} />
          )}
          {paso === 'palabra' && <QueEscriben form={form} setForm={setForm} />}
          {paso === 'respuesta' && <RespuestaPublica form={form} setForm={setForm} />}
        </div>
        {paso !== 'publicacion' && (
          <Boton variante="primario" anchoCompleto onClick={siguiente}>{ultimo ? 'Listo ✓' : 'Siguiente →'}</Boton>
        )}
      </div>
    );
  }

  // Resumen: cada fila lleva a su paso del asistente.
  const contenido = form.contenido_id ? ctx.contenidos.find((c: any) => c.id === form.contenido_id) : null;
  const palabra = String(form.palabra_clave ?? '').trim();
  const publicas = ((form.pasos ?? []).find((n: Paso) => n.tipo === 'inicio')?.respuesta_publica ?? []).filter((x: string) => String(x).trim()).length;
  const fila = (paso: PasoDisparo, etiqueta: string, valor: React.ReactNode) => (
    <button key={paso} type="button" onClick={() => ir(pasos.indexOf(paso))}
      className="ui-foco flex w-full items-center gap-2 border-t border-[var(--border-hairline)] px-3 py-2.5 text-left first:border-t-0 hover:bg-[var(--page-plane)]">
      <span className="min-w-0 flex-1">
        <span className="block text-[11px] text-[var(--text-muted)]">{etiqueta}</span>
        <span className="block truncate text-[13px]">{valor}</span>
      </span>
      <span className="text-[var(--text-muted)]">›</span>
    </button>
  );
  return (
    <div key="resumen" className={`space-y-3 paso-${dir}`}>
      {cabecera}
      {pasos.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-[var(--border-hairline)]" style={{ background: 'var(--surface-1)' }}>
          {pasos.map((paso) => paso === 'publicacion'
            ? fila(paso, form.disparo === 'historia' ? 'Historia' : 'Publicación', contenido
              ? <span className="flex items-center gap-2">{miniaturaDe(contenido) && <img src={miniaturaDe(contenido)!} alt="" className="h-6 w-6 rounded object-cover" />}<span className="truncate">{String(contenido.caption || contenido.titulo || 'Publicación elegida')}</span></span>
              : (form.disparo === 'historia' ? 'Cualquier historia' : 'Cualquier publicación'))
            : paso === 'palabra'
              ? fila(paso, palabrasDe(palabra).length > 1 ? 'Palabras clave' : 'Palabra clave', palabra ? palabrasDe(palabra).map((x) => `«${x}»`).join(' · ') : CUALQUIERA[form.disparo])
              : fila(paso, 'Respuesta en comentarios', publicas ? `Sí · ${publicas === 1 ? '1 versión' : `${publicas} versiones`}` : 'No responde en público'))}
        </div>
      )}
    </div>
  );
}

/** Qué tienen que comentar / escribir: cualquier cosa o una o varias palabras clave. */
/** «guia» → «GUIA, Guia o guia» para mostrar que no importan las mayúsculas. */
function ejemplosDe(p: string) {
  const b = claveDePalabra(p) || p.toLowerCase();
  const vs = [b.toUpperCase(), b.charAt(0).toUpperCase() + b.slice(1), b];
  return `${vs[0]}, ${vs[1]} o ${vs[2]}`;
}

function QueEscriben({ form, setForm }: { form: any; setForm: (f: (x: any) => any) => void }) {
  const palabras = palabrasDe(form.palabra_clave);
  const [conPalabra, setConPalabra] = useState(palabras.length > 0);
  const [nueva, setNueva] = useState('');
  const activo = conPalabra || palabras.length > 0;
  const fijar = (ps: string[]) => setForm((f) => ({ ...f, palabra_clave: ps.join(', ') }));
  function sumar(texto: string) {
    const extra = texto.split(',').map((x) => x.trim().slice(0, 60)).filter(Boolean);
    if (!extra.length) return;
    const lista = [...palabras];
    for (const x of extra) if (claveDePalabra(x) && !lista.some((y) => claveDePalabra(y) === claveDePalabra(x))) lista.push(x);
    fijar(lista);
    setNueva('');
  }
  return (
    <div className="space-y-2">
      <FilaChips>
        <Chip activo={!activo} onClick={() => { setConPalabra(false); setNueva(''); fijar([]); }}>{CUALQUIERA[form.disparo] ?? 'Cualquiera'}</Chip>
        <Chip activo={activo} onClick={() => setConPalabra(true)}>Palabras clave</Chip>
      </FilaChips>
      {activo && (
        <div className="space-y-2">
          {palabras.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {palabras.map((x) => (
                <span key={x} className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[13px] font-medium"
                  style={{ borderColor: 'var(--border-hairline)', background: 'var(--surface-1)' }}>
                  {x}
                  <button type="button" aria-label={`Quitar ${x}`} onClick={() => fijar(palabras.filter((y) => y !== x))}
                    className="ui-foco -mr-1 flex h-5 w-5 items-center justify-center rounded text-[11px] text-[var(--text-muted)] hover:text-[var(--status-critical)]">✕</button>
                </span>
              ))}
            </div>
          )}
          <div className="flex gap-1.5">
            <Entrada value={nueva} onChange={(e) => { const v = e.target.value; if (v.includes(',')) sumar(v); else setNueva(v); }}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); sumar(nueva); } }}
              onBlur={() => sumar(nueva)} autoFocus={!palabras.length}
              placeholder={palabras.length ? 'Otra palabra…' : 'ej. GUIA'} aria-label="Agregar palabra clave" className="min-w-0 flex-1" />
            <Boton variante="secundario" onClick={() => sumar(nueva)} disabled={!nueva.trim()}>+ Agregar</Boton>
          </div>
          <p className="text-[12px] text-[var(--text-muted)]">Da igual mayúsculas o tildes: «{palabras[0] || 'guia'}» detecta {ejemplosDe(palabras[0] || 'guia')}, también dentro de una frase.</p>
        </div>
      )}
    </div>
  );
}

/** Respuesta pública al comentario: va en el disparador (ya no es un paso). */
function RespuestaPublica({ form, setForm }: { form: any; setForm: (f: (x: any) => any) => void }) {
  const inicio = (form.pasos ?? []).find((n: Paso) => n.tipo === 'inicio');
  const versiones: string[] = Array.isArray(inicio?.respuesta_publica) ? inicio.respuesta_publica : [];
  const fijar = (v: string[]) => setForm((f) => ({ ...f, pasos: f.pasos.map((n: Paso) => (n.tipo === 'inicio' ? { ...n, respuesta_publica: v } : n)) }));
  const activo = versiones.length > 0;
  return (
    <div className="rounded-md border border-[var(--border-hairline)] p-2.5">
      <Interruptor activo={activo} onCambiar={(on) => fijar(on ? ['¡Te escribí por DM! 📩'] : [])} etiqueta="Responder el comentario en público" />
      {activo && (
        <div className="mt-2 space-y-1.5">
          {versiones.map((v, i) => (
            <div key={i} className="flex items-start gap-1.5">
              <div className="min-w-0 flex-1">
                <TextoConVariables valor={v} onCambio={(x) => fijar(versiones.map((y, j) => (j === i ? x : y)))} linea placeholder={i ? `Otra versión ${i + 1}` : '¡Te lo mandé por DM! 📩'} max={300} etiqueta={i ? `Versión ${i + 1}` : undefined} />
              </div>
              {versiones.length > 1 && (
                <button type="button" className="ui-foco mt-2 rounded-md px-1.5 text-[var(--text-muted)] hover:text-[var(--status-critical)]" aria-label={`Quitar la versión ${i + 1}`}
                  onClick={() => fijar(versiones.filter((_, j) => j !== i))}>✕</button>
              )}
            </div>
          ))}
          {versiones.length < 10 && <Boton tamano="sm" variante="secundario" onClick={() => fijar([...versiones, ''])}>+ Otra versión</Boton>}
        </div>
      )}
    </div>
  );
}

const ICONO_RECURSO: Record<string, string> = { audio: '🎙️', pdf: '📄', imagen: '🖼️', video: '🎬', link: '🔗' };

/** «Si no responde en X»: activa una segunda salida para el seguimiento. */
function LimiteRespuesta({ p, onChange, que = 'responde' }: { p: Paso; onChange: (p: Paso) => void; que?: string }) {
  const lim = Number(p.limite_min) || 0;
  const enHoras = lim >= 60 && lim % 60 === 0;
  const [unidad, setUnidad] = useState<'min' | 'h'>(enHoras || !lim ? 'h' : 'min');
  const valor = lim ? (unidad === 'h' ? lim / 60 : lim) : '';
  const fijar = (v: number, u = unidad) => onChange({ ...p, limite_min: v > 0 ? Math.round(u === 'h' ? v * 60 : v) : 0, ...(v > 0 ? {} : { siguiente_sin_respuesta: null }) });
  return (
    <div className="rounded-md border border-[var(--border-hairline)] p-2.5">
      <Interruptor activo={lim > 0} onCambiar={(on) => fijar(on ? (unidad === 'h' ? 2 : 30) : 0)}
        etiqueta={`Seguimiento si no ${que}`} />
      {lim > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-[12px]">
          <span>Si no {que} en</span>
          <Entrada value={String(valor)} inputMode="numeric" className="!w-16" aria-label="Tiempo"
            onChange={(e) => fijar(Number(e.target.value.replace(/\D/g, '')) || 0)} />
          <Seleccion value={unidad} onChange={(e) => { const u = e.target.value as 'min' | 'h'; setUnidad(u); fijar(Number(valor) || 1, u); }} aria-label="Unidad" className="!w-24">
            <option value="min">minutos</option>
            <option value="h">horas</option>
          </Seleccion>
        </div>
      )}
      {lim > 23 * 60 && <p className="mt-1.5 text-[12px]" style={{ color: 'var(--status-warning)' }}>Instagram no deja escribirle pasadas 24 h desde su último mensaje: usá hasta 23 h.</p>}
    </div>
  );
}

/** Elegir el audio/recurso del paso, o grabarlo/subirlo ahí mismo. */
function CampoRecurso({ p, ctx, onElegir, tipos }: { p: Paso; ctx: Ctx; onElegir: (id: string) => void; tipos?: string[] }) {
  const aviso = useAviso();
  const [nuevo, setNuevo] = useState<TipoNuevo | null>(null);
  const lista = ctx.recursos.filter((r) => r.tipo !== 'texto' && r.tipo !== 'secuencia' && (!tipos || tipos.includes(r.tipo) || r.id === p.recurso_id));
  const elegido = lista.find((r) => r.id === p.recurso_id);
  async function creado(texto: string) {
    setNuevo(null);
    const antes = new Set(lista.map((r) => r.id));
    const todos = ctx.recargarRecursos ? await ctx.recargarRecursos().catch(() => ctx.recursos) : ctx.recursos;
    const nuevoRec = todos.find((r: any) => !antes.has(r.id) && r.tipo !== 'texto' && r.tipo !== 'secuencia');
    if (nuevoRec) onElegir(nuevoRec.id);
    aviso.exito(nuevoRec ? `${texto} Ya quedó elegido en este paso.` : texto);
  }
  return (
    <div className="space-y-2">
      <Campo etiqueta="¿Qué le mandás?">
        <Seleccion value={p.recurso_id ?? ''} onChange={(e) => onElegir(e.target.value)}>
          <option value="">Elegí qué mandar…</option>
          {lista.map((r) => <option key={r.id} value={r.id}>{ICONO_RECURSO[r.tipo] ?? '📎'} {r.nombre}</option>)}
        </Seleccion>
      </Campo>
      {elegido?.tipo === 'audio' && (elegido.url_publica || elegido.url) && <audio controls src={elegido.url_publica || elegido.url} className="h-9 w-full" />}
      <div className="flex flex-wrap gap-1.5">
        <Boton tamano="sm" variante="secundario" onClick={() => setNuevo('audio')}>🎙️ Grabar audio</Boton>
        <Boton tamano="sm" variante="secundario" onClick={() => setNuevo('archivo')}>📎 Subir archivo</Boton>
        <Boton tamano="sm" variante="secundario" onClick={() => setNuevo('link')}>🔗 Pegar enlace</Boton>
      </div>
      {!p.recurso_id && !lista.length && (
        <p className="text-[12px] text-[var(--text-muted)]">Todavía no tenés audios ni archivos: grabá o subí uno acá y queda también en los atajos del Chat.</p>
      )}
      <Dialogo abierto={!!nuevo} onCerrar={() => setNuevo(null)} titulo="Nuevo audio o recurso" ancho={480}>
        {nuevo && <FormNuevo key={nuevo} tipo={nuevo} onListo={creado} onCancelar={() => setNuevo(null)} onCambiarTipo={setNuevo} />}
      </Dialogo>
    </div>
  );
}

const MANDA = new Set(['mensaje', 'enviar_dm', 'entregar_recurso', 'enviar_recurso', 'enviar_calendario', 'pregunta']);

function CamposPaso({ p, onChange, ctx, primero, disparo }: { p: Paso; onChange: (p: Paso) => void; ctx: CtxEditor; primero?: boolean; disparo?: string }) {
  return (
    <>
      {p.tipo === 'mensaje' ? <EditorMensaje p={p} onChange={onChange} ctx={ctx} primero={!!primero} disparo={disparo} />
        : p.tipo === 'acciones' ? <EditorAcciones p={p} onChange={onChange} ctx={ctx} />
        : <CamposPasoBase p={p} onChange={onChange} ctx={ctx} />}
      {MANDA.has(p.tipo) && (
        <label className="mt-3 flex items-center gap-2 text-[12px] text-[var(--text-secondary)]">
          ⌨️ «Escribiendo…» antes de mandarlo
          <Seleccion value={String(p.demora_seg ?? 2)} onChange={(e) => onChange({ ...p, demora_seg: Number(e.target.value) })} className="!w-24" aria-label="Segundos escribiendo">
            {[0, 1, 2, 3, 5, 8].map((n) => <option key={n} value={n}>{n ? `${n} s` : 'No'}</option>)}
          </Seleccion>
        </label>
      )}
    </>
  );
}

function CamposPasoBase({ p, onChange, ctx }: { p: Paso; onChange: (p: Paso) => void; ctx: Ctx }) {
  const movil = useEsMovil(768);
  const foco = !movil; // en el celular el teclado se abre recién cuando tocás el campo
  const set = (k: string, v: any) => onChange({ ...p, [k]: v });
  switch (p.tipo) {
    case 'enviar_dm':
    case 'entregar_recurso':
      return (
        <Campo etiqueta="Mensaje">
          <TextoConVariables valor={String(p.texto ?? p.recurso ?? '')} onCambio={(v) => onChange({ ...p, tipo: 'enviar_dm', texto: v })}
            filas={4} placeholder="Escribí el mensaje…" autoFoco={foco} />
        </Campo>
      );
    case 'responder_comentario': {
      const variantes: string[] = Array.isArray(p.variantes) ? p.variantes : [];
      return (
        <div className="space-y-2">
          <Campo etiqueta="Respuesta pública al comentario">
            <TextoConVariables valor={String(p.texto ?? '')} onCambio={(v) => set('texto', v)} linea placeholder="¡Te lo mandé por DM! 📩" autoFoco={foco} max={300} />
          </Campo>
          {variantes.map((v, i) => (
            <div key={i} className="flex items-start gap-1.5">
              <div className="min-w-0 flex-1">
                <TextoConVariables valor={v} onCambio={(x) => set('variantes', variantes.map((y, j) => (j === i ? x : y)))} linea placeholder={`Otra versión ${i + 2}`} max={300} etiqueta={`Versión ${i + 2}`} />
              </div>
              <button type="button" className="ui-foco mt-2 rounded-md px-1.5 text-[var(--text-muted)] hover:text-[var(--status-critical)]" aria-label={`Quitar la versión ${i + 2}`}
                onClick={() => set('variantes', variantes.filter((_, j) => j !== i))}>✕</button>
            </div>
          ))}
          {variantes.length < 9 && <Boton tamano="sm" variante="secundario" onClick={() => set('variantes', [...variantes, ''])}>+ Otra versión</Boton>}
          <p className="text-[11px] text-[var(--text-muted)]">Con varias versiones, cada comentario recibe una al azar: no parece spam.</p>
        </div>
      );
    }
    case 'notificar':
      return (
        <Campo etiqueta="¿Qué tiene que saber el equipo?" ayuda="Aparece marcado en el Chat para que lo atiendan.">
          <TextoConVariables valor={String(p.texto ?? '')} onCambio={(v) => set('texto', v)} linea placeholder="Quiere agendar llamada" autoFoco={foco} max={300} />
        </Campo>
      );
    case 'enviar_calendario':
      return <CampoCalendario p={p} set={set} poner={(c) => onChange({ ...p, ...c })} foco={foco} generarAgenda={ctx.generarAgenda} />;
    case 'enviar_recurso':
      return <CampoRecurso p={p} ctx={ctx} onElegir={(id) => set('recurso_id', id)} />;
    case 'etiquetar':
    case 'quitar_etiqueta':
      return (
        <div className="space-y-2">
          <Campo etiqueta={p.tipo === 'etiquetar' ? 'Etiqueta que le ponés' : 'Etiqueta que le sacás'}>
            <Entrada value={p.etiqueta ?? ''} onChange={(e) => set('etiqueta', e.target.value)} placeholder="ej. pidió-guía" autoFocus={foco} />
          </Campo>
          <SugerenciasEtiqueta valor={String(p.etiqueta ?? '')} ctx={ctx} onElegir={(t) => set('etiqueta', t)} />
          {p.tipo === 'etiquetar' && (
            <div>
              <div className="mb-1 text-[11px] text-[var(--text-muted)]">Etiquetas que se actualizan solas (la nueva reemplaza a la anterior):</div>
              <FilaChips>
                {[['📦 Recursos: N', 'Recursos: {{contador.recursos}}'], ['🎬 Reels: N', 'Reels: {{contador.reels}}'], ['⭐ Puntos: N', 'Puntos: {{contador.puntos}}'], ['🤖 Automatizaciones: N', 'Automensajes: {{contador.automensajes}}']].map(([t, v]) => (
                  <Chip key={v} activo={p.etiqueta === v} onClick={() => set('etiqueta', v)}>{t}</Chip>
                ))}
              </FilaChips>
            </div>
          )}
        </div>
      );
    case 'nota':
      return (
        <Campo etiqueta="Nota en la ficha del contacto">
          <TextoConVariables valor={String(p.texto ?? '')} onCambio={(v) => set('texto', v)} filas={3} placeholder="Pidió la guía por comentario. Negocio: {{campo.Nicho}}" autoFoco={foco} max={1000} />
        </Campo>
      );
    case 'iniciar_flujo':
    case 'detener_flujo': {
      const otros = (ctx.flujos ?? []).filter((f) => f.id !== ctx.flujoActual);
      return (
        <Campo etiqueta={p.tipo === 'iniciar_flujo' ? '¿Qué automatización arranca?' : '¿De cuál lo saco?'}
          ayuda={p.tipo === 'iniciar_flujo' ? 'Empieza desde el principio, aunque esa no tenga disparador.' : 'Corta las que lo están esperando (una pregunta, una pausa…).'}>
          <Seleccion value={p.flujo_id ?? ''} onChange={(e) => set('flujo_id', e.target.value || null)} aria-label="Automatización">
            <option value="" disabled={p.tipo === 'iniciar_flujo'}>{p.tipo === 'iniciar_flujo' ? 'Elegí la automatización…' : 'De todas las demás'}</option>
            {otros.map((f) => <option key={f.id} value={f.id}>{f.nombre || 'Sin nombre'}</option>)}
          </Seleccion>
        </Campo>
      );
    }
    case 'sumar':
      return (
        <div className="space-y-2">
          <Campo etiqueta="¿Cuánto?" ayuda="Negativo para restar. Ej.: +10 si pidió el calendario, −5 si solo pide cosas gratis.">
            <Entrada type="number" value={p.cantidad ?? ''} onChange={(e) => set('cantidad', e.target.value === '' ? '' : Number(e.target.value))} placeholder="10" autoFocus={foco} />
          </Campo>
          <Campo etiqueta="¿A qué?" ayuda="Por defecto «puntos» (lead scoring). Lo usás en condiciones («Puntos ≥ 50») y en etiquetas («Puntos: N»).">
            <Entrada value={p.campo ?? 'puntos'} onChange={(e) => set('campo', e.target.value.slice(0, 40))} placeholder="puntos" />
          </Campo>
        </div>
      );
    case 'mover_etapa': {
      const pipes = [...new Set(ctx.etapas.map((e) => e.pipeline))];
      const sinEsa = p.etapa_slug ? pipes.filter((pn) => !ctx.etapas.some((e) => e.pipeline === pn && e.slug === p.etapa_slug)) : [];
      const existe = !p.etapa_slug || ctx.etapas.some((e) => e.slug === p.etapa_slug);
      return (
        <div className="space-y-2">
          <Campo etiqueta="¿A qué etapa?" ayuda="Se mueve dentro del pipeline en el que ya está el lead.">
            <Seleccion value={existe ? (p.etapa_slug ?? '') : ''} onChange={(e) => set('etapa_slug', e.target.value)}>
              <option value="">Elegí la etapa…</option>
              {pipes.map((pn) => (
                <optgroup key={pn} label={pn}>
                  {ctx.etapas.filter((e) => e.pipeline === pn).map((e) => <option key={`${pn}-${e.slug}`} value={e.slug}>{e.nombre}</option>)}
                </optgroup>
              ))}
            </Seleccion>
          </Campo>
          {!existe && <div className="text-[12px]" style={{ color: 'var(--status-critical)' }}>⚠ La etapa que tenía ya no existe. Elegí otra.</div>}
          {existe && sinEsa.length > 0 && pipes.length > 1 && (
            <div className="text-[12px] text-[var(--text-muted)]">En {sinEsa.map((x) => `«${x}»`).join(', ')} no hay esa etapa: esos leads no se van a mover.</div>
          )}
        </div>
      );
    }
    case 'asignar':
      return (
        <Campo etiqueta="¿A quién?">
          <Seleccion value={p.rol ?? ''} onChange={(e) => set('rol', e.target.value)}>
            <option value="">A quien tenga menos leads</option>
            <option value="setter">A un setter</option>
            <option value="closer">A un closer</option>
          </Seleccion>
        </Campo>
      );
    case 'webhook': {
      const guardar: Array<{ ruta: string; campo: string }> = Array.isArray(p.guardar) ? p.guardar : [];
      return (
        <div className="space-y-3">
          <Campo etiqueta="Dirección de la otra app" ayuda="La que te da Zapier, Make o tu proveedor (empieza con https://). Le mandamos los datos del lead.">
            <Entrada value={p.url ?? ''} onChange={(e) => set('url', e.target.value)} placeholder="https://hook.make.com/…" inputMode="url" autoFocus={foco} />
          </Campo>
          <div className="space-y-1.5">
            <div className="text-[12px] font-medium text-[var(--text-secondary)]">Guardar lo que responde (opcional)</div>
            {guardar.map((g, i) => (
              <div key={i} className="flex items-center gap-1.5">
                <Entrada value={g.ruta} placeholder="ej. data.plan" aria-label="Dato de la respuesta" className="min-w-0 flex-1"
                  onChange={(e) => set('guardar', guardar.map((x, j) => (j === i ? { ...x, ruta: e.target.value } : x)))} />
                <span className="text-[12px] text-[var(--text-muted)]">→</span>
                <Entrada value={g.campo} placeholder="campo del lead" aria-label="Campo donde se guarda" className="min-w-0 flex-1" list="campos-existentes"
                  onChange={(e) => set('guardar', guardar.map((x, j) => (j === i ? { ...x, campo: e.target.value } : x)))} />
                <button type="button" className="ui-foco rounded-md px-1.5 text-[var(--text-muted)]" aria-label="Quitar" onClick={() => set('guardar', guardar.filter((_, j) => j !== i))}>✕</button>
              </div>
            ))}
            <Boton tamano="sm" variante="secundario" onClick={() => set('guardar', [...guardar, { ruta: '', campo: '' }])}>+ Guardar un dato</Boton>
            <p className="text-[11px] text-[var(--text-muted)]">Después lo usás en mensajes con {'{{campo.Nombre}}'} o en una condición.</p>
          </div>
        </div>
      );
    }
    case 'esperar': {
      // Se guarda en segundos (pausas cortas, como ManyChat) o en minutos.
      const seg = Number(p.segundos) > 0 ? Number(p.segundos) : (Number(p.minutos) || 0) * 60;
      const unidad = Number(p.segundos) > 0 ? 1 : seg && seg % 86400 === 0 ? 86400 : seg && seg % 3600 === 0 ? 3600 : 60;
      const fijar = (s2: number) => {
        const n = Math.max(0, Math.round(s2));
        const { segundos: _s, minutos: _m, ...resto } = p;
        onChange(n && n < 60 || (n % 60 !== 0) ? { ...resto, segundos: Math.min(n, 3600) } : { ...resto, minutos: n / 60 });
      };
      return (
        <div className="space-y-2">
          <div className="mb-0.5 text-[12px] font-medium text-[var(--text-secondary)]">¿Cuánto espera antes de seguir?</div>
          <FilaChips>
            {[[40, '40 s'], [300, '5 min'], [3600, '1 h'], [10800, '3 h'], [43200, '12 h'], [79200, '22 h']].map(([v, t]) => (
              <Chip key={v} activo={seg === v} onClick={() => fijar(Number(v))}>{t}</Chip>
            ))}
          </FilaChips>
          <div className="flex gap-2">
            <Entrada type="number" min={1} value={seg ? seg / unidad : ''} onChange={(e) => fijar(Math.max(0, Number(e.target.value)) * unidad)} className="!w-24" placeholder="1" aria-label="Cantidad" />
            <Seleccion value={unidad} onChange={(e) => fijar((seg ? seg / unidad : 1) * Number(e.target.value))} aria-label="Unidad">
              <option value={1}>segundos</option><option value={60}>minutos</option><option value={3600}>horas</option><option value={86400}>días</option>
            </Seleccion>
          </div>
          {seg >= 23 * 3600 && (
            <div className="rounded-lg px-2.5 py-2 text-[12px]" style={{ background: 'color-mix(in srgb, var(--status-warning) 12%, var(--surface-1))' }}>
              ⚠ Instagram no deja escribirle pasadas <b>24 h</b> desde su último mensaje: si después de esta espera le mandás algo, no le va a llegar. Usá hasta 22-23 horas.
            </div>
          )}
        </div>
      );
    }
    case 'esperar_agenda':
      return (
        <div className="space-y-3">
          <p className="text-[12px] text-[var(--text-muted)]">
            La automatización se pausa hasta que el lead agende en tu calendario (con el link personal de «📅 Mandar calendario»).
            Sale por «📅 Si agenda» al instante; si no, por el seguimiento.
          </p>
          <LimiteRespuesta p={p} onChange={onChange} que="agenda" />
        </div>
      );
    case 'esperar_respuesta':
      return (
        <div className="space-y-3">
          <Campo etiqueta="¿Qué hacés con lo que escribe?" ayuda="La automatización se pausa acá hasta que el lead escriba.">
            <Seleccion value={p.guardar_en ?? ''} onChange={(e) => set('guardar_en', e.target.value)}>
              <option value="">Solo esperar (no guardar nada)</option>
              <option value="email">Guardarlo como su email</option>
              <option value="telefono">Guardarlo como su teléfono</option>
              <option value="nombre">Guardarlo como su nombre</option>
              <option value="nota">Guardarlo como nota en su ficha</option>
              <option value="campo:">Guardarlo en un campo propio…</option>
              {String(p.guardar_en ?? '').startsWith('campo:') && String(p.guardar_en).slice(6) && (
                <option value={p.guardar_en}>Campo «{String(p.guardar_en).slice(6)}»</option>
              )}
            </Seleccion>
          </Campo>
          {String(p.guardar_en ?? '').startsWith('campo:') && (
            <Campo etiqueta="Nombre del campo" ayuda="Ej. Nicho, Facturación, Objetivo. Lo ves en la ficha del lead y lo usás con {{campo.Nombre}}.">
              <Entrada value={String(p.guardar_en).slice(6)} onChange={(e) => set('guardar_en', `campo:${e.target.value.slice(0, 40)}`)} list="campos-existentes" placeholder="Nicho" />
            </Campo>
          )}
          <LimiteRespuesta p={p} onChange={onChange} />
        </div>
      );
    case 'pregunta': {
      const opciones = p.opciones ?? [];
      return (
        <div className="space-y-2">
          <Campo etiqueta="Pregunta">
            <TextoConVariables valor={String(p.texto ?? '')} onCambio={(v) => set('texto', v)} filas={3} placeholder="¿Te paso la guía?" autoFoco={foco} />
          </Campo>
          <div className="text-[12px] font-medium text-[var(--text-secondary)]">Botones (cada uno lleva a su propio camino)</div>
          {opciones.map((o: any, j: number) => (
            <div key={o.id} className="flex items-center gap-1.5">
              <Entrada value={o.titulo} maxLength={MAX_TITULO} placeholder={`Botón ${j + 1}`} aria-label={`Botón ${j + 1}`}
                onChange={(e) => onChange({ ...p, opciones: opciones.map((x: any) => (x.id === o.id ? { ...x, titulo: e.target.value } : x)) })}
                className="flex-1" />
              <span className="cifras w-10 text-right text-[11px] text-[var(--text-muted)]">{o.titulo.length}/{MAX_TITULO}</span>
              {opciones.length > 1 && (
                <button type="button" onClick={() => onChange({ ...p, opciones: opciones.filter((x: any) => x.id !== o.id) })}
                  className="ui-foco flex h-8 w-8 items-center justify-center rounded-full text-[12px]" style={{ color: 'var(--status-critical)' }} aria-label={`Quitar botón ${j + 1}`}>✕</button>
              )}
            </div>
          ))}
          {opciones.length < MAX_BOTONES && (
            <button type="button" onClick={() => onChange({ ...p, opciones: [...opciones, { id: uid(), titulo: '', siguiente: null }] })}
              className="ui-foco text-[12px] underline text-[var(--text-secondary)]">+ otro botón ({opciones.length}/{MAX_BOTONES})</button>
          )}
          <div className="text-[11px] text-[var(--text-muted)]">Si escribe en vez de tocar, igual se entiende si coincide con un botón.</div>
          <LimiteRespuesta p={p} onChange={onChange} que="toca nada" />
        </div>
      );
    }
    case 'router': {
      const ramas: any[] = p.ramas ?? [];
      const pct = porcentajes(p);
      const pesos = p.modo === 'pesos';
      const suma = ramas.reduce((a, r) => a + (Number(r.peso) || 0), 0);
      const setRamas = (rs: any[]) => onChange({ ...p, ramas: rs });
      return (
        <div className="space-y-3">
          <p className="text-[12px] text-[var(--text-muted)]">
            Cada persona sale por <b>una</b> rama. Conectá cada rama a un mensaje distinto (ej. 10 ganchos) para que no todos reciban lo mismo y no parezca spam.
          </p>
          <FilaChips>
            <Chip activo={!pesos} onClick={() => onChange({ ...p, modo: 'azar' })}>Al azar, parejo</Chip>
            <Chip activo={pesos} onClick={() => onChange({ ...p, modo: 'pesos', ramas: ramas.map((r) => ({ ...r, peso: r.peso || Math.round(100 / ramas.length) })) })}>Con % propio</Chip>
          </FilaChips>
          <div className="space-y-1.5">
            {ramas.map((r, j) => (
              <div key={r.id} className="flex items-center gap-2">
                <Entrada value={r.nombre ?? ''} onChange={(e) => setRamas(ramas.map((x) => (x.id === r.id ? { ...x, nombre: e.target.value.slice(0, 40) } : x)))}
                  placeholder={`Rama ${j + 1}`} aria-label={`Nombre de la rama ${j + 1}`} className="min-w-0 flex-1" />
                {pesos ? (
                  <label className="flex items-center gap-1 text-[12px]">
                    <Entrada value={String(r.peso ?? '')} inputMode="numeric" className="!w-16" aria-label={`% de la rama ${j + 1}`}
                      onChange={(e) => setRamas(ramas.map((x) => (x.id === r.id ? { ...x, peso: Math.max(0, Math.min(100, Number(e.target.value.replace(/\D/g, '')) || 0)) } : x)))} />%
                  </label>
                ) : <span className="cifras w-12 text-right text-[12px] text-[var(--text-muted)]">{pct[j]} %</span>}
                {ramas.length > 2 && (
                  <button type="button" className="ui-foco rounded-md px-1.5 text-[var(--text-muted)] hover:text-[var(--status-critical)]" aria-label={`Quitar la rama ${j + 1}`}
                    onClick={() => setRamas(ramas.filter((x) => x.id !== r.id))}>✕</button>
                )}
              </div>
            ))}
          </div>
          {pesos && suma !== 100 && (
            <p className="text-[12px]" style={{ color: 'var(--status-warning)' }}>Suman {suma} %: se reparte en esa proporción (no hace falta que dé 100).</p>
          )}
          {ramas.length < 20 && (
            <Boton tamano="sm" variante="secundario" onClick={() => setRamas([...ramas, { id: uid(), nombre: String.fromCharCode(65 + ramas.length), peso: pesos ? Math.round(100 / (ramas.length + 1)) : 0, siguiente: null }])}>
              + Agregar rama
            </Boton>
          )}
        </div>
      );
    }
    case 'condicion':
      return (
        <div className="space-y-2">
          <Campo etiqueta="¿Qué revisa?">
            <Seleccion value={p.campo ?? 'etiqueta'} onChange={(e) => onChange({ ...p, campo: e.target.value, valor: '' })}>
              <option value="etiqueta">¿Tiene la etiqueta…?</option>
              <option value="etapa">¿Está en la etapa…?</option>
              <option value="texto">¿Su mensaje dice…?</option>
              <option value="email">¿Ya tenemos su email?</option>
              <option value="telefono">¿Ya tenemos su teléfono?</option>
              <option value="sigue">¿Te sigue en Instagram?</option>
              <option value="agendo">¿Agendó la llamada? (Calendly)</option>
              <option value="contador">Un contador (recursos, reels, puntos…)</option>
              <option value="campo">Un campo de usuario (ej. Negocio digital)…</option>
              <option value="horario">¿Es horario de atención?</option>
            </Seleccion>
          </Campo>
          {p.campo === 'campo' && <CondicionCampo p={p} onChange={onChange} ctx={ctx} />}
          {p.campo === 'horario' && (
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-[12px]">
                De <Entrada type="time" value={p.desde ?? '09:00'} onChange={(e) => set('desde', e.target.value)} className="!w-28" aria-label="Desde" />
                a <Entrada type="time" value={p.hasta ?? '18:00'} onChange={(e) => set('hasta', e.target.value)} className="!w-28" aria-label="Hasta" />
              </div>
              <FilaChips>
                {['D', 'L', 'M', 'M', 'J', 'V', 'S'].map((d, i) => {
                  const dias: number[] = Array.isArray(p.dias) && p.dias.length ? p.dias : [1, 2, 3, 4, 5];
                  const on = dias.includes(i);
                  return <Chip key={i} activo={on} onClick={() => set('dias', on ? dias.filter((x) => x !== i) : [...dias, i].sort())}>{d}</Chip>;
                })}
              </FilaChips>
              <p className="text-[11px] text-[var(--text-muted)]">Con la zona horaria de tu cuenta. «No» = fuera de horario (ej. «te respondemos mañana»).</p>
            </div>
          )}
          {p.campo === 'contador' && (
            <div className="space-y-2">
              <Seleccion value={p.contador ?? 'recursos'} onChange={(e) => set('contador', e.target.value)} aria-label="Qué contar">
                {CONTADORES.map((x) => <option key={x.v} value={x.v}>{x.t}</option>)}
              </Seleccion>
              <div className="flex items-center gap-2">
                <Seleccion value={p.operador ?? 'mayor_igual'} onChange={(e) => set('operador', e.target.value)} aria-label="Cómo compara" className="!w-40">
                  <option value="mayor_igual">es {OPERADORES.mayor_igual} (o más)</option>
                  <option value="menor_igual">es {OPERADORES.menor_igual} (o menos)</option>
                  <option value="igual">es exactamente</option>
                </Seleccion>
                <Entrada type="number" value={p.valor ?? ''} onChange={(e) => set('valor', e.target.value)} placeholder="5" className="!w-24" aria-label="Número" />
              </div>
              <p className="text-[11px] text-[var(--text-muted)]">El CRM los cuenta solo con la historia del lead. Ej.: «Recursos que recibió ≥ 5» → «Sí»: etiqueta «solo gratis» y no le mandes más.</p>
            </div>
          )}
          {p.campo === 'agendo' && (
            <p className="text-[12px] text-[var(--text-muted)]">
              «Sí» si ya agendó (llegó el aviso de Calendly o tiene «Reunión agendada»). Ideal después de «📅 Mandar calendario» + «⏳ Esperar»:
              en «No», mandale un recordatorio.
            </p>
          )}
          {p.campo === 'sigue' && (
            <p className="text-[12px] text-[var(--text-muted)]">
              Instagram solo deja revisarlo si la persona ya te escribió o comentó. Ideal para «seguime y tocá <i>Ya te sigo</i>»:
              en «No», mandá una pregunta con ese botón y volvé a esta condición.
            </p>
          )}
          {p.campo === 'etapa' ? (
            <Seleccion value={p.valor ?? ''} onChange={(e) => set('valor', e.target.value)} aria-label="Etapa">
              <option value="">Elegí la etapa…</option>
              {[...new Set(ctx.etapas.map((e) => e.pipeline))].map((pn) => (
                <optgroup key={pn} label={pn}>
                  {ctx.etapas.filter((e) => e.pipeline === pn).map((e) => <option key={`${pn}-${e.slug}`} value={e.slug}>{e.nombre}</option>)}
                </optgroup>
              ))}
            </Seleccion>
          ) : (p.campo === 'etiqueta' || p.campo === 'texto' || !p.campo) ? (
            <Entrada value={p.valor ?? ''} onChange={(e) => set('valor', e.target.value)} list={p.campo === 'texto' ? undefined : 'etiquetas-existentes'}
              placeholder={p.campo === 'texto' ? 'ej. precio, cuánto' : 'ej. cliente'} aria-label="Valor" />
          ) : null}
        </div>
      );
    default:
      return null;
  }
}

/**
 * "¿Qué pasa después?": unir pasos con un toque (sin arrastrar flechas).
 * Una fila por salida: "Después", cada botón de una pregunta, o Sí / No.
 */
function SiguientePaso({ p, nodos, ctx, onConectar, onNuevo }: {
  p: Paso; nodos: Paso[]; ctx: Ctx;
  onConectar: (salida: string, destino: string | null) => void;
  onNuevo: (salida: string) => void;
}) {
  const filas: Array<{ salida: string; etiqueta: string; destino: string | null | undefined }> =
    p.tipo === 'mensaje' && (p.botones ?? []).length
      ? (p.botones ?? []).map((o: any, j: number) => ({ salida: `bo:${o.id}`, etiqueta: `Si toca «${o.titulo || `Botón ${j + 1}`}»`, destino: o.siguiente }))
      : p.tipo === 'mensaje' && p.espera === 'respuesta'
      ? [{ salida: 'out', etiqueta: 'Si responde', destino: p.siguiente }]
      : p.tipo === 'pregunta'
      ? (p.opciones ?? []).map((o: any, j: number) => ({ salida: `op:${o.id}`, etiqueta: `Si toca «${o.titulo || `Botón ${j + 1}`}»`, destino: o.siguiente }))
      : p.tipo === 'condicion'
        ? [{ salida: 'si', etiqueta: 'Si se cumple', destino: p.siguiente_si }, { salida: 'no', etiqueta: 'Si no', destino: p.siguiente_no }]
        : p.tipo === 'router'
          ? (p.ramas ?? []).map((r: any, j: number) => ({ salida: `ra:${r.id}`, etiqueta: `Rama ${r.nombre || j + 1} (${porcentajes(p)[j]} %)`, destino: r.siguiente }))
        : [{ salida: 'out', etiqueta: p.tipo === 'inicio' ? 'Primer paso' : 'Después', destino: p.siguiente }];
  if (p.tipo === 'mensaje' && p.limite_min && ((p.botones ?? []).length || p.espera === 'respuesta')) {
    filas.push({ salida: 'sin', etiqueta: `Si no ${(p.botones ?? []).length ? 'toca ningún botón' : 'responde'} en ${fmtMin(Number(p.limite_min))}`, destino: p.siguiente_sin_respuesta });
  }
  if ((p.tipo === 'pregunta' || p.tipo === 'esperar_respuesta' || p.tipo === 'esperar_agenda') && p.limite_min) {
    filas.push({ salida: 'sin', etiqueta: `Si no ${p.tipo === 'pregunta' ? 'toca nada' : p.tipo === 'esperar_agenda' ? 'agenda' : 'responde'} en ${fmtMin(Number(p.limite_min))}`, destino: p.siguiente_sin_respuesta });
  }
  if (p.tipo !== 'pregunta' && p.tipo !== 'condicion' && !(p.tipo === 'mensaje' && (p.botones ?? []).length)) {
    for (const d of (p.tambien ?? []) as string[]) filas.push({ salida: `y:${d}`, etiqueta: 'Y también', destino: d });
    if (filas.some((f) => f.destino) && (p.tambien ?? []).length < 10) filas.push({ salida: 'mas', etiqueta: '+ Y también (a la vez)', destino: null });
  }
  const otros = nodos.filter((n) => n.id !== p.id && n.tipo !== 'inicio');
  const nombre = (n: Paso) => `${NODOS[n.tipo]?.icono ?? '•'} ${NODOS[n.tipo]?.etiqueta ?? n.tipo} · ${resumen(n, ctx).slice(0, 34) || describirCondicion(n)}`;
  return (
    <div className="mt-4 space-y-2 border-t border-[var(--border-hairline)] pt-3">
      <div className="text-[12px] font-semibold">¿Qué pasa después?</div>
      {filas.map((f) => (
        <label key={f.salida} className="block">
          <span className="mb-1 block text-[11px] text-[var(--text-muted)]">{f.etiqueta} →</span>
          <Seleccion value={f.destino ?? ''} onChange={(e) => {
            const v = e.target.value;
            if (v === '__nuevo__') onNuevo(f.salida);
            else onConectar(f.salida, v || null);
          }}>
            <option value="">Terminar acá</option>
            <option value="__nuevo__">+ Paso nuevo…</option>
            {otros.length > 0 && (
              <optgroup label="Ir a un paso que ya está">
                {otros.map((n) => <option key={n.id} value={n.id}>{nombre(n)}</option>)}
              </optgroup>
            )}
          </Seleccion>
        </label>
      ))}
    </div>
  );
}


/** «Mandar calendario»: tu calendario del CRM (link personal por lead) o un link externo. */
/** Dentro de Kunfupay el calendario es KunfuCalendar: elegís qué link de reserva le llega. */
function CampoKunfuCalendar({ p, set, poner }: { p: Paso; set: (k: string, v: any) => void; poner: (c: Record<string, any>) => void }) {
  const kc = useKunfuCalendar();
  const [otro, setOtro] = useState(!!p.url && !p.kunfu);
  const conectado = !!kc.estado?.conectado;
  // Recién conectado y sin link elegido: va su página de reservas.
  useEffect(() => {
    if (conectado && !otro && !p.url && kc.estado?.perfil) poner({ url: kc.estado.perfil.link, kunfu: true, calendario_id: undefined });
  }, [conectado]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="space-y-2">
      {!otro && (
        <PanelKunfuCalendar kc={kc} compacto elegido={p.kunfu ? p.url : undefined}
          alElegir={(link) => poner({ url: link, kunfu: true, calendario_id: undefined })} />
      )}
      {otro ? (
        <Campo etiqueta="Link de tu calendario">
          <Entrada value={p.url ?? ''} onChange={(e) => poner({ url: e.target.value, kunfu: undefined })} placeholder="https://calendly.com/tu-usuario/llamada" />
        </Campo>
      ) : null}
      <button type="button" className="text-[12px] text-[var(--text-muted)] underline"
        onClick={() => { const v = !otro; setOtro(v); poner({ url: v ? '' : (kc.estado?.perfil?.link ?? ''), kunfu: v ? undefined : (kc.estado?.perfil ? true : undefined), calendario_id: undefined }); }}>
        {otro ? 'Usar mi KunfuCalendar' : 'Usar otro calendario (Calendly, Cal.com…)'}
      </button>
      <Campo etiqueta="Mensaje antes del link (opcional)">
        <TextoConVariables valor={String(p.texto ?? '')} onCambio={(v) => set('texto', v)} linea placeholder="Elegí el horario que te quede cómodo 👇" max={500} />
      </Campo>
    </div>
  );
}

function CampoCalendario({ p, set, poner, foco, generarAgenda }: { p: Paso; set: (k: string, v: any) => void; poner: (c: Record<string, any>) => void; foco?: boolean; generarAgenda?: (id: string) => void }) {
  if (EN_KUNFUPAY) return <CampoKunfuCalendar p={p} set={set} poner={poner} />;
  return <CampoCalendarioPropio p={p} set={set} foco={foco} generarAgenda={generarAgenda} />;
}

function CampoCalendarioPropio({ p, set, foco, generarAgenda }: { p: Paso; set: (k: string, v: any) => void; foco?: boolean; generarAgenda?: (id: string) => void }) {
  const [cals, setCals] = useState<Array<{ id: string; nombre: string }> | null>(null);
  useEffect(() => { api<{ calendarios: any[] }>('/calendarios').then((r) => setCals(r.calendarios)).catch(() => setCals([])); }, []);
  const externo = !p.calendario_id && (p.url || (cals && !cals.length));
  return (
    <div className="space-y-2">
      <Campo etiqueta="¿Qué calendario?" ayuda="Con tu calendario del CRM cada lead recibe su link personal: si agenda, pasa solo a verde «Reunión agendada». Al mandarlo queda en rojo «Calendario enviado».">
        <Seleccion value={p.calendario_id ?? (externo ? '_link' : '')} onChange={(e) => {
          const v = e.target.value; set('calendario_id', v && v !== '_link' ? v : undefined);
          if (v && v !== '_link') generarAgenda?.(p.id);
        }}>
          <option value="">Elegí…</option>
          {(cals ?? []).map((c) => <option key={c.id} value={c.id}>📅 {c.nombre} (mi calendario)</option>)}
          <option value="_link">🔗 Un link externo (Calendly, Cal.com…)</option>
        </Seleccion>
      </Campo>
      {p.calendario_id && (
        <p className="text-[11px] text-[var(--text-muted)]">
          Al elegir tu calendario se agregan solos, a la vista, los pasos «🏷️ Calendario enviado» → «📅 Esperar a que agende» → (si agenda) quitar el rojo, poner «Reunión agendada» y mover de etapa. Borrá o cambiá los que no quieras.
        </p>
      )}
      {cals && !cals.length && (
        <p className="text-[11px] text-[var(--text-muted)]">Todavía no tenés calendario propio: crealo (o clonalo de Calendly) en <a className="underline" href="/conexiones?tab=calendario" target="_blank" rel="noreferrer">Configuración → Calendario</a>.</p>
      )}
      {!p.calendario_id && (
        <Campo etiqueta="Link de tu calendario">
          <Entrada value={p.url ?? ''} onChange={(e) => set('url', e.target.value)} placeholder="https://calendly.com/tu-usuario/llamada" autoFocus={foco} />
        </Campo>
      )}
      <Campo etiqueta="Mensaje antes del link (opcional)">
        <TextoConVariables valor={String(p.texto ?? '')} onCambio={(v) => set('texto', v)} linea placeholder="Elegí el horario que te quede cómodo 👇" max={500} />
      </Campo>
    </div>
  );
}


/** Elegir la publicación viéndola: miniatura, texto y fecha (no un número imposible de reconocer). */
function SelectorPublicacion({ valor, inicial, onElegir, soloHistorias, fijo }: { valor: string; inicial: any[]; onElegir: (id: string) => void; soloHistorias?: boolean; fijo?: boolean }) {
  const [lista, setLista] = useState<any[]>(inicial);
  const [cargando, setCargando] = useState(true);
  const [todas, setTodas] = useState(false);
  useEffect(() => {
    let vivo = true;
    api('/contenidos/completar', { method: 'POST' }).catch(() => null)
      .then(() => api<any>('/contenidos'))
      .then((r) => { if (vivo) setLista(Array.isArray(r) ? r : r?.contenidos ?? []); })
      .catch(() => {})
      .finally(() => { if (vivo) setCargando(false); });
    return () => { vivo = false; };
  }, []);
  const pubs = lista.filter((c: any) => c.ig_media_id && (soloHistorias ? c.tipo === 'historia' : c.tipo !== 'historia'))
    .sort((a: any, b: any) => String(b.publicado_en ?? b.creado_en ?? '').localeCompare(String(a.publicado_en ?? a.creado_en ?? '')));
  const visibles = todas ? pubs : pubs.slice(0, 9);
  const fecha = (c: any) => (c.publicado_en ? new Date(c.publicado_en).toLocaleDateString([], { day: 'numeric', month: 'short' }) : '');
  const texto = (c: any) => String(c.caption || c.titulo || '').replace(/\s+/g, ' ').trim();
  const Tarjeta = ({ c }: { c: any }) => {
    const on = c.id === valor;
    return (
      <button type="button" onClick={() => onElegir(on && !fijo ? '' : c.id)} aria-pressed={on} title={texto(c)}
        className="ui-foco overflow-hidden rounded-lg border text-left"
        style={{ borderColor: on ? 'var(--series-1)' : 'var(--border-hairline)', boxShadow: on ? '0 0 0 2px var(--series-1)' : undefined, background: 'var(--surface-1)' }}>
        <div className="relative aspect-square w-full bg-[var(--surface-2,#eee)]">
          {miniaturaDe(c)
            ? <img src={miniaturaDe(c)!} alt="" loading="lazy" className="h-full w-full object-cover" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
            : <div className="grid h-full place-items-center text-[20px]">{c.tipo === 'reel' ? '🎬' : '🖼️'}</div>}
          {on && <span className="absolute right-1 top-1 rounded bg-[var(--series-1)] px-1 text-[10px] font-semibold text-white">✓</span>}
          {c.tipo === 'reel' && <span className="absolute bottom-1 left-1 rounded bg-black/60 px-1 text-[10px] text-white">Reel</span>}
        </div>
        <div className="p-1.5">
          <div className="line-clamp-2 text-[11px] leading-tight">{texto(c) || 'Sin texto'}</div>
          <div className="mt-0.5 text-[10px] text-[var(--text-muted)]">{fecha(c)}</div>
        </div>
      </button>
    );
  };
  return (
    <div className="space-y-2">
      <button type="button" onClick={() => onElegir('')} aria-pressed={!valor}
        className="ui-foco w-full rounded-lg border px-2.5 py-2 text-left text-[12px]"
        style={{ borderColor: !valor ? 'var(--series-1)' : 'var(--border-hairline)', background: 'var(--surface-1)' }}>
        {!valor ? '✓ ' : ''}{soloHistorias ? 'En cualquier historia' : 'En cualquier publicación'}
      </button>
      {cargando && !pubs.length ? <div className="text-[12px] text-[var(--text-muted)]">Trayendo tus publicaciones…</div> : null}
      {!cargando && !pubs.length && <div className="text-[12px] text-[var(--text-muted)]">{soloHistorias ? 'No hay historias activas.' : 'No encontramos publicaciones de Instagram.'}</div>}
      <div className="grid grid-cols-3 gap-1.5">{visibles.map((c: any) => <Tarjeta key={c.id} c={c} />)}</div>
      {pubs.length > 9 && <button type="button" className="text-[12px] underline" onClick={() => setTodas((x) => !x)}>{todas ? 'Ver menos' : `Ver todas (${pubs.length})`}</button>}
    </div>
  );
}


// ---------------------------------------------------------------------
// Pasos nuevos estilo ManyChat: Mensaje (bloques + botones) y Acciones
// ---------------------------------------------------------------------

const TIPOS_DE_BLOQUE: Record<string, string[]> = { imagen: ['imagen'], archivo: ['pdf', 'link'], audio: ['audio'], video: ['video'] };

function BotonChico({ children, onClick, etiqueta, peligro, deshabilitado }: { children: React.ReactNode; onClick: () => void; etiqueta: string; peligro?: boolean; deshabilitado?: boolean }) {
  return (
    <button type="button" onClick={onClick} aria-label={etiqueta} title={etiqueta} disabled={deshabilitado}
      className="ui-foco flex h-7 w-7 items-center justify-center rounded-md text-[12px] text-[var(--text-muted)] hover:bg-[var(--page-plane)] disabled:opacity-30"
      style={peligro ? { color: 'var(--status-critical)' } : undefined}>{children}</button>
  );
}

/** Contexto del panel: lo de la pizarra más lo que hace falta para editar botones. */
type CtxEditor = Ctx & { accionesDeBoton?: (nodoId: string, botonId: string) => void };

function EditorMensaje({ p, onChange, ctx, primero, disparo }: { p: Paso; onChange: (p: Paso) => void; ctx: CtxEditor; primero: boolean; disparo?: string }) {
  const movil = useEsMovil(768);
  const bloques: any[] = p.bloques ?? [];
  const botones: any[] = p.botones ?? [];
  const deFlujo = botones.filter((b) => !esLink(b));
  const setB = (bs: any[]) => onChange({ ...p, bloques: bs });
  const setBloque = (id: string, cambio: Record<string, any>) => setB(bloques.map((b) => (b.id === id ? { ...b, ...cambio } : b)));
  const mover = (i: number, d: number) => { const bs = [...bloques]; const [x] = bs.splice(i, 1); bs.splice(i + d, 0, x); setB(bs); };
  function agregarBloque(tipo: string) {
    const b = { id: uid(), tipo, ...(tipo === 'texto' ? { texto: '' } : tipo === 'retraso' ? { segundos: 3 } : {}) };
    // Los botones salen debajo del último texto: lo que no es texto se pone antes de ese texto.
    const ult = bloques.length - 1;
    if (botones.length && tipo !== 'texto' && bloques[ult]?.tipo === 'texto') setB([...bloques.slice(0, ult), b, bloques[ult]]);
    else setB([...bloques, b]);
  }
  function setBotones(bs: any[]) {
    // Al poner el primer botón que sigue el flujo, la flecha que salía del mensaje pasa a ese botón (y al revés).
    const antes = botones.filter((b) => !esLink(b)).length;
    const despues = bs.filter((b) => !esLink(b));
    if (!antes && despues.length) {
      const { siguiente, tambien: _t, espera: _e, guardar_en: _g, ...resto } = p;
      const primerId = despues[0].id;
      onChange({ ...resto, botones: bs.map((b) => (b.id === primerId ? { ...b, siguiente: b.siguiente ?? siguiente ?? null } : b)) });
    } else if (antes && !despues.length) {
      onChange({ ...p, botones: bs, siguiente: botones.find((b) => !esLink(b))?.siguiente ?? null, limite_min: 0, siguiente_sin_respuesta: null });
    } else onChange({ ...p, botones: bs });
  }
  const ultimoTexto = bloques[bloques.length - 1]?.tipo === 'texto';
  const conApertura = primero && disparo === 'comentario' && !esApertura(p);
  const conLink = botones.some(esLink);
  const maxBotones = conLink ? 3 : MAX_BOTONES;
  return (
    <div className="space-y-3">
      {conApertura && (
        <div className="space-y-2 rounded-xl p-3" style={{ background: 'color-mix(in srgb, var(--series-1) 7%, var(--surface-1))', border: '1px solid color-mix(in srgb, var(--series-1) 22%, transparent)' }}>
          <div className="text-[12.5px] font-medium">👋 Mensaje de apertura</div>
          <TextoConVariables valor={String(p.apertura_texto ?? APERTURA_TEXTO)} onCambio={(v) => onChange({ ...p, apertura_texto: v })} filas={2}
            placeholder={APERTURA_TEXTO} max={MAX_TEXTO} etiqueta="Mensaje de apertura" />
          <Entrada value={p.apertura_boton ?? APERTURA_BOTON} maxLength={MAX_TITULO} onChange={(e) => onChange({ ...p, apertura_boton: e.target.value })} placeholder={APERTURA_BOTON} aria-label="Botón del mensaje de apertura" />
        </div>
      )}
      <div className="space-y-2">
        {bloques.map((b, i) => {
          const m = BLOQUES.find((x) => x.tipo === b.tipo);
          return (
            <div key={b.id} className="rounded-xl border border-[var(--border-hairline)] p-2.5" style={{ background: 'var(--surface-1)' }}>
              <div className="mb-1.5 flex items-center gap-1">
                <span className="min-w-0 flex-1 text-[12.5px] font-medium">{m?.icono} {m?.etiqueta ?? b.tipo}</span>
                <BotonChico etiqueta="Subir" onClick={() => mover(i, -1)} deshabilitado={i === 0}>↑</BotonChico>
                <BotonChico etiqueta="Bajar" onClick={() => mover(i, 1)} deshabilitado={i === bloques.length - 1}>↓</BotonChico>
                <BotonChico etiqueta="Duplicar bloque" onClick={() => setB([...bloques.slice(0, i + 1), { ...b, id: uid() }, ...bloques.slice(i + 1)])}>⧉</BotonChico>
                <BotonChico etiqueta="Quitar bloque" peligro onClick={() => setB(bloques.filter((x) => x.id !== b.id))}>✕</BotonChico>
              </div>
              <EditorBloque b={b} ctx={ctx} foco={!movil && i === bloques.length - 1 && !String(b.texto ?? '').length}
                onCambio={(c) => setBloque(b.id, c)}
                generarAgenda={deFlujo.length ? undefined : () => ctx.generarAgenda?.(p.id)} />
            </div>
          );
        })}
      </div>

      <div>
        <div className="mb-1.5 text-[12px] text-[var(--text-secondary)]">Añadí un bloque de contenido:</div>
        <div className="grid grid-cols-2 gap-1.5">
          {BLOQUES.map((x) => (
            <button key={x.tipo} type="button" onClick={() => agregarBloque(x.tipo)} title={x.ayuda}
              className="ui-foco flex items-center gap-2 rounded-xl border border-dashed px-2.5 py-2 text-left text-[12.5px] hover:border-[var(--series-1)]"
              style={{ borderColor: 'var(--border-hairline)', background: 'var(--surface-1)' }}>
              <span className="text-[15px]">{x.icono}</span><span>{x.etiqueta}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-1.5 border-t border-[var(--border-hairline)] pt-3">
        <div className="text-[12px] font-medium text-[var(--text-secondary)]">Botones</div>
        {botones.map((b, j) => (
          <EditorBoton key={b.id} b={b} j={j}
            onAcciones={() => ctx.accionesDeBoton?.(p.id, b.id)}
            onCambio={(c) => setBotones(botones.map((x) => (x.id === b.id ? { ...x, ...c } : x)))}
            onQuitar={() => setBotones(botones.filter((x) => x.id !== b.id))} />
        ))}
        {botones.length < maxBotones && (
          <button type="button" onClick={() => setBotones([...botones, nuevoBoton()])}
            className="ui-foco w-full rounded-xl border border-dashed py-2 text-[12.5px] hover:border-[var(--series-1)]" style={{ borderColor: 'var(--border-hairline)', color: 'var(--series-1)' }}>
            + Agregar botón {botones.length ? `(${botones.length}/${maxBotones})` : ''}
          </button>
        )}
        {botones.length > 0 && !ultimoTexto && <p className="text-[12px]" style={{ color: 'var(--status-warning)' }}>Los botones salen debajo de un texto: dejá un bloque de texto al final.</p>}
        {conLink && botones.length > 3 && <p className="text-[12px]" style={{ color: 'var(--status-warning)' }}>Con un botón de link van hasta 3 botones (límite de Instagram).</p>}
      </div>

      {deFlujo.length > 0 ? (
        <LimiteRespuesta p={p} onChange={onChange} que="toca ningún botón" />
      ) : (
        <div className="space-y-2 rounded-xl border border-[var(--border-hairline)] p-2.5">
          <Interruptor activo={p.espera === 'respuesta'} etiqueta="Esperar que responda (pregunta)"
            onCambiar={(on) => onChange(on ? { ...p, espera: 'respuesta', guardar_en: p.guardar_en ?? '', limite_min: p.limite_min || 60, siguiente_sin_respuesta: p.siguiente_sin_respuesta ?? null } : { ...p, espera: undefined, guardar_en: undefined, limite_min: 0, siguiente_sin_respuesta: null })} />
          {p.espera === 'respuesta' && (
            <>
              <Campo etiqueta="¿Dónde guardo lo que responde?">
                <Seleccion value={String(p.guardar_en ?? '').startsWith('campo:') ? 'campo:' : (p.guardar_en ?? '')}
                  onChange={(e) => onChange({ ...p, guardar_en: e.target.value })}>
                  <option value="">No guardar (solo esperar)</option>
                  <option value="email">Su email</option>
                  <option value="telefono">Su teléfono</option>
                  <option value="nombre">Su nombre</option>
                  <option value="nota">Una nota en su ficha</option>
                  <option value="campo:">Un campo de usuario…</option>
                </Seleccion>
              </Campo>
              {String(p.guardar_en ?? '').startsWith('campo:') && (
                <SelectorCampo valor={String(p.guardar_en).slice(6)} ctx={ctx} onElegir={(c) => onChange({ ...p, guardar_en: `campo:${c}` })} />
              )}
              <LimiteRespuesta p={p} onChange={onChange} />
            </>
          )}
        </div>
      )}
    </div>
  );
}

function EditorBloque({ b, ctx, onCambio, foco, generarAgenda }: { b: any; ctx: Ctx; onCambio: (c: Record<string, any>) => void; foco?: boolean; generarAgenda?: () => void }) {
  switch (b.tipo) {
    case 'texto':
      return <TextoConVariables valor={String(b.texto ?? '')} onCambio={(v) => onCambio({ texto: v })} filas={2} placeholder="Escribí el mensaje…" autoFoco={foco} max={MAX_TEXTO} />;
    case 'enlace':
      return (
        <div className="space-y-1.5">
          <Entrada value={b.url ?? ''} onChange={(e) => onCambio({ url: e.target.value })} placeholder="https://…" inputMode="url" aria-label="Link" />
          <Entrada value={b.titulo ?? ''} onChange={(e) => onCambio({ titulo: e.target.value.slice(0, 80) })} placeholder="Título (ej. Mirá la clase acá 👇)" aria-label="Título del link" />
        </div>
      );
    case 'retraso':
      return (
        <FilaChips>
          {[2, 3, 5, 8, 10].map((n) => <Chip key={n} activo={Number(b.segundos) === n} onClick={() => onCambio({ segundos: n })}>{n} s</Chip>)}
        </FilaChips>
      );
    case 'calendario':
      return <CampoCalendario p={b} set={(k, v) => onCambio({ [k]: v })} poner={onCambio} generarAgenda={generarAgenda ? () => generarAgenda() : undefined} />;
    default:
      return <CampoRecurso p={b} ctx={ctx} tipos={TIPOS_DE_BLOQUE[b.tipo]} onElegir={(id) => onCambio({ recurso_id: id })} />;
  }
}

/** Un botón: su texto y, si querés, un link (abre la web) o acciones al tocarlo (conector ⚡). */
function EditorBoton({ b, j, onCambio, onQuitar, onAcciones }: { b: any; j: number; onCambio: (c: Record<string, any>) => void; onQuitar: () => void; onAcciones: () => void }) {
  const conLink = esLink(b);
  const linkMalo = conLink && !!b.url && !/^https?:\/\/[^\s.]+\.[^\s]+$/i.test(b.url);
  return (
    <div className="rounded-xl border border-[var(--border-hairline)] p-2.5" style={{ background: 'var(--surface-1)' }}>
      <div className="flex items-center gap-1.5">
        {conLink && <span title="Abre un link">🔗</span>}
        <Entrada value={b.titulo ?? ''} maxLength={MAX_TITULO} placeholder={`Botón ${j + 1}`} aria-label={`Botón ${j + 1}`} className="min-w-0 flex-1"
          onChange={(e) => onCambio({ titulo: e.target.value })} />
        <span className="cifras w-9 text-right text-[11px] text-[var(--text-muted)]">{String(b.titulo ?? '').length}/{MAX_TITULO}</span>
        <BotonChico etiqueta={`Quitar botón ${j + 1}`} peligro onClick={onQuitar}>✕</BotonChico>
      </div>
      {conLink ? (
        <div className="mt-2 space-y-1">
          <div className="flex items-center justify-between text-[11.5px] text-[var(--text-muted)]">
            <span>🔗 Al tocarlo abre este link:</span>
            <button type="button" className="underline" onClick={() => onCambio({ url: undefined })}>quitar link</button>
          </div>
          <Entrada value={b.url ?? ''} onChange={(e) => onCambio({ url: e.target.value.trim() })} placeholder="https://…" inputMode="url" aria-label={`Link del botón ${j + 1}`} autoFocus={!b.url} />
          {linkMalo && <p className="text-[11.5px]" style={{ color: 'var(--status-warning)' }}>Tiene que empezar con https:// (ej. https://tusitio.com).</p>}
        </div>
      ) : (
        <div className="mt-2 flex flex-wrap gap-1.5">
          <button type="button" onClick={onAcciones}
            className="ui-foco inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11.5px]"
            style={{ borderColor: 'color-mix(in srgb, #f59e0b 45%, transparent)', color: '#c2410c', background: 'color-mix(in srgb, #f59e0b 8%, var(--surface-1))' }}>
            ⚡ {b.acciones ? 'Ver sus acciones' : 'Acciones al tocarlo'}
          </button>
          <button type="button" onClick={() => onCambio({ url: '', siguiente: null, acciones: null })}
            className="ui-foco inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11.5px] text-[var(--text-secondary)]" style={{ borderColor: 'var(--border-hairline)' }}>
            🔗 Abrir un link
          </button>
        </div>
      )}
    </div>
  );
}

/** Acciones recientes (en este navegador) para la ventana de acciones. */
function leerRecientes(): string[] {
  try { const v = JSON.parse(localStorage.getItem('infocrm_acciones_recientes') ?? '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []; } catch { return []; }
}
function guardarReciente(tipo: string) {
  try { localStorage.setItem('infocrm_acciones_recientes', JSON.stringify([tipo, ...leerRecientes().filter((x) => x !== tipo)].slice(0, 4))); } catch { /* sin almacenamiento */ }
}

/** «Realiza las siguientes acciones…»: la ventana para elegir una acción (como ManyChat). */
function VentanaAcciones({ abierto, onCerrar, onElegir }: { abierto: boolean; onCerrar: () => void; onElegir: (tipo: string) => void }) {
  const movil = useEsMovil(768);
  const recientes = useMemo(() => (abierto ? leerRecientes().filter((t) => ACCIONES.some((a) => a.tipo === t)) : []), [abierto]);
  const categorias = [...(recientes.length ? ['Usado recientemente'] : []), ...GRUPOS_ACCION];
  const [cat, setCat] = useState<string>(categorias[0]);
  useEffect(() => { if (abierto) setCat(recientes.length ? 'Usado recientemente' : GRUPOS_ACCION[0]); }, [abierto]); // eslint-disable-line react-hooks/exhaustive-deps
  const lista = cat === 'Usado recientemente' ? recientes.map((t) => ACCIONES.find((a) => a.tipo === t)!) : ACCIONES.filter((a) => a.grupo === cat);
  const ICONO_CAT: Record<string, string> = { 'Usado recientemente': '☆', 'Datos de contacto': '🏷️', 'Automatización': '⚙️', 'Bandeja de entrada': '💬', 'Otras apps': '🔗' };
  return (
    <Dialogo abierto={abierto} onCerrar={onCerrar} titulo={<span className="text-[20px]">Realiza las siguientes acciones…</span>} ancho={780} autoFoco={false}>
      <div className={movil ? 'space-y-3' : 'grid grid-cols-[210px_1fr] gap-6 pb-2'}>
        <nav className={movil ? 'flex gap-1.5 overflow-x-auto pb-1' : 'space-y-1'}>
          {categorias.map((c) => (
            <button key={c} type="button" onClick={() => setCat(c)}
              className={`ui-foco flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[14px] ${movil ? 'border' : 'w-full'}`}
              style={{ background: cat === c ? 'var(--page-plane)' : 'transparent', borderColor: 'var(--border-hairline)', fontWeight: cat === c ? 600 : 400 }}>
              <span className="w-5 text-center">{ICONO_CAT[c]}</span>{c}
            </button>
          ))}
        </nav>
        <div>
          <div className="text-[17px] font-semibold">{cat}</div>
          <div className="mb-3 text-[13px] text-[var(--text-muted)]">
            {cat === 'Usado recientemente' ? 'Acciones que usaste hace poco.' : cat === 'Datos de contacto' ? 'Guardá datos del contacto: campos, etiquetas, puntos, notas.' : cat === 'Automatización' ? 'Mové al contacto entre tus automatizaciones.' : cat === 'Bandeja de entrada' ? 'Que tu equipo se entere y lo atienda.' : 'Mandá los datos a otras herramientas.'}
          </div>
          <div className="space-y-2.5">
            {lista.map((x) => (
              <button key={x.tipo} type="button" onClick={() => { guardarReciente(x.tipo); onElegir(x.tipo); }}
                className="ui-foco flex w-full items-center gap-4 rounded-2xl border px-4 py-3.5 text-left transition-colors hover:border-[var(--series-1)]"
                style={{ borderColor: 'var(--border-hairline)', background: 'var(--surface-1)' }}>
                <span className="w-7 text-center text-[22px]">{x.icono}</span>
                <span className="min-w-0">
                  <span className="block text-[15px] font-medium">{x.etiqueta}</span>
                  <span className="block text-[13px] text-[var(--text-muted)]">{x.ayuda}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </Dialogo>
  );
}

const ICONO_TIPO: Record<string, string> = { si_no: 'V/F', texto: 'Aa', numero: '123', fecha: '📅', lista: '☰' };

/** Ventana para elegir un campo de usuario (con buscador y «Crear campo nuevo»). */
function VentanaCampo({ abierto, ctx, sistema, onCerrar, onElegir }: { abierto: boolean; ctx: Ctx; sistema?: boolean; onCerrar: () => void; onElegir: (clave: string) => void }) {
  const [buscar, setBuscar] = useState('');
  const [nuevo, setNuevo] = useState(false);
  useEffect(() => { if (abierto) setBuscar(''); }, [abierto]);
  const q = buscar.trim().toLowerCase();
  const tipados = (ctx.camposUsuario ?? []).filter((c) => !q || c.nombre.toLowerCase().includes(q));
  const sueltos = (ctx.campos ?? []).filter((c) => !(ctx.camposUsuario ?? []).some((t) => t.clave.toLowerCase() === c.toLowerCase()) && (!q || c.toLowerCase().includes(q)));
  const sis = sistema ? CAMPOS_SISTEMA.filter((c) => !q || c.nombre.toLowerCase().includes(q)) : [];
  const Fila = ({ c }: { c: CampoUsuario }) => (
    <button type="button" onClick={() => onElegir(c.clave)}
      className="ui-foco flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left hover:border-[var(--series-1)]" style={{ borderColor: 'var(--border-hairline)' }}>
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[11px] font-semibold" style={{ background: 'var(--page-plane)', color: 'var(--text-secondary)' }}>{ICONO_TIPO[c.tipo] ?? 'Aa'}</span>
      <span className="min-w-0 flex-1"><span className="block truncate text-[14px] font-medium">{c.nombre}</span><span className="block text-[12px] text-[var(--text-muted)]">{TIPOS_CAMPO[c.tipo]}</span></span>
    </button>
  );
  return (
    <>
      <Dialogo abierto={abierto && !nuevo} onCerrar={onCerrar} titulo="Elegí el campo de usuario" ancho={460}
        descripcion="Un dato de cada contacto (ej. «Negocio digital» = Verdadero). Lo usás después en condiciones y mensajes.">
        <div className="space-y-3">
          <Entrada value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="🔍 Buscar campo…" aria-label="Buscar campo" />
          <button type="button" onClick={() => setNuevo(true)}
            className="ui-foco flex w-full items-center gap-3 rounded-xl border border-dashed px-3 py-2.5 text-left text-[14px] font-medium"
            style={{ borderColor: 'var(--series-1)', color: 'var(--series-1)' }}>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg text-[18px]" style={{ background: 'color-mix(in srgb, var(--series-1) 10%, transparent)' }}>+</span>
            Crear campo nuevo
          </button>
          {tipados.length > 0 && <div className="space-y-1.5"><div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Tus campos de usuario</div>{tipados.map((c) => <Fila key={c.clave} c={c} />)}</div>}
          {sis.length > 0 && <div className="space-y-1.5"><div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Datos del contacto</div>{sis.map((c) => <Fila key={c.clave} c={c} />)}</div>}
          {sueltos.length > 0 && <div className="space-y-1.5"><div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Otros datos que ya guardaste</div>{sueltos.map((c) => <Fila key={c} c={{ clave: c, nombre: c, tipo: 'texto' }} />)}</div>}
          {!tipados.length && !sueltos.length && !sis.length && <p className="py-2 text-center text-[13px] text-[var(--text-muted)]">{q ? 'No hay campos con ese nombre.' : 'Todavía no creaste campos.'}</p>}
        </div>
      </Dialogo>
      <DialogoCampoNuevo abierto={abierto && nuevo} ctx={ctx} onCerrar={() => setNuevo(false)} onCreado={(c) => { setNuevo(false); onElegir(c.clave); }} />
    </>
  );
}

/** «Establecer campo de usuario»: su propia ventana (campo, qué hacer y el valor). */
function VentanaAccionCampo({ abierto, a, ctx, onCerrar, onCambio }: { abierto: boolean; a: any; ctx: Ctx; onCerrar: () => void; onCambio: (c: Record<string, any>) => void }) {
  const [eligiendo, setEligiendo] = useState(false);
  useEffect(() => { if (abierto && !a.campo) setEligiendo(true); }, [abierto]); // eslint-disable-line react-hooks/exhaustive-deps
  const def = a.campo ? (CAMPOS_SISTEMA.find((c) => c.clave === a.campo) ?? campoDe(ctx, a.campo)) : null;
  const modo = a.modo ?? 'fijar';
  const sistema = !!a.campo && String(a.campo).startsWith('@');
  const MODOS: Array<[string, string]> = !def ? [] : def.tipo === 'numero' ? [['fijar', 'Poner un número'], ['sumar', 'Sumar'], ['restar', 'Restar'], ['borrar', 'Borrar el valor']]
    : def.tipo === 'fecha' ? [['hoy', 'Fecha de hoy'], ['hoy_dias', 'Dentro de X días'], ['fijar', 'Una fecha fija'], ['borrar', 'Borrar el valor']]
    : def.tipo === 'texto' ? [['fijar', 'Escribir el valor'], ['respuesta', 'Lo último que escribió'], ...(sistema ? [] : [['copiar', 'Copiar de otro campo']] as Array<[string, string]>), ['borrar', 'Borrar el valor']]
    : [];
  const modoVisible = modo === 'hoy' && Number(a.dias) ? 'hoy_dias' : modo;
  const listo = !!a.campo && (modo === 'borrar' || modo === 'hoy' || modo === 'respuesta' || (modo === 'copiar' ? !!a.desde : (modo === 'sumar' || modo === 'restar') ? a.cantidad !== undefined && a.cantidad !== '' : String(a.valor ?? '') !== ''));
  return (
    <>
      <Dialogo abierto={abierto && !eligiendo} onCerrar={onCerrar} titulo="Establecer campo de usuario" ancho={480}
        pie={<Boton variante="primario" onClick={onCerrar} disabled={!listo}>Listo</Boton>}>
        <div className="space-y-4">
          <div>
            <div className="mb-1.5 text-[12px] font-medium text-[var(--text-secondary)]">Campo</div>
            <button type="button" onClick={() => setEligiendo(true)}
              className="ui-foco flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left hover:border-[var(--series-1)]" style={{ borderColor: 'var(--border-hairline)' }}>
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[11px] font-semibold" style={{ background: 'var(--page-plane)', color: 'var(--text-secondary)' }}>{def ? ICONO_TIPO[def.tipo] : '?'}</span>
              <span className="min-w-0 flex-1"><span className="block truncate text-[14px] font-medium">{def?.nombre ?? 'Elegí el campo…'}</span>{def && <span className="block text-[12px] text-[var(--text-muted)]">{TIPOS_CAMPO[def.tipo]}</span>}</span>
              <span className="text-[12px]" style={{ color: 'var(--series-1)' }}>Cambiar</span>
            </button>
          </div>
          {def && def.tipo === 'si_no' && (
            <div>
              <div className="mb-1.5 text-[12px] font-medium text-[var(--text-secondary)]">Valor</div>
              <div className="grid grid-cols-2 gap-2">
                {([['true', 'Verdadero', '✓', 'var(--status-good)'], ['false', 'Falso', '✕', 'var(--status-critical)']] as const).map(([v, t, ic, col]) => {
                  const activo = modo === 'fijar' && String(a.valor) === v;
                  return (
                    <button key={v} type="button" onClick={() => onCambio({ modo: 'fijar', valor: v })}
                      className="ui-foco flex flex-col items-center gap-1 rounded-2xl border-2 py-4 text-[15px] font-medium"
                      style={{ borderColor: activo ? 'var(--series-1)' : 'var(--border-hairline)', background: activo ? 'color-mix(in srgb, var(--series-1) 7%, var(--surface-1))' : 'var(--surface-1)' }}>
                      <span className="text-[20px]" style={{ color: col }}>{ic}</span>{t}
                    </button>
                  );
                })}
              </div>
              <button type="button" onClick={() => onCambio({ modo: 'borrar', valor: '' })} className="mt-2 text-[12px] underline"
                style={{ color: modo === 'borrar' ? 'var(--series-1)' : 'var(--text-muted)' }}>{modo === 'borrar' ? '✓ Borrar el valor' : 'Borrar el valor'}</button>
            </div>
          )}
          {def && def.tipo === 'lista' && (
            <div>
              <div className="mb-1.5 text-[12px] font-medium text-[var(--text-secondary)]">Valor</div>
              <div className="space-y-1.5">
                {[...(def.opciones ?? []).map((o) => ['fijar', o]), ['borrar', '']].map(([m, o]) => {
                  const activo = m === 'borrar' ? modo === 'borrar' : modo === 'fijar' && a.valor === o;
                  return (
                    <button key={`${m}${o}`} type="button" onClick={() => onCambio({ modo: m, valor: o })}
                      className="ui-foco flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-left text-[14px]"
                      style={{ borderColor: activo ? 'var(--series-1)' : 'var(--border-hairline)', background: activo ? 'color-mix(in srgb, var(--series-1) 7%, var(--surface-1))' : 'var(--surface-1)' }}>
                      {m === 'borrar' ? <span className="text-[var(--text-muted)]">Borrar el valor</span> : o}{activo && <span style={{ color: 'var(--series-1)' }}>✓</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          {def && MODOS.length > 0 && (
            <div className="space-y-2">
              <div className="text-[12px] font-medium text-[var(--text-secondary)]">¿Qué hago con el campo?</div>
              <FilaChips>
                {MODOS.map(([m, t]) => (
                  <Chip key={m} activo={modoVisible === m}
                    onClick={() => onCambio(m === 'hoy_dias' ? { modo: 'hoy', dias: Number(a.dias) || 7 } : m === 'hoy' ? { modo: 'hoy', dias: 0 } : { modo: m })}>{t}</Chip>
                ))}
              </FilaChips>
              {modo === 'fijar' && def.tipo === 'texto' && (
                <TextoConVariables valor={String(a.valor ?? '')} onCambio={(v) => onCambio({ valor: v })} linea placeholder="ej. fitness" max={500} />
              )}
              {modo === 'fijar' && def.tipo === 'numero' && (
                <Entrada type="number" inputMode="decimal" value={a.valor ?? ''} onChange={(e) => onCambio({ valor: e.target.value })} placeholder="ej. 20000" aria-label="Número" />
              )}
              {(modo === 'sumar' || modo === 'restar') && (
                <Entrada type="number" inputMode="decimal" value={a.cantidad ?? ''} onChange={(e) => onCambio({ cantidad: e.target.value === '' ? '' : Number(e.target.value) })} placeholder="ej. 1" aria-label="Cantidad" />
              )}
              {modo === 'hoy' && Number(a.dias) !== 0 && a.dias !== undefined && (
                <label className="flex items-center gap-2 text-[13px]">Dentro de
                  <Entrada type="number" value={a.dias ?? 7} onChange={(e) => onCambio({ dias: Number(e.target.value) || 0 })} className="!w-20" aria-label="Días" /> días
                </label>
              )}
              {modo === 'fijar' && def.tipo === 'fecha' && (
                <Entrada type="date" value={a.valor ?? ''} onChange={(e) => onCambio({ valor: e.target.value })} aria-label="Fecha" />
              )}
              {modo === 'copiar' && <SelectorCampo valor={a.desde ?? ''} ctx={ctx} onElegir={(c) => onCambio({ desde: c })} />}
              {modo === 'respuesta' && <p className="text-[12px] text-[var(--text-muted)]">Guarda lo último que te escribió (o el comentario que disparó la automatización).</p>}
            </div>
          )}
        </div>
      </Dialogo>
      <VentanaCampo abierto={abierto && eligiendo} ctx={ctx} sistema onCerrar={() => { setEligiendo(false); if (!a.campo) onCerrar(); }}
        onElegir={(c) => {
          setEligiendo(false);
          const t = (CAMPOS_SISTEMA.find((x) => x.clave === c) ?? campoDe(ctx, c)).tipo;
          onCambio({ campo: c, modo: t === 'fecha' ? 'hoy' : 'fijar', valor: t === 'si_no' ? 'true' : '', dias: 0 });
        }} />
    </>
  );
}

function EditorAcciones({ p, onChange, ctx }: { p: Paso; onChange: (p: Paso) => void; ctx: Ctx }) {
  const acciones: any[] = p.acciones ?? [];
  const [eligiendo, setEligiendo] = useState(!acciones.length);
  const [abierta, setAbierta] = useState<string | null>(null);
  const [campoAbierto, setCampoAbierto] = useState<string | null>(null);
  useEffect(() => { setEligiendo(!(p.acciones ?? []).length); setAbierta(null); }, [p.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const setA = (as: any[]) => onChange({ ...p, acciones: as });
  const cambiar = (id: string, c: Record<string, any>) => setA(acciones.map((x) => (x.id === id ? { ...x, ...c } : x)));
  const enCampo = acciones.find((x) => x.id === campoAbierto);
  return (
    <div className="space-y-2">
      <div className="text-[12.5px] font-medium text-[var(--text-secondary)]">Realiza las siguientes acciones:</div>
      {acciones.map((a) => {
        const m = ACCIONES.find((x) => x.tipo === a.tipo) ?? { icono: NODOS[a.tipo]?.icono ?? '•', etiqueta: NODOS[a.tipo]?.etiqueta ?? a.tipo };
        const [t, v] = partesAccion(a, ctx);
        const editaEnVentana = a.tipo === 'campo' || a.tipo === 'borrar_campo';
        const expandida = abierta === a.id;
        return (
          <div key={a.id} className="rounded-xl border border-[var(--border-hairline)]" style={{ background: 'var(--surface-1)' }}>
            <div className="flex items-center gap-2 px-3 py-2.5">
              <button type="button" className="ui-foco flex min-w-0 flex-1 items-center gap-2.5 text-left"
                onClick={() => (editaEnVentana ? setCampoAbierto(a.id) : setAbierta(expandida ? null : a.id))}>
                <span className="w-6 text-center text-[17px]">{m.icono}</span>
                <span className="min-w-0">
                  <span className="block text-[12px] text-[var(--text-muted)]">{t}</span>
                  <span className="block truncate text-[13.5px]">{v}</span>
                </span>
              </button>
              <BotonChico etiqueta="Quitar acción" peligro onClick={() => setA(acciones.filter((x) => x.id !== a.id))}>✕</BotonChico>
            </div>
            {expandida && !editaEnVentana && (
              <div className="border-t border-[var(--border-hairline)] p-3">
                <CamposPasoBase p={{ ...a }} ctx={ctx} onChange={(np) => setA(acciones.map((x) => (x.id === a.id ? { ...np, id: a.id, tipo: a.tipo } : x)))} />
              </div>
            )}
          </div>
        );
      })}
      <button type="button" onClick={() => setEligiendo(true)}
        className="ui-foco w-full rounded-xl border border-dashed py-2.5 text-[13px] font-medium"
        style={{ borderColor: 'color-mix(in srgb, #f59e0b 60%, transparent)', background: 'color-mix(in srgb, #f59e0b 9%, var(--surface-1))', color: '#c2410c' }}>
        + Acción
      </button>
      <VentanaAcciones abierto={eligiendo} onCerrar={() => setEligiendo(false)}
        onElegir={(tipo) => {
          const nueva = { id: uid(), tipo, ...(tipo === 'sumar' ? { cantidad: 10, campo: 'puntos' } : {}) };
          setA([...acciones, nueva]);
          setEligiendo(false);
          if (tipo === 'campo') setCampoAbierto(nueva.id); else setAbierta(nueva.id);
        }} />
      {enCampo && (
        <VentanaAccionCampo abierto a={enCampo} ctx={ctx}
          onCerrar={() => { setCampoAbierto(null); if (!enCampo.campo) setA(acciones.filter((x) => x.id !== enCampo.id)); }}
          onCambio={(c) => cambiar(enCampo.id, { ...c, ...(enCampo.tipo === 'borrar_campo' ? { tipo: 'campo' } : {}) })} />
      )}
    </div>
  );
}

/** Etiquetas que ya existen, para tocar y elegir (sin el menú nativo del navegador). */
function SugerenciasEtiqueta({ valor, ctx, onElegir }: { valor: string; ctx: Ctx; onElegir: (t: string) => void }) {
  const q = valor.trim().toLowerCase();
  const lista = (ctx.etiquetas ?? []).filter((t) => t.toLowerCase() !== q && (!q || t.toLowerCase().includes(q))).slice(0, 10);
  if (!lista.length) return null;
  return (
    <div>
      <div className="mb-1 text-[11px] text-[var(--text-muted)]">Tus etiquetas:</div>
      <FilaChips>{lista.map((t) => <Chip key={t} activo={false} onClick={() => onElegir(t)}>{t}</Chip>)}</FilaChips>
    </div>
  );
}

/** El campo de usuario con su tipo (si no está definido, se toma como texto). */
function campoDe(ctx: Ctx, clave?: string): CampoUsuario {
  const c = (ctx.camposUsuario ?? []).find((x) => x.clave.toLowerCase() === String(clave ?? '').toLowerCase());
  return c ?? { clave: String(clave ?? ''), nombre: String(clave ?? ''), tipo: 'texto' };
}

function SelectorCampo({ valor, ctx, onElegir, sistema }: { valor: string; ctx: Ctx; onElegir: (clave: string) => void; sistema?: boolean }) {
  const [abierto, setAbierto] = useState(false);
  const def = valor ? (CAMPOS_SISTEMA.find((c) => c.clave === valor) ?? campoDe(ctx, valor)) : null;
  return (
    <>
      <button type="button" onClick={() => setAbierto(true)} aria-label="Campo de usuario"
        className="ui-control ui-foco flex h-10 w-full items-center gap-2 rounded-lg px-3 text-left text-[14px] md:h-9 md:text-[13px]">
        {def && <span className="text-[11px] font-semibold text-[var(--text-muted)]">{ICONO_TIPO[def.tipo]}</span>}
        <span className={`min-w-0 flex-1 truncate ${def ? '' : 'text-[var(--text-muted)]'}`}>{def ? def.nombre : 'Elegí el campo…'}</span>
        <span className="text-[12px]" style={{ color: 'var(--series-1)' }}>{def ? 'Cambiar' : 'Elegir'}</span>
      </button>
      <VentanaCampo abierto={abierto} ctx={ctx} sistema={sistema} onCerrar={() => setAbierto(false)} onElegir={(c) => { setAbierto(false); onElegir(c); }} />
    </>
  );
}

function DialogoCampoNuevo({ abierto, ctx, onCerrar, onCreado }: { abierto: boolean; ctx: Ctx; onCerrar: () => void; onCreado: (c: CampoUsuario) => void }) {
  const aviso = useAviso();
  const [nombre, setNombre] = useState('');
  const [tipo, setTipo] = useState<CampoUsuario['tipo']>('si_no');
  const [opciones, setOpciones] = useState('');
  const [guardando, setGuardando] = useState(false);
  useEffect(() => { if (abierto) { setNombre(''); setTipo('si_no'); setOpciones(''); } }, [abierto]);
  const lista = opciones.split(/[,\n]/).map((x) => x.trim()).filter(Boolean).slice(0, 20);
  const repetido = (ctx.camposUsuario ?? []).some((c) => c.clave.toLowerCase() === nombre.trim().toLowerCase());
  async function crear() {
    const n = nombre.trim().slice(0, 40);
    if (!n || repetido || (tipo === 'lista' && lista.length < 2)) return;
    const c: CampoUsuario = { clave: n, nombre: n, tipo, ...(tipo === 'lista' ? { opciones: lista } : {}) };
    setGuardando(true);
    try { await ctx.crearCampoUsuario?.(c); onCreado(c); aviso.exito(`Campo «${n}» creado`); }
    catch (e: any) { aviso.error(e?.message ?? 'No se pudo crear el campo'); }
    finally { setGuardando(false); }
  }
  return (
    <Dialogo abierto={abierto} onCerrar={onCerrar} titulo="Campo de usuario nuevo" ancho={420}
      descripcion="Un dato de cada contacto que guardás desde los botones o las acciones y después usás en condiciones (ej. «Negocio digital» = Verdadero)."
      pie={<div className="flex justify-end gap-2"><Boton variante="secundario" onClick={onCerrar}>Cancelar</Boton><Boton onClick={crear} cargando={guardando} disabled={!nombre.trim() || repetido || (tipo === 'lista' && lista.length < 2)}>Crear campo</Boton></div>}>
      <div className="space-y-3">
        <Campo etiqueta="Nombre" error={repetido ? 'Ya existe un campo con ese nombre' : undefined}>
          <Entrada value={nombre} onChange={(e) => setNombre(e.target.value.slice(0, 40))} placeholder="ej. Negocio digital, Facturación" autoFocus />
        </Campo>
        <div>
          <div className="mb-1.5 text-[12px] font-medium text-[var(--text-secondary)]">Tipo</div>
          <FilaChips>
            {(Object.keys(TIPOS_CAMPO) as CampoUsuario['tipo'][]).map((t) => <Chip key={t} activo={tipo === t} onClick={() => setTipo(t)}>{TIPOS_CAMPO[t]}</Chip>)}
          </FilaChips>
        </div>
        {tipo === 'lista' && (
          <Campo etiqueta="Opciones" ayuda="Separadas por coma. Ej.: Menos de 3.000, 10.000 a 20.000, Más de 20.000">
            <Entrada value={opciones} onChange={(e) => setOpciones(e.target.value)} placeholder="Opción 1, Opción 2, Opción 3" />
          </Campo>
        )}
      </div>
    </Dialogo>
  );
}

function ValorCampo({ def, valor, onCambio }: { def: CampoUsuario; valor: string; onCambio: (v: string) => void }) {
  if (def.tipo === 'si_no') {
    return (
      <FilaChips>
        <Chip activo={valor === 'true'} onClick={() => onCambio('true')}>Verdadero</Chip>
        <Chip activo={valor === 'false'} onClick={() => onCambio('false')}>Falso</Chip>
      </FilaChips>
    );
  }
  if (def.tipo === 'lista') {
    return (
      <Seleccion value={valor} onChange={(e) => onCambio(e.target.value)} aria-label="Valor">
        <option value="">Elegí…</option>
        {(def.opciones ?? []).map((o) => <option key={o} value={o}>{o}</option>)}
        {valor && !(def.opciones ?? []).includes(valor) && <option value={valor}>{valor}</option>}
      </Seleccion>
    );
  }
  if (def.tipo === 'fecha') {
    return (
      <div className="space-y-1.5">
        <FilaChips><Chip activo={valor === 'hoy'} onClick={() => onCambio('hoy')}>Hoy</Chip></FilaChips>
        <Entrada type="date" value={valor === 'hoy' ? '' : valor} onChange={(e) => onCambio(e.target.value)} aria-label="Fecha" />
      </div>
    );
  }
  return (
    <Entrada value={valor} onChange={(e) => onCambio(e.target.value.slice(0, 500))} aria-label="Valor"
      type={def.tipo === 'numero' ? 'number' : 'text'} inputMode={def.tipo === 'numero' ? 'decimal' : undefined}
      placeholder={def.tipo === 'numero' ? 'ej. 20000' : 'ej. fitness'} />
  );
}

const OPS_CAMPO: Record<CampoUsuario['tipo'], Array<[string, string]>> = {
  si_no: [['verdadero', 'es Verdadero'], ['falso', 'es Falso'], ['vacio', 'no tiene valor']],
  numero: [['mayor_igual', 'es ≥ (o más)'], ['menor_igual', 'es ≤ (o menos)'], ['mayor', 'es mayor que'], ['menor', 'es menor que'], ['igual', 'es igual a'], ['distinto', 'no es'], ['tiene', 'tiene algún valor'], ['vacio', 'no tiene valor']],
  lista: [['igual', 'es'], ['distinto', 'no es'], ['tiene', 'tiene algún valor'], ['vacio', 'no tiene valor']],
  texto: [['tiene', 'tiene algún valor'], ['vacio', 'no tiene valor'], ['igual', 'es exactamente'], ['distinto', 'no es'], ['contiene', 'dice… (contiene)'], ['mayor_igual', 'número ≥'], ['menor_igual', 'número ≤']],
  fecha: [['antes', 'es antes de'], ['despues', 'es después de'], ['igual', 'es el día'], ['hace_mas', 'fue hace más de (días)'], ['hace_menos', 'fue hace menos de (días)'], ['tiene', 'tiene algún valor'], ['vacio', 'no tiene valor']],
};

function CondicionCampo({ p, onChange, ctx }: { p: Paso; onChange: (p: Paso) => void; ctx: Ctx }) {
  const def = campoDe(ctx, p.campo_nombre);
  const ops = OPS_CAMPO[def.tipo];
  const op = ops.some(([v]) => v === p.operador) ? p.operador : ops[0][0];
  const conValor = !['tiene', 'vacio', 'verdadero', 'falso'].includes(op);
  // Si el operador guardado no sirve para este tipo de campo, se guarda el que se está mostrando.
  useEffect(() => { if (p.campo_nombre && p.operador !== op) onChange({ ...p, operador: op }); }, [p.campo_nombre, p.operador, op]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="space-y-2">
      <SelectorCampo valor={p.campo_nombre ?? ''} ctx={ctx} onElegir={(c) => onChange({ ...p, campo_nombre: c, operador: OPS_CAMPO[campoDe(ctx, c).tipo][0][0], valor: '' })} />
      {p.campo_nombre && (
        <Seleccion value={op} onChange={(e) => onChange({ ...p, operador: e.target.value })} aria-label="Cómo compara">
          {ops.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
        </Seleccion>
      )}
      {p.campo_nombre && conValor && (op === 'contiene' ? (
        <Entrada value={p.valor ?? ''} onChange={(e) => onChange({ ...p, valor: e.target.value })} placeholder="ej. fitness" aria-label="Valor" />
      ) : op === 'hace_mas' || op === 'hace_menos' ? (
        <label className="flex items-center gap-2 text-[13px]"><Entrada type="number" value={p.valor ?? ''} onChange={(e) => onChange({ ...p, valor: e.target.value })} className="!w-24" aria-label="Días" placeholder="7" /> días</label>
      ) : <ValorCampo def={def} valor={String(p.valor ?? '')} onCambio={(v) => onChange({ ...p, valor: v })} />)}
    </div>
  );
}
