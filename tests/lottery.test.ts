import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { cbuKind, formatCbu, isValidCbu, maskCbu, onlyDigits } from "@/lib/cbu";
import { drawMessage, newSeed, pickWinner, sha256Hex } from "@/lib/draw";
import { SALES_CUTOFF_MS, canDraw, canSell, effectiveStatus, isValidNumber, padNumber, randomFreeNumber, salesCloseAt, timeLeft } from "@/lib/lottery";
import { centsToInput, formatPesos, parsePesos } from "@/lib/money";

const DRAW = new Date("2026-12-24T21:00:00Z");
const lot = (status: "open" | "closed" | "drawn" = "open") => ({ status, closesAt: DRAW });
const at = (msBeforeDraw: number) => new Date(DRAW.getTime() - msBeforeDraw);
const MIN = 60_000;

describe("la regla de los 10 minutos", () => {
  it("la venta cierra 10 minutos antes del sorteo", () => {
    expect(SALES_CUTOFF_MS).toBe(10 * MIN);
    expect(salesCloseAt(DRAW).toISOString()).toBe("2026-12-24T20:50:00.000Z");
  });
  it("se vende hasta un instante antes del cierre, y no después", () => {
    expect(canSell(lot(), at(60 * MIN))).toBe(true);
    expect(canSell(lot(), at(10 * MIN + 1))).toBe(true);
    expect(canSell(lot(), at(10 * MIN))).toBe(false); // justo en el cierre
    expect(canSell(lot(), at(5 * MIN))).toBe(false);
    expect(canSell(lot("closed"), at(60 * MIN))).toBe(false);
    expect(canSell(lot("drawn"), at(60 * MIN))).toBe(false);
  });
  it("el estado por la hora", () => {
    expect(effectiveStatus(lot(), at(11 * MIN))).toBe("open");
    expect(effectiveStatus(lot(), at(9 * MIN))).toBe("closed");
    expect(effectiveStatus(lot("drawn"), at(60 * MIN))).toBe("drawn");
  });
  it("se sortea desde la hora del sorteo, una vez", () => {
    expect(canDraw(lot("closed"), at(1))).toBe(false);
    expect(canDraw(lot("closed"), at(0))).toBe(true);
    expect(canDraw(lot("open"), at(-MIN))).toBe(true);
    expect(canDraw(lot("drawn"), at(-MIN))).toBe(false);
  });
});

describe("números", () => {
  it("del 1 al total, enteros", () => {
    expect(isValidNumber(1, 100)).toBe(true);
    expect(isValidNumber(100, 100)).toBe(true);
    expect(isValidNumber(0, 100)).toBe(false);
    expect(isValidNumber(101, 100)).toBe(false);
    expect(isValidNumber(7.5, 100)).toBe(false);
    expect(isValidNumber("7", 100)).toBe(false);
  });
  it("con el mismo ancho", () => {
    expect(padNumber(7, 100)).toBe("007");
    expect(padNumber(7, 50)).toBe("07");
    expect(padNumber(1000, 1000)).toBe("1000");
  });
  it("«Elegime uno» solo da libres", () => {
    expect(randomFreeNumber(5, [1, 2, 4, 5], () => 0.99)).toBe(3);
    expect(randomFreeNumber(5, [2], () => 0)).toBe(1);
    expect(randomFreeNumber(3, [1, 2, 3])).toBeNull();
    for (let i = 0; i < 50; i++) expect([3, 7]).toContain(randomFreeNumber(8, [1, 2, 4, 5, 6, 8]));
  });
  it("cuánto falta", () => {
    expect(timeLeft(0)).toBe("0 min");
    expect(timeLeft(30_000)).toBe("menos de 1 min");
    expect(timeLeft(8 * MIN)).toBe("8 min");
    expect(timeLeft(65 * MIN)).toBe("1 h 5 min");
    expect(timeLeft(120 * MIN)).toBe("2 h");
    expect(timeLeft((24 * 60 + 180) * MIN)).toBe("1 d 3 h");
    expect(timeLeft(48 * 60 * MIN)).toBe("2 d");
  });
});

describe("sorteo verificable", () => {
  it("el compromiso es el SHA-256 de la semilla", () => {
    const { seed, seedHash } = newSeed();
    expect(seed).toMatch(/^[0-9a-f]{64}$/);
    expect(seedHash).toBe(createHash("sha256").update(seed).digest("hex"));
    expect(newSeed().seed).not.toBe(seed);
  });
  it("el mensaje lleva los vendidos en orden", () => {
    expect(drawMessage("s", "L", [30, 4, 12])).toBe("s:L:4,12,30");
  });
  it("es determinista y no depende del orden en que llegan los números", () => {
    const a = pickWinner("ab".repeat(32), "L1", [5, 9, 1, 40]);
    const b = pickWinner("ab".repeat(32), "L1", [40, 1, 9, 5]);
    expect(a).toEqual(b);
    expect([1, 5, 9, 40]).toContain(a!.winnerNumber);
    expect(a!.hash).toBe(sha256Hex(`${"ab".repeat(32)}:L1:1,5,9,40`));
    expect(a!.winnerNumber).toBe([1, 5, 9, 40][Number(BigInt(`0x${a!.hash}`) % 4n)]);
  });
  it("otra semilla u otra lotería pueden dar otro ganador", () => {
    const sold = Array.from({ length: 50 }, (_, i) => i + 1);
    const winners = new Set(Array.from({ length: 30 }, (_, i) => pickWinner(newSeed().seed, `L${i}`, sold)!.winnerNumber));
    expect(winners.size).toBeGreaterThan(10);
  });
  it("sin vendidos no hay ganador; con uno, gana ese", () => {
    expect(pickWinner("s", "L", [])).toBeNull();
    expect(pickWinner("s", "L", [17])!.winnerNumber).toBe(17);
  });
  it("reparte parejo (sin sesgo visible en 4000 sorteos)", () => {
    const counts = [0, 0, 0, 0];
    for (let i = 0; i < 4000; i++) counts[pickWinner(String(i), "L", [1, 2, 3, 4])!.index]++;
    for (const c of counts) expect(c).toBeGreaterThan(850); // esperado: 1000 cada uno
  });
});

describe("CBU / CVU", () => {
  it.each(["2850590940090418135201", "0110599520000001235579", "0170099220000067797370"])("%s (ejemplos publicados por bancos) es válido", (c) => {
    expect(isValidCbu(c)).toBe(true);
  });
  it("un dígito cambiado o el largo equivocado no pasan", () => {
    expect(isValidCbu("2850590940090418135202")).toBe(false); // verificador del bloque 2
    expect(isValidCbu("2850591940090418135201")).toBe(false); // verificador del bloque 1
    expect(isValidCbu("285059094009041813520")).toBe(false);
    expect(isValidCbu("28505909400904181352a1")).toBe(false);
  });
  it("formato, tipo y enmascarado", () => {
    expect(onlyDigits(" 2850-5909 4009.0418135201 ")).toBe("2850590940090418135201");
    expect(onlyDigits(42)).toBe("");
    expect(formatCbu("2850590940090418135201")).toBe("28505909 40090418135201");
    expect(formatCbu("123")).toBe("123");
    expect(cbuKind("0000003100000000000000")).toBe("CVU");
    expect(cbuKind("2850590940090418135201")).toBe("CBU");
    expect(maskCbu("2850590940090418135201")).toBe("•••• 35201");
  });
});

describe("dinero en centavos", () => {
  it("de texto en pesos a centavos, sin coma flotante", () => {
    expect(parsePesos("5.000")).toBe(500_000);
    expect(parsePesos("$ 1.000.000")).toBe(100_000_000);
    expect(parsePesos("19,99")).toBe(1999);
    expect(parsePesos("12.5")).toBeNull();
    expect(parsePesos("0")).toBeNull();
    expect(parsePesos("abc")).toBeNull();
  });
  it("de centavos a texto", () => {
    expect(formatPesos(500_000).replace(/\s/g, " ")).toBe("$ 5.000");
    expect(formatPesos(125_050).replace(/\s/g, " ")).toBe("$ 1.250,50");
    expect(centsToInput(125_050)).toBe("1.250,50");
  });
});
