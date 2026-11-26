import { ObjectId } from "mongodb";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Caller } from "@/lib/auth";
import { fakeStripe, freshDb } from "./helpers/fakes";

// La compra y el sorteo de punta a punta, con la base en memoria (con sus
// índices únicos), Stripe de mentira y el correo anotado en una lista.

let db = freshDb();
let stripe = fakeStripe();
const mails: { to: string; subject: string }[] = [];

vi.mock("@/lib/db", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/db")>();
  return {
    ...real,
    collections: async () => ({
      users: db.collection("users"),
      magicLinks: db.collection("magic_links"),
      lotteries: db.collection("lotteries"),
      tickets: db.collection("tickets"),
      payments: db.collection("payments"),
      outbox: db.collection("outbox"),
    }),
  };
});
vi.mock("@/lib/stripe", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/stripe")>()), getStripe: () => stripe }));
vi.mock("@/lib/mail", () => ({ sendMail: async (m: { to: string; subject: string }) => void mails.push(m) }));

const { startCheckout, confirmPayment, findMyPayment, listMyPurchases, REFUND_LATE, REFUND_TAKEN } = await import("@/lib/store/payments");
const { adminTickets, createLottery, drawLottery, getLotteryDetail, listAdmin, listPublic, recordPayout } = await import("@/lib/store/lotteries");
const { collections } = await import("@/lib/db");

const MIN = 60_000;
let admin: Caller, ana: Caller, beto: Caller;

async function person(email: string, role: "admin" | "user", cbu: string | null): Promise<Caller> {
  const { users } = await collections();
  const { insertedId } = await users.insertOne({ email, name: email.split("@")[0], role, cbu, createdAt: new Date() });
  return { userId: insertedId, email, name: email.split("@")[0], role };
}

async function newLottery(minutesToDraw = 60, totalNumbers = 20) {
  return createLottery(admin, { name: "Navidad", closesAt: new Date(Date.now() + minutesToDraw * MIN), ticketPriceCents: 500_000, prizeCents: 100_000_000, totalNumbers });
}

/** Elegir, ir a Stripe y pagar: devuelve el id de la sesión y el del pago. */
async function buyAndPay(who: Caller, lotteryId: string, n: number) {
  const url = await startCheckout(who, lotteryId, n, "http://localhost:3000");
  const id = url.split("/").pop()!;
  return { id, intent: stripe.pay(id) };
}

beforeEach(async () => {
  db = freshDb();
  stripe = fakeStripe();
  mails.length = 0;
  admin = await person("admin@bolilla.test", "admin", null);
  ana = await person("ana@bolilla.test", "user", "2850590940090418135201");
  beto = await person("beto@bolilla.test", "user", "0170099220000067797370");
});

describe("comprar un boleto", () => {
  it("el boleto existe recién cuando Stripe confirma", async () => {
    const l = await newLottery();
    const { id, intent } = await buyAndPay(ana, l.id, 7);
    const { tickets, payments } = await collections();
    expect(await tickets.countDocuments({})).toBe(0); // pagó, pero Stripe todavía no avisó
    expect((await payments.findOne({ stripeSessionId: id }))!.status).toBe("pending");

    const p = await confirmPayment(id, intent);
    expect(p!.status).toBe("paid");
    expect(await tickets.countDocuments({})).toBe(1);
    expect((await getLotteryDetail(l.id)).soldNumbers).toEqual([7]);
    expect(mails.map((m) => m.subject)).toEqual(["Tu boleto N.º 07 para Navidad"]);
  });

  it("el precio y el número van a Stripe desde la base, no desde el navegador", async () => {
    const l = await newLottery();
    await startCheckout(ana, l.id, 3, "http://x");
    const params = stripe.checkout.sessions.create.mock.calls[0][0] as unknown as { line_items: { price_data: { unit_amount: number; currency: string; product_data: { name: string } } }[] };
    expect(params.line_items[0].price_data).toMatchObject({ unit_amount: 500_000, currency: "ars", product_data: { name: "Boleto N.º 03 · Navidad" } });
  });

  it("un pago abandonado no bloquea el número", async () => {
    const l = await newLottery();
    await startCheckout(ana, l.id, 7, "http://x"); // Ana va a Stripe y no paga
    const { id, intent } = await buyAndPay(beto, l.id, 7);
    expect((await confirmPayment(id, intent))!.status).toBe("paid");
  });

  it("dos pagan el mismo número: el índice único deja uno, y al otro se le devuelve la plata", async () => {
    const l = await newLottery();
    const a = await buyAndPay(ana, l.id, 7);
    const b = await buyAndPay(beto, l.id, 7); // los dos vieron el 7 libre
    const [ra, rb] = await Promise.all([confirmPayment(a.id, a.intent), confirmPayment(b.id, b.intent)]);
    expect([ra!.status, rb!.status].sort()).toEqual(["paid", "refunded"]);
    const loser = ra!.status === "refunded" ? ra! : rb!;
    expect(loser.refundReason).toBe(REFUND_TAKEN);
    expect(stripe.refundList).toEqual([{ payment_intent: loser.paymentIntentId, idempotencyKey: `refund-${loser.stripeSessionId}` }]);
    const { tickets } = await collections();
    expect(await tickets.countDocuments({ number: 7 })).toBe(1);
    expect(mails.some((m) => m.subject === "Te devolvimos el pago del número 7")).toBe(true);
  });

  it("el webhook y la página de éxito confirman a la vez: un solo boleto, sin devolución", async () => {
    const l = await newLottery();
    const { id, intent } = await buyAndPay(ana, l.id, 9);
    const results = await Promise.all([confirmPayment(id, intent), confirmPayment(id, intent), confirmPayment(id, intent)]);
    expect(results.every((r) => r!.status === "paid")).toBe(true);
    const { tickets } = await collections();
    expect(await tickets.countDocuments({})).toBe(1);
    expect(stripe.refundList).toEqual([]);
  });

  it("una sesión que no es nuestra se ignora", async () => {
    expect(await confirmPayment("cs_test_ajena", "pi_x")).toBeNull();
  });

  it("la regla de los 10 minutos la aplica el servidor", async () => {
    const l = await newLottery(9); // el sorteo en 9 minutos: la venta ya cerró
    await expect(startCheckout(ana, l.id, 1, "http://x")).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/10 minutos antes/) });
    expect(stripe.checkout.sessions.create).not.toHaveBeenCalled();
    const ok = await newLottery(11);
    await expect(startCheckout(ana, ok.id, 1, "http://x")).resolves.toContain("checkout.stripe.test");
  });

  it("número vendido, fuera de rango, sin CBU o siendo admin: no se crea el pago", async () => {
    const l = await newLottery();
    const a = await buyAndPay(ana, l.id, 5);
    await confirmPayment(a.id, a.intent);
    await expect(startCheckout(beto, l.id, 5, "x")).rejects.toMatchObject({ status: 409, message: "Ese número ya se vendió. Elegí otro." });
    await expect(startCheckout(beto, l.id, 21, "x")).rejects.toMatchObject({ status: 400 });
    await expect(startCheckout(beto, l.id, "5", "x")).rejects.toMatchObject({ status: 400 });
    const sinCbu = await person("sincbu@bolilla.test", "user", null);
    await expect(startCheckout(sinCbu, l.id, 6, "x")).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/CBU/) });
    await expect(startCheckout(admin, l.id, 6, "x")).rejects.toMatchObject({ status: 403 });
    await expect(startCheckout(ana, new ObjectId().toString(), 6, "x")).rejects.toMatchObject({ status: 404 });
  });

  it("si Stripe no responde, 502 y no queda ningún pago a medias", async () => {
    const l = await newLottery();
    stripe.checkout.sessions.create.mockRejectedValueOnce(new Error("timeout"));
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    await expect(startCheckout(ana, l.id, 1, "x")).rejects.toMatchObject({ status: 502 });
    expect(await (await collections()).payments.countDocuments({})).toBe(0);
  });

  it("la página de éxito solo encuentra los pagos propios", async () => {
    const l = await newLottery();
    const { id } = await buyAndPay(ana, l.id, 1);
    expect((await findMyPayment(ana, id)).number).toBe(1);
    await expect(findMyPayment(beto, id)).rejects.toMatchObject({ status: 404 });
  });

  it("«Mis boletos» muestra solo lo propio", async () => {
    const l = await newLottery();
    const a = await buyAndPay(ana, l.id, 1);
    await confirmPayment(a.id, a.intent);
    const b = await buyAndPay(beto, l.id, 2);
    await confirmPayment(b.id, b.intent);
    expect((await listMyPurchases(ana)).map((p) => p.number)).toEqual([1]);
    expect((await listMyPurchases(beto)).map((p) => [p.number, p.status])).toEqual([[2, "paid"]]);
  });
});

describe("el sorteo", () => {
  /** Lleva el sorteo al pasado (como si hubiera pasado el tiempo). */
  async function toDrawTime(id: string) {
    const { lotteries } = await collections();
    await lotteries.updateOne({ _id: new ObjectId(id) }, { $set: { closesAt: new Date(Date.now() - MIN) } });
  }

  it("no antes de la hora, y una sola vez", async () => {
    const l = await newLottery();
    await expect(drawLottery(admin, l.id)).rejects.toMatchObject({ status: 409, message: "Todavía no es la hora del sorteo." });
    await toDrawTime(l.id);
    await drawLottery(admin, l.id);
    await expect(drawLottery(admin, l.id)).rejects.toMatchObject({ status: 409 });
  });

  it("gana uno de los vendidos, se revela la semilla y se avisa a todos", async () => {
    const l = await newLottery();
    for (const [who, n] of [[ana, 3], [beto, 8], [ana, 15]] as const) {
      const p = await buyAndPay(who, l.id, n);
      await confirmPayment(p.id, p.intent);
    }
    expect((await getLotteryDetail(l.id)).seed).toBeNull(); // antes del sorteo, secreta
    await toDrawTime(l.id);
    mails.length = 0;
    const drawn = await drawLottery(admin, l.id);
    expect([3, 8, 15]).toContain(drawn.winnerNumber);
    const detail = await getLotteryDetail(l.id);
    expect(detail.seed).toMatch(/^[0-9a-f]{64}$/);
    // Cualquiera puede rehacer la cuenta con lo publicado.
    const { pickWinner, sha256Hex } = await import("@/lib/draw");
    expect(sha256Hex(detail.seed!)).toBe(detail.seedHash);
    expect(pickWinner(detail.seed!, l.id, detail.soldNumbers)!.winnerNumber).toBe(drawn.winnerNumber);
    // Un mail por persona (Ana tiene dos boletos y recibe uno).
    expect(mails.map((m) => m.to).sort()).toEqual(["ana@bolilla.test", "beto@bolilla.test"]);
    expect(mails.filter((m) => m.subject.startsWith("¡Ganaste")).length).toBe(1);
  });

  it("antes de sortear: un pago demorado entra; uno sin pagar se vence en Stripe", async () => {
    const l = await newLottery();
    const late = await buyAndPay(ana, l.id, 4); // pagó, el webhook no llegó
    const url = await startCheckout(beto, l.id, 6, "x"); // nunca pagó
    const unpaid = url.split("/").pop()!;
    await toDrawTime(l.id);
    const drawn = await drawLottery(admin, l.id);
    expect(drawn.winnerNumber).toBe(4); // el único vendido
    expect(stripe.sessions.get(unpaid)!.status).toBe("expired");
    const { payments } = await collections();
    expect((await payments.findOne({ stripeSessionId: late.id }))!.status).toBe("paid");
    expect((await payments.findOne({ stripeSessionId: unpaid }))!.status).toBe("expired");
  });

  it("un pago que se confirma después del sorteo se devuelve", async () => {
    const l = await newLottery();
    const p = await buyAndPay(ana, l.id, 2);
    const { payments } = await collections();
    // (como si el sorteo no lo hubiera visto: lo saco de pendientes y lo vuelvo a poner después)
    await payments.updateOne({ stripeSessionId: p.id }, { $set: { status: "expired" } });
    await toDrawTime(l.id);
    await drawLottery(admin, l.id);
    expect((await confirmPayment(p.id, p.intent))!.refundReason).toBe(REFUND_LATE);
  });

  it("sin vendidos queda sin ganador", async () => {
    const l = await newLottery();
    await toDrawTime(l.id);
    expect((await drawLottery(admin, l.id)).winnerNumber).toBeNull();
    await expect(recordPayout(admin, l.id, "OP-1")).rejects.toMatchObject({ status: 409 });
  });

  it("la transferencia del premio: una vez, al CBU del ganador, y el público ve solo el final del CBU", async () => {
    const l = await newLottery();
    const p = await buyAndPay(ana, l.id, 11);
    await confirmPayment(p.id, p.intent);
    await expect(recordPayout(admin, l.id, "OP-1")).rejects.toMatchObject({ message: "Primero hay que sortearla." });
    await toDrawTime(l.id);
    await drawLottery(admin, l.id);
    const paid = await recordPayout(admin, l.id, "OP-998877");
    expect(paid.payout).toMatchObject({ reference: "OP-998877", cbu: "2850590940090418135201", holder: "ana" });
    await expect(recordPayout(admin, l.id, "OP-2")).rejects.toMatchObject({ status: 409 });
    expect((await getLotteryDetail(l.id)).payout!.cbu).toBe("•••• 35201");
    expect((await getLotteryDetail(l.id, ana)).payout!.cbu).toBe("2850590940090418135201");
    expect((await listMyPurchases(ana))[0]).toMatchObject({ won: true, lottery: { payout: { reference: "OP-998877" } } });
    expect(mails.at(-1)!.subject).toBe("Te transferimos el premio de Navidad");
  });
});

describe("el admin", () => {
  it("ve todas las loterías y quién compró cada número", async () => {
    const l = await newLottery();
    const p = await buyAndPay(beto, l.id, 12);
    await confirmPayment(p.id, p.intent);
    expect((await listAdmin()).map((x) => [x.name, x.soldCount])).toEqual([["Navidad", 1]]);
    expect(await adminTickets(l.id)).toEqual([expect.objectContaining({ number: 12, email: "beto@bolilla.test", amountCents: 500_000 })]);
    await expect(adminTickets(new ObjectId().toString())).rejects.toMatchObject({ status: 404 });
  });

  it("no registra la transferencia si el ganador no tiene CBU", async () => {
    const l = await newLottery();
    const p = await buyAndPay(ana, l.id, 3);
    await confirmPayment(p.id, p.intent);
    const { lotteries, users } = await collections();
    await lotteries.updateOne({ _id: new ObjectId(l.id) }, { $set: { closesAt: new Date(Date.now() - MIN) } });
    await drawLottery(admin, l.id);
    await users.updateOne({ _id: ana.userId }, { $set: { cbu: null } });
    await expect(recordPayout(admin, l.id, "OP-1")).rejects.toMatchObject({ message: "El ganador todavía no tiene CBU/CVU cargado." });
  });

  it("si al sortear alguien termina de pagar justo cuando se vence la sesión, entra igual", async () => {
    const l = await newLottery();
    const url = await startCheckout(ana, l.id, 9, "x");
    const id = url.split("/").pop()!;
    stripe.checkout.sessions.expire.mockImplementationOnce(async () => {
      stripe.pay(id); // pagó un instante antes
      throw new Error("La sesión ya no está abierta");
    });
    const { lotteries } = await collections();
    await lotteries.updateOne({ _id: new ObjectId(l.id) }, { $set: { closesAt: new Date(Date.now() - MIN) } });
    expect((await drawLottery(admin, l.id)).winnerNumber).toBe(9);
  });
});

describe("la portada", () => {
  it("separa en venta, por sortear y sorteadas, y pasa a cerrada sola", async () => {
    const open = await newLottery(60);
    const closing = await newLottery(5);
    const { active, drawn } = await listPublic();
    expect(active.map((l) => [l.id, l.status])).toEqual([
      [closing.id, "closed"],
      [open.id, "open"],
    ]);
    expect(drawn).toEqual([]);
    const { lotteries } = await collections();
    expect((await lotteries.findOne({ _id: new ObjectId(closing.id) }))!.status).toBe("closed");
  });
});
