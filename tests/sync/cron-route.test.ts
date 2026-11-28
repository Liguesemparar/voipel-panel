import { beforeEach, describe, expect, it, vi } from "vitest";

const hoisted = vi.hoisted(() => ({
  background: [] as Promise<unknown>[],
  runSync: vi.fn(),
}));

vi.mock("@/lib/background", () => ({
  runInBackground: (fn: () => Promise<unknown>) => {
    hoisted.background.push(fn());
  },
}));
vi.mock("@/features/sync/deps", () => ({ buildSyncDeps: () => ({}) }));
vi.mock("@/features/sync/run-sync", () => ({ runSync: hoisted.runSync }));

import { GET, POST } from "@/app/api/cron/sync/route";

const req = (auth?: string, method = "POST") =>
  new Request("http://localhost/api/cron/sync", { method, headers: auth ? { Authorization: auth } : {} });

beforeEach(() => {
  hoisted.background.length = 0;
  hoisted.runSync.mockReset();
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
    expect(hoisted.runSync).toHaveBeenCalledWith(expect.anything(), { kind: "hourly", budgetMs: 240_000 });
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
});
