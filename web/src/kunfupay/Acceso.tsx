import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api, guardarSesion } from '../api';
import { aplicarTema } from '../ui';
import { avisarAltura, avisarListo, avisarMostrado, enIframe, escucharPanel, temaDeUrl, tokenDeUrl, ultimoTokenPanel } from './sdk';

/**
 * Entrada dentro de Kunfupay: sin email ni contraseña. Usa la sesión del
 * panel (embed_token) → POST /api/auth/kunfupay → sesión del CRM.
 * Fuera de Kunfupay (la demo) entra con el modo «sin login» si está activo.
 */
export default function AccesoKunfupay() {
  const navegar = useNavigate();
  const [params] = useSearchParams();
  const [estado, setEstado] = useState<'entrando' | 'sin_sesion' | 'error'>('entrando');
  const [mensaje, setMensaje] = useState('');
  const enCurso = useRef(false);
  const volver = params.get('volver');
  const destino = volver && volver.startsWith('/') && !volver.startsWith('//') ? volver : '/';

  async function entrarCon(token: string) {
    if (enCurso.current) return;
    enCurso.current = true;
    setEstado('entrando');
    try {
      const r = await api<any>('/auth/kunfupay', { method: 'POST', json: { token } });
      guardarSesion(r.token, r.usuario, r.cuenta);
      avisarMostrado();
      navegar(destino, { replace: true });
    } catch (e: any) {
      setMensaje(e?.message ?? 'No pudimos entrar.');
      setEstado('error');
    } finally { enCurso.current = false; }
  }

  useEffect(() => {
    const t = temaDeUrl();
    if (t) aplicarTema(t);
    const quitar = escucharPanel({ token: (tk) => { void entrarCon(tk); }, tema: (x) => aplicarTema(x) });
    const tk = tokenDeUrl() ?? ultimoTokenPanel();
    if (tk) void entrarCon(tk);
    else if (enIframe()) {
      avisarListo(); // el panel responde con kunfupay:token
      const espera = window.setTimeout(() => setEstado((e) => (e === 'entrando' ? 'sin_sesion' : e)), 8000);
      return () => { quitar(); window.clearTimeout(espera); };
    } else {
      // Fuera del panel (demo / desarrollo): modo «sin login» del servidor, si está activo.
      api<any>('/auth/auto', { method: 'POST' })
        .then((r) => { guardarSesion(r.token, r.usuario, r.cuenta); navegar(destino, { replace: true }); })
        .catch(() => setEstado('sin_sesion'));
    }
    return quitar;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="flex min-h-[60vh] items-center justify-center px-4">
      {estado === 'entrando' ? (
        <div className="flex items-center gap-3 text-[13px] text-[var(--text-muted)]" role="status">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-[var(--border-hairline)] border-t-[var(--accion)]" aria-hidden />
          Abriendo tu CRM…
        </div>
      ) : (
        <div className="tarjeta w-full max-w-sm p-6 text-center">
          <h1 className="text-[18px] font-bold tracking-tight">{estado === 'error' ? 'No pudimos abrir el CRM' : 'Abrí el CRM desde Kunfupay'}</h1>
          <p className="mt-2 text-[13px] text-[var(--text-secondary)]">
            {estado === 'error' ? mensaje : 'Entrá a tu panel de Kunfupay y abrí CRM en Herramientas. Tu sesión del panel es tu acceso.'}
          </p>
          {estado === 'error' && ultimoTokenPanel() && (
            <button type="button" onClick={() => entrarCon(ultimoTokenPanel()!)}
              className="ui-foco mt-4 rounded-full px-4 py-2 text-[13px] font-semibold text-white" style={{ background: 'var(--accion)' }}>
              Probar de nuevo
            </button>
          )}
        </div>
      )}
    </div>
  );
}
