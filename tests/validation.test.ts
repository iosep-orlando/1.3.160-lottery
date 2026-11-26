import { describe, expect, it } from "vitest";
import { validateEmail, validateLottery, validatePayout, validateProfile } from "@/lib/validation";

const NOW = new Date("2026-12-01T12:00:00Z");
const MIN = 60_000;
const base = { name: "Navidad", closesAt: new Date(NOW.getTime() + 24 * 60 * MIN).toISOString(), ticketPrice: "5.000", prize: "1.000.000", totalNumbers: 100 };

describe("email", () => {
  it("normaliza y valida", () => {
    expect(validateEmail("  Ana@Bolilla.TEST ")).toEqual({ ok: true, value: "ana@bolilla.test" });
    expect(validateEmail("sin-arroba").ok).toBe(false);
  });
});

describe("lotería", () => {
  it("pasa los importes a centavos", () => {
    expect(validateLottery(base, NOW)).toEqual({
      ok: true,
      value: { name: "Navidad", closesAt: new Date(base.closesAt), ticketPriceCents: 500_000, prizeCents: 100_000_000, totalNumbers: 100 },
    });
  });
  it("el sorteo, entre 15 minutos y un año", () => {
    const at = (min: number) => new Date(NOW.getTime() + min * MIN).toISOString();
    expect(validateLottery({ ...base, closesAt: at(14) }, NOW)).toMatchObject({ ok: false, error: expect.stringMatching(/15 minutos/) });
    expect(validateLottery({ ...base, closesAt: at(15) }, NOW).ok).toBe(true);
    expect(validateLottery({ ...base, closesAt: at(367 * 24 * 60) }, NOW).ok).toBe(false);
    expect(validateLottery({ ...base, closesAt: "mañana" }, NOW).ok).toBe(false);
  });
  it("importes y cantidad de números", () => {
    expect(validateLottery({ ...base, ticketPrice: "12.5" }, NOW).ok).toBe(false);
    expect(validateLottery({ ...base, ticketPrice: "0,50" }, NOW)).toMatchObject({ ok: false, error: expect.stringMatching(/al menos/) });
    expect(validateLottery({ ...base, prize: "" }, NOW).ok).toBe(false);
    expect(validateLottery({ ...base, totalNumbers: 9 }, NOW).ok).toBe(false);
    expect(validateLottery({ ...base, totalNumbers: 1001 }, NOW).ok).toBe(false);
    expect(validateLottery({ ...base, totalNumbers: 10.5 }, NOW).ok).toBe(false);
    expect(validateLottery({ ...base, name: " " }, NOW).ok).toBe(false);
    expect(validateLottery({ ...base, name: "x".repeat(81) }, NOW).ok).toBe(false);
  });
});

describe("perfil", () => {
  it("guarda el CBU sin espacios", () => {
    expect(validateProfile({ name: " Ana Gómez ", cbu: "28505909 40090418135201" })).toEqual({ ok: true, value: { name: "Ana Gómez", cbu: "2850590940090418135201" } });
  });
  it("dice qué está mal", () => {
    expect(validateProfile({ name: "", cbu: "2850590940090418135201" }).ok).toBe(false);
    expect(validateProfile({ name: "Ana", cbu: "123" })).toEqual({ ok: false, error: "El CBU o CVU tiene 22 números." });
    expect(validateProfile({ name: "Ana", cbu: "2850590940090418135202" })).toMatchObject({ ok: false, error: expect.stringMatching(/no es válido/) });
  });
});

describe("transferencia", () => {
  it("pide el número de operación", () => {
    expect(validatePayout({ reference: " OP-1 " })).toEqual({ ok: true, value: { reference: "OP-1" } });
    expect(validatePayout({}).ok).toBe(false);
    expect(validatePayout({ reference: "x".repeat(61) }).ok).toBe(false);
  });
});
