import type { Metadata } from "next";
import { Suspense } from "react";
import CheckoutResult from "@/components/CheckoutResult";

export const metadata: Metadata = { title: "Tu compra" };

export default function CheckoutSuccessPage() {
  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-16">
      <Suspense>
        <CheckoutResult />
      </Suspense>
    </main>
  );
}
