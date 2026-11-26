import type { WithId } from "mongodb";
import { publicUrl } from "../api";
import { formatCbu } from "../cbu";
import { collections, type LotteryDoc, type PaymentDoc, type TicketDoc, type UserDoc } from "../db";
import { escapeHtml } from "../html";
import { padNumber } from "../lottery";
import { sendMail } from "../mail";
import { formatPesos } from "../money";

// ---------------------------------------------------------------------------
// Los avisos por mail. Ninguno es imprescindible: si el correo falla, el
// boleto, la devolución o el sorteo quedan igual, y se anota en el log.
// ---------------------------------------------------------------------------

const FOOTER = `<p style="color:#667085;font-size:12px">La Bolilla es un sitio de práctica: los pagos son de prueba en Stripe y no hay premios reales.</p>`;
const FOOTER_TEXT = "La Bolilla es un sitio de práctica: los pagos son de prueba y no hay premios reales.";

async function send(to: string, subject: string, paragraphs: string[], text: string) {
  try {
    await sendMail({ to, subject, html: [...paragraphs.map((p) => `<p>${p}</p>`), FOOTER].join("\n"), text: `${text}\n\n${FOOTER_TEXT}` });
  } catch (error) {
    console.error(`Aviso por mail (${subject})`, error);
  }
}

const link = (path: string, label: string) => `<a href="${escapeHtml(publicUrl() + path)}">${escapeHtml(label)}</a>`;
const fecha = (d: Date) =>
  new Intl.DateTimeFormat("es-AR", { timeZone: "America/Argentina/Buenos_Aires", dateStyle: "long", timeStyle: "short" }).format(d);

export async function notifyTicket(payment: WithId<PaymentDoc>, lottery: WithId<LotteryDoc>) {
  const n = padNumber(payment.number, lottery.totalNumbers);
  await send(
    payment.email,
    `Tu boleto N.º ${n} para ${lottery.name}`,
    [
      `¡Listo! Ya tenés el boleto <strong>N.º ${escapeHtml(n)}</strong> de <strong>${escapeHtml(lottery.name)}</strong> (pagaste ${escapeHtml(formatPesos(payment.amountCents))}).`,
      `El sorteo es el ${escapeHtml(fecha(lottery.closesAt))}. Premio: <strong>${escapeHtml(formatPesos(lottery.prizeCents))}</strong>.`,
      `Lo ves en ${link("/mis-boletos", "Mis boletos")}.`,
    ],
    `Ya tenés el boleto N.º ${n} de ${lottery.name}. Sorteo: ${fecha(lottery.closesAt)}. Mirá ${publicUrl()}/mis-boletos`,
  );
}

export async function notifyRefund(payment: WithId<PaymentDoc>, lottery: WithId<LotteryDoc> | null) {
  const name = lottery?.name ?? "la lotería";
  await send(
    payment.email,
    `Te devolvimos el pago del número ${payment.number}`,
    [
      `No pudimos darte el número <strong>${payment.number}</strong> de <strong>${escapeHtml(name)}</strong>. ${escapeHtml(payment.refundReason ?? "")}`,
      `La devolución de ${escapeHtml(formatPesos(payment.amountCents))} ya está pedida a la tarjeta; según el banco, puede tardar unos días en verse.`,
      lottery && lottery.status !== "drawn" ? `Si querés, ${link(`/loterias/${lottery._id}`, "elegí otro número")}.` : "",
    ].filter(Boolean),
    `No pudimos darte el número ${payment.number} de ${name}. ${payment.refundReason ?? ""} Devolución: ${formatPesos(payment.amountCents)}.`,
  );
}

/** El resultado, a cada participante (una vez por persona, aunque tenga varios boletos). */
export async function notifyDraw(lottery: WithId<LotteryDoc>, sold: TicketDoc[]) {
  const { users } = await collections();
  const ids = [...new Set(sold.map((t) => t.userId.toString()))];
  const people = await users.find({ _id: { $in: sold.map((t) => t.userId) } }).toArray();
  const n = lottery.winnerNumber === null ? null : padNumber(lottery.winnerNumber, lottery.totalNumbers);
  for (const id of ids) {
    const user = people.find((p) => p._id.toString() === id);
    if (!user) continue;
    const mine = sold.filter((t) => t.userId.toString() === id).map((t) => padNumber(t.number, lottery.totalNumbers));
    const won = !!lottery.winnerId && lottery.winnerId.toString() === id;
    await send(
      user.email,
      won ? `¡Ganaste ${lottery.name}!` : `Salió el ${n} en ${lottery.name}`,
      won
        ? [
            `¡Felicitaciones! Salió el <strong>${escapeHtml(n!)}</strong>, tu número: ganaste <strong>${escapeHtml(formatPesos(lottery.prizeCents))}</strong>.`,
            `Te lo transferimos a tu ${user.cbu ? `cuenta ${escapeHtml(formatCbu(user.cbu))}` : "CBU/CVU"}. Revisá que esté bien en ${link("/perfil", "tu perfil")}; cuando hagamos la transferencia te avisamos.`,
            `Podés comprobar el sorteo en ${link(`/loterias/${lottery._id}`, "la página de la lotería")}.`,
          ]
        : [
            `Ya se sorteó <strong>${escapeHtml(lottery.name)}</strong>: salió el <strong>${escapeHtml(n ?? "—")}</strong>. Tus números: ${escapeHtml(mine.join(", "))}.`,
            `Esta vez no fue. Podés comprobar el sorteo en ${link(`/loterias/${lottery._id}`, "la página de la lotería")}.`,
          ],
      won ? `Ganaste ${lottery.name} con el ${n}: ${formatPesos(lottery.prizeCents)}.` : `En ${lottery.name} salió el ${n}. Tus números: ${mine.join(", ")}.`,
    );
  }
}

export async function notifyPayout(lottery: WithId<LotteryDoc>, winner: WithId<UserDoc>) {
  if (!lottery.payout) return;
  await send(
    winner.email,
    `Te transferimos el premio de ${lottery.name}`,
    [
      `Transferimos <strong>${escapeHtml(formatPesos(lottery.prizeCents))}</strong> a la cuenta ${escapeHtml(formatCbu(lottery.payout.cbu))}, a nombre de ${escapeHtml(lottery.payout.holder)}.`,
      `Número de operación: <strong>${escapeHtml(lottery.payout.reference)}</strong>.`,
      `Lo ves también en ${link("/mis-boletos", "Mis boletos")}.`,
    ],
    `Transferimos ${formatPesos(lottery.prizeCents)} a ${formatCbu(lottery.payout.cbu)}. Operación: ${lottery.payout.reference}.`,
  );
}
