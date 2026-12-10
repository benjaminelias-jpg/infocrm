import { useEffect, useRef } from 'react';
import { NavLink } from 'react-router-dom';
import Icono from '../componentes/Iconos';
import { REPLICA_KUNFUPAY } from '../modo';
import PanelReplica from './PanelReplica';
import { avisarAltura } from './sdk';

type Destino = { a: string; etiqueta: string; icono: string };

// Nombres como en Auto DM (Resumen · Bandeja · Automatizaciones · Ajustes).
const NOMBRE: Record<string, string> = {
  '/': 'Resumen', '/chat': 'Bandeja', '/leads': 'Contactos', '/contenidos': 'Analítica', '/flujos': 'Automatizaciones', '/conexiones': 'Ajustes',
};
const ICONO: Record<string, string> = { '/contenidos': 'analitica' };
export const nombreEnKunfupay = (d: Destino) => NOMBRE[d.a] ?? d.etiqueta;

const activo = (d: Destino, ruta: string) => (d.a === '/' ? ruta === '/' : ruta === d.a || ruta.startsWith(`${d.a}/`));

/**
 * El CRM dentro del panel de Kunfupay: sin menú propio (el menú es el del
 * panel), una fila de pestañas arriba como Auto DM (ícono arriba, texto
 * abajo, raya de 2 px en la activa) y el contenido a todo el ancho.
 */
export default function MarcoKunfupay({ destinos, ruta, noLeidos, onBuscar, children }: {
  destinos: Destino[]; ruta: string; noLeidos: number; onBuscar: () => void; children: React.ReactNode;
}) {
  const lista = useRef<HTMLUListElement>(null);
  // La pestaña activa siempre a la vista (en el celular la fila se desliza).
  useEffect(() => {
    const ul = lista.current; const li = ul?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!ul || !li) return;
    const a = ul.getBoundingClientRect(); const b = li.getBoundingClientRect();
    ul.scrollLeft += (b.left + b.right - a.left - a.right) / 2;
  }, [ruta]);

  const app = (
    <div className="kfp-crm flex min-h-0 flex-1 flex-col">
      <div className="kfp-pestanas sticky top-0 z-30 flex items-stretch gap-2 border-b border-[var(--border-hairline)] px-[var(--kfp-gutter)]" style={{ background: 'var(--page-plane)' }}>
        <nav aria-label="Secciones del CRM" className="min-w-0 flex-1">
          <ul ref={lista} className="sin-barra flex h-full gap-1 overflow-x-auto">
            {destinos.map((d) => {
              const on = activo(d, ruta);
              const nombre = nombreEnKunfupay(d);
              return (
                <li key={d.a} className="flex shrink-0">
                  <NavLink to={d.a} end={d.a === '/'} aria-current={on ? 'page' : undefined}
                    className={`ui-foco relative flex flex-col items-center justify-center gap-1 whitespace-nowrap border-b-2 px-3 text-[12px] leading-tight transition-colors ${on
                      ? 'border-[var(--accion)] font-semibold text-[var(--kfp-activo)]'
                      : 'border-transparent text-[var(--text-muted)] hover:border-[var(--border-hairline)] hover:text-[var(--text-primary)]'}`}>
                    <span className="relative">
                      <Icono nombre={ICONO[d.a] ?? d.icono} tam={18} />
                      {d.a === '/chat' && noLeidos > 0 && (
                        <span className="absolute -right-2.5 -top-1.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-semibold text-white"
                          style={{ background: 'var(--status-critical)' }} aria-label={`${noLeidos} sin leer`}>{noLeidos > 99 ? '99+' : noLeidos}</span>
                      )}
                    </span>
                    {nombre}
                  </NavLink>
                </li>
              );
            })}
          </ul>
        </nav>
        <button type="button" onClick={onBuscar} aria-label="Buscar un lead (⌘K)" title="Buscar un lead (⌘K)"
          className="ui-foco my-2 flex shrink-0 items-center gap-2 self-center rounded-full border border-[var(--border-hairline)] bg-[var(--surface-1)] px-3 py-2 text-[12px] text-[var(--text-muted)] hover:text-[var(--text-primary)]">
          <Icono nombre="buscar" tam={15} />
          <span className="hidden lg:inline">Buscar lead</span>
          <kbd className="hidden rounded border border-[var(--border-hairline)] px-1 text-[10px] font-sans lg:inline">⌘K</kbd>
        </button>
      </div>
      <main className="min-w-0 flex-1">{children}</main>
    </div>
  );

  // Fuera de la réplica (en el Kunfupay real) le avisamos al panel cuánto mide el contenido.
  useEffect(() => (REPLICA_KUNFUPAY ? undefined : avisarAltura()), []);

  return REPLICA_KUNFUPAY ? <PanelReplica>{app}</PanelReplica> : <div className="kfp-raiz flex min-h-screen flex-col">{app}</div>;
}
