import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { LowBalanceCard } from "@/app/(app)/dashboard/low-balance-widget";
import { lowBalanceClients, type ClientBalance } from "@/features/dashboard/balances";
import { formatBRL } from "@/lib/money";

// O botão chama uma server action; aqui só interessa que o card o inclua.
vi.mock("@/app/(app)/balances/refresh-balances-button", async () => {
  const React = await import("react");
  return { RefreshBalancesButton: () => React.createElement("button", { "data-refresh": "1" }, "Atualizar saldos") };
});

const cb = (over: Partial<ClientBalance> = {}): ClientBalance => ({
  clientId: "c1",
  name: "Rede Modelo",
  billingType: "postpaid",
  minBalance: "50.00",
  total: "120.00",
  locations: [
    { iCustomer: 1, name: "Loja 03", available: "12.40" },
    { iCustomer: 2, name: "Loja 05", available: "80.00" },
  ],
  lowest: { iCustomer: 1, name: "Loja 03", available: "12.40" },
  status: "low",
  belowCount: 1,
  updatedAt: new Date("2026-11-29T12:00:00Z"),
  ...over,
});

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/ /g, " ").replace(/\s+/g, " ");

describe("lowBalanceClients", () => {
  it("fica só com os clientes abaixo do mínimo, na ordem recebida (ok e sem mínimo não entram)", () => {
    const rows = [cb({ clientId: "a", name: "A", status: "low" }), cb({ clientId: "b", name: "B", status: "ok" }), cb({ clientId: "c", name: "C", status: "unset", minBalance: null }), cb({ clientId: "d", name: "D", status: "low" })];
    expect(lowBalanceClients(rows).map((r) => r.name)).toEqual(["A", "D"]);
    expect(lowBalanceClients([cb({ status: "ok" })])).toEqual([]);
  });
});

describe("LowBalanceCard", () => {
  it("não renderiza nada quando nenhum cliente está abaixo do mínimo", () => {
    expect(renderToStaticMarkup(<LowBalanceCard clients={[]} />)).toBe("");
  });

  it("mostra o título, a contagem e, por cliente, o menor saldo, o local, o mínimo e quantos locais estão abaixo", () => {
    const html = renderToStaticMarkup(<LowBalanceCard clients={[cb(), cb({ clientId: "c2", name: "Casa das Chaves", belowCount: 2, lowest: { iCustomer: 9, name: "Loja 01", available: "3.10" } })]} />);
    const t = text(html);
    expect(t).toContain("Saldo abaixo do mínimo");
    expect(t).toContain("2 clientes têm");
    expect(t).toContain("Rede Modelo");
    expect(t).toContain("Casa das Chaves");
    expect(t).toContain(formatBRL("12.40"));
    expect(t).toContain("Loja 03");
    expect(t).toContain(`mín. ${formatBRL("50.00")} por local`);
    expect(t).toContain("1 local abaixo");
    expect(t).toContain("2 locais abaixo");
  });

  it("no singular: '1 cliente tem'", () => {
    expect(text(renderToStaticMarkup(<LowBalanceCard clients={[cb()]} />))).toContain("1 cliente tem");
  });

  it("leva ao cliente e à tela de saldos, e permite atualizar na hora", () => {
    const html = renderToStaticMarkup(<LowBalanceCard clients={[cb({ clientId: "abc-123" })]} />);
    expect(html).toContain('href="/clients/abc-123"');
    expect(html).toContain('href="/balances"');
    expect(html).toContain("data-refresh");
  });

  it("é um alerta (destrutivo), sem o fundo branco padrão do card", () => {
    const cls = renderToStaticMarkup(<LowBalanceCard clients={[cb()]} />).match(/data-slot="card"[^>]*?class="([^"]*)"/)?.[1] ?? "";
    expect(cls).toMatch(/(^|\s)bg-destructive\/5(\s|$)/);
    expect(cls).not.toMatch(/(^|\s)bg-card(\s|$)/);
  });
});
