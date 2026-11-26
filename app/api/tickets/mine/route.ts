import { handle } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { listMyPurchases } from "@/lib/store/payments";

// «Mis boletos»: las compras de quien pregunta, y solo las suyas.
export const GET = handle(async () => Response.json({ purchases: await listMyPurchases(await requireUser()) }));
