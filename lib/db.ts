import { MongoClient, ObjectId, type Db, type WithId } from "mongodb";
import { maskCbu } from "./cbu";
import { effectiveStatus, salesCloseAt } from "./lottery";
import type { LotteryDTO, LotteryStatus, PaymentStatus, Role } from "./types";

// ---------------------------------------------------------------------------
// MongoDB: UN cliente por proceso (singleton), las colecciones y sus índices.
// Ninguna ruta crea su propio MongoClient: todas pasan por collections().
// ---------------------------------------------------------------------------

declare global {
  var _mongoClientPromise: Promise<MongoClient> | undefined;
}

function getClient(): Promise<MongoClient> {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('Falta la variable de entorno "MONGODB_URI"');
  // En globalThis: en desarrollo la recarga en caliente vuelve a ejecutar
  // los módulos, y sin esto abriría una conexión nueva en cada cambio.
  global._mongoClientPromise ??= new MongoClient(uri).connect();
  return global._mongoClientPromise;
}

/** MONGODB_DB, si no el nombre de la URI, si no "lottery". */
export function databaseName(uri: string | undefined, explicit: string | undefined): string {
  if (explicit) return explicit;
  const match = uri?.match(/^mongodb(?:\+srv)?:\/\/[^/]+\/([^?]+)/);
  return match?.[1] ? decodeURIComponent(match[1]) : "lottery";
}

export async function getDb(): Promise<Db> {
  return (await getClient()).db(databaseName(process.env.MONGODB_URI, process.env.MONGODB_DB));
}

/** Para los scripts: cierra la conexión y deja terminar el proceso. */
export async function closeDb(): Promise<void> {
  const client = await global._mongoClientPromise;
  await client?.close();
  global._mongoClientPromise = undefined;
}

// --- Documentos --------------------------------------------------------------

export interface UserDoc {
  email: string;
  name: string;
  /** Se recalcula en cada ingreso con ADMIN_EMAILS (lib/roles.ts). */
  role: Role;
  /**
   * La cuenta para cobrar el premio. El enunciado la llama `iban`; en
   * Argentina es un CBU o CVU de 22 dígitos (ver README, decisión 6).
   */
  cbu: string | null;
  createdAt: Date;
}

/** Un enlace para entrar. Solo se guarda el hash del token: la base no sirve para entrar. */
export interface MagicLinkDoc {
  email: string;
  tokenHash: string;
  expiresAt: Date;
  used: boolean;
  usedAt: Date | null;
  createdAt: Date;
}

export interface LotteryDoc {
  name: string;
  /** La hora del sorteo. La venta cierra 10 minutos antes. */
  closesAt: Date;
  ticketPriceCents: number;
  prizeCents: number;
  totalNumbers: number;
  status: LotteryStatus;
  /** Sorteo verificable: el hash se publica al crearla; la semilla, al sortear. */
  seedHash: string;
  seed: string;
  winnerNumber: number | null;
  winnerId: ObjectId | null;
  drawHash: string | null;
  drawnAt: Date | null;
  payout: { at: Date; reference: string; cbu: string; holder: string; by: ObjectId } | null;
  createdAt: Date;
  createdBy: ObjectId;
}

/** El boleto: existe solo cuando Stripe confirmó el pago. */
export interface TicketDoc {
  lotteryId: ObjectId;
  userId: ObjectId;
  number: number;
  paidAt: Date;
  stripeSessionId: string;
  paymentId: ObjectId;
}

/** Cada intento de compra (una sesión de Stripe Checkout), haya terminado en boleto o no. */
export interface PaymentDoc {
  lotteryId: ObjectId;
  userId: ObjectId;
  email: string;
  number: number;
  amountCents: number;
  stripeSessionId: string;
  paymentIntentId: string | null;
  status: PaymentStatus;
  refundId: string | null;
  refundReason: string | null;
  createdAt: Date;
  updatedAt: Date;
}

/** Un mail guardado en la bandeja de demo (MAIL_TRANSPORT=outbox) en vez de enviarse. */
export interface OutboxDoc {
  to: string;
  from: string;
  subject: string;
  html: string;
  text: string;
  attachments: { filename: string; size: number; contentType: string }[];
  createdAt: Date;
}

let indexes: Promise<unknown> | undefined;

export async function collections() {
  const db = await getDb();
  const c = {
    users: db.collection<UserDoc>("users"),
    magicLinks: db.collection<MagicLinkDoc>("magic_links"),
    lotteries: db.collection<LotteryDoc>("lotteries"),
    tickets: db.collection<TicketDoc>("tickets"),
    payments: db.collection<PaymentDoc>("payments"),
    outbox: db.collection<OutboxDoc>("outbox"),
  };
  indexes ??= Promise.all([
    c.users.createIndex({ email: 1 }, { unique: true }),
    c.magicLinks.createIndex({ tokenHash: 1 }, { unique: true }),
    c.magicLinks.createIndex({ email: 1, createdAt: -1 }),
    // MongoDB borra solo los enlaces vencidos (índice TTL).
    c.magicLinks.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    c.lotteries.createIndex({ status: 1, closesAt: 1 }),
    // LA regla de concurrencia: un número, un boleto por lotería. Si dos
    // pagos del mismo número se confirman a la vez, la base rechaza el segundo.
    c.tickets.createIndex({ lotteryId: 1, number: 1 }, { unique: true }),
    // Un boleto por pago: el webhook y la página de éxito pueden confirmar
    // el mismo pago a la vez, y solo uno lo inserta.
    c.tickets.createIndex({ stripeSessionId: 1 }, { unique: true }),
    c.tickets.createIndex({ userId: 1, paidAt: -1 }),
    c.payments.createIndex({ stripeSessionId: 1 }, { unique: true }),
    c.payments.createIndex({ userId: 1, createdAt: -1 }),
    c.payments.createIndex({ lotteryId: 1, status: 1 }),
    // La bandeja de demo se vacía sola: cada mail dura 3 días.
    c.outbox.createIndex({ createdAt: 1 }, { expireAfterSeconds: 3 * 24 * 60 * 60 }),
    c.outbox.createIndex({ to: 1, createdAt: -1 }),
  ]);
  await indexes;
  return c;
}

export type Collections = Awaited<ReturnType<typeof collections>>;

/** ObjectId de un texto, o null si no es un id válido (evita un 500 con ids basura). */
export function toObjectId(id: unknown): ObjectId | null {
  return typeof id === "string" && ObjectId.isValid(id) && String(new ObjectId(id)) === id ? new ObjectId(id) : null;
}

/** Error de índice único (código 11000). */
export function isDuplicateKey(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === 11000;
}

// --- Documento → DTO -------------------------------------------------------------

/**
 * La lotería para mostrar. La semilla NO sale hasta el sorteo: con ella se
 * podría calcular de antemano qué número gana. Del CBU del ganador, al
 * público solo le llegan los últimos dígitos (`full` es para el admin).
 */
export function lotteryToDTO(doc: WithId<LotteryDoc>, soldCount: number, now = new Date(), full = false): LotteryDTO {
  const status = effectiveStatus(doc, now);
  return {
    id: doc._id.toString(),
    name: doc.name,
    closesAt: doc.closesAt.toISOString(),
    salesCloseAt: salesCloseAt(doc.closesAt).toISOString(),
    ticketPriceCents: doc.ticketPriceCents,
    prizeCents: doc.prizeCents,
    totalNumbers: doc.totalNumbers,
    status,
    soldCount,
    seedHash: doc.seedHash,
    seed: status === "drawn" ? doc.seed : null,
    winnerNumber: doc.winnerNumber,
    drawnAt: doc.drawnAt?.toISOString() ?? null,
    payout: doc.payout
      ? { at: doc.payout.at.toISOString(), reference: doc.payout.reference, cbu: full ? doc.payout.cbu : maskCbu(doc.payout.cbu), holder: doc.payout.holder }
      : null,
  };
}
