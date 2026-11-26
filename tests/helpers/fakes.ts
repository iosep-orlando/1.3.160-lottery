import { vi } from "vitest";
import { memoryDb } from "./memory-db";

// Los mismos índices únicos que crea lib/db.ts.
export const UNIQUE = {
  users: [["email"]],
  magic_links: [["tokenHash"]],
  tickets: [["lotteryId", "number"], ["stripeSessionId"]],
  payments: [["stripeSessionId"]],
};

export function freshDb() {
  return memoryDb(UNIQUE);
}

/** Un Stripe de mentira: sesiones en memoria y devoluciones que se anotan. */
export function fakeStripe() {
  const sessions = new Map<string, { id: string; status: string; payment_status: string; payment_intent: string | null; url: string }>();
  let seq = 0;
  const refunds: { payment_intent: string; idempotencyKey?: string }[] = [];
  const stripe = {
    sessions,
    refunds,
    /** Simula que el jugador pagó en la página de Stripe. */
    pay(id: string) {
      const s = sessions.get(id)!;
      Object.assign(s, { status: "complete", payment_status: "paid", payment_intent: `pi_${id}` });
      return s.payment_intent!;
    },
    checkout: {
      sessions: {
        create: vi.fn(async (params: { success_url: string; metadata: Record<string, string> }) => {
          const id = `cs_test_${++seq}`;
          const s = { id, status: "open", payment_status: "unpaid", payment_intent: null, url: `https://checkout.stripe.test/${id}`, metadata: params.metadata };
          sessions.set(id, s);
          return s;
        }),
        retrieve: vi.fn(async (id: string) => sessions.get(id)),
        expire: vi.fn(async (id: string) => {
          const s = sessions.get(id)!;
          if (s.status !== "open") throw new Error("Solo se puede vencer una sesión abierta");
          s.status = "expired";
          return s;
        }),
      },
    },
  };
  const api = {
    ...stripe,
    refunds: {
      create: vi.fn(async (params: { payment_intent: string }, options?: { idempotencyKey?: string }) => {
        // Con la misma clave de idempotencia, Stripe devuelve la misma devolución.
        const prev = refunds.find((r) => r.idempotencyKey && r.idempotencyKey === options?.idempotencyKey);
        if (!prev) refunds.push({ payment_intent: params.payment_intent, idempotencyKey: options?.idempotencyKey });
        return { id: `re_${refunds.length}` };
      }),
    },
  };
  return Object.assign(api, { refundList: refunds });
}
