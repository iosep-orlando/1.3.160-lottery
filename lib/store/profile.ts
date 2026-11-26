import { ApiError } from "../api";
import type { Caller } from "../auth";
import { collections } from "../db";
import type { MeDTO, ProfileDTO } from "../types";

// El perfil del jugador: su nombre (el titular de la cuenta) y el CBU/CVU
// donde cobra si gana.

export async function getProfile(caller: Caller): Promise<ProfileDTO> {
  const { users } = await collections();
  const user = await users.findOne({ _id: caller.userId });
  if (!user) throw new ApiError(404, "No encontramos tu cuenta.");
  return { name: user.name, email: user.email, cbu: user.cbu ?? null };
}

export async function saveProfile(caller: Caller, input: { name: string; cbu: string }): Promise<ProfileDTO> {
  const { users } = await collections();
  const user = await users.findOneAndUpdate({ _id: caller.userId }, { $set: input }, { returnDocument: "after" });
  if (!user) throw new ApiError(404, "No encontramos tu cuenta.");
  return { name: user.name, email: user.email, cbu: user.cbu ?? null };
}

export async function getMe(caller: Caller): Promise<MeDTO> {
  const { users } = await collections();
  const user = await users.findOne({ _id: caller.userId });
  return { id: caller.userId.toString(), email: caller.email, name: caller.name, role: caller.role, hasCbu: !!user?.cbu };
}
