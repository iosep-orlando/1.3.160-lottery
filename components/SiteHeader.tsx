import Link from "next/link";
import type { MeDTO } from "@/lib/types";
import LogoutButton from "./LogoutButton";
import Logo from "./Logo";
import NavLink from "./NavLink";

export default function SiteHeader({ me }: { me: MeDTO | null }) {
  return (
    <header className="border-b border-line bg-white">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3">
        <Logo />
        <nav aria-label="Principal" className="flex flex-wrap items-center gap-1 text-sm font-bold">
          <NavLink href="/">Loterías</NavLink>
          {me?.role === "user" && (
            <>
              <NavLink href="/mis-boletos">Mis boletos</NavLink>
              <NavLink href="/perfil">Perfil</NavLink>
            </>
          )}
          {me?.role === "admin" && <NavLink href="/admin">Administración</NavLink>}
          {me ? (
            <span className="ml-2 flex items-center gap-2 border-l border-line pl-3 font-normal text-muted">
              <span className="hidden max-w-48 truncate sm:inline">{me.email}</span>
              <LogoutButton />
            </span>
          ) : (
            <Link href="/login" className="ml-2 rounded-md bg-inst px-3 py-1.5 text-inst-text hover:brightness-110">
              Ingresar
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}
