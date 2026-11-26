import type { ObjectId, WithId } from "mongodb";
import { ApiError } from "../api";
import type { Caller } from "../auth";
import { collections, lotteryToDTO, toObjectId, type LotteryDoc } from "../db";
import { newSeed, pickWinner } from "../draw";
import { SALES_CUTOFF_MS, canDraw } from "../lottery";
import { getStripe } from "../stripe";
import type { AdminTicketDTO, LotteryDTO, LotteryDetailDTO } from "../types";
import type { LotteryInput } from "../validation";
import { notifyDraw, notifyPayout } from "./notify";
import { confirmPayment, expirePayment } from "./payments";

// ---------------------------------------------------------------------------
// Las loterías: crearlas (admin), mostrarlas (todos), sortearlas y registrar
// la transferencia del premio (admin).
// ---------------------------------------------------------------------------

/**
 * Las que llegaron al cierre de ventas pasan a "closed" en la base. No hace
 * falta un proceso programado: la regla la aplica el servidor en cada venta
 * (canSell), y esto solo deja la base al día cuando alguien mira.
 */
export async function syncClosed(now = new Date()): Promise<void> {
  const { lotteries } = await collections();
  await lotteries.updateMany(
    { status: "open", closesAt: { $lte: new Date(now.getTime() + SALES_CUTOFF_MS) } },
    { $set: { status: "closed" } },
  );
}

async function soldCount(lotteryId: ObjectId): Promise<number> {
  const { tickets } = await collections();
  return tickets.countDocuments({ lotteryId });
}

async function withCounts(docs: WithId<LotteryDoc>[], now: Date, full = false): Promise<LotteryDTO[]> {
  return Promise.all(docs.map(async (d) => lotteryToDTO(d, await soldCount(d._id), now, full)));
}

/** La portada: las que están en venta o por sortearse, y los últimos resultados. */
export async function listPublic(now = new Date()): Promise<{ active: LotteryDTO[]; drawn: LotteryDTO[] }> {
  await syncClosed(now);
  const { lotteries } = await collections();
  const [active, drawn] = await Promise.all([
    lotteries.find({ status: { $in: ["open", "closed"] } }).sort({ closesAt: 1 }).limit(50).toArray(),
    lotteries.find({ status: "drawn" }).sort({ drawnAt: -1 }).limit(6).toArray(),
  ]);
  return { active: await withCounts(active, now), drawn: await withCounts(drawn, now) };
}

export async function listAdmin(now = new Date()): Promise<LotteryDTO[]> {
  await syncClosed(now);
  const { lotteries } = await collections();
  const docs = await lotteries.find({}).sort({ closesAt: -1 }).limit(200).toArray();
  return withCounts(docs, now, true);
}

export async function getLotteryDoc(id: string): Promise<WithId<LotteryDoc>> {
  const _id = toObjectId(id);
  const { lotteries } = await collections();
  const doc = _id ? await lotteries.findOne({ _id }) : null;
  if (!doc) throw new ApiError(404, "No existe esa lotería.");
  return doc;
}

/** El detalle con los números vendidos (sin decir de quién son). */
export async function getLotteryDetail(id: string, caller: Caller | null = null, now = new Date()): Promise<LotteryDetailDTO> {
  await syncClosed(now);
  const doc = await getLotteryDoc(id);
  const { tickets, users } = await collections();
  const soldNumbers = (await tickets.find({ lotteryId: doc._id }, { projection: { number: 1 } }).toArray())
    .map((t) => t.number)
    .sort((a, b) => a - b);
  const isAdmin = caller?.role === "admin";
  const isWinner = !!caller && !!doc.winnerId && doc.winnerId.equals(caller.userId);
  const dto: LotteryDetailDTO = { ...lotteryToDTO(doc, soldNumbers.length, now, isAdmin || isWinner), soldNumbers };
  if (isAdmin && doc.winnerId) dto.winnerEmail = (await users.findOne({ _id: doc.winnerId }))?.email ?? null;
  return dto;
}

export async function createLottery(caller: Caller, input: LotteryInput): Promise<LotteryDTO> {
  const { lotteries } = await collections();
  const now = new Date();
  const doc: LotteryDoc = {
    ...input,
    status: "open",
    ...newSeed(),
    winnerNumber: null,
    winnerId: null,
    drawHash: null,
    drawnAt: null,
    payout: null,
    createdAt: now,
    createdBy: caller.userId,
  };
  const { insertedId } = await lotteries.insertOne(doc);
  return lotteryToDTO({ _id: insertedId, ...doc }, 0, now, true);
}

/**
 * Antes de sortear, los pagos que quedaron a mitad de camino: si en Stripe
 * ya están pagados (el webhook se demoró), se confirman y entran al sorteo;
 * si no, se vencen en Stripe, así ya nadie puede pagarlos. Después de esto
 * no puede entrar ningún boleto más.
 */
async function settlePending(lottery: WithId<LotteryDoc>): Promise<void> {
  const { payments } = await collections();
  const pending = await payments.find({ lotteryId: lottery._id, status: "pending" }).toArray();
  const stripe = getStripe();
  for (const p of pending) {
    let session = await stripe.checkout.sessions.retrieve(p.stripeSessionId);
    if (session.status === "open") {
      try {
        session = await stripe.checkout.sessions.expire(p.stripeSessionId);
      } catch {
        session = await stripe.checkout.sessions.retrieve(p.stripeSessionId); // se pagó justo ahora
      }
    }
    const intent = typeof session.payment_intent === "string" ? session.payment_intent : (session.payment_intent?.id ?? null);
    if (session.payment_status === "paid" && intent) await confirmPayment(p.stripeSessionId, intent);
    else await expirePayment(p.stripeSessionId);
  }
}

/**
 * El sorteo (admin, a la hora del cierre). El ganador sale de pickWinner
 * con la semilla comprometida al crear la lotería; se guarda en un update
 * condicionado a que no esté sorteada, así dos clics no sortean dos veces.
 */
export async function drawLottery(caller: Caller, id: string, now = new Date()): Promise<LotteryDTO> {
  const lottery = await getLotteryDoc(id);
  if (lottery.status === "drawn") throw new ApiError(409, "Esta lotería ya se sorteó.");
  if (!canDraw(lottery, now)) throw new ApiError(409, "Todavía no es la hora del sorteo.");

  try {
    await settlePending(lottery);
  } catch (error) {
    console.error("Pagos pendientes", error);
    throw new ApiError(502, "No pudimos cerrar los pagos pendientes en Stripe. Probá de nuevo en un momento.");
  }

  const { lotteries, tickets } = await collections();
  const sold = await tickets.find({ lotteryId: lottery._id }).toArray();
  const result = pickWinner(lottery.seed, lottery._id.toString(), sold.map((t) => t.number));
  const winner = result ? sold.find((t) => t.number === result.winnerNumber)! : null;
  const drawnAt = new Date();
  const updated = await lotteries.findOneAndUpdate(
    { _id: lottery._id, status: { $ne: "drawn" } },
    {
      $set: {
        status: "drawn",
        winnerNumber: result?.winnerNumber ?? null,
        winnerId: winner?.userId ?? null,
        drawHash: result?.hash ?? null,
        drawnAt,
      },
    },
    { returnDocument: "after" },
  );
  if (!updated) throw new ApiError(409, "Otro admin la sorteó recién.");
  await notifyDraw(updated, sold);
  return lotteryToDTO(updated, sold.length, now, true);
}

/** El admin registra la transferencia del premio al CBU/CVU del ganador. */
export async function recordPayout(caller: Caller, id: string, reference: string): Promise<LotteryDTO> {
  const lottery = await getLotteryDoc(id);
  if (lottery.status !== "drawn") throw new ApiError(409, "Primero hay que sortearla.");
  if (!lottery.winnerId) throw new ApiError(409, "La lotería quedó sin ganador: no hay premio que transferir.");
  if (lottery.payout) throw new ApiError(409, "La transferencia ya está registrada.");
  const { users, lotteries } = await collections();
  const winner = await users.findOne({ _id: lottery.winnerId });
  if (!winner?.cbu) throw new ApiError(409, "El ganador todavía no tiene CBU/CVU cargado.");
  const payout = { at: new Date(), reference, cbu: winner.cbu, holder: winner.name, by: caller.userId };
  const updated = await lotteries.findOneAndUpdate({ _id: lottery._id, payout: null }, { $set: { payout } }, { returnDocument: "after" });
  if (!updated) throw new ApiError(409, "La transferencia ya está registrada.");
  await notifyPayout(updated, winner);
  return lotteryToDTO(updated, await soldCount(updated._id), new Date(), true);
}

/** Para el admin: quién compró cada número. */
export async function adminTickets(id: string): Promise<AdminTicketDTO[]> {
  const lottery = await getLotteryDoc(id);
  const { tickets, users, payments } = await collections();
  const list = await tickets.find({ lotteryId: lottery._id }).sort({ number: 1 }).toArray();
  const people = await users.find({ _id: { $in: [...new Set(list.map((t) => t.userId.toString()))].map((s) => toObjectId(s)!) } }).toArray();
  const pays = await payments.find({ _id: { $in: list.map((t) => t.paymentId) } }).toArray();
  return list.map((t) => {
    const u = people.find((p) => p._id.equals(t.userId));
    return {
      number: t.number,
      email: u?.email ?? "—",
      name: u?.name ?? "—",
      paidAt: t.paidAt.toISOString(),
      amountCents: pays.find((p) => p._id.equals(t.paymentId))?.amountCents ?? 0,
    };
  });
}
