"use client";

import { useState } from "react";
import { padNumber } from "@/lib/lottery";
import type { LotteryDetailDTO } from "@/lib/types";
import { buttonSecondary } from "./ui";

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

interface Check {
  seedOk: boolean;
  hash: string;
  index: number;
  winner: number;
}

/**
 * El sorteo verificable, comprobado en el navegador de quien mira (con
 * Web Crypto), sin confiar en el servidor:
 *   1. el hash de la semilla revelada es el compromiso publicado al crear la lotería;
 *   2. SHA-256(semilla:id:vendidos) módulo la cantidad de vendidos da el ganador.
 */
export default function DrawProof({ lottery }: { lottery: LotteryDetailDTO }) {
  const [check, setCheck] = useState<Check | null>(null);
  const drawn = lottery.status === "drawn" && lottery.seed;
  const message = drawn ? `${lottery.seed}:${lottery.id}:${lottery.soldNumbers.join(",")}` : "";

  async function verify() {
    const seedOk = (await sha256(lottery.seed!)) === lottery.seedHash;
    const hash = await sha256(message);
    const index = Number(BigInt(`0x${hash}`) % BigInt(lottery.soldNumbers.length));
    setCheck({ seedOk, hash, index, winner: lottery.soldNumbers[index] });
  }

  return (
    <section aria-labelledby="verificable" className="rounded-lg border border-line bg-white p-5">
      <h2 id="verificable" className="titulo text-3xl uppercase">Sorteo verificable</h2>
      <p className="mt-1 text-sm text-muted">
        Al crear la lotería se generó una semilla secreta y se publicó su huella (SHA-256). La semilla no se puede cambiar sin que cambie la huella. {drawn ? "Después del sorteo se publicó la semilla:" : "Se publica después del sorteo."}
      </p>
      <dl className="mt-4 space-y-3 text-sm">
        <div>
          <dt className="font-bold">Huella de la semilla (publicada antes de vender)</dt>
          <dd className="break-all font-mono text-xs text-muted">{lottery.seedHash}</dd>
        </div>
        {drawn && (
          <>
            <div>
              <dt className="font-bold">Semilla</dt>
              <dd className="break-all font-mono text-xs text-muted">{lottery.seed}</dd>
            </div>
            <div>
              <dt className="font-bold">Cuenta del sorteo</dt>
              <dd className="text-muted">
                SHA-256 de «semilla:id de la lotería:números vendidos en orden», módulo {lottery.soldNumbers.length} (los vendidos). Ese lugar en la lista es el ganador.
              </dd>
            </div>
          </>
        )}
      </dl>
      {drawn && lottery.soldNumbers.length > 0 && (
        <div className="mt-4">
          <button type="button" onClick={verify} className={buttonSecondary}>
            Comprobar en mi navegador
          </button>
          {check && (
            <ul className="mt-3 space-y-1 text-sm" aria-live="polite">
              <li className={check.seedOk ? "text-ok" : "text-error"}>{check.seedOk ? "✓ La semilla coincide con la huella publicada." : "✗ La semilla NO coincide con la huella."}</li>
              <li className="break-all">
                Hash: <span className="font-mono text-xs">{check.hash}</span>
              </li>
              <li>
                Posición {check.index + 1} de {lottery.soldNumbers.length} →{" "}
                <strong className={check.winner === lottery.winnerNumber ? "text-ok" : "text-error"}>
                  {padNumber(check.winner, lottery.totalNumbers)} {check.winner === lottery.winnerNumber ? "✓ es el número ganador" : "✗ no coincide con el publicado"}
                </strong>
              </li>
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
