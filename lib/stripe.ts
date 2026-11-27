import Stripe from "stripe";

// ---------------------------------------------------------------------------
// Stripe: el cliente de la API y cómo se arma la sesión de Checkout de un
// boleto. Se cobra en pesos (ARS), en centavos, igual que guardamos todo.
// ---------------------------------------------------------------------------

let client: Stripe | undefined;

/**
 * Se crea al primer uso y no al importar el módulo: así `next build` funciona
 * sin STRIPE_SECRET_KEY (no la necesita para compilar).
 */
export function getStripe(): Stripe {
  if (!client) {
    const key = process.env.STRIPE_SECRET_KEY;
    if (!key) throw new Error('Falta la variable de entorno "STRIPE_SECRET_KEY"');
    client = new Stripe(key);
  }
  return client;
}

/**
 * Para pagar: 31 minutos. Stripe exige que una sesión dure AL MENOS 30
 * minutos desde que la recibe; con 30 justos, los milisegundos que tarda el
 * pedido (y el redondeo al segundo) a veces la dejaban en 29:59 y Stripe la
 * rechazaba. El minuto de más es el margen.
 */
export const CHECKOUT_TTL_SECONDS = 31 * 60;

export interface TicketCheckoutInput {
  paymentId: string;
  lotteryId: string;
  lotteryName: string;
  numberLabel: string;
  amountCents: number;
  email: string;
  origin: string;
  now: Date;
}

export function ticketSessionParams(input: TicketCheckoutInput): Stripe.Checkout.SessionCreateParams {
  const { paymentId, lotteryId, origin } = input;
  return {
    mode: "payment",
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: "ars",
          // El precio sale de la base, nunca del navegador.
          unit_amount: input.amountCents,
          product_data: { name: `Boleto N.º ${input.numberLabel} · ${input.lotteryName}` },
        },
      },
    ],
    customer_email: input.email,
    // Para encontrar el pago desde la sesión, venga del webhook o de la página de éxito.
    client_reference_id: paymentId,
    metadata: { paymentId, lotteryId },
    locale: "es-419",
    // {CHECKOUT_SESSION_ID} lo reemplaza Stripe al volver.
    success_url: `${origin}/checkout/exito?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/loterias/${lotteryId}?cancelado=1`,
    expires_at: Math.floor(input.now.getTime() / 1000) + CHECKOUT_TTL_SECONDS,
  };
}

/** El id del PaymentIntent de una sesión (viene como texto u objeto expandido). */
export function paymentIntentId(session: Stripe.Checkout.Session): string | null {
  const pi = session.payment_intent;
  if (!pi) return null;
  return typeof pi === "string" ? pi : pi.id;
}
