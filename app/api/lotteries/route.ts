import { handle, readJson, ApiError } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { createLottery, listAdmin, listPublic } from "@/lib/store/lotteries";
import { validateLottery } from "@/lib/validation";

// GET: público (las que están en venta y los últimos resultados); el admin
// recibe todas con ?todas=1. POST: crear una lotería (admin).
export const GET = handle(async (request: Request) => {
  if (new URL(request.url).searchParams.get("todas") === "1") {
    await requireAdmin();
    return Response.json({ lotteries: await listAdmin() });
  }
  return Response.json(await listPublic());
});

export const POST = handle(async (request: Request) => {
  const caller = await requireAdmin();
  const input = validateLottery(await readJson(request), new Date());
  if (!input.ok) throw new ApiError(400, input.error);
  return Response.json({ lottery: await createLottery(caller, input.value) }, { status: 201 });
});
