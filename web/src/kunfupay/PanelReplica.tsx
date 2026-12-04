import { useState } from 'react';
import { useTema } from '../ui';

// Réplica del panel de vendedor de Kunfupay (business.kunfupay.com) para la
// DEMO: muestra el CRM como se ve adentro, en «Herramientas → CRM». En
// producción esto no existe: el menú y la barra los pone el panel real
// (src/layouts/vendor/index.tsx en Kunfupay-Nextjs) y el CRM va en su iframe.
// Solo se compila con VITE_KUNFUPAY=demo.

const I: Record<string, string> = {
  inicio: 'M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z',
  wallet: 'M3 7a2 2 0 0 1 2-2h13v4M3 7v11a2 2 0 0 0 2 2h15V9H5a2 2 0 0 1-2-2zM16 14.5h.01',
  tarjeta: 'M3 6h18v12H3zM3 10h18M7 15h3',
  tienda: 'M4 9h16l-1 11H5zM8 9V7a4 4 0 0 1 8 0v2',
  afiliacion: 'M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1',
  paginas: 'M4 10v4l11 5V5zM15 8a4 4 0 0 1 0 8M4 14l2 6h3l-1-5',
  analitica: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  agencia: 'M3 8h18v12H3zM8 8V5h8v3M3 13h18',
  integraciones: 'M8 9l-4 3 4 3M16 9l4 3-4 3M13 6l-2 12',
  academia: 'M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 21V5M8 7h7',
  explorar: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM15.5 8.5l-2 5-5 2 2-5z',
  autodm: 'M21 12a8 8 0 0 1-11.6 7.1L4 21l1.9-5.4A8 8 0 1 1 21 12zM9 11h.01M12 11h.01M15 11h.01',
  crm: 'M4 4h4v16H4zM10 4h4v10h-4zM16 4h4v7h-4z',
  trafico: 'M3 17l6-6 4 4 8-8M15 7h6v6',
  telegram: 'M21 4 3 11l6 2 2 6 3-4 5 4z',
  buscar: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.35-4.35',
  luna: 'M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z',
  sol: 'M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4',
  campana: 'M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0',
  mas: 'M12 5v14M5 12h14',
  lateral: 'M3 4h18v16H3zM9 4v16',
  menu: 'M3 6h18M3 12h18M3 18h18',
};
const Svg = ({ n, t = 20 }: { n: string; t?: number }) => (
  <svg width={t} height={t} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={I[n]} /></svg>
);

const PRINCIPAL = [
  ['inicio', 'Inicio'], ['wallet', 'Wallet'], ['tarjeta', 'Tarjeta'], ['tienda', 'Tienda'], ['afiliacion', 'Afiliación de productos'],
  ['paginas', 'Páginas'], ['analitica', 'Analítica'], ['agencia', 'Agencia'], ['integraciones', 'Integraciones'], ['academia', 'Academia'],
] as const;
const HERRAMIENTAS = [
  ['explorar', 'Explorar', ''], ['autodm', 'Auto DM', '#0ea5e9'], ['crm', 'CRM', '#734bfc'], ['trafico', 'Traffic RS', '#f97316'], ['telegram', 'Telegram Campaigns', '#229ed9'],
] as const;

export default function PanelReplica({ children }: { children: React.ReactNode }) {
  const [ancho, setAncho] = useState(false);
  const [aviso, setAviso] = useState('');
  const { tema, cambiar } = useTema();
  const oscuro = tema === 'oscuro' || (tema === 'auto' && window.matchMedia?.('(prefers-color-scheme: dark)').matches);
  const otro = (nombre: string) => { setAviso(`${nombre}: en esta demo solo funciona el CRM.`); window.setTimeout(() => setAviso(''), 2600); };

  const Item = ({ n, nombre, color, on }: { n: string; nombre: string; color?: string; on?: boolean }) => (
    <button type="button" onClick={on ? undefined : () => otro(nombre)} title={ancho ? undefined : nombre} aria-current={on ? 'page' : undefined}
      className={`ui-foco flex h-11 w-full items-center gap-3 rounded-[14px] text-[13px] transition-colors ${ancho ? 'px-3' : 'justify-center'} ${on
        ? 'bg-[var(--ink)] font-semibold text-[var(--on-ink)]'
        : 'text-[var(--text-secondary)] hover:bg-[var(--surface-2)]'}`}>
      {color ? (
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-white" style={{ background: on ? 'transparent' : color }}><Svg n={n} t={16} /></span>
      ) : <span className="shrink-0"><Svg n={n} /></span>}
      {ancho && <span className="truncate">{nombre}</span>}
    </button>
  );

  return (
    <div className="kfp-replica flex gap-5 p-0 lg:p-5" style={{ background: 'var(--kfp-fondo-panel)' }}>
      {/* Menú lateral del panel */}
      <aside className={`hidden shrink-0 flex-col rounded-[28px] bg-[var(--surface-1)] py-5 lg:flex ${ancho ? 'w-[232px] px-3' : 'w-[84px] px-3'}`}
        aria-label="Menú de Kunfupay">
        <div className={`mb-5 flex items-center gap-2 ${ancho ? 'px-2' : 'justify-center'}`}>
          <span className="flex h-10 w-10 items-center justify-center rounded-[12px] text-[17px] font-extrabold tracking-tight text-white" style={{ background: '#734bfc' }}>ku</span>
          {ancho && <span className="text-[16px] font-bold tracking-tight">kunfupay</span>}
        </div>
        <nav className="flex flex-1 flex-col gap-1 overflow-y-auto sin-barra">
          {PRINCIPAL.map(([n, nombre]) => <Item key={n} n={n} nombre={nombre} />)}
          <div className={`my-3 ${ancho ? 'px-3 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]' : 'mx-auto h-px w-8 bg-[var(--border-hairline)]'}`}>{ancho ? 'Herramientas' : ''}</div>
          {HERRAMIENTAS.map(([n, nombre, color]) => <Item key={n} n={n} nombre={nombre} color={color || undefined} on={n === 'crm'} />)}
        </nav>
        <button type="button" onClick={() => setAncho((v) => !v)} aria-label={ancho ? 'Achicar el menú' : 'Agrandar el menú'}
          className={`ui-foco mt-2 flex h-10 items-center gap-3 rounded-[12px] text-[12px] text-[var(--text-muted)] hover:bg-[var(--surface-2)] ${ancho ? 'px-3' : 'justify-center'}`}>
          <Svg n="lateral" t={18} />{ancho && 'Achicar menú'}
        </button>
        <div className={`mt-3 flex items-center gap-2 border-t border-[var(--border-hairline)] pt-3 ${ancho ? 'px-2' : 'justify-center'}`}>
          <span className="flex h-9 w-9 items-center justify-center rounded-full text-[12px] font-semibold text-white" style={{ background: 'linear-gradient(135deg,#734bfc,#a78bfa)' }}>MR</span>
          {ancho && <span className="min-w-0"><b className="block truncate text-[12px]">Marta Ruiz</b><span className="block truncate text-[11px] text-[var(--text-muted)]">Vendedora</span></span>}
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Barra de arriba del panel */}
        <header className="kfp-barra flex shrink-0 items-center gap-3 px-4 lg:px-0">
          <span className="flex h-9 w-9 items-center justify-center rounded-[10px] text-[15px] font-extrabold text-white lg:hidden" style={{ background: '#734bfc' }}>ku</span>
          <div className="min-w-0 lg:w-[180px]">
            <div className="hidden text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)] sm:block">Herramientas</div>
            <h1 className="truncate text-[20px] font-bold leading-tight tracking-tight">CRM</h1>
          </div>
          <button type="button" onClick={() => otro('El buscador del panel')}
            className="ui-foco hidden h-12 min-w-0 flex-1 items-center gap-3 rounded-full bg-[var(--surface-1)] px-5 text-left text-[14px] text-[var(--text-muted)] md:flex">
            <Svg n="buscar" t={18} /><span className="flex-1 truncate">Buscar productos, movimientos, clientes…</span>
            <kbd className="rounded-md bg-[var(--surface-2)] px-1.5 py-0.5 text-[11px] font-sans">⌘K</kbd>
          </button>
          <span className="flex-1 md:hidden" />
          <button type="button" onClick={() => cambiar(oscuro ? 'claro' : 'oscuro')} aria-label={oscuro ? 'Modo claro' : 'Modo oscuro'}
            className="ui-foco flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[var(--surface-1)]"><Svg n={oscuro ? 'sol' : 'luna'} /></button>
          <button type="button" onClick={() => otro('Notificaciones')} aria-label="Notificaciones"
            className="ui-foco relative hidden h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[var(--surface-1)] sm:flex">
            <Svg n="campana" /><span className="absolute right-3.5 top-3 h-2 w-2 rounded-full" style={{ background: '#734bfc' }} />
          </button>
          <button type="button" onClick={() => otro('Crear producto')}
            className="ui-foco hidden h-12 shrink-0 items-center gap-2 rounded-full px-6 text-[15px] font-semibold text-white xl:flex" style={{ background: '#734bfc' }}>
            <Svg n="mas" t={18} />Crear producto
          </button>
        </header>
        {/* Acá el panel real monta el iframe del CRM */}
        <div className="kfp-marco-app flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden lg:rounded-[28px]" style={{ background: 'var(--page-plane)' }}>
          {children}
        </div>
      </div>
      {aviso && (
        <div role="status" className="ui-aparecer fixed bottom-5 left-1/2 z-[80] -translate-x-1/2 rounded-full px-4 py-2 text-[13px] font-medium text-white shadow-lg" style={{ background: '#18181b' }}>{aviso}</div>
      )}
    </div>
  );
}
