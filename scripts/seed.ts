// Datos de ejemplo de La Bolilla:
//   - el admin y dos jugadores con su CBU/CVU;
//   - «Lotería de Navidad», en venta (100 números, sorteo en una semana);
//   - «Bolilla Express», en venta, con el sorteo en 3 horas;
//   - «Rifa del Club», con la venta cerrada y lista para sortear;
//   - «Lotería de Primavera», ya sorteada y con el premio transferido.
//
//   npm run seed
//
// Lee .env.local. El admin es SEED_ADMIN_EMAIL, o el primero de
// ADMIN_EMAILS, o admin@bolilla.test; para que entre como admin, su email
// tiene que estar en ADMIN_EMAILS.
//
// Los boletos de ejemplo se cargan como pagos ya confirmados (sin pasar por
// Stripe). Se puede correr las veces que haga falta: rehace solo estas
// cuatro loterías, y no toca las que crees vos.

import { existsSync } from "node:fs";
import type { ObjectId } from "mongodb";
import { closeDb, collections, type LotteryDoc } from "../lib/db";
import { newSeed, pickWinner } from "../lib/draw";
import { adminEmails, roleFor } from "../lib/roles";
import { validateEmail } from "../lib/validation";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

async function main() {
  const adminEmail = validateEmail(process.env.SEED_ADMIN_EMAIL || adminEmails()[0] || "admin@bolilla.test");
  if (!adminEmail.ok) throw new Error("SEED_ADMIN_EMAIL no es un email válido.");
  const { users, lotteries, tickets, payments } = await collections();
  const now = new Date();

  // --- Personas (CBU/CVU inventados, con los dígitos verificadores bien) ---
  const user = async (email: string, name: string, cbu: string | null) =>
    (await users.findOneAndUpdate(
      { email },
      { $set: { name, role: roleFor(email), cbu }, $setOnInsert: { email, createdAt: now } },
      { upsert: true, returnDocument: "after" },
    ))!;
  const admin = await user(adminEmail.value, "Administración La Bolilla", null);
  const ana = await user("ana@bolilla.test", "Ana Gómez", "0720500288000012345678");
  const beto = await user("beto@bolilla.test", "Roberto Díaz", "0000003100012345678907");

  // --- Borra las loterías de ejemplo anteriores ---
  const NAMES = ["Lotería de Navidad", "Bolilla Express", "Rifa del Club", "Lotería de Primavera"];
  const old = await lotteries.find({ name: { $in: NAMES } }, { projection: { _id: 1 } }).toArray();
  const oldIds = old.map((l) => l._id);
  await tickets.deleteMany({ lotteryId: { $in: oldIds } });
  await payments.deleteMany({ lotteryId: { $in: oldIds } });
  await lotteries.deleteMany({ _id: { $in: oldIds } });

  let seq = 0;
  async function create(base: Pick<LotteryDoc, "name" | "closesAt" | "ticketPriceCents" | "prizeCents" | "totalNumbers" | "status">, sold: [{ _id: ObjectId; email: string }, number][]) {
    const { insertedId } = await lotteries.insertOne({
      ...base,
      ...newSeed(),
      winnerNumber: null,
      winnerId: null,
      drawHash: null,
      drawnAt: null,
      payout: null,
      createdAt: new Date(base.closesAt.getTime() - 14 * DAY),
      createdBy: admin._id,
    });
    for (const [i, [who, number]] of sold.entries()) {
      const stripeSessionId = `cs_seed_${insertedId}_${++seq}`;
      // Comprados de a uno, cada vez más cerca del cierre.
      const paidAt = new Date(Math.min(now.getTime(), base.closesAt.getTime() - 15 * MIN) - (sold.length - i) * HOUR);
      const { insertedId: paymentId } = await payments.insertOne({
        lotteryId: insertedId,
        userId: who._id,
        email: who.email,
        number,
        amountCents: base.ticketPriceCents,
        stripeSessionId,
        paymentIntentId: `pi_seed_${seq}`,
        status: "paid",
        refundId: null,
        refundReason: null,
        createdAt: paidAt,
        updatedAt: paidAt,
      });
      await tickets.insertOne({ lotteryId: insertedId, userId: who._id, number, paidAt, stripeSessionId, paymentId });
    }
    return insertedId;
  }

  await create(
    { name: "Lotería de Navidad", closesAt: new Date(now.getTime() + 7 * DAY), ticketPriceCents: 500_000, prizeCents: 100_000_000, totalNumbers: 100, status: "open" },
    [[ana, 7], [beto, 13], [ana, 24], [beto, 42], [beto, 77]],
  );
  await create(
    { name: "Bolilla Express", closesAt: new Date(now.getTime() + 3 * HOUR), ticketPriceCents: 100_000, prizeCents: 5_000_000, totalNumbers: 50, status: "open" },
    [[beto, 5], [ana, 18]],
  );
  // Lista para sortear: el sorteo fue hace 5 minutos.
  await create(
    { name: "Rifa del Club", closesAt: new Date(now.getTime() - 5 * MIN), ticketPriceCents: 200_000, prizeCents: 20_000_000, totalNumbers: 30, status: "closed" },
    [[ana, 3], [beto, 11], [ana, 19], [beto, 27]],
  );
  // Ya sorteada, con el premio transferido.
  const spring = await create(
    { name: "Lotería de Primavera", closesAt: new Date(now.getTime() - 20 * DAY), ticketPriceCents: 300_000, prizeCents: 30_000_000, totalNumbers: 40, status: "closed" },
    [[ana, 4], [beto, 9], [ana, 21], [beto, 33]],
  );
  const doc = (await lotteries.findOne({ _id: spring }))!;
  const sold = await tickets.find({ lotteryId: spring }).toArray();
  const result = pickWinner(doc.seed, spring.toString(), sold.map((t) => t.number))!;
  const winner = sold.find((t) => t.number === result.winnerNumber)!;
  const winnerUser = winner.userId.equals(ana._id) ? ana : beto;
  const drawnAt = new Date(doc.closesAt.getTime() + 2 * MIN);
  await lotteries.updateOne(
    { _id: spring },
    {
      $set: {
        status: "drawn",
        winnerNumber: result.winnerNumber,
        winnerId: winner.userId,
        drawHash: result.hash,
        drawnAt,
        payout: { at: new Date(drawnAt.getTime() + DAY), reference: "OP-20261104-0042", cbu: winnerUser.cbu!, holder: winnerUser.name, by: admin._id },
      },
    },
  );

  console.log(`Listo. Admin: ${adminEmail.value}. Jugadores: ana@bolilla.test y beto@bolilla.test.`);
  console.log(`Loterías: ${NAMES.join(", ")}. En Primavera salió el ${result.winnerNumber} (${winnerUser.email}).`);
  if (roleFor(adminEmail.value) !== "admin") {
    console.warn(`OJO: ${adminEmail.value} no está en ADMIN_EMAILS, así que va a entrar como jugador. Agregalo en .env.local.`);
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
    process.exit(); // que no quede colgado esperando conexiones abiertas
  });
