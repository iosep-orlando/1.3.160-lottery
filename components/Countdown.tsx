"use client";

import { timeLeft } from "@/lib/lottery";
import { useNow } from "@/lib/use-now";

/**
 * Cuánto falta para que cierre la venta. Es solo para mostrar: la regla de
 * los 10 minutos la aplica el servidor al crear el pago.
 */
export default function Countdown({ until, done, prefix }: { until: string; done: string; prefix: string }) {
  const now = useNow();
  if (now === null) return <span>&nbsp;</span>;
  const ms = new Date(until).getTime() - now;
  return <span>{ms > 0 ? `${prefix} ${timeLeft(ms)}` : done}</span>;
}
