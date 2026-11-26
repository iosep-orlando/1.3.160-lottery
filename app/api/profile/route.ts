import { ApiError, handle, readJson } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { getProfile, saveProfile } from "@/lib/store/profile";
import { validateProfile } from "@/lib/validation";

export const GET = handle(async () => Response.json({ profile: await getProfile(await requireUser()) }));

export const PUT = handle(async (request: Request) => {
  const caller = await requireUser();
  const input = validateProfile(await readJson(request));
  if (!input.ok) throw new ApiError(400, input.error);
  return Response.json({ profile: await saveProfile(caller, input.value) });
});
