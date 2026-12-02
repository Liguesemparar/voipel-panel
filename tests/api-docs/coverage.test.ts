import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { API_ENDPOINTS } from "@/features/api-docs/registry";

const API_ROOT = path.resolve(__dirname, "../../src/app/api/v1");
const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;

function routeFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return routeFiles(full);
    return name === "route.ts" || name === "route.tsx" ? [full] : [];
  });
}

/** Métodos HTTP exportados por um route.ts (`export function GET`, `export const GET`, `export { GET }`). */
function exportedMethods(source: string): string[] {
  return METHODS.filter((m) =>
    new RegExp(`export\\s+(?:async\\s+)?function\\s+${m}\\b|export\\s+(?:const|let)\\s+${m}\\b|export\\s*\\{[^}]*\\b${m}\\b[^}]*\\}`).test(source),
  );
}

/** src/app/api/v1/clients/[id]/route.ts → /api/v1/clients/{id} */
function urlPath(file: string): string {
  const rel = path.relative(path.resolve(__dirname, "../../src/app"), path.dirname(file));
  return "/" + rel.split(path.sep).map((seg) => seg.replace(/^\[(.+)\]$/, "{$1}")).join("/");
}

const implemented = routeFiles(API_ROOT)
  .flatMap((f) => exportedMethods(readFileSync(f, "utf8")).map((m) => `${m} ${urlPath(f)}`))
  .sort();
const documented = API_ENDPOINTS.map((e) => `${e.method} ${e.path}`).sort();

describe("documentação da API externa × rotas em src/app/api/v1", () => {
  it("encontra ao menos a rota de franquia (o varredor funciona)", () => {
    expect(implemented).toContain("GET /api/v1/franchise");
  });

  it("toda rota da API tem documentação", () => {
    const missing = implemented.filter((r) => !documented.includes(r));
    expect(
      missing,
      `Rota(s) sem documentação: ${missing.join(", ")}. Documente em src/features/<área>/api-doc.ts e registre em src/features/api-docs/registry.ts (passo a passo em docs/api-externa.md).`,
    ).toEqual([]);
  });

  it("toda documentação descreve uma rota que existe", () => {
    const stale = documented.filter((r) => !implemented.includes(r));
    expect(stale, `Documentação de rota inexistente: ${stale.join(", ")}. Remova de src/features/api-docs/registry.ts ou crie a rota.`).toEqual([]);
  });
});
