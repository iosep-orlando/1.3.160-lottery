import { Suspense } from "react";
import { pageAdmin } from "@/lib/page-auth";

// Todo /admin: proxy.ts ya frena a los jugadores con el rol del JWT; acá se
// confirma con la base (un jugador ve un 404).
export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8">
      <Suspense fallback={<p className="text-muted">Cargando…</p>}>
        <Gate>{children}</Gate>
      </Suspense>
    </main>
  );
}

async function Gate({ children }: { children: React.ReactNode }) {
  await pageAdmin();
  return <>{children}</>;
}
