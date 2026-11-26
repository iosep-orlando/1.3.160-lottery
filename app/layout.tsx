import type { Metadata } from "next";
import localFont from "next/font/local";
import { Suspense } from "react";
import Session from "@/components/Session";
import "./globals.css";

// Las dos letras (licencia OFL) están en el repo: compilar no depende de la red.
// Big Shoulders Display, angosta y de imprenta, para los números y los
// títulos, como en un boleto; Atkinson Hyperlegible para leer.
const atkinson = localFont({ src: "./fonts/atkinson-variable.woff2", variable: "--font-atkinson", weight: "200 800", display: "swap" });
const shoulders = localFont({ src: "./fonts/big-shoulders-variable.woff2", variable: "--font-shoulders", weight: "100 900", display: "swap" });

export const metadata: Metadata = {
  title: { default: "La Bolilla · Loterías", template: "%s · La Bolilla" },
  description: "Loterías de práctica: elegí tu número, pagá con Stripe (modo de prueba) y seguí el sorteo verificable.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es-AR" className={`${atkinson.variable} ${shoulders.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col bg-hoja font-sans text-tinta">
        {/* La sesión se lee en cada pedido: va en Suspense (Cache Components). */}
        <Suspense fallback={<div className="h-[61px] border-b border-line bg-white" />}>
          <Session>{children}</Session>
        </Suspense>
        <footer className="mt-auto border-t border-line bg-white">
          <p className="mx-auto max-w-6xl px-4 py-5 text-sm text-muted">
            La Bolilla es un sitio de práctica (proyecto 1.3.160 de CodeCrypto Academy): los pagos son de prueba en Stripe y no hay premios reales.
          </p>
        </footer>
      </body>
    </html>
  );
}
