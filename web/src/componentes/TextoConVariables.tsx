import { useLayoutEffect, useRef } from 'react';
import { AreaTexto, Entrada } from '../ui';

// Texto de un mensaje: la caja crece sola con el texto (sin barras de
// desplazamiento) y el contador aparece solo cerca del límite. Lo usan la
// pizarra de automatizaciones y las acciones de etapa.
// (Los {{nombre}} / {{usuario}} de flujos viejos se siguen reemplazando al mandar.)

/** {{nombre}} → [Nombre] para leerlo como persona. */
export function conVariables(t: string) {
  return t.replace(/\{\{\s*nombre\s*\}\}/gi, '[Nombre]').replace(/\{\{\s*usuario\s*\}\}/gi, '[@usuario]');
}

export default function TextoConVariables({
  valor, onCambio, filas = 3, placeholder, max = 1000, linea = false, autoFoco, invalido, onBlur, etiqueta,
}: {
  valor: string; onCambio: (v: string) => void; filas?: number; placeholder?: string; max?: number;
  linea?: boolean; autoFoco?: boolean; invalido?: boolean; onBlur?: () => void; etiqueta?: string;
}) {
  const ref = useRef<HTMLTextAreaElement & HTMLInputElement>(null);
  // La caja mide lo que mide el texto: nunca queda texto escondido detrás de un scroll.
  useLayoutEffect(() => {
    const el = ref.current;
    if (linea || !el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [valor, linea]);
  const largo = valor.length;
  return (
    <div>
      {linea
        ? <Entrada ref={ref as any} value={valor} onChange={(e) => onCambio(e.target.value)} placeholder={placeholder} autoFocus={autoFoco}
            invalido={invalido} onBlur={onBlur} aria-label={etiqueta} />
        : <AreaTexto ref={ref as any} value={valor} onChange={(e) => onCambio(e.target.value)} rows={filas} placeholder={placeholder} autoFocus={autoFoco}
            className="!resize-none !overflow-hidden" invalido={invalido} onBlur={onBlur} aria-label={etiqueta} />}
      {largo > max * 0.8 && (
        <div className="mt-1 text-right text-[11px] cifras" style={{ color: largo > max ? 'var(--status-critical)' : 'var(--text-muted)' }}>{largo}/{max}</div>
      )}
    </div>
  );
}
