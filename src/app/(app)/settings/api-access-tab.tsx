import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getDb } from "@/db/client";
import { listApiTokens } from "@/features/api-tokens/service";
import { readDcConfig } from "@/features/franchise/config";
import { apiBaseUrl, buildApiExample } from "@/features/franchise/api-example";
import { CreateApiTokenDialog } from "./api-token-dialogs";
import { ApiTokensList } from "./api-tokens-list";
import { ApiUsageCard } from "./api-usage-card";

/** Aba "API externa" (só administradores): tokens de acesso e como chamar a rota de franquia. */
export async function ApiAccessTab() {
  const tokens = await listApiTokens(getDb());
  const dc = readDcConfig();
  const accounts = dc.ok ? dc.config.accounts : [];
  const example = buildApiExample({ baseUrl: apiBaseUrl(), accounts });

  return (
    <div className="grid gap-6">
      <Card className="gap-0 pb-0">
        <CardHeader className="border-b">
          <CardTitle>Tokens de acesso</CardTitle>
          <CardDescription>Cada sistema que consulta a API usa o seu token. Revogue o token para cortar o acesso na hora.</CardDescription>
          <CardAction>
            <CreateApiTokenDialog />
          </CardAction>
        </CardHeader>
        <CardContent className="px-0">
          <ApiTokensList tokens={tokens} />
        </CardContent>
      </Card>

      <ApiUsageCard example={example} sampleAccounts={accounts.length === 0} />
    </div>
  );
}
