import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AppNav } from "@/components/app-nav";

let pathname = "/";
vi.mock("next/navigation", () => ({
  usePathname: () => pathname,
  useRouter: () => ({ push() {}, refresh() {} }),
}));
vi.mock("@/lib/auth-client", () => ({ authClient: { signOut: async () => {} } }));

const hrefs = (html: string) => [...html.matchAll(/<a[^>]*href="([^"]+)"/g)].map((m) => m[1]);

describe("AppNav", () => {
  it("tem o item Saldos, logo depois de Clientes", () => {
    pathname = "/";
    const html = renderToStaticMarkup(<AppNav />);
    expect(hrefs(html)).toEqual(["/", "/clients", "/balances", "/invoices", "/sync", "/settings"]);
    expect(html).toContain("Saldos");
  });

  it("marca Saldos como página atual dentro de /balances", () => {
    pathname = "/balances";
    const html = renderToStaticMarkup(<AppNav />);
    const link = html.match(/<a[^>]*href="\/balances"[^>]*>/)?.[0] ?? "";
    expect(link).toContain('aria-current="page"');
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
  });

  it("a navegação horizontal (celular) usa os mesmos itens, e Usuários só aparece para admin", () => {
    pathname = "/";
    expect(hrefs(renderToStaticMarkup(<AppNav orientation="horizontal" />))).toContain("/balances");
    expect(hrefs(renderToStaticMarkup(<AppNav isAdmin />))).toContain("/users");
    expect(hrefs(renderToStaticMarkup(<AppNav />))).not.toContain("/users");
  });
});
