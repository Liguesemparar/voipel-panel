import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BalancesList } from "@/app/(app)/balances/balances-list";
import type { ClientBalance } from "@/features/dashboard/balances";

const cb = (over: Partial<ClientBalance>): ClientBalance => ({
  clientId: "c1",
  name: "Cliente",
  billingType: "prepaid",
  minBalance: "50.00",
  total: "100.00",
  locations: [{ iCustomer: 1, name: "Loja 01", available: "100.00" }],
  lowest: { iCustomer: 1, name: "Loja 01", available: "100.00" },
  status: "ok",
  belowCount: 0,
  updatedAt: new Date("2026-11-29T12:00:00Z"),
  ...over,
});

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/ /g, " ").replace(/\s+/g, " ");

describe("BalancesList (tela Saldos)", () => {
  it("lista TODOS os clientes, não só os abaixo do mínimo, cada um com o seu status", () => {
    const html = renderToStaticMarkup(
      <BalancesList rows={[cb({ clientId: "a", name: "Baixo", status: "low", belowCount: 1 }), cb({ clientId: "b", name: "Folgado", status: "ok" }), cb({ clientId: "c", name: "Sem Minimo", status: "unset", minBalance: null })]} />,
    );
    const t = text(html);
    expect(t).toContain("Baixo");
    expect(t).toContain("Folgado");
    expect(t).toContain("Sem Minimo");
    expect(t).toContain("Abaixo do mínimo");
    expect(t).toContain("Dentro do mínimo");
    expect(t).toContain("Sem mínimo definido");
  });

  it("avisa em destaque (role=alert) só quando há cliente abaixo do mínimo", () => {
    const comAlerta = renderToStaticMarkup(<BalancesList rows={[cb({ name: "Baixo", status: "low", belowCount: 1 })]} />);
    expect(comAlerta).toContain('role="alert"');
    expect(text(comAlerta)).toContain("1 cliente tem local com saldo abaixo do mínimo");
    expect(renderToStaticMarkup(<BalancesList rows={[cb({ status: "ok" })]} />)).not.toContain('role="alert"');
  });

  it("sem clientes vinculados mostra o estado vazio", () => {
    expect(text(renderToStaticMarkup(<BalancesList rows={[]} />))).toContain("Nenhum cliente com locais vinculados");
  });

  it("informa quando os saldos foram atualizados (o mais antigo entre os clientes)", () => {
    const html = renderToStaticMarkup(<BalancesList rows={[cb({ updatedAt: new Date("2026-11-29T15:00:00Z") }), cb({ clientId: "z", updatedAt: new Date("2026-11-29T12:00:00Z") })]} />);
    expect(text(html)).toContain("Atualizado em 29/11/2026 09:00"); // 12:00 UTC = 09:00 em Brasília
  });
});
