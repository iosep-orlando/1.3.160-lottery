import { isValidCbu, onlyDigits } from "./cbu";
import { MAX_NUMBERS, MIN_NUMBERS, SALES_CUTOFF_MS } from "./lottery";
import { parsePesos } from "./money";

// ---------------------------------------------------------------------------
// Validación de todo lo que llega del navegador. El navegador también
// valida, para avisar antes, pero la que vale es esta.
// ---------------------------------------------------------------------------

export type Result<T> = { ok: true; value: T } | { ok: false; error: string };
const ok = <T>(value: T): Result<T> => ({ ok: true, value });
const fail = <T>(error: string): Result<T> => ({ ok: false, error });

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

// --- Email ------------------------------------------------------------------------

const EMAIL_RE = /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:"]+$/;

export function normalizeEmail(value: unknown): string {
  return text(value).toLowerCase();
}

export function validateEmail(value: unknown): Result<string> {
  const email = normalizeEmail(value);
  if (!EMAIL_RE.test(email) || email.length > 254) return fail("Ese email no parece válido.");
  return ok(email);
}

// --- Lotería ------------------------------------------------------------------------

/** El sorteo, al menos 15 minutos en el futuro: así quedan 5 minutos de venta. */
export const MIN_LEAD_MS = SALES_CUTOFF_MS + 5 * 60 * 1000;
/** Y a lo sumo a un año. */
export const MAX_LEAD_MS = 366 * 24 * 60 * 60 * 1000;

export interface LotteryInput {
  name: string;
  closesAt: Date;
  ticketPriceCents: number;
  prizeCents: number;
  totalNumbers: number;
}

/**
 * Los importes llegan como texto en pesos ("5.000", "1.250,50") y se pasan
 * a centavos acá. La fecha llega en ISO (con zona horaria: el navegador la
 * convierte desde la hora argentina que eligió el admin).
 */
export function validateLottery(body: Record<string, unknown>, now: Date): Result<LotteryInput> {
  const name = text(body.name);
  if (!name) return fail("Falta el nombre de la lotería.");
  if (name.length > 80) return fail("El nombre puede tener hasta 80 caracteres.");

  const closesAt = new Date(text(body.closesAt));
  if (Number.isNaN(closesAt.getTime())) return fail("Falta la fecha y hora del sorteo.");
  const lead = closesAt.getTime() - now.getTime();
  if (lead < MIN_LEAD_MS) return fail("El sorteo tiene que ser al menos dentro de 15 minutos: la venta cierra 10 minutos antes.");
  if (lead > MAX_LEAD_MS) return fail("El sorteo puede ser a lo sumo dentro de un año.");

  const ticketPriceCents = parsePesos(text(body.ticketPrice));
  if (ticketPriceCents === null) return fail("El precio del boleto va en pesos, por ejemplo 5.000.");
  if (ticketPriceCents < 100) return fail("El boleto tiene que costar al menos $ 1.");
  const prizeCents = parsePesos(text(body.prize));
  if (prizeCents === null) return fail("El premio va en pesos, por ejemplo 1.000.000.");

  const totalNumbers = Number(body.totalNumbers);
  if (!Number.isInteger(totalNumbers) || totalNumbers < MIN_NUMBERS || totalNumbers > MAX_NUMBERS) {
    return fail(`La cantidad de números va de ${MIN_NUMBERS} a ${MAX_NUMBERS}.`);
  }
  return ok({ name, closesAt, ticketPriceCents, prizeCents, totalNumbers });
}

// --- Perfil -------------------------------------------------------------------------

export function validateProfile(body: Record<string, unknown>): Result<{ name: string; cbu: string }> {
  const name = text(body.name);
  if (!name) return fail("Falta tu nombre y apellido: el titular de la cuenta.");
  if (name.length > 100) return fail("El nombre puede tener hasta 100 caracteres.");
  const cbu = onlyDigits(body.cbu);
  if (!/^\d{22}$/.test(cbu)) return fail("El CBU o CVU tiene 22 números.");
  if (!isValidCbu(cbu)) return fail("Ese CBU o CVU no es válido: revisá los números (algún dígito no coincide).");
  return ok({ name, cbu });
}

// --- Transferencia del premio ----------------------------------------------------------

export function validatePayout(body: Record<string, unknown>): Result<{ reference: string }> {
  const reference = text(body.reference);
  if (!reference) return fail("Falta el número de operación de la transferencia.");
  if (reference.length > 60) return fail("La referencia puede tener hasta 60 caracteres.");
  return ok({ reference });
}
