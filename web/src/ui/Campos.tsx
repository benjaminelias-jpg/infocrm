import { Children, Fragment, cloneElement, forwardRef, isValidElement, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

// Campos de formulario con el mismo alto, borde y foco en toda la app.
// En el celular miden 40 px (y 16 px de letra en el input para que iOS no
// haga zoom al tocarlo); en escritorio 36 px.

const CONTROL = 'ui-control w-full rounded-lg px-3 text-[16px] md:text-[13px]';

export function Campo({ etiqueta, ayuda, error, children, className = '', htmlFor }: {
  etiqueta?: React.ReactNode; ayuda?: React.ReactNode; error?: React.ReactNode;
  children: React.ReactNode; className?: string; htmlFor?: string;
}) {
  // La etiqueta queda unida al control (lectores de pantalla y tocar la
  // etiqueta enfoca el campo) aunque no se pase htmlFor, y la ayuda o el
  // error se anuncian junto con él.
  const auto = useId();
  const unico = isValidElement(children) && children.type !== Fragment ? (children as React.ReactElement<any>) : null;
  const id = htmlFor ?? unico?.props.id ?? (unico ? `campo-${auto}` : undefined);
  const nota = error || ayuda ? `nota-${auto}` : undefined;
  const control = unico && !htmlFor
    ? cloneElement(unico, {
      id,
      ...(nota && !unico.props['aria-describedby'] ? { 'aria-describedby': nota } : {}),
      ...(error && unico.props['aria-invalid'] === undefined ? { 'aria-invalid': true } : {}),
    })
    : children;
  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      {etiqueta && <label htmlFor={id} className="text-[12px] font-medium text-[var(--text-secondary)]">{etiqueta}</label>}
      {control}
      {error
        ? <p id={nota} className="text-[11px]" style={{ color: 'var(--status-critical)' }}>{error}</p>
        : ayuda ? <p id={nota} className="text-[11px] text-[var(--text-muted)]">{ayuda}</p> : null}
    </div>
  );
}

export const Entrada = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement> & { invalido?: boolean }>(
  function Entrada({ className = '', invalido, ...p }, ref) {
    return (
      <input ref={ref} {...p} aria-invalid={invalido || undefined}
        className={`${CONTROL} h-10 md:h-9 ${invalido ? '!border-[var(--status-critical)]' : ''} ${className}`} />
    );
  },
);

export const AreaTexto = forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement> & { invalido?: boolean }>(
  function AreaTexto({ className = '', invalido, rows = 3, ...p }, ref) {
    return (
      <textarea ref={ref} rows={rows} {...p} aria-invalid={invalido || undefined}
        className={`${CONTROL} resize-y py-2 leading-snug ${invalido ? '!border-[var(--status-critical)]' : ''} ${className}`} />
    );
  },
);

type OpcionSel = { valor: string; etiqueta: React.ReactNode; texto: string; grupo?: string; deshabilitada?: boolean };

function textoDe(n: React.ReactNode): string {
  if (n === null || n === undefined || typeof n === 'boolean') return '';
  if (typeof n === 'string' || typeof n === 'number') return String(n);
  if (Array.isArray(n)) return n.map(textoDe).join('');
  if (isValidElement(n)) return textoDe((n.props as any).children);
  return '';
}

/** Lee las <option>/<optgroup> de los hijos (como un <select>), con fragmentos y condicionales. */
function leerOpciones(hijos: React.ReactNode, grupo?: string, out: OpcionSel[] = []): OpcionSel[] {
  Children.forEach(hijos, (h) => {
    if (!isValidElement(h)) return;
    const pr: any = h.props;
    if (h.type === Fragment) { leerOpciones(pr.children, grupo, out); return; }
    if (h.type === 'optgroup') { leerOpciones(pr.children, String(pr.label ?? ''), out); return; }
    if (h.type === 'option') {
      const texto = textoDe(pr.children);
      out.push({ valor: String(pr.value ?? texto), etiqueta: pr.children, texto, grupo, deshabilitada: !!pr.disabled });
    }
  });
  return out;
}

/**
 * Selector propio (no el menú nativo del sistema): un botón que abre su
 * propia ventanita con las opciones. Se usa igual que un <select>:
 * value, onChange(e => e.target.value) y <option>/<optgroup> adentro.
 */
export const Seleccion = forwardRef<HTMLButtonElement, Omit<React.SelectHTMLAttributes<HTMLSelectElement>, 'onChange'> & { onChange?: (e: { target: { value: string }; currentTarget: { value: string } }) => void }>(
  function Seleccion({ className = '', children, value, onChange, disabled, id, title, style, ...resto }, ref) {
    const opciones = leerOpciones(children);
    const actual = opciones.find((o) => o.valor === String(value ?? '')) ?? opciones[0];
    const [abierto, setAbierto] = useState(false);
    const [activa, setActiva] = useState(-1);
    const [pos, setPos] = useState<{ x: number; y: number; ancho: number; arriba: boolean; alto: number } | null>(null);
    const boton = useRef<HTMLButtonElement | null>(null);
    const lista = useRef<HTMLDivElement | null>(null);
    const idLista = useId();
    const ubicar = () => {
      const r = boton.current?.getBoundingClientRect();
      if (!r) return;
      const abajo = window.innerHeight - r.bottom - 8;
      const arriba = abajo < 220 && r.top > abajo;
      setPos({ x: Math.min(r.left, window.innerWidth - Math.max(r.width, 220) - 8), y: arriba ? r.top - 6 : r.bottom + 6, ancho: Math.max(r.width, 220), arriba, alto: Math.min(340, arriba ? r.top - 16 : abajo - 8) });
    };
    const abrir = () => {
      if (disabled) return;
      ubicar();
      setActiva(Math.max(0, opciones.findIndex((o) => o === actual)));
      setAbierto(true);
    };
    const elegir = (o: OpcionSel) => {
      if (o.deshabilitada) return;
      setAbierto(false);
      boton.current?.focus();
      if (o.valor !== String(value ?? '')) onChange?.({ target: { value: o.valor }, currentTarget: { value: o.valor } });
    };
    useEffect(() => {
      if (!abierto) return;
      const fuera = (e: Event) => {
        const t = e.target as globalThis.Node;
        if (!boton.current?.contains(t) && !lista.current?.contains(t)) setAbierto(false);
      };
      const mover = (e: Event) => { if (!lista.current?.contains(e.target as globalThis.Node)) ubicar(); };
      document.addEventListener('pointerdown', fuera, true);
      window.addEventListener('resize', mover);
      window.addEventListener('scroll', mover, true);
      return () => { document.removeEventListener('pointerdown', fuera, true); window.removeEventListener('resize', mover); window.removeEventListener('scroll', mover, true); };
    }, [abierto]);
    useEffect(() => {
      if (abierto) lista.current?.querySelector<HTMLElement>(`[data-i="${activa}"]`)?.scrollIntoView({ block: 'nearest' });
    }, [abierto, activa]);
    const tecla = (e: React.KeyboardEvent) => {
      if (!abierto) {
        if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) { e.preventDefault(); abrir(); }
        return;
      }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setAbierto(false); }
      else if (e.key === 'Tab') setAbierto(false);
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const paso = e.key === 'ArrowDown' ? 1 : -1;
        let i = activa;
        for (let k = 0; k < opciones.length; k++) { i = (i + paso + opciones.length) % opciones.length; if (!opciones[i].deshabilitada) break; }
        setActiva(i);
      } else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (opciones[activa]) elegir(opciones[activa]); }
    };
    let grupoAnterior: string | undefined;
    return (
      <>
        <button ref={(b) => { boton.current = b; if (typeof ref === 'function') ref(b); else if (ref) ref.current = b; }}
          type="button" id={id} title={title} disabled={disabled} style={style}
          aria-haspopup="listbox" aria-expanded={abierto} aria-controls={abierto ? idLista : undefined} aria-label={(resto as any)['aria-label']}
          data-seleccion="" data-valor={String(value ?? '')}
          onClick={() => (abierto ? setAbierto(false) : abrir())} onKeyDown={tecla}
          className={`${CONTROL} relative flex h-10 cursor-pointer items-center pr-8 text-left md:h-9 ${disabled ? 'cursor-not-allowed opacity-60' : ''} ${className}`}>
          <span className="min-w-0 flex-1 truncate">{actual?.etiqueta ?? ''}</span>
          <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] transition-transform" style={{ transform: `translateY(-50%) rotate(${abierto ? 180 : 0}deg)` }}>
            <path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        {abierto && pos && createPortal(
          <div ref={lista} id={idLista} role="listbox" tabIndex={-1} onKeyDown={tecla}
            className="ui-aparecer fixed z-[90] overflow-y-auto rounded-xl p-1.5 shadow-2xl"
            style={{
              left: pos.x, width: pos.ancho, maxHeight: pos.alto, background: 'var(--surface-1)', border: '1px solid var(--border-hairline)',
              ...(pos.arriba ? { bottom: window.innerHeight - pos.y } : { top: pos.y }),
            }}>
            {opciones.map((o, i) => {
              const cabecera = o.grupo && o.grupo !== grupoAnterior ? o.grupo : null;
              grupoAnterior = o.grupo;
              const elegida = o === actual;
              return (
                <Fragment key={`${o.grupo ?? ''}|${o.valor}|${i}`}>
                  {cabecera && <div className="px-2.5 pb-1 pt-2 text-[10.5px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">{cabecera}</div>}
                  <div role="option" aria-selected={elegida} aria-disabled={o.deshabilitada || undefined} data-i={i}
                    onMouseEnter={() => setActiva(i)} onClick={() => elegir(o)}
                    className={`flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-[14px] md:text-[13px] ${o.deshabilitada ? 'cursor-default opacity-45' : ''}`}
                    style={{ background: i === activa && !o.deshabilitada ? 'color-mix(in srgb, var(--series-1) 10%, transparent)' : undefined }}>
                    <span className="min-w-0 flex-1">{o.etiqueta}</span>
                    {elegida && <span aria-hidden style={{ color: 'var(--series-1)' }}>✓</span>}
                  </div>
                </Fragment>
              );
            })}
          </div>,
          document.body,
        )}
      </>
    );
  },
);

/** Interruptor encendido/apagado (más claro que un checkbox para "Activo"). */
export function Interruptor({ activo, onCambiar, etiqueta, deshabilitado }: {
  activo: boolean; onCambiar: (v: boolean) => void; etiqueta?: React.ReactNode; deshabilitado?: boolean;
}) {
  const id = useId();
  return (
    <label htmlFor={id} className={`inline-flex cursor-pointer select-none items-center gap-2 text-[12px] ${deshabilitado ? 'opacity-50' : ''}`}>
      <button id={id} type="button" role="switch" aria-checked={activo} disabled={deshabilitado}
        onClick={() => onCambiar(!activo)}
        className="ui-foco relative h-[22px] w-[38px] shrink-0 rounded-full transition-colors"
        style={{ background: activo ? 'var(--status-good)' : 'var(--baseline)' }}>
        <span className="absolute top-[3px] h-4 w-4 rounded-full bg-white shadow transition-[left]" style={{ left: activo ? 19 : 3 }} />
      </button>
      {etiqueta && <span className="text-[var(--text-secondary)]">{etiqueta}</span>}
    </label>
  );
}

/** Buscador con lupa y botón para limpiar. */
export function Buscador({ valor, onCambiar, placeholder = 'Buscar…', className = '', autoFocus }: {
  valor: string; onCambiar: (v: string) => void; placeholder?: string; className?: string; autoFocus?: boolean;
}) {
  return (
    <div className={`relative ${className}`}>
      <svg width="15" height="15" viewBox="0 0 24 24" className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" aria-hidden>
        <circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" strokeWidth="2" />
        <path d="m20 20-3.5-3.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </svg>
      <input value={valor} onChange={(e) => onCambiar(e.target.value)} placeholder={placeholder} autoFocus={autoFocus}
        type="search" aria-label={placeholder}
        className={`${CONTROL} h-10 pl-8 pr-8 md:h-9`} />
      {valor && (
        <button type="button" onClick={() => onCambiar('')} aria-label="Limpiar búsqueda"
          className="absolute right-1.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-[12px] text-[var(--text-muted)] hover:bg-[var(--page-plane)]">✕</button>
      )}
    </div>
  );
}
