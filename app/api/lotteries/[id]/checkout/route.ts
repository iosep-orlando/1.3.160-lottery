import { ApiError, handle, publicUrl, readJson } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { startCheckout } from "@/lib/store/payments";

// Comprar un número: devuelve la URL de Stripe Checkout. Acá se aplica la
// regla de los 10 minutos, con la hora del servidor.
export const POST = handle(async (request: Request, ctx: RouteContext<"/api/lotteries/[id]/checkout">) => {
  const caller = await requireUser();
  const { id } = await ctx.params;
  const body = await readJson(request);
  if (body.number === undefined) throw new ApiError(400, "Elegí un número.");
  const url = await startCheckout(caller, id, body.number, publicUrl());
  return Response.json({ url });
});
