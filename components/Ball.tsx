import { padNumber } from "@/lib/lottery";

/** Una bolilla con su número. `size` en rem. */
export default function Ball({ n, total, size = 2.75, className = "", label }: { n: number | null; total: number; size?: number; className?: string; label?: string }) {
  return (
    <span className={`bolilla ${className}`} style={{ ["--size" as string]: `${size}rem` }} aria-label={label} role={label ? "img" : undefined}>
      {n === null ? "–" : padNumber(n, total)}
    </span>
  );
}
