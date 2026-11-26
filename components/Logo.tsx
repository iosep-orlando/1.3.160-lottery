import Link from "next/link";

/** La marca: una bolilla y el nombre. */
export default function Logo({ href = "/", light = false }: { href?: string; light?: boolean }) {
  return (
    <Link href={href} className={`inline-flex items-center gap-2 ${light ? "text-white" : "text-tinta"}`}>
      <span className="bolilla" style={{ ["--size" as string]: "2rem" }} aria-hidden="true">
        7
      </span>
      <span className="titulo text-3xl uppercase">La Bolilla</span>
    </Link>
  );
}
