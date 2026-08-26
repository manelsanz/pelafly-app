/** Identificadores estables para las entidades locales. */

/**
 * Genera un UUID v4.
 *
 * Se usan UUID en lugar de contadores porque el plan es sincronizar entre
 * móviles más adelante: dos dispositivos offline que creen un gasto a la vez no
 * pueden acabar con el mismo id.
 */
export function newId(): string {
  const source = globalThis.crypto;
  if (typeof source?.randomUUID === "function") {
    return source.randomUUID();
  }
  // Reserva para webviews antiguos sin `randomUUID`.
  const bytes = new Uint8Array(16);
  source.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
