import Link from "next/link";
import { formatDateTime } from "@/lib/format";
import { formatPesos } from "@/lib/money";
import type { LotteryDTO } from "@/lib/types";
import Countdown from "./Countdown";

/** Una lotería en venta, con forma de boleto. */
export default function LotteryCard({ lottery }: { lottery: LotteryDTO }) {
  const open = lottery.status === "open";
  const pct = Math.round((lottery.soldCount / lottery.totalNumbers) * 100);
  return (
    <Link href={`/loterias/${lottery.id}`} className="boleto group block bg-white px-7 py-5 shadow-sm ring-1 ring-line transition hover:ring-inst">
      <div className="flex items-start justify-between gap-4">
        <h3 className="titulo text-3xl uppercase group-hover:text-inst">{lottery.name}</h3>
        <span className={`shrink-0 rounded px-2 py-0.5 text-xs font-bold ${open ? "bg-ok/10 text-ok" : "bg-sello/10 text-sello"}`}>
          {open ? "En venta" : "Venta cerrada"}
        </span>
      </div>
      <p className="mt-3 text-sm text-muted">Premio</p>
      <p className="titulo text-5xl text-inst tabular">{formatPesos(lottery.prizeCents)}</p>
      <div className="mt-4 border-t border-dashed border-line pt-3 text-sm">
        <div className="flex flex-wrap justify-between gap-x-4 gap-y-1">
          <span>
            Boleto <strong className="tabular">{formatPesos(lottery.ticketPriceCents)}</strong>
          </span>
          <span className="text-muted">Sorteo {formatDateTime(lottery.closesAt)}</span>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-hoja" aria-hidden="true">
          <div className="h-full rounded-full bg-madera-borde" style={{ width: `${pct}%` }} />
        </div>
        <div className="mt-1 flex flex-wrap justify-between gap-x-4 text-xs text-muted">
          <span className="tabular">
            {lottery.soldCount} de {lottery.totalNumbers} números vendidos
          </span>
          <span className={open ? "font-bold text-tinta" : ""}>
            {open ? <Countdown until={lottery.salesCloseAt} prefix="Cierra en" done="Venta cerrada" /> : "Esperando el sorteo"}
          </span>
        </div>
      </div>
    </Link>
  );
}
