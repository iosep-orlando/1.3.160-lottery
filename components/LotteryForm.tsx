"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { api, errorMessage } from "@/lib/fetcher";
import type { LotteryDTO } from "@/lib/types";
import FormError from "./FormError";
import { button, hint, input, label } from "./ui";

/** "2026-11-30T21:00" (hora argentina, del campo) → ISO en UTC. Argentina no tiene horario de verano: UTC−3. */
const fromArgentina = (local: string) => (local ? new Date(`${local}:00-03:00`).toISOString() : "");

/** Crear una lotería. Los importes van en pesos; el servidor los pasa a centavos. */
export default function LotteryForm() {
  const router = useRouter();
  const [form, setForm] = useState({ name: "", closesAt: "", ticketPrice: "", prize: "", totalNumbers: "100" });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (field: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [field]: e.target.value }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const { lottery } = await api<{ lottery: LotteryDTO }>("/api/lotteries", {
        method: "POST",
        json: { ...form, closesAt: fromArgentina(form.closesAt), totalNumbers: Number(form.totalNumbers) },
      });
      router.push(`/admin/loterias/${lottery.id}`);
    } catch (err) {
      setError(errorMessage(err));
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4 rounded-lg border border-line bg-white p-5" aria-labelledby="nueva">
      <h2 id="nueva" className="titulo text-3xl uppercase">Nueva lotería</h2>
      <div>
        <label htmlFor="l-name" className={label}>Nombre</label>
        <input id="l-name" required maxLength={80} value={form.name} onChange={set("name")} placeholder="Lotería de Navidad" className={input} />
      </div>
      <div>
        <label htmlFor="l-closes" className={label}>Fecha y hora del sorteo</label>
        <input id="l-closes" type="datetime-local" required value={form.closesAt} onChange={set("closesAt")} className={input} />
        <p className={hint}>Hora argentina. La venta cierra 10 minutos antes.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="l-price" className={label}>Precio del boleto ($)</label>
          <input id="l-price" required inputMode="decimal" value={form.ticketPrice} onChange={set("ticketPrice")} placeholder="5.000" className={`${input} tabular`} />
        </div>
        <div>
          <label htmlFor="l-prize" className={label}>Premio ($)</label>
          <input id="l-prize" required inputMode="decimal" value={form.prize} onChange={set("prize")} placeholder="1.000.000" className={`${input} tabular`} />
        </div>
      </div>
      <div>
        <label htmlFor="l-total" className={label}>Cantidad de números</label>
        <input id="l-total" type="number" required min={10} max={1000} value={form.totalNumbers} onChange={set("totalNumbers")} className={`${input} tabular w-32`} />
        <p className={hint}>Del 1 a esa cantidad (entre 10 y 1000).</p>
      </div>
      <FormError message={error} />
      <button type="submit" disabled={pending} className={button}>{pending ? "Creando…" : "Crear lotería"}</button>
    </form>
  );
}
