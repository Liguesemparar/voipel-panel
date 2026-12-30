import { handleFranchise } from "@/features/franchise/route-handler";

export const dynamic = "force-dynamic";

/** Franquia das linhas DC (comportamento completo). Ver `handleFranchise`. */
export async function GET(req: Request) {
  return handleFranchise(req);
}
