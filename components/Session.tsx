import { AuthError, requireUser } from "@/lib/auth";
import { GlobalProvider } from "@/lib/context/GlobalContext";
import { getMe } from "@/lib/store/profile";
import type { MeDTO } from "@/lib/types";
import SiteHeader from "./SiteHeader";

/** Lee la sesión (y el usuario, de la base) y la pone en el GlobalContext. */
export default async function Session({ children }: { children: React.ReactNode }) {
  let me: MeDTO | null = null;
  try {
    me = await getMe(await requireUser());
  } catch (error) {
    if (!(error instanceof AuthError)) throw error;
  }
  return (
    <GlobalProvider me={me}>
      <SiteHeader me={me} />
      {children}
    </GlobalProvider>
  );
}
