"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { api, errorMessage } from "@/lib/fetcher";
import { formatPesos } from "@/lib/money";
import type { PaymentStatus } from "@/lib/types";
import FormError from "./FormError";
import { button } from "./ui";

interface Result {
  status: PaymentStatus;
  number: number;
  lotteryId: string;
  refundReason: string | null;
  amountCents: number;
}

/**
 * Al volver de Stripe: pregunta cómo quedó el pago hasta que se resuelve.
 * El boleto lo crea el webhook (o esta misma consulta, si el webhook se
 * demora): la URL de vuelta sola no prueba nada.
 */
export default function CheckoutResult() {
  const sessionId = useSearchParams().get("session_id") ?? "";
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tries, setTries] = useState(0);

  useEffect(() => {
    let cancelled = false;
    api<{ payment: Result }>(`/api/checkout/verify?session_id=${encodeURIComponent(sessionId)}`)
      .then(({ payment }) => {
        if (cancelled) return;
        setResult(payment);
        if (payment.status === "pending" && tries < 15) setTimeout(() => setTries((t) => t + 1), 2000);
      })
      .catch((err) => !cancelled && setError(errorMessage(err)));
    return () => {
      cancelled = true;
    };
  }, [sessionId, tries]);

  if (error) return <FormError message={error} />;
  if (!result || result.status === "pending") {
    return (
      <p role="status" className="text-lg text-muted">
        {tries >= 15 ? "Stripe todavía no confirmó el pago. Lo vas a ver en Mis boletos apenas llegue." : "Esperando la confirmación de Stripe…"}
      </p>
    );
  }
  if (result.status === "paid") {
    return (
      <div role="status">
        <p className="titulo text-5xl uppercase text-ok">¡El número {result.number} es tuyo!</p>
        <p className="mt-3 text-lg">Pagaste {formatPesos(result.amountCents)}. Te mandamos el boleto por mail.</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href="/mis-boletos" className={button}>Ver mis boletos</Link>
          <Link href={`/loterias/${result.lotteryId}`} className="self-center font-bold text-inst hover:underline">Volver a la lotería</Link>
        </div>
      </div>
    );
  }
  return (
    <div role="status">
      <p className="titulo text-5xl uppercase text-sello">Te devolvimos el pago</p>
      <p className="mt-3 text-lg">{result.refundReason}</p>
      <div className="mt-6">
        <Link href={`/loterias/${result.lotteryId}`} className={button}>Elegir otro número</Link>
      </div>
    </div>
  );
}
