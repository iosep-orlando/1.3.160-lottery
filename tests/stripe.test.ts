import Stripe from "stripe";
import { beforeEach, describe, expect, it, vi } from "vitest";

// El webhook: sin la firma de Stripe no se crea ningún boleto.
const confirmPayment = vi.fn(async () => null);
const expirePayment = vi.fn(async () => undefined);
vi.mock("@/lib/store/payments", () => ({ confirmPayment, expirePayment }));

process.env.STRIPE_SECRET_KEY = "sk_test_x";
process.env.STRIPE_WEBHOOK_SECRET = "whsec_test_secreto";
const { POST } = await import("@/app/api/stripe/webhook/route");
const { paymentIntentId, ticketSessionParams } = await import("@/lib/stripe");

const stripe = new Stripe("sk_test_x");
function signed(event: object, secret = "whsec_test_secreto") {
  const payload = JSON.stringify(event);
  const header = stripe.webhooks.generateTestHeaderString({ payload, secret });
  return new Request("http://x/api/stripe/webhook", { method: "POST", body: payload, headers: { "stripe-signature": header } });
}
const completed = (payment_status: string) => ({
  id: "evt_1",
  object: "event",
  type: "checkout.session.completed",
  data: { object: { id: "cs_test_1", object: "checkout.session", payment_status, payment_intent: "pi_1" } },
});

beforeEach(() => {
  confirmPayment.mockClear();
  expirePayment.mockClear();
});

describe("webhook de Stripe", () => {
  it("sin firma o con firma falsa: 400 y nada más", async () => {
    const res = await POST(new Request("http://x", { method: "POST", body: "{}" }));
    expect(res.status).toBe(400);
    expect((await POST(signed(completed("paid"), "whsec_otro"))).status).toBe(400);
    expect(confirmPayment).not.toHaveBeenCalled();
  });
  it("pago completado y firmado: confirma", async () => {
    const res = await POST(signed(completed("paid")));
    expect(res.status).toBe(200);
    expect(confirmPayment).toHaveBeenCalledWith("cs_test_1", "pi_1");
  });
  it("completado pero sin pagar todavía (medio diferido): espera", async () => {
    await POST(signed(completed("unpaid")));
    expect(confirmPayment).not.toHaveBeenCalled();
  });
  it("sesión vencida: el pago queda vencido", async () => {
    await POST(signed({ ...completed("unpaid"), type: "checkout.session.expired" }));
    expect(expirePayment).toHaveBeenCalledWith("cs_test_1");
  });
  it("si falla (por ejemplo, la devolución), 500 para que Stripe reintente", async () => {
    confirmPayment.mockRejectedValueOnce(new Error("Stripe caído"));
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    expect((await POST(signed(completed("paid")))).status).toBe(500);
  });
});

describe("sesión de Checkout", () => {
  it("en pesos, con el precio de la base, vence con margen sobre el mínimo de Stripe y vuelve con el id de la sesión", () => {
    const now = new Date("2026-12-01T12:00:00Z");
    const p = ticketSessionParams({ paymentId: "p1", lotteryId: "L1", lotteryName: "Navidad", numberLabel: "07", amountCents: 500_000, email: "a@b.co", origin: "https://x.test", now });
    expect(p.line_items![0]).toEqual({ quantity: 1, price_data: { currency: "ars", unit_amount: 500_000, product_data: { name: "Boleto N.º 07 · Navidad" } } });
    expect(p.success_url).toBe("https://x.test/checkout/exito?session_id={CHECKOUT_SESSION_ID}");
    expect(p.cancel_url).toBe("https://x.test/loterias/L1?cancelado=1");
    expect(p.expires_at).toBe(now.getTime() / 1000 + 31 * 60);
    // Stripe rechaza menos de 30 minutos: el minuto de más cubre la demora del pedido.
    expect(p.expires_at! - now.getTime() / 1000).toBeGreaterThan(30 * 60);
    expect(p.metadata).toEqual({ paymentId: "p1", lotteryId: "L1" });
  });
  it("el PaymentIntent, venga como texto o como objeto", () => {
    expect(paymentIntentId({ payment_intent: "pi_1" } as Stripe.Checkout.Session)).toBe("pi_1");
    expect(paymentIntentId({ payment_intent: { id: "pi_2" } } as Stripe.Checkout.Session)).toBe("pi_2");
    expect(paymentIntentId({ payment_intent: null } as Stripe.Checkout.Session)).toBeNull();
  });
});
