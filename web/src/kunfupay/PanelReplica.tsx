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
  regalo: 'M20 12v9H4v-9M2 7h20v5H2zM12 21V7M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7zM12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z',
};
const Svg = ({ n, t = 20 }: { n: string; t?: number }) => (
  <svg width={t} height={t} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={I[n]} /></svg>
);

const PRINCIPAL = [
  ['inicio', 'Inicio'], ['wallet', 'Wallet'], ['tarjeta', 'Tarjeta'], ['tienda', 'Tienda'], ['afiliacion', 'Afiliación de productos'],
  ['paginas', 'Páginas'], ['analitica', 'Analítica'], ['agencia', 'Agencia'], ['integraciones', 'Integraciones'], ['academia', 'Academia'],
] as const;
// Como el panel real (config.tsx): «Explorar» primero, una línea, y después las apps instaladas.
// Cada app lleva su imagen de 20×20 con radio 4 (acá, un dibujo del mismo tamaño).
const APPS = [
  ['autodm', 'Auto DM', 'linear-gradient(135deg,#38bdf8,#0284c7)'],
  ['crm', 'CRM', 'linear-gradient(135deg,#9c87fe,#5c21e0)'],
  ['trafico', 'Traffic RS', 'linear-gradient(135deg,#fb923c,#ea580c)'],
  ['telegram', 'Telegram Campaigns', 'linear-gradient(135deg,#38bdf8,#229ed9)'],
] as const;

/**
 * Réplica fiel del panel de vendedor (verificada por Daneris contra Kunfupay-Nextjs):
 * fondo blanco, menú lateral pegado (sin tarjeta), barra superior de 64 px del panel
 * (buscador global, Crear producto, campana, tema, idioma, usuario) y el iframe a
 * sangre: sin cabecera de la app, sin radio, fondo blanco y sin padding.
 */
export default function PanelReplica({ children }: { children: React.ReactNode }) {
  const [ancho, setAncho] = useState(true); // el panel real arranca siempre expandido
  const [herrAbierto, setHerrAbierto] = useState(true);
  const [aviso, setAviso] = useState('');
  const { tema, cambiar } = useTema();
  const oscuro = tema === 'oscuro' || (tema === 'auto' && window.matchMedia?.('(prefers-color-scheme: dark)').matches);
  const otro = (nombre: string) => { setAviso(`${nombre}: en esta demo solo funciona el CRM.`); window.setTimeout(() => setAviso(''), 2600); };

  const Item = ({ n, nombre, fondo, on }: { n: string; nombre: string; fondo?: string; on?: boolean }) => (
    <button type="button" onClick={on ? undefined : () => otro(nombre)} title={ancho ? undefined : nombre} aria-current={on ? 'page' : undefined}
      className={`ui-foco flex h-11 w-full shrink-0 items-center gap-3 rounded-[10px] text-[14px] transition-colors ${ancho ? 'px-3' : 'justify-center'} ${on
        ? 'bg-[var(--tint)] font-semibold text-[var(--tint-texto)]'
        : 'text-[var(--text-secondary)] hover:bg-[var(--surface-2)]'}`}>
      {fondo ? (
        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-[4px] text-white" style={{ background: fondo }}><Svg n={n} t={12} /></span>
      ) : <span className="shrink-0"><Svg n={n} /></span>}
      {ancho && <span className="truncate">{nombre}</span>}
    </button>
  );

  return (
    <div className="kfp-replica flex" style={{ background: 'var(--kfp-fondo-panel)' }}>
      {/* Menú lateral del panel: pegado, sin tarjeta */}
      <aside className={`hidden shrink-0 flex-col border-r border-[var(--gridline)] bg-[var(--surface-1)] py-4 lg:flex ${ancho ? 'w-[248px] px-3' : 'w-[76px] px-2'}`}
        aria-label="Menú de Kunfupay">
        {/* Con una app abierta, la cabecera es un conmutador Kunfupay ↔ app */}
        <div className={`mb-4 flex items-center gap-2 ${ancho ? 'px-1' : 'flex-col'}`}>
          <button type="button" onClick={() => otro('Kunfupay')} className="ui-foco flex items-center gap-2 rounded-[10px] p-1 hover:bg-[var(--surface-2)]" aria-label="Volver a Kunfupay">
            <span className="flex h-8 w-8 items-center justify-center rounded-[10px] text-[14px] font-extrabold tracking-tight text-white" style={{ background: '#734bfc' }}>ku</span>
            {ancho && <span className="text-[16px] font-bold tracking-tight">kunfupay</span>}
          </button>
          {ancho && <span className="flex-1" />}
          <span className="flex h-7 w-7 items-center justify-center rounded-[6px] text-white" style={{ background: APPS[1][2] }} title="CRM"><Svg n="crm" t={14} /></span>
          <button type="button" onClick={() => setAncho((v) => !v)} aria-label={ancho ? 'Achicar el menú' : 'Agrandar el menú'}
            className="ui-foco flex h-8 w-8 items-center justify-center rounded-[10px] text-[var(--text-muted)] hover:bg-[var(--surface-2)]"><Svg n="lateral" t={18} /></button>
        </div>
        <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto sin-barra">
          {PRINCIPAL.map(([n, nombre]) => <Item key={n} n={n} nombre={nombre} />)}
          {ancho ? (
            <button type="button" onClick={() => setHerrAbierto((v) => !v)} aria-expanded={herrAbierto}
              className="ui-foco mt-3 flex h-11 w-full shrink-0 items-center gap-2 rounded-[10px] px-3 text-[11px] font-bold uppercase text-[#3f3f46] dark:text-[var(--text-secondary)]" style={{ letterSpacing: '0.12em' }}>
              <span className="h-[5px] w-[5px] shrink-0 rounded-full" style={{ background: '#734bfc' }} />
              <span className="flex-1 text-left">Herramientas</span>
              <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" style={{ transform: herrAbierto ? 'rotate(180deg)' : undefined }}><path d="m6 9 6 6 6-6" /></svg>
            </button>
          ) : <div className="mx-auto my-3 h-px w-8 bg-[var(--gridline)]" />}
          {herrAbierto && (
            <>
              <Item n="explorar" nombre="Explorar" />
              <div className={`my-1 h-px bg-[var(--gridline)] ${ancho ? 'mx-3' : 'mx-auto w-8'}`} />
              {APPS.map(([n, nombre, fondo]) => <Item key={n} n={n} nombre={nombre} fondo={fondo} on={n === 'crm'} />)}
            </>
          )}
        </nav>
        {/* Pie del menú: «Invita y gana» (el usuario está en la barra de arriba) */}
        <div className="mt-2 border-t border-[var(--gridline)] pt-2">
          <Item n="regalo" nombre="Invita y gana" />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Barra superior del panel (la misma en todas las páginas) */}
        <header className="kfp-barra flex shrink-0 items-center gap-2 border-b border-[var(--gridline)] bg-[var(--surface-1)] px-4 lg:px-5 xl:px-6">
          <span className="flex h-8 w-8 items-center justify-center rounded-[10px] text-[14px] font-extrabold text-white lg:hidden" style={{ background: '#734bfc' }}>ku</span>
          <button type="button" onClick={() => otro('El buscador del panel')}
            className="ui-foco hidden h-10 w-full max-w-[420px] items-center gap-3 rounded-full bg-[var(--surface-2)] px-4 text-left text-[14px] text-[var(--text-muted)] md:flex">
            <Svg n="buscar" t={18} /><span className="flex-1 truncate">Buscar productos, movimientos, clientes…</span>
            <kbd className="rounded-md bg-[var(--surface-1)] px-1.5 py-0.5 text-[11px] font-sans">⌘K</kbd>
          </button>
          <span className="flex-1" />
          <button type="button" onClick={() => otro('Crear producto')}
            className="ui-foco hidden h-10 shrink-0 items-center gap-2 rounded-full px-5 text-[14px] font-semibold text-white lg:flex" style={{ background: '#734bfc' }}>
            <Svg n="mas" t={18} />Crear producto
          </button>
          <button type="button" onClick={() => otro('Notificaciones')} aria-label="Notificaciones"
            className="ui-foco relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full hover:bg-[var(--surface-2)]">
            <Svg n="campana" /><span className="absolute right-2.5 top-2 h-2 w-2 rounded-full" style={{ background: '#734bfc' }} />
          </button>
          <button type="button" onClick={() => cambiar(oscuro ? 'claro' : 'oscuro')} aria-label={oscuro ? 'Modo claro' : 'Modo oscuro'}
            className="ui-foco flex h-10 w-10 shrink-0 items-center justify-center rounded-full hover:bg-[var(--surface-2)]"><Svg n={oscuro ? 'sol' : 'luna'} /></button>
          <button type="button" onClick={() => otro('Idioma')} aria-label="Idioma"
            className="ui-foco hidden h-10 shrink-0 items-center gap-1 rounded-full px-3 text-[13px] font-semibold hover:bg-[var(--surface-2)] sm:flex">ES</button>
          <button type="button" onClick={() => otro('Tu cuenta')} aria-label="Tu cuenta" className="ui-foco ml-1 flex shrink-0 items-center gap-2 rounded-full">
            <span className="flex h-9 w-9 items-center justify-center rounded-full text-[12px] font-semibold text-white" style={{ background: 'linear-gradient(135deg,#734bfc,#9c87fe)' }}>MR</span>
          </button>
        </header>
        {/* Acá el panel real monta el iframe del CRM: a sangre, fondo blanco, sin radio ni padding */}
        <div className="kfp-marco-app flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden" style={{ background: 'var(--surface-1)' }}>
          {children}
        </div>
      </div>
      {aviso && (
        <div role="status" className="ui-aparecer fixed bottom-5 left-1/2 z-[80] -translate-x-1/2 rounded-full px-4 py-2 text-[13px] font-medium text-white shadow-lg" style={{ background: '#18181b' }}>{aviso}</div>
      )}
    </div>
  );
}
