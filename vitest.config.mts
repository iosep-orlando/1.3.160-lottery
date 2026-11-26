import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL(".", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    env: {
      JWT_SECRET: "secreto-solo-para-tests",
    },
    coverage: {
      provider: "v8",
      // La lógica y lib/store/ (con la base en memoria de tests/helpers, que
      // respeta los índices únicos). Las rutas se probaron de punta a punta
      // en el navegador (ver README).
      include: [
        "lib/validation.ts",
        "lib/lottery.ts",
        "lib/draw.ts",
        "lib/cbu.ts",
        "lib/money.ts",
        "lib/stripe.ts",
        "lib/store/payments.ts",
        "lib/store/lotteries.ts",
        "lib/store/notify.ts",
        "lib/roles.ts",
        "lib/format.ts",
        "lib/mail.ts",
        "lib/jwt.ts",
        "lib/next-url.ts",
        "lib/html.ts",
        "proxy.ts",
        "app/api/stripe/webhook/route.ts",
      ],
      reporter: ["text", "text-summary", "cobertura", "html"],
    },
  },
});
