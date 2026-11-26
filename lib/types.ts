// Tipos que comparten el servidor y el navegador (los DTO de la API).
// Todo el dinero va en centavos (enteros).

export type Role = "admin" | "user";

export interface MeDTO {
  id: string;
  email: string;
  name: string;
  role: Role;
  /** Si ya cargó su CBU/CVU (hace falta para jugar). */
  hasCbu: boolean;
}

/** Lo que se guarda: abierta, ventas cerradas (10 min antes) o sorteada. */
export type LotteryStatus = "open" | "closed" | "drawn";

export interface PayoutDTO {
  at: string;
  reference: string;
  cbu: string;
  holder: string;
}

export interface LotteryDTO {
  id: string;
  name: string;
  closesAt: string;
  /** Hasta cuándo se venden boletos: closesAt − 10 minutos. */
  salesCloseAt: string;
  ticketPriceCents: number;
  prizeCents: number;
  totalNumbers: number;
  status: LotteryStatus;
  soldCount: number;
  /** El compromiso del sorteo verificable: SHA-256 de la semilla, público desde el principio. */
  seedHash: string;
  /** La semilla, solo después del sorteo. */
  seed: string | null;
  winnerNumber: number | null;
  /** Solo para el admin y para el propio ganador. */
  winnerEmail?: string | null;
  drawnAt: string | null;
  payout: PayoutDTO | null;
}

export interface LotteryDetailDTO extends LotteryDTO {
  /** Los números vendidos, de menor a mayor (sin decir de quién son). */
  soldNumbers: number[];
}

export type PaymentStatus = "pending" | "paid" | "refunded" | "expired";

export interface PurchaseDTO {
  id: string;
  lotteryId: string;
  lotteryName: string;
  number: number;
  amountCents: number;
  status: PaymentStatus;
  refundReason: string | null;
  createdAt: string;
  lottery: Pick<LotteryDTO, "status" | "closesAt" | "winnerNumber" | "drawnAt" | "payout" | "totalNumbers">;
  /** Si este boleto ganó. */
  won: boolean;
}

export interface AdminTicketDTO {
  number: number;
  email: string;
  name: string;
  paidAt: string;
  amountCents: number;
}

export interface ProfileDTO {
  name: string;
  email: string;
  cbu: string | null;
}
