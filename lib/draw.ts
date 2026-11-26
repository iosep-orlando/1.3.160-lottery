// El sorteo verificable (solo en el servidor: usa node:crypto).

import { createHash, randomBytes } from "node:crypto";

// --- Sorteo verificable -------------------------------------------------------------
//
// 1. Al crear la lotería se genera una semilla secreta y se publica su hash
//    (el «compromiso»): desde ese momento la semilla no se puede cambiar.
// 2. Al sortear, el ganador sale de un hash de la semilla, el id de la
//    lotería y los números vendidos, en orden.
// 3. Después se publica la semilla: cualquiera puede comprobar que su hash
//    es el que se publicó y repetir la cuenta.

export const sha256Hex = (text: string) => createHash("sha256").update(text).digest("hex");

export function newSeed(): { seed: string; seedHash: string } {
  const seed = randomBytes(32).toString("hex");
  return { seed, seedHash: sha256Hex(seed) };
}

/** El texto que se hashea en el sorteo (el mismo que rehace la página de verificación). */
export function drawMessage(seed: string, lotteryId: string, sold: number[]): string {
  return `${seed}:${lotteryId}:${[...sold].sort((a, b) => a - b).join(",")}`;
}

export interface DrawResult {
  hash: string;
  index: number;
  winnerNumber: number;
}

/**
 * El ganador entre los números vendidos: el hash (256 bits) módulo la
 * cantidad de vendidos. Con a lo sumo 1000 números el sesgo del módulo es
 * del orden de 1000 / 2^256: ninguno en la práctica.
 */
export function pickWinner(seed: string, lotteryId: string, sold: number[]): DrawResult | null {
  if (sold.length === 0) return null;
  const ordered = [...sold].sort((a, b) => a - b);
  const hash = sha256Hex(drawMessage(seed, lotteryId, ordered));
  const index = Number(BigInt(`0x${hash}`) % BigInt(ordered.length));
  return { hash, index, winnerNumber: ordered[index] };
}
