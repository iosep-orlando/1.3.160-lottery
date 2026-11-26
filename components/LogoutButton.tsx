"use client";

import { useRouter } from "next/navigation";
import { api } from "@/lib/fetcher";

export default function LogoutButton() {
  const router = useRouter();
  async function logout() {
    await api("/api/auth/logout", { method: "POST" });
    router.push("/");
    router.refresh(); // la cabecera y las páginas vuelven a leer la sesión
  }
  return (
    <button type="button" onClick={logout} className="rounded-md px-2 py-1 font-bold text-tinta hover:bg-hoja">
      Salir
    </button>
  );
}
