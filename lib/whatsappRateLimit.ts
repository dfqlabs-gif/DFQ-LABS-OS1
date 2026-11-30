export const WHATSAPP_MIN_INTERVAL_SECONDS = 180;
export const WHATSAPP_MIN_INTERVAL_MS = WHATSAPP_MIN_INTERVAL_SECONDS * 1000;
export const WHATSAPP_DISPATCH_LEASE_SECONDS = 300;
export const WHATSAPP_LEASE_HEARTBEAT_MS = 30000;

/** Returns the remaining global WhatsApp cooldown. Invalid timestamps fail closed. */
export function getWhatsAppDispatchWaitMs(nextAllowedAt: string | number | Date | null | undefined, now = Date.now()): number {
  if (nextAllowedAt == null) return 0;
  const timestamp = nextAllowedAt instanceof Date ? nextAllowedAt.getTime() : new Date(nextAllowedAt).getTime();
  if (!Number.isFinite(timestamp)) return WHATSAPP_MIN_INTERVAL_MS;
  return Math.max(0, timestamp - now);
}

export function isWhatsAppDispatchAllowed(nextAllowedAt: string | number | Date | null | undefined, now = Date.now()): boolean {
  return getWhatsAppDispatchWaitMs(nextAllowedAt, now) === 0;
}
