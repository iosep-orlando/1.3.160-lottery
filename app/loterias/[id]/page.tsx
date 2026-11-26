import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import Ball from "@/components/Ball";
import Countdown from "@/components/Countdown";
import DrawProof from "@/components/DrawProof";
import NumberPicker from "@/components/NumberPicker";
import { ApiError } from "@/lib/api";
import { AuthError, requireUser } from "@/lib/auth";
import { formatDateTime } from "@/lib/format";
import { padNumber } from "@/lib/lottery";
import { formatPesos } from "@/lib/money";
import { getLotteryDetail } from "@/lib/store/lotteries";

export const metadata: Metadata = { title: "Lotería" };

export default function LotteryPage(props: PageProps<"/loterias/[id]">) {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8">
      <Link href="/" className="text-sm font-bold text-inst hover:underline">← Todas las loterías</Link>
      <Suspense fallback={<p className="mt-6 text-muted">Cargando…</p>}>
        <Detail {...props} />
      </Suspense>
    </main>
  );
}

async function Detail({ params, searchParams }: PageProps<"/loterias/[id]">) {
  await connection(); // la lotería (y la hora) se leen en cada pedido
  const { id } = await params;
  const sp = await searchParams;
  const caller = await requireUser().catch((e) => {
    if (e instanceof AuthError) return null;
    throw e;
  });
  const lottery = await getLotteryDetail(id, caller).catch((e) => {
    if (e instanceof ApiError && e.status === 404) notFound();
    throw e;
  });
  const n = Number(sp.n);
  const drawn = lottery.status === "drawn";

  return (
    <>
      {sp.cancelado === "1" && (
        <p role="status" className="mt-4 rounded-md border border-line bg-white px-4 py-3">
          Cancelaste el pago: no se cobró nada y el número no quedó reservado.
        </p>
      )}
      <div className="mt-4 grid items-start gap-8 lg:grid-cols-[1fr_1.4fr]">
        <div className="space-y-6">
          <header>
            <h1 className="titulo text-6xl uppercase">{lottery.name}</h1>
            <p className="mt-2 text-muted">Sorteo el {formatDateTime(lottery.closesAt)} (hora argentina)</p>
          </header>
          <dl className="boleto grid grid-cols-2 gap-4 bg-white px-7 py-5 ring-1 ring-line">
            <div className="col-span-2">
              <dt className="text-sm text-muted">Premio</dt>
              <dd className="titulo text-6xl text-inst tabular">{formatPesos(lottery.prizeCents)}</dd>
            </div>
            <div>
              <dt className="text-sm text-muted">Boleto</dt>
              <dd className="text-xl font-bold tabular">{formatPesos(lottery.ticketPriceCents)}</dd>
            </div>
            <div>
              <dt className="text-sm text-muted">Vendidos</dt>
              <dd className="text-xl font-bold tabular">
                {lottery.soldCount} / {lottery.totalNumbers}
              </dd>
            </div>
            <div className="col-span-2 border-t border-dashed border-line pt-3 text-sm">
              {lottery.status === "open" ? (
                <>
                  <strong>
                    <Countdown until={lottery.salesCloseAt} prefix="La venta cierra en" done="La venta cerró" />
                  </strong>
                  <span className="text-muted"> · a las {formatDateTime(lottery.salesCloseAt)}, 10 minutos antes del sorteo</span>
                </>
              ) : drawn ? (
                <span>Sorteada el {formatDateTime(lottery.drawnAt)}</span>
              ) : (
                <span>La venta cerró a las {formatDateTime(lottery.salesCloseAt)}. Esperando el sorteo.</span>
              )}
            </div>
          </dl>

          {drawn && (
            <section aria-labelledby="resultado" className="rounded-lg border border-line bg-white p-5 text-center">
              <h2 id="resultado" className="titulo text-3xl uppercase">Salió el</h2>
              <div className="mt-4 flex justify-center">
                <Ball n={lottery.winnerNumber} total={lottery.totalNumbers} size={8} className="bolilla-rueda" />
              </div>
              {lottery.winnerNumber === null ? (
                <p className="mt-3 text-muted">No se vendió ningún boleto: la lotería quedó sin ganador.</p>
              ) : lottery.payout ? (
                <p className="mt-3 text-ok">
                  Premio transferido el {formatDateTime(lottery.payout.at)} a la cuenta {lottery.payout.cbu} (operación {lottery.payout.reference}).
                </p>
              ) : (
                <p className="mt-3 text-muted">El premio se transfiere al CBU/CVU del ganador.</p>
              )}
            </section>
          )}
        </div>

        <div className="space-y-6">
          {lottery.status === "open" ? (
            <NumberPicker lottery={lottery} initial={Number.isInteger(n) ? n : null} />
          ) : (
            <section className="rounded-lg border border-line bg-white p-5">
              <h2 className="titulo text-3xl uppercase">Números vendidos</h2>
              <div className="mt-4 flex flex-wrap gap-2">
                {lottery.soldNumbers.length === 0 && <p className="text-muted">Ninguno.</p>}
                {lottery.soldNumbers.map((s) => (
                  <Ball key={s} n={s} total={lottery.totalNumbers} size={2.5} className={s === lottery.winnerNumber ? "bolilla-ganadora" : ""} label={s === lottery.winnerNumber ? `${padNumber(s, lottery.totalNumbers)}, el ganador` : undefined} />
                ))}
              </div>
            </section>
          )}
          <DrawProof lottery={lottery} />
        </div>
      </div>
    </>
  );
}
