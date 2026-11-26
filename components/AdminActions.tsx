"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { api, errorMessage } from "@/lib/fetcher";
import { formatCbu } from "@/lib/cbu";
import { formatPesos } from "@/lib/money";
import type { LotteryDTO } from "@/lib/types";
import FormError from "./FormError";
import { button, input, label } from "./ui";

/** Sortear (a la hora del cierre: `ready` lo calcula el servidor) y, después, registrar la transferencia del premio. */
export default function AdminActions({ lottery, ready, winnerCbu, winnerName }: { lottery: LotteryDTO; ready: boolean; winnerCbu: string | null; winnerName: string | null }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reference, setReference] = useState("");

  async function run(fn: () => Promise<unknown>) {
    setPending(true);
    setError(null);
    try {
      await fn();
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPending(false);
    }
  }

  if (lottery.status !== "drawn") {
    return (
      <section className="rounded-lg border border-line bg-white p-5">
        <h2 className="titulo text-3xl uppercase">Sorteo</h2>
        <p className="mt-1 text-sm text-muted">
          {ready
            ? "Ya es la hora. Al sortear se cierran en Stripe los pagos que quedaron a medias, y el ganador sale de la semilla comprometida."
            : "Se habilita a la hora del sorteo. La venta cierra sola 10 minutos antes."}
        </p>
        <FormError message={error} />
        <button
          type="button"
          disabled={pending || !ready}
          onClick={() => confirm("¿Sortear ahora? No se puede deshacer.") && run(() => api(`/api/lotteries/${lottery.id}/draw`, { method: "POST" }))}
          className={`${button} mt-3`}
        >
          {pending ? "Sorteando…" : "Sortear"}
        </button>
      </section>
    );
  }

  if (lottery.winnerNumber === null) return null;
  if (lottery.payout) {
    return (
      <section className="rounded-lg border border-ok/30 bg-ok/5 p-5">
        <h2 className="titulo text-3xl uppercase text-ok">Premio transferido</h2>
        <p className="mt-1">
          {formatPesos(lottery.prizeCents)} a {lottery.payout.holder}, cuenta <span className="whitespace-nowrap font-mono">{formatCbu(lottery.payout.cbu)}</span>. Operación {lottery.payout.reference}.
        </p>
      </section>
    );
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void run(() => api(`/api/lotteries/${lottery.id}/payout`, { method: "POST", json: { reference } }));
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-lg border border-line bg-white p-5" aria-labelledby="pago">
      <h2 id="pago" className="titulo text-3xl uppercase">Pagar el premio</h2>
      {winnerCbu ? (
        <p className="text-sm">
          Transferí <strong>{formatPesos(lottery.prizeCents)}</strong> desde el banco a <strong>{winnerName}</strong>, cuenta <strong className="font-mono">{winnerCbu}</strong>, y anotá acá el número de operación.
        </p>
      ) : (
        <p className="text-sm text-alerta">El ganador todavía no cargó su CBU/CVU.</p>
      )}
      <div>
        <label htmlFor="ref" className={label}>Número de operación</label>
        <input id="ref" required maxLength={60} value={reference} onChange={(e) => setReference(e.target.value)} className={input} />
      </div>
      <FormError message={error} />
      <button type="submit" disabled={pending || !winnerCbu} className={button}>{pending ? "Guardando…" : "Registrar la transferencia"}</button>
    </form>
  );
}
