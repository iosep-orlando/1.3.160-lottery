import { handle } from "@/lib/api";
import { getSession, requireUser } from "@/lib/auth";
import { getLotteryDetail } from "@/lib/store/lotteries";

// El detalle público, con los números vendidos. Con sesión de admin (o del
// ganador), además el CBU completo de la transferencia.
export const GET = handle(async (_request: Request, ctx: RouteContext<"/api/lotteries/[id]">) => {
  const { id } = await ctx.params;
  const caller = (await getSession()) ? await requireUser().catch(() => null) : null;
  return Response.json({ lottery: await getLotteryDetail(id, caller) });
});
