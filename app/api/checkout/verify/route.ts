import { ApiError, handle } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { confirmPayment, findMyPayment } from "@/lib/store/payments";
import { getStripe, paymentIntentId } from "@/lib/stripe";

// La página de éxito pregunta acá cómo quedó el pago. Se consulta la sesión
// a Stripe (no se cree lo que diga la URL) y, si está pagada y el webhook
// todavía no llegó, se confirma desde acá. Si llegan los dos, solo uno
// crea el boleto.
export const GET = handle(async (request: Request) => {
  const caller = await requireUser();
  const sessionId = new URL(request.url).searchParams.get("session_id") ?? "";
  if (!sessionId.startsWith("cs_")) throw new ApiError(400, "Falta session_id.");
  let payment = await findMyPayment(caller, sessionId);
  if (payment.status === "pending") {
    let session;
    try {
      session = await getStripe().checkout.sessions.retrieve(sessionId);
    } catch {
      throw new ApiError(502, "No pudimos consultar el pago en Stripe. Recargá en un momento.");
    }
    const intent = paymentIntentId(session);
    if (session.payment_status === "paid" && intent) payment = (await confirmPayment(sessionId, intent)) ?? payment;
  }
  return Response.json({
    payment: { status: payment.status, number: payment.number, lotteryId: payment.lotteryId.toString(), refundReason: payment.refundReason, amountCents: payment.amountCents },
  });
});
