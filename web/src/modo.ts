// Versión «solo automensajes» (el ManyChat propio): el Chat con todas sus
// funciones, Automensajes (la pizarra) y lo justo de Configuración
// (Instagram, calendario y equipo). Nada de Panel, Pipeline, Leads,
// Contenidos ni Finanzas. Se arma con VITE_SOLO_MANYCHAT=1.
export const SOLO_MANYCHAT: boolean = (import.meta as any).env?.VITE_SOLO_MANYCHAT === '1';
