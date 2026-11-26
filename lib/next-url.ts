import type { Role } from "./types";

/** La página de inicio de cada rol. */
export function homeFor(role: Role): string {
  return role === "admin" ? "/admin" : "/mis-boletos";
}

const USER_PAGES = /^\/(loterias|mis-boletos|perfil)(\/|\?|$)/;
const ADMIN_PAGES = /^\/(admin|loterias)(\/|\?|$)/;

/**
 * Adónde ir después de entrar: el `next` que dejó proxy.ts (o el botón
 * «Comprar» de una lotería), solo si es una página de la app que le
 * corresponde al rol, y nunca otra web (sería un redireccionador abierto).
 * Si no, el inicio de su rol.
 */
export function safeNext(next: unknown, role: Role): string {
  if (typeof next !== "string" || next.startsWith("//")) return homeFor(role);
  return (role === "admin" ? ADMIN_PAGES : USER_PAGES).test(next) ? next : homeFor(role);
}
