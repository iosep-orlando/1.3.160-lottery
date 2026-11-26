import { ApiError, handle, readJson } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { recordPayout } from "@/lib/store/lotteries";
import { validatePayout } from "@/lib/validation";

// El admin registra la transferencia del premio (la hace desde su banco).
export const POST = handle(async (request: Request, ctx: RouteContext<"/api/lotteries/[id]/payout">) => {
  const caller = await requireAdmin();
  const { id } = await ctx.params;
  const input = validatePayout(await readJson(request));
  if (!input.ok) throw new ApiError(400, input.error);
  return Response.json({ lottery: await recordPayout(caller, id, input.value.reference) });
});
