import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import LotteryForm from "@/components/LotteryForm";
import { formatDateTime } from "@/lib/format";
import { formatPesos } from "@/lib/money";
import { listAdmin } from "@/lib/store/lotteries";
import type { LotteryStatus } from "@/lib/types";

export const metadata: Metadata = { title: "Administración" };

const STATUS: Record<LotteryStatus, { label: string; cls: string }> = {
  open: { label: "En venta", cls: "bg-ok/10 text-ok" },
  closed: { label: "Venta cerrada", cls: "bg-sello/10 text-sello" },
  drawn: { label: "Sorteada", cls: "bg-hoja text-muted" },
};

// (El layout ya comprobó que es admin.)
export default async function AdminPage() {
  await connection();
  const lotteries = await listAdmin();
  return (
    <>
      <h1 className="titulo text-6xl uppercase">Administración</h1>
      <div className="mt-6 grid items-start gap-8 lg:grid-cols-[1.6fr_1fr]">
        <section aria-labelledby="todas">
          <h2 id="todas" className="titulo text-3xl uppercase">Loterías</h2>
          {lotteries.length === 0 ? (
            <p className="mt-3 text-muted">Todavía no hay loterías. Creá la primera con el formulario.</p>
          ) : (
            <div className="mt-3 overflow-x-auto rounded-lg border border-line bg-white">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-line bg-hoja text-muted">
                  <tr>
                    <th className="px-3 py-2">Nombre</th>
                    <th className="px-3 py-2">Sorteo</th>
                    <th className="px-3 py-2 text-right">Vendidos</th>
                    <th className="px-3 py-2 text-right">Recaudado</th>
                    <th className="px-3 py-2">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {lotteries.map((l) => {
                    const toDraw = l.status === "closed" && new Date(l.closesAt) <= new Date();
                    return (
                      <tr key={l.id}>
                        <td className="px-3 py-2 font-bold">
                          <Link href={`/admin/loterias/${l.id}`} className="text-inst hover:underline">{l.name}</Link>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2">{formatDateTime(l.closesAt)}</td>
                        <td className="px-3 py-2 text-right tabular">{l.soldCount} / {l.totalNumbers}</td>
                        <td className="px-3 py-2 text-right tabular">{formatPesos(l.soldCount * l.ticketPriceCents)}</td>
                        <td className="px-3 py-2">
                          <span className={`rounded px-2 py-0.5 text-xs font-bold ${toDraw ? "bg-alerta/10 text-alerta" : STATUS[l.status].cls}`}>
                            {toDraw ? "Para sortear" : STATUS[l.status].label}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <LotteryForm />
      </div>
    </>
  );
}
