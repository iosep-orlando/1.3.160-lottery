import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { formatDateTime, plural } from "@/lib/format";
import { escapeHtml } from "@/lib/html";
import { SESSION_COOKIE, getSecret, signSession, verifySession } from "@/lib/jwt";
import { homeFor, safeNext } from "@/lib/next-url";
import { adminEmails, roleFor } from "@/lib/roles";
import { proxy } from "@/proxy";

describe("roles por ADMIN_EMAILS", () => {
  const env = { ADMIN_EMAILS: " Admin@Bolilla.test, otra@x.co ,," };
  it("lee la lista sin espacios ni mayúsculas", () => {
    expect(adminEmails(env)).toEqual(["admin@bolilla.test", "otra@x.co"]);
    expect(adminEmails({})).toEqual([]);
  });
  it("admin si está en la lista; si no, jugador", () => {
    expect(roleFor("ADMIN@bolilla.test", env)).toBe("admin");
    expect(roleFor("ana@bolilla.test", env)).toBe("user");
    expect(roleFor("admin@bolilla.test", {})).toBe("user");
  });
});

describe("sesión con rol (jose)", () => {
  it("firma y verifica", async () => {
    const jwt = await signSession({ sub: "u1", email: "a@b.co", role: "admin" });
    expect(await verifySession(jwt)).toEqual({ sub: "u1", email: "a@b.co", role: "admin" });
  });
  it("rechaza un token alterado o con un rol inventado", async () => {
    const jwt = await signSession({ sub: "u1", email: "a@b.co", role: "user" });
    expect(await verifySession(jwt.slice(0, -2) + "xx")).toBeNull();
    const fake = await signSession({ sub: "u1", email: "a@b.co", role: "superadmin" as "admin" });
    expect(await verifySession(fake)).toBeNull();
  });
  it("en producción el secreto es obligatorio", () => {
    expect(() => getSecret({ NODE_ENV: "production" })).toThrow(/JWT_SECRET/);
    expect(getSecret({ NODE_ENV: "development" }).length).toBeGreaterThan(10);
  });
});

describe("adónde ir después de entrar", () => {
  it("cada rol a su inicio, y solo a páginas que le tocan", () => {
    expect(homeFor("admin")).toBe("/admin");
    expect(homeFor("user")).toBe("/mis-boletos");
    expect(safeNext("/loterias/64f0c0ffee00000000000001?n=7", "user")).toBe("/loterias/64f0c0ffee00000000000001?n=7");
    expect(safeNext("/perfil?next=%2Floterias", "user")).toBe("/perfil?next=%2Floterias");
    expect(safeNext("/admin/loterias/x", "admin")).toBe("/admin/loterias/x");
    expect(safeNext("/admin", "user")).toBe("/mis-boletos");
    expect(safeNext("/mis-boletos", "admin")).toBe("/admin");
    expect(safeNext("https://malo.test", "user")).toBe("/mis-boletos");
    expect(safeNext("//malo.test/loterias", "user")).toBe("/mis-boletos");
    expect(safeNext("/perfilx", "user")).toBe("/mis-boletos");
    expect(safeNext(undefined, "admin")).toBe("/admin");
  });
});

describe("proxy.ts", () => {
  const request = (path: string, cookie?: string) =>
    new NextRequest(new URL(path, "http://localhost:3000"), { headers: cookie ? { cookie: `${SESSION_COOKIE}=${cookie}` } : {} });
  const location = (r: Response) => r.headers.get("location");

  it("sin sesión, al login recordando adónde iba", async () => {
    expect(location(await proxy(request("/mis-boletos")))).toBe("http://localhost:3000/login?next=%2Fmis-boletos");
    expect(location(await proxy(request("/admin/loterias/1?x=1")))).toContain("/login?next=%2Fadmin%2Floterias%2F1%3Fx%3D1");
  });
  it("un jugador no entra a /admin", async () => {
    const jwt = await signSession({ sub: "u1", email: "a@b.co", role: "user" });
    expect(location(await proxy(request("/admin", jwt)))).toBe("http://localhost:3000/mis-boletos");
    expect(location(await proxy(request("/perfil", jwt)))).toBeNull();
  });
  it("el admin va a /admin, no a las páginas del jugador", async () => {
    const jwt = await signSession({ sub: "u1", email: "a@b.co", role: "admin" });
    expect(location(await proxy(request("/admin/loterias/1", jwt)))).toBeNull();
    expect(location(await proxy(request("/mis-boletos", jwt)))).toBe("http://localhost:3000/admin");
  });
  it("con sesión, el login lleva al inicio del rol", async () => {
    const a = await signSession({ sub: "u1", email: "a@b.co", role: "admin" });
    const u = await signSession({ sub: "u2", email: "c@d.co", role: "user" });
    expect(location(await proxy(request("/login", a)))).toBe("http://localhost:3000/admin");
    expect(location(await proxy(request("/login", u)))).toBe("http://localhost:3000/mis-boletos");
    expect(location(await proxy(request("/login")))).toBeNull();
  });
  it("una sesión alterada se borra", async () => {
    const r = await proxy(request("/perfil", "basura"));
    expect(location(r)).toContain("/login");
    expect(r.headers.get("set-cookie")).toContain(`${SESSION_COOKIE}=;`);
  });
});

describe("formatos", () => {
  it("varios", () => {
    expect(plural(1, "boleto", "boletos")).toBe("1 boleto");
    expect(plural(1500, "boleto", "boletos")).toBe("1.500 boletos");
    expect(formatDateTime(null)).toBe("—");
    expect(formatDateTime("2026-11-23T00:05:00Z")).toMatch(/22 nov.*21:05/);
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe("&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;");
  });
});
