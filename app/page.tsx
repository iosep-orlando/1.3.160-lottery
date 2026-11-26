import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import Ball from "@/components/Ball";
import LotteryCard from "@/components/LotteryCard";
import { formatDateTime } from "@/lib/format";
import { padNumber } from "@/lib/lottery";
import { formatPesos } from "@/lib/money";
import { listPublic } from "@/lib/store/lotteries";
import type { LotteryDTO } from "@/lib/types";

// La portada pública. Lo primero que se ve es lo más reconocible de una
// lotería: la bolilla que acaba de salir del bolillero, con el último
// número sorteado.
export default function HomePage() {
  return (
    <Suspense fallback={<div className="mx-auto max-w-6xl px-4 py-16 text-muted">Cargando las loterías…</div>}>
      <Home />
    </Suspense>
  );
}

async function Home() {
  await connection(); // las loterías se leen en cada visita
  const { active, drawn } = await listPublic();
  const last = drawn.find((l) => l.winnerNumber !== null) ?? null;
  const open = active.filter((l) => l.status === "open");
  const closed = active.filter((l) => l.status === "closed");

  return (
    <main className="overflow-x-clip">
      <section className="border-b border-line bg-white">
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-12 md:grid-cols-[1.3fr_1fr] md:py-16">
          <div>
            <h1 className="titulo text-6xl uppercase sm:text-7xl">
              Elegí tu número.
              <br />
              <span className="text-inst">La bolilla decide.</span>
            </h1>
            <p className="mt-5 max-w-xl text-lg text-muted">
              Cada lotería tiene sus números, su precio y su premio. Elegís uno libre, pagás con tarjeta y queda a tu nombre. El sorteo se puede comprobar: publicamos de antemano con qué se va a sortear.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <a href="#en-venta" className="rounded-md bg-inst px-5 py-3 text-lg font-bold text-inst-text hover:brightness-110">
                Ver las loterías en venta
              </a>
            </div>
          </div>
          <LastResult lottery={last} />
        </div>
      </section>

      <section id="en-venta" className="mx-auto max-w-6xl scroll-mt-4 px-4 py-12">
        <h2 className="titulo text-4xl uppercase">En venta</h2>
        {open.length === 0 ? (
          <p className="mt-4 text-muted">Ahora no hay loterías en venta. Volvé pronto: el admin publica sorteos nuevos.</p>
        ) : (
          <div className="mt-6 grid gap-6 md:grid-cols-2">
            {open.map((l) => (
              <LotteryCard key={l.id} lottery={l} />
            ))}
          </div>
        )}
        {closed.length > 0 && (
          <>
            <h2 className="titulo mt-12 text-3xl uppercase">Por sortear</h2>
            <p className="mt-1 text-sm text-muted">La venta cierra 10 minutos antes del sorteo.</p>
            <div className="mt-4 grid gap-6 md:grid-cols-2">
              {closed.map((l) => (
                <LotteryCard key={l.id} lottery={l} />
              ))}
            </div>
          </>
        )}
      </section>

      <section className="border-y border-line bg-white">
        <div className="mx-auto max-w-6xl px-4 py-12">
          <h2 className="titulo text-4xl uppercase">Cómo se juega</h2>
          <ol className="mt-6 grid gap-8 md:grid-cols-3">
            {PASOS.map((p, i) => (
              <li key={p.t} className="flex gap-4">
                <Ball n={i + 1} total={9} size={2.5} />
                <div>
                  <h3 className="text-lg font-bold">{p.t}</h3>
                  <p className="mt-1 text-muted">{p.d}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {drawn.length > 0 && (
        <section className="mx-auto max-w-6xl px-4 py-12">
          <h2 className="titulo text-4xl uppercase">Últimos resultados</h2>
          <ul className="mt-6 divide-y divide-line rounded-lg border border-line bg-white">
            {drawn.map((l) => (
              <li key={l.id}>
                <Link href={`/loterias/${l.id}`} className="flex flex-wrap items-center gap-4 px-4 py-3 hover:bg-hoja">
                  <Ball n={l.winnerNumber} total={l.totalNumbers} size={2.25} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-bold">{l.name}</span>
                    <span className="text-sm text-muted">
                      Sorteada el {formatDateTime(l.drawnAt)} · premio {formatPesos(l.prizeCents)}
                    </span>
                  </span>
                  <span className="text-sm font-bold text-inst">{l.winnerNumber === null ? "Sin boletos vendidos" : "Comprobar el sorteo"}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}

const PASOS = [
  { t: "Elegís un número libre", d: "En la grilla de la lotería, o con «Elegime uno». Antes cargás tu CBU o CVU para cobrar si ganás." },
  { t: "Pagás con tarjeta", d: "En la página de Stripe. El boleto es tuyo cuando Stripe confirma el pago; si alguien te ganó de mano el número, te devolvemos la plata sola." },
  { t: "Sale la bolilla", d: "A la hora del sorteo. Te avisamos por mail, y cualquiera puede comprobar que el número no se eligió a dedo." },
];

function LastResult({ lottery }: { lottery: LotteryDTO | null }) {
  return (
    <div className="flex flex-col items-center text-center md:items-end md:text-right">
      <div className="relative">
        <Ball n={lottery?.winnerNumber ?? null} total={lottery?.totalNumbers ?? 99} size={11} className="bolilla-rueda" label={lottery ? `Último número sorteado: ${padNumber(lottery.winnerNumber!, lottery.totalNumbers)}` : "Todavía no hubo sorteos"} />
      </div>
      <p className="mt-4 text-sm text-muted">{lottery ? "El último número que salió" : "Todavía no hubo sorteos"}</p>
      {lottery && (
        <Link href={`/loterias/${lottery.id}`} className="font-bold text-inst hover:underline">
          {lottery.name}, {formatDateTime(lottery.drawnAt)}
        </Link>
      )}
    </div>
  );
}
