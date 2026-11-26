// ---------------------------------------------------------------------------
// CBU y CVU: la cuenta argentina a la que se transfiere el premio (el papel
// que en Europa cumple el IBAN). Los dos tienen 22 dígitos en dos bloques,
// cada uno con su dígito verificador:
//
//   bloque 1 (8):  entidad (3) + sucursal (4) + verificador
//   bloque 2 (14): cuenta (13) + verificador
//
// Un CVU (cuentas de billeteras virtuales) es igual, con la entidad 000.
// ---------------------------------------------------------------------------

const W1 = [7, 1, 3, 9, 7, 1, 3];
const W2 = [3, 9, 7, 1, 3, 9, 7, 1, 3, 9, 7, 1, 3];

function checkDigit(digits: string, weights: number[]): number {
  const sum = weights.reduce((acc, w, i) => acc + w * Number(digits[i]), 0);
  return (10 - (sum % 10)) % 10;
}

/** Solo los dígitos: "0170 0991 …" → "01700991…". */
export const onlyDigits = (value: unknown) => (typeof value === "string" ? value.replace(/[\s.-]/g, "") : "");

export function isValidCbu(value: string): boolean {
  if (!/^\d{22}$/.test(value)) return false;
  const b1 = value.slice(0, 8);
  const b2 = value.slice(8);
  return checkDigit(b1, W1) === Number(b1[7]) && checkDigit(b2, W2) === Number(b2[13]);
}

/** CVU si la entidad es 000; si no, CBU. */
export const cbuKind = (value: string): "CBU" | "CVU" => (value.startsWith("000") ? "CVU" : "CBU");

/** Para mostrar: en los dos bloques, de 8 y 14 dígitos. */
export const formatCbu = (value: string) => (/^\d{22}$/.test(value) ? `${value.slice(0, 8)} ${value.slice(8)}` : value);

/** Para mostrar a medias: los últimos 5 dígitos. */
export const maskCbu = (value: string) => (value.length >= 5 ? `•••• ${value.slice(-5)}` : value);
