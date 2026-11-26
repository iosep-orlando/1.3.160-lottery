"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { cbuKind, formatCbu, isValidCbu, onlyDigits } from "@/lib/cbu";
import { api, errorMessage } from "@/lib/fetcher";
import type { ProfileDTO } from "@/lib/types";
import FormError from "./FormError";
import { button, hint, input, label } from "./ui";

/** El nombre del titular y el CBU/CVU donde se cobra el premio. */
export default function ProfileForm({ initial }: { initial: ProfileDTO }) {
  const router = useRouter();
  const next = useSearchParams().get("next");
  const [name, setName] = useState(initial.name);
  const [cbu, setCbu] = useState(initial.cbu ? formatCbu(initial.cbu) : "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const digits = onlyDigits(cbu);
  const valid = digits.length === 22 && isValidCbu(digits);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    setSaved(false);
    try {
      await api("/api/profile", { method: "PUT", json: { name, cbu } });
      setSaved(true);
      // Si venía de elegir un número, vuelve a la lotería (solo a una página de la app).
      if (next && /^\/loterias\/[0-9a-f]{24}(\?n=\d+)?$/.test(next)) router.push(next);
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-6 space-y-5 rounded-lg border border-line bg-white p-6">
      <p className="text-sm text-muted">
        Entraste como <strong className="text-tinta">{initial.email}</strong>.
      </p>
      <div>
        <label htmlFor="name" className={label}>Nombre y apellido</label>
        <input id="name" required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" className={input} />
        <p className={hint}>El del titular de la cuenta: tiene que coincidir para que el banco acepte la transferencia.</p>
      </div>
      <div>
        <label htmlFor="cbu" className={label}>CBU o CVU</label>
        <input id="cbu" required inputMode="numeric" value={cbu} onChange={(e) => setCbu(e.target.value)} placeholder="22 números" className={`${input} tabular font-mono`} />
        <p className={`mt-1 text-sm ${digits.length < 22 ? "text-muted" : valid ? "text-ok" : "text-error"}`} aria-live="polite">
          {digits.length === 0
            ? "Lo encontrás en la app de tu banco o billetera virtual. Ahí te transferimos si ganás."
            : digits.length !== 22
              ? `${digits.length} de 22 números.`
              : valid
                ? `✓ ${cbuKind(digits)} válido.`
                : "Los dígitos verificadores no coinciden: revisá los números."}
        </p>
      </div>
      <FormError message={error} />
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={button}>{pending ? "Guardando…" : next ? "Guardar y volver a la lotería" : "Guardar"}</button>
        {saved && <span role="status" className="font-bold text-ok">✓ Guardado</span>}
      </div>
    </form>
  );
}
