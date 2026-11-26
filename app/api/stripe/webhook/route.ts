import type Stripe from "stripe";
import { jsonError } from "@/lib/api";
import { confirmPayment, expirePayment } from "@/lib/store/payments";
import { getStripe, paymentIntentId } from "@/lib/stripe";

// Stripe avisa aquí de lo que pasa con los pagos. Cualquiera puede hacer un
// POST a esta URL, así que lo primero es comprobar la firma con
// STRIPE_WEBHOOK_SECRET: sin firma válida, no se crea ningún boleto.
//
// La firma se calcula sobre el cuerpo exacto, byte a byte: por eso se lee
// como texto y no con request.json().
export async function POST(request: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) return jsonError(500, 'Falta la variable de entorno "STRIPE_WEBHOOK_SECRET".');
  const signature = request.headers.get("stripe-signature");
  if (!signature) return jsonError(400, "Falta la firma de Stripe.");

  let event: Stripe.Event;
  try {
    event = getStripe().webhooks.constructEvent(await request.text(), signature, secret);
  } catch {
    return jsonError(400, "Firma de Stripe inválida.");
  }

  try {
    switch (event.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded": {
        const session = event.data.object;
        const intent = paymentIntentId(session);
        if (session.payment_status === "paid" && intent) await confirmPayment(session.id, intent);
        break;
      }
      case "checkout.session.expired":
      case "checkout.session.async_payment_failed":
        await expirePayment(event.data.object.id);
        break;
      default:
        break; // otros eventos no interesan; 200 igual, para que Stripe no reintente
    }
  } catch (error) {
    // Un 500 hace que Stripe reintente más tarde (por ejemplo, si falló una devolución).
    console.error("Webhook de Stripe", error);
    return jsonError(500, "No se pudo procesar el evento.");
  }
  return Response.json({ received: true });
}
