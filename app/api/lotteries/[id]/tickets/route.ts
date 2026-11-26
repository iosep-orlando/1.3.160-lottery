import { handle } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { adminTickets } from "@/lib/store/lotteries";

// Quién compró cada número: solo el admin.
export const GET = handle(async (_request: Request, ctx: RouteContext<"/api/lotteries/[id]/tickets">) => {
  await requireAdmin();
  const { id } = await ctx.params;
  return Response.json({ tickets: await adminTickets(id) });
});
