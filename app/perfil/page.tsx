import type { Metadata } from "next";
import { Suspense } from "react";
import ProfileForm from "@/components/ProfileForm";
import { pageUser } from "@/lib/page-auth";
import { getProfile } from "@/lib/store/profile";

export const metadata: Metadata = { title: "Perfil" };

export default function ProfilePage() {
  return (
    <main className="mx-auto w-full max-w-xl px-4 py-8">
      <h1 className="titulo text-6xl uppercase">Tu perfil</h1>
      <p className="mt-2 text-muted">Para jugar necesitamos la cuenta donde cobrás si ganás.</p>
      <Suspense fallback={<p className="mt-6 text-muted">Cargando…</p>}>
        <Profile />
      </Suspense>
    </main>
  );
}

async function Profile() {
  const caller = await pageUser("/perfil");
  return <ProfileForm initial={await getProfile(caller)} />;
}
