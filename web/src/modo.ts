// Versión «solo automatizaciones» (el ManyChat propio): el Chat con todas sus
// funciones, Automatizaciones (la pizarra) y lo justo de Configuración
// (Instagram y calendario). Nada de Panel, Pipeline, Leads,
// Contenidos ni Finanzas. Se arma con VITE_SOLO_MANYCHAT=1.
declare const process: any;
const env = (import.meta as any).env ?? {};
export const SOLO_MANYCHAT: boolean = env.VITE_SOLO_MANYCHAT === '1';

// Dentro de Kunfupay (como KunfuApp, igual que Auto DM). Se arma con:
//   VITE_KUNFUPAY=1     → la app embebida que abre el panel de Kunfupay en un
//                         iframe: pestañas arriba, estilo Kunfupay, entra con
//                         la sesión del panel (embed_token), sin login propio.
//   VITE_KUNFUPAY=demo  → lo mismo, más una réplica del panel de Kunfupay
//                         alrededor (menú lateral y barra de arriba), para
//                         mostrar cómo queda adentro sin tener el panel.
// En la versión Next (next/) la misma opción llega como NEXT_PUBLIC_KUNFUPAY.
const KFP: string | undefined = env.VITE_KUNFUPAY
  ?? (typeof process !== 'undefined' ? process.env.NEXT_PUBLIC_KUNFUPAY : undefined);
export const EN_KUNFUPAY: boolean = KFP === '1' || KFP === 'demo';
export const REPLICA_KUNFUPAY: boolean = KFP === 'demo';
