import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import AdminActions from "@/components/AdminActions";
import Ball from "@/components/Ball";
import { ApiError } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { formatCbu } from "@/lib/cbu";
import { collections } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { canDraw, padNumber } from "@/lib/lottery";
import { formatPesos } from "@/lib/money";
import { adminTickets, getLotteryDetail, getLotteryDoc } from "@/lib/store/lotteries";

export const metadata: Metadata = { title: "Lotería" };

// (El layout ya comprobó que es admin.)
export default async function AdminLotteryPage({ params }: PageProps<"/admin/loterias/[id]">) {
  await connection();
  const { id } = await params;
  const caller = await requireAdmin();
  const lottery = await getLotteryDetail(id, caller).catch((e) => {
    if (e instanceof ApiError && e.status === 404) notFound();
    throw e;
  });
  const tickets = await adminTickets(id);
  const doc = await getLotteryDoc(id);
  const winner = doc.winnerId ? await (await collections()).users.findOne({ _id: doc.winnerId }) : null;

  return (
    <>
      <Link href="/admin" className="text-sm font-bold text-inst hover:underline">← Administración</Link>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="titulo text-6xl uppercase">{lottery.name}</h1>
          <p className="text-muted">
            Sorteo {formatDateTime(lottery.closesAt)} · venta hasta {formatDateTime(lottery.salesCloseAt)} · {lottery.totalNumbers} números
          </p>
        </div>
        <Link href={`/loterias/${lottery.id}`} className="font-bold text-inst hover:underline">Ver la página pública</Link>
      </div>

      <dl className="mt-6 grid gap-4 sm:grid-cols-4">
        {[
          ["Boleto", formatPesos(lottery.ticketPriceCents)],
          ["Premio", formatPesos(lottery.prizeCents)],
          ["Vendidos", `${lottery.soldCount} / ${lottery.totalNumbers}`],
          ["Recaudado", formatPesos(lottery.soldCount * lottery.ticketPriceCents)],
        ].map(([k, v]) => (
          <div key={k} className="rounded-lg border border-line bg-white px-4 py-3">
            <dt className="text-sm text-muted">{k}</dt>
            <dd className="titulo text-4xl tabular">{v}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[1.6fr_1fr]">
        <section aria-labelledby="boletos" className="rounded-lg border border-line bg-white">
          <h2 id="boletos" className="titulo px-4 pt-4 text-3xl uppercase">Boletos vendidos</h2>
          {tickets.length === 0 ? (
            <p className="px-4 pb-4 pt-2 text-muted">Todavía no se vendió ninguno.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="mt-2 w-full text-left text-sm">
                <thead className="border-y border-line bg-hoja text-muted">
                  <tr>
                    <th className="px-4 py-2">Número</th>
                    <th className="px-4 py-2">Jugador</th>
                    <th className="px-4 py-2">Pagado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {tickets.map((t) => (
                    <tr key={t.number} className={t.number === lottery.winnerNumber ? "bg-ok/5" : ""}>
                      <td className="px-4 py-2">
                        <Ball n={t.number} total={lottery.totalNumbers} size={2} className={t.number === lottery.winnerNumber ? "bolilla-ganadora" : ""} />
                      </td>
                      <td className="px-4 py-2">
                        <span className="font-bold">{t.name}</span> <span className="text-muted">{t.email}</span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-2">{formatDateTime(t.paidAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <div className="space-y-6">
          {lottery.status === "drawn" && (
            <section className="rounded-lg border border-line bg-white p-5">
              <h2 className="titulo text-3xl uppercase">Resultado</h2>
              {lottery.winnerNumber === null ? (
                <p className="mt-2 text-muted">Sin boletos vendidos: quedó sin ganador.</p>
              ) : (
                <div className="mt-3 flex items-center gap-4">
                  <Ball n={lottery.winnerNumber} total={lottery.totalNumbers} size={4} className="bolilla-ganadora" />
                  <p>
                    Salió el <strong>{padNumber(lottery.winnerNumber, lottery.totalNumbers)}</strong>: {winner?.name} ({lottery.winnerEmail}).
                  </p>
                </div>
              )}
            </section>
          )}
          <AdminActions lottery={lottery} ready={canDraw(doc, new Date())} winnerCbu={winner?.cbu ? formatCbu(winner.cbu) : null} winnerName={winner?.name ?? null} />
        </div>
      </div>
    </>
  );
}
