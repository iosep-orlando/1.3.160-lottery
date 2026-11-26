import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import Ball from "@/components/Ball";
import { button } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { padNumber } from "@/lib/lottery";
import { formatPesos } from "@/lib/money";
import { pageUser } from "@/lib/page-auth";
import { listMyPurchases } from "@/lib/store/payments";
import type { PurchaseDTO } from "@/lib/types";

export const metadata: Metadata = { title: "Mis boletos" };

export default function MyTicketsPage() {
  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-8">
      <h1 className="titulo text-6xl uppercase">Mis boletos</h1>
      <Suspense fallback={<p className="mt-6 text-muted">Cargando…</p>}>
        <List />
      </Suspense>
    </main>
  );
}

// La consulta lleva el userId de la sesión: cada uno ve solo lo suyo.
async function List() {
  const caller = await pageUser("/mis-boletos");
  const purchases = await listMyPurchases(caller);
  if (purchases.length === 0) {
    return (
      <section className="mt-6 rounded-lg border border-line bg-white p-6">
        <p className="text-lg">Todavía no compraste ningún boleto.</p>
        <Link href="/#en-venta" className={`${button} mt-4`}>Ver las loterías en venta</Link>
      </section>
    );
  }
  return (
    <ul className="mt-6 space-y-3">
      {purchases.map((p) => (
        <li key={p.id} className="boleto flex flex-wrap items-center gap-5 bg-white px-7 py-4 ring-1 ring-line">
          <Ball n={p.number} total={p.lottery.totalNumbers} size={3} className={p.won ? "bolilla-ganadora" : ""} />
          <div className="min-w-0 flex-1">
            <Link href={`/loterias/${p.lotteryId}`} className="text-lg font-bold hover:text-inst">{p.lotteryName}</Link>
            <p className="text-sm text-muted">
              {formatPesos(p.amountCents)} · comprado el {formatDateTime(p.createdAt)}
            </p>
          </div>
          <Status p={p} />
        </li>
      ))}
    </ul>
  );
}

function Status({ p }: { p: PurchaseDTO }) {
  const l = p.lottery;
  const box = "max-w-xs text-sm";
  if (p.status === "pending") return <p className={`${box} text-muted`}>Pago en proceso en Stripe.</p>;
  if (p.status === "refunded") return <p className={`${box} text-sello`}><strong>Devuelto.</strong> {p.refundReason}</p>;
  if (l.status !== "drawn") return <p className={box}><strong>En juego.</strong> Sorteo el {formatDateTime(l.closesAt)}.</p>;
  if (p.won) {
    return (
      <p className={`${box} text-ok`}>
        <strong>¡Ganaste!</strong>{" "}
        {l.payout ? `Premio transferido el ${formatDateTime(l.payout.at)} (operación ${l.payout.reference}).` : "Te vamos a transferir el premio a tu CBU/CVU."}
      </p>
    );
  }
  return <p className={`${box} text-muted`}>No salió. Ganó el {l.winnerNumber === null ? "—" : padNumber(l.winnerNumber, l.totalNumbers)}.</p>;
}
