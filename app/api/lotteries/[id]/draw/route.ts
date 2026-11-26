import { handle } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { drawLottery } from "@/lib/store/lotteries";

// El sorteo: solo el admin, y solo a partir de la hora del cierre.
export const POST = handle(async (_request: Request, ctx: RouteContext<"/api/lotteries/[id]/draw">) => {
  const caller = await requireAdmin();
  const { id } = await ctx.params;
  return Response.json({ lottery: await drawLottery(caller, id) });
});
