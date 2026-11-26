"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { api, errorMessage } from "@/lib/fetcher";
import { useGlobal } from "@/lib/context/GlobalContext";
import { padNumber, randomFreeNumber } from "@/lib/lottery";
import { formatPesos } from "@/lib/money";
import type { LotteryDetailDTO } from "@/lib/types";
import FormError from "./FormError";
import { button, buttonSecondary } from "./ui";

/**
 * La grilla: libres, vendidos y el elegido. «Comprar» pide al servidor la
 * sesión de Stripe y lleva a pagar. Que un número se vea libre acá no lo
 * reserva: lo decide el servidor al confirmar el pago.
 */
export default function NumberPicker({ lottery, initial }: { lottery: LotteryDetailDTO; initial: number | null }) {
  const { me } = useGlobal();
  const sold = useMemo(() => new Set(lottery.soldNumbers), [lottery.soldNumbers]);
  const [picked, setPicked] = useState<number | null>(initial && !sold.has(initial) ? initial : null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const free = lottery.totalNumbers - sold.size;
  const here = `/loterias/${lottery.id}${picked ? `?n=${picked}` : ""}`;

  async function buy() {
    if (!picked) return;
    setPending(true);
    setError(null);
    try {
      const { url } = await api<{ url: string }>(`/api/lotteries/${lottery.id}/checkout`, { method: "POST", json: { number: picked } });
      window.location.href = url; // a la página de pago de Stripe
    } catch (err) {
      setError(errorMessage(err));
      setPending(false);
    }
  }

  return (
    <section aria-labelledby="elegir" className="rounded-lg border border-line bg-white p-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="elegir" className="titulo text-3xl uppercase">Elegí tu número</h2>
          <p className="text-sm text-muted">
            Quedan {free} de {lottery.totalNumbers} libres. Los tachados ya se vendieron.
          </p>
        </div>
        <button type="button" className={buttonSecondary} disabled={free === 0} onClick={() => setPicked(randomFreeNumber(lottery.totalNumbers, sold))}>
          Elegime uno
        </button>
      </div>

      <div role="group" aria-label="Números" className="mt-4 grid max-h-[26rem] grid-cols-[repeat(auto-fill,minmax(2.75rem,1fr))] justify-items-center gap-2 overflow-y-auto p-1">
        {Array.from({ length: lottery.totalNumbers }, (_, i) => i + 1).map((n) => {
          const isSold = sold.has(n);
          const label = padNumber(n, lottery.totalNumbers);
          return (
            <button
              key={n}
              type="button"
              disabled={isSold}
              aria-pressed={picked === n}
              aria-label={isSold ? `${label}, vendido` : `Número ${label}`}
              onClick={() => setPicked(n)}
              className={`bolilla transition ${isSold ? "bolilla-vendida cursor-not-allowed" : picked === n ? "bolilla-elegida" : "bolilla-libre cursor-pointer"}`}
            >
              {label}
            </button>
          );
        })}
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-dashed border-line pt-4">
        <p aria-live="polite" className="text-lg">
          {picked ? (
            <>
              Número <strong className="titulo text-3xl text-inst">{padNumber(picked, lottery.totalNumbers)}</strong> · {formatPesos(lottery.ticketPriceCents)}
            </>
          ) : (
            <span className="text-muted">Tocá un número libre.</span>
          )}
        </p>
        {!me ? (
          <Link href={`/login?next=${encodeURIComponent(here)}`} className={button}>
            Ingresá para comprar
          </Link>
        ) : me.role === "admin" ? (
          <p className="text-sm text-muted">El admin organiza el sorteo: no compra boletos.</p>
        ) : !me.hasCbu ? (
          <Link href={`/perfil?next=${encodeURIComponent(here)}`} className={button}>
            Cargá tu CBU para jugar
          </Link>
        ) : (
          <button type="button" className={button} disabled={!picked || pending} onClick={buy}>
            {pending ? "Yendo a pagar…" : "Comprar y pagar"}
          </button>
        )}
      </div>
      <div className="mt-3">
        <FormError message={error} />
      </div>
    </section>
  );
}
