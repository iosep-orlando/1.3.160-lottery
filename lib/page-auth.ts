import { notFound, redirect } from "next/navigation";
import { AuthError, requireUser, type Caller } from "./auth";

/** Para las páginas del servidor: el usuario de la sesión, o al login. */
export async function pageUser(next?: string): Promise<Caller> {
  try {
    return await requireUser();
  } catch (error) {
    if (error instanceof AuthError) redirect(next ? `/login?next=${encodeURIComponent(next)}` : "/login");
    throw error;
  }
}

/**
 * Las páginas de /admin. proxy.ts ya frena a los jugadores con el rol del
 * JWT; acá se confirma con la base. Un jugador ve un 404.
 */
export async function pageAdmin(): Promise<Caller> {
  const caller = await pageUser();
  if (caller.role !== "admin") notFound();
  return caller;
}
