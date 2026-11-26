import { ObjectId, type WithId } from "mongodb";
import { ApiError } from "../api";
import type { Caller } from "../auth";
import { collections, isDuplicateKey, type PaymentDoc } from "../db";
import { canSell, effectiveStatus, isValidNumber, padNumber, salesCloseAt } from "../lottery";
import { getStripe, ticketSessionParams } from "../stripe";
import type { PurchaseDTO } from "../types";
import { notifyRefund, notifyTicket } from "./notify";

// ---------------------------------------------------------------------------
// La compra de un boleto:
//
//   elegir número → sesión de Stripe Checkout → pago → webhook → BOLETO
//
// El boleto no existe hasta que Stripe confirma el pago: un pago abandonado
// no bloquea el número. Si dos personas pagan el mismo número, el índice
// único (lotteryId + number) deja entrar al primero y al segundo se le
// devuelve la plata sola.
// ---------------------------------------------------------------------------

/** Crea la sesión de pago, si todavía se vende y el número está libre. */
export async function startCheckout(caller: Caller, lotteryId: string, number: unknown, origin: string, now = new Date()): Promise<string> {
  if (caller.role !== "user") throw new ApiError(403, "El admin organiza el sorteo: no puede comprar boletos.");
  const { lotteries, tickets, users, payments } = await collections();
  const _id = ObjectId.isValid(lotteryId) ? new ObjectId(lotteryId) : null;
  const lottery = _id ? await lotteries.findOne({ _id }) : null;
  if (!lottery) throw new ApiError(404, "No existe esa lotería.");
  // La regla de los 10 minutos, con el reloj del servidor.
  if (!canSell(lottery, now)) {
    throw new ApiError(409, `La venta cerró a las ${hora(salesCloseAt(lottery.closesAt))}, 10 minutos antes del sorteo.`);
  }
  if (!isValidNumber(number, lottery.totalNumbers)) throw new ApiError(400, `Elegí un número del 1 al ${lottery.totalNumbers}.`);
  if (await tickets.findOne({ lotteryId: lottery._id, number })) throw new ApiError(409, "Ese número ya se vendió. Elegí otro.");
  const user = await users.findOne({ _id: caller.userId });
  if (!user?.cbu) throw new ApiError(409, "Antes de jugar cargá tu CBU o CVU en tu perfil: ahí te transferimos si ganás.");

  const paymentId = new ObjectId();
  let session;
  try {
    session = await getStripe().checkout.sessions.create(
      ticketSessionParams({
        paymentId: paymentId.toString(),
        lotteryId: lottery._id.toString(),
        lotteryName: lottery.name,
        numberLabel: padNumber(number, lottery.totalNumbers),
        amountCents: lottery.ticketPriceCents,
        email: caller.email,
        origin,
        now,
      }),
    );
  } catch (error) {
    console.error("Stripe", error);
    throw new ApiError(502, "No pudimos iniciar el pago en Stripe. Probá de nuevo en un momento.");
  }
  if (!session.url) throw new ApiError(502, "Stripe no devolvió la página de pago.");
  await payments.insertOne({
    _id: paymentId,
    lotteryId: lottery._id,
    userId: caller.userId,
    email: caller.email,
    number,
    amountCents: lottery.ticketPriceCents,
    stripeSessionId: session.id,
    paymentIntentId: null,
    status: "pending",
    refundId: null,
    refundReason: null,
    createdAt: now,
    updatedAt: now,
  });
  return session.url;
}

const hora = (d: Date) =>
  new Intl.DateTimeFormat("es-AR", { timeZone: "America/Argentina/Buenos_Aires", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);

export const REFUND_TAKEN = "Otra persona pagó ese número un instante antes. Te devolvimos el importe.";
export const REFUND_LATE = "El pago se confirmó cuando la lotería ya estaba sorteada. Te devolvimos el importe.";

/**
 * Stripe confirmó el pago: se crea el boleto. Lo llaman el webhook y la
 * página de éxito (y el sorteo, para los pagos demorados); si llegan varios
 * a la vez, el índice único sobre stripeSessionId deja que solo uno lo
 * inserte. Devuelve el pago como quedó.
 */
export async function confirmPayment(sessionId: string, intentId: string): Promise<WithId<PaymentDoc> | null> {
  const { payments, lotteries, tickets } = await collections();
  const payment = await payments.findOne({ stripeSessionId: sessionId });
  if (!payment) return null; // una sesión que no es nuestra
  if (payment.status === "paid" || payment.status === "refunded") return payment; // ya resuelto

  const lottery = await lotteries.findOne({ _id: payment.lotteryId });
  if (!lottery || lottery.status === "drawn") return refund(payment, intentId, REFUND_LATE);

  const now = new Date();
  try {
    await tickets.insertOne({
      lotteryId: payment.lotteryId,
      userId: payment.userId,
      number: payment.number,
      paidAt: now,
      stripeSessionId: sessionId,
      paymentId: payment._id,
    });
  } catch (error) {
    if (!isDuplicateKey(error)) throw error;
    // ¿Es este mismo pago confirmado por otro camino, o el número ya era de otro?
    if (!(await tickets.findOne({ stripeSessionId: sessionId }))) return refund(payment, intentId, REFUND_TAKEN);
  }
  const updated = await payments.findOneAndUpdate(
    { _id: payment._id, status: { $in: ["pending", "expired"] } },
    { $set: { status: "paid", paymentIntentId: intentId, updatedAt: now } },
    { returnDocument: "after" },
  );
  if (updated) await notifyTicket(updated, lottery);
  return updated ?? (await payments.findOne({ _id: payment._id }));
}

/**
 * La devolución automática. La clave de idempotencia hace que, si el
 * webhook y la página de éxito llegan juntos, Stripe devuelva una sola vez.
 * Si Stripe falla, el error sube: el webhook responde 500 y Stripe reintenta.
 */
async function refund(payment: WithId<PaymentDoc>, intentId: string, reason: string): Promise<WithId<PaymentDoc> | null> {
  const { payments, lotteries } = await collections();
  const result = await getStripe().refunds.create(
    { payment_intent: intentId, reason: "requested_by_customer", metadata: { paymentId: payment._id.toString() } },
    { idempotencyKey: `refund-${payment.stripeSessionId}` },
  );
  const updated = await payments.findOneAndUpdate(
    { _id: payment._id, status: { $in: ["pending", "expired"] } },
    { $set: { status: "refunded", paymentIntentId: intentId, refundId: result.id, refundReason: reason, updatedAt: new Date() } },
    { returnDocument: "after" },
  );
  if (updated) await notifyRefund(updated, await lotteries.findOne({ _id: payment.lotteryId }));
  return updated ?? (await payments.findOne({ _id: payment._id }));
}

/** La sesión venció sin pagar (o el sorteo la venció): el número nunca estuvo bloqueado. */
export async function expirePayment(sessionId: string): Promise<void> {
  const { payments } = await collections();
  await payments.updateOne({ stripeSessionId: sessionId, status: "pending" }, { $set: { status: "expired", updatedAt: new Date() } });
}

/** El pago de una sesión, solo si es de quien pregunta (si no, el mismo 404 que si no existe). */
export async function findMyPayment(caller: Caller, sessionId: string): Promise<WithId<PaymentDoc>> {
  const { payments } = await collections();
  const payment = await payments.findOne({ stripeSessionId: sessionId, userId: caller.userId });
  if (!payment) throw new ApiError(404, "No encontramos esa compra.");
  return payment;
}

/** «Mis boletos»: todas las compras, con cómo terminó cada una. */
export async function listMyPurchases(caller: Caller, now = new Date()): Promise<PurchaseDTO[]> {
  const { payments, lotteries } = await collections();
  const list = await payments.find({ userId: caller.userId, status: { $ne: "expired" } }).sort({ createdAt: -1 }).limit(200).toArray();
  const ids = [...new Set(list.map((p) => p.lotteryId.toString()))].map((s) => new ObjectId(s));
  const lots = await lotteries.find({ _id: { $in: ids } }).toArray();
  return list.flatMap((p) => {
    const l = lots.find((x) => x._id.equals(p.lotteryId));
    if (!l) return [];
    const won = p.status === "paid" && l.status === "drawn" && l.winnerNumber === p.number;
    return [
      {
        id: p._id.toString(),
        lotteryId: l._id.toString(),
        lotteryName: l.name,
        number: p.number,
        amountCents: p.amountCents,
        status: p.status,
        refundReason: p.refundReason,
        createdAt: p.createdAt.toISOString(),
        lottery: {
          status: effectiveStatus(l, now),
          totalNumbers: l.totalNumbers,
          closesAt: l.closesAt.toISOString(),
          winnerNumber: l.winnerNumber,
          drawnAt: l.drawnAt?.toISOString() ?? null,
          payout: won && l.payout ? { at: l.payout.at.toISOString(), reference: l.payout.reference, cbu: l.payout.cbu, holder: l.payout.holder } : null,
        },
        won,
      },
    ];
  });
}
