import { PageHeader } from "@/components/page-header";
import { getDb } from "@/db/client";
import { clientBalances } from "@/features/dashboard/balances";
import { requireUser } from "@/lib/auth-server";
import { BalancesList } from "./balances-list";
import { RefreshBalancesButton } from "./refresh-balances-button";

export const dynamic = "force-dynamic";

export default async function BalancesPage() {
  await requireUser();
  const rows = await clientBalances(getDb());
  return (
    <>
      <PageHeader
        title="Saldos"
        description="Saldo disponível de cada cliente no PortaOne, somando os locais (pré e pós-pago). O serviço é suspenso por local, então o alerta compara o saldo mínimo com o MENOR saldo entre os locais."
        actions={<RefreshBalancesButton />}
      />
      <BalancesList rows={rows} />
    </>
  );
}
