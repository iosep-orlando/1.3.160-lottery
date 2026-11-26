import type { LotteryStatus } from "./types";

// ---------------------------------------------------------------------------
// Las reglas de una lotería, sin base de datos (así se prueban solas):
// cuándo se vende y qué número vale. Sin nada de Node: también las usa el
// navegador. El sorteo está en draw.ts.
// ---------------------------------------------------------------------------

/** La venta cierra 10 minutos antes del sorteo. */
export const SALES_CUTOFF_MS = 10 * 60 * 1000;

export const MIN_NUMBERS = 10;
export const MAX_NUMBERS = 1000;

export function salesCloseAt(closesAt: Date): Date {
  return new Date(closesAt.getTime() - SALES_CUTOFF_MS);
}

/**
 * ¿Se puede vender ahora? Lo decide el servidor, con su reloj, al crear la
 * sesión de pago: lo que diga el navegador no cuenta.
 */
export function canSell(lottery: { status: LotteryStatus; closesAt: Date }, now: Date): boolean {
  return lottery.status === "open" && now.getTime() < salesCloseAt(lottery.closesAt).getTime();
}

/** El sorteo se hace a la hora del cierre, no antes. */
export function canDraw(lottery: { status: LotteryStatus; closesAt: Date }, now: Date): boolean {
  return lottery.status !== "drawn" && now.getTime() >= lottery.closesAt.getTime();
}

/** El estado que corresponde por la hora: una abierta pasa a cerrada sola. */
export function effectiveStatus(lottery: { status: LotteryStatus; closesAt: Date }, now: Date): LotteryStatus {
  if (lottery.status === "drawn") return "drawn";
  return canSell(lottery, now) ? "open" : "closed";
}

/** ¿Es un número de esta lotería? Van de 1 a totalNumbers. */
export function isValidNumber(value: unknown, totalNumbers: number): value is number {
  return Number.isInteger(value) && (value as number) >= 1 && (value as number) <= totalNumbers;
}

/** 7 de 100 → "007"; 7 de 50 → "07": todos los números con el mismo ancho. */
export function padNumber(n: number, totalNumbers: number): string {
  return String(n).padStart(String(totalNumbers).length, "0");
}

/** «Elegime uno»: un número libre al azar, o null si no queda ninguno. */
export function randomFreeNumber(totalNumbers: number, sold: Iterable<number>, random = Math.random): number | null {
  const taken = new Set(sold);
  const free: number[] = [];
  for (let n = 1; n <= totalNumbers; n++) if (!taken.has(n)) free.push(n);
  return free.length ? free[Math.floor(random() * free.length)] : null;
}

/** Cuánto falta, para mostrar: "2 d 3 h", "1 h 5 min", "8 min", "menos de 1 min". */
export function timeLeft(ms: number): string {
  if (ms <= 0) return "0 min";
  const min = Math.floor(ms / 60_000);
  if (min < 1) return "menos de 1 min";
  const d = Math.floor(min / 1440);
  const h = Math.floor((min % 1440) / 60);
  const m = min % 60;
  if (d > 0) return h ? `${d} d ${h} h` : `${d} d`;
  if (h > 0) return m ? `${h} h ${m} min` : `${h} h`;
  return `${m} min`;
}
