import Icono from '../componentes/Iconos';

/** Pantalla «Próximamente» para lo que todavía no se abre dentro de Kunfupay. */
export default function Proximamente({ titulo, icono, texto }: { titulo: string; icono: string; texto: string }) {
  return (
    <div className="flex min-h-[60vh] items-center justify-center px-4 py-10">
      <div className="tarjeta flex max-w-md flex-col items-center gap-3 px-8 py-10 text-center">
        <span className="flex h-14 w-14 items-center justify-center rounded-2xl"
          style={{ background: 'color-mix(in srgb, var(--accion) 12%, transparent)', color: 'var(--accion)' }}>
          <Icono nombre={icono} tam={26} />
        </span>
        <span className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide"
          style={{ background: 'color-mix(in srgb, var(--accion) 12%, transparent)', color: 'var(--accion)' }}>Próximamente</span>
        <h2 className="text-[20px] font-semibold text-[var(--text-primary)]">{titulo}</h2>
        <p className="text-[14px] leading-relaxed text-[var(--text-muted)]">{texto}</p>
      </div>
    </div>
  );
}
