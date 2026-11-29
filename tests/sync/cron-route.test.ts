import { beforeEach, describe, expect, it, vi } from "vitest";

const hoisted = vi.hoisted(() => ({
  background: [] as Promise<unknown>[],
  runSync: vi.fn(),
  runBilling: vi.fn(),
  order: [] as string[],
}));

vi.mock("@/lib/background", () => ({
  runInBackground: (fn: () => Promise<unknown>) => {
    hoisted.background.push(fn());
  },
}));
vi.mock("@/features/sync/deps", () => ({ buildSyncDeps: () => ({}) }));
vi.mock("@/features/sync/run-sync", () => ({ runSync: hoisted.runSync }));
vi.mock("@/features/invoices/billing", () => ({ runBilling: hoisted.runBilling }));
vi.mock("@/features/invoices/storage", () => ({ getInvoiceStorage: () => "STORAGE" }));

import { GET, POST } from "@/app/api/cron/sync/route";

const req = (auth?: string, method = "POST") =>
  new Request("http://localhost/api/cron/sync", { method, headers: auth ? { Authorization: auth } : {} });

beforeEach(() => {
  hoisted.background.length = 0;
  hoisted.runSync.mockReset();
  hoisted.runBilling.mockReset();
  hoisted.order.length = 0;
  process.env.CRON_SECRET = "segredo-do-cron";
});

describe("/api/cron/sync", () => {
  it("sem Authorization → 401 e não roda sync", async () => {
    const res = await POST(req());
    expect(res.status).toBe(401);
    expect(hoisted.runSync).not.toHaveBeenCalled();
  });

  it("segredo errado → 401", async () => {
    expect((await POST(req("Bearer errado"))).status).toBe(401);
  });

  it("com o segredo → 202 imediatamente, e o trabalho continua em segundo plano", async () => {
    let finish!: () => void;
    hoisted.runSync.mockReturnValue(new Promise<void>((r) => (finish = r)));
    const res = await POST(req("Bearer segredo-do-cron"));
    expect(res.status).toBe(202);
    expect(hoisted.runSync).toHaveBeenCalledWith(expect.anything(), { kind: "hourly", budgetMs: 120_000 });
    let done = false;
    hoisted.background[0].then(() => (done = true));
    await new Promise((r) => setTimeout(r, 20));
    expect(done).toBe(false);
    finish();
    await hoisted.background[0];
    expect(done).toBe(true);
  });

  it("GET também é aceito", async () => {
    hoisted.runSync.mockResolvedValue({});
    expect((await GET(req("Bearer segredo-do-cron", "GET"))).status).toBe(202);
  });

  it("depois da sincronização, gera as contas devidas (com o armazenamento e um orçamento de tempo próprio)", async () => {
    hoisted.runSync.mockImplementation(async () => {
      hoisted.order.push("sync");
      return {};
    });
    hoisted.runBilling.mockImplementation(async () => {
      hoisted.order.push("billing");
      return { generated: 0 };
    });
    await POST(req("Bearer segredo-do-cron"));
    await hoisted.background[0];
    expect(hoisted.order).toEqual(["sync", "billing"]);
    expect(hoisted.runBilling).toHaveBeenCalledWith(expect.objectContaining({ storage: "STORAGE" }), { budgetMs: 100_000 });
  });

  it("falha na sincronização não impede a geração das contas (a conta sincroniza o período por conta própria)", async () => {
    hoisted.runSync.mockRejectedValue(new Error("PortaOne fora"));
    hoisted.runBilling.mockResolvedValue({ generated: 0 });
    await POST(req("Bearer segredo-do-cron"));
    await hoisted.background[0];
    expect(hoisted.runBilling).toHaveBeenCalledTimes(1);
  });
});
