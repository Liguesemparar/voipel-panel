# Deploy e operação

Painel interno `voipel-panel` na Vercel (plano Hobby) + Postgres do Marketplace da Vercel (Neon) + cron-job.org.

## 1. Banco de dados (produção)

1. No projeto da Vercel: **Storage → Create Database → Neon (Marketplace)**. A integração injeta `DATABASE_URL` (e variantes) no projeto.
2. Traga as variáveis para a máquina e aplique as migrations:
   ```bash
   vercel env pull .env.production.local
   DATABASE_URL="$(grep ^DATABASE_URL= .env.production.local | cut -d= -f2- | tr -d '"')" npm run db:migrate
   ```
   (`.env*.local` está no `.gitignore`.) Repita o `db:migrate` a cada release que traga migration nova.

## 2. Variáveis de ambiente (Vercel → Settings → Environment Variables)

| Variável | Valor |
|---|---|
| `DATABASE_URL` | injetada pela integração Neon |
| `PORTAONE_BASE_URL` | `https://<host-do-portaone>:8442` (interface Reseller; a API é `/rest/...`) |
| `PORTAONE_LOGIN` | login do usuário de API |
| `PORTAONE_API_TOKEN` | "Token de API" do usuário (tela *web_self_care*) — usado no `Session/login` no lugar da senha |
| `CRON_SECRET` | segredo longo e aleatório (`openssl rand -hex 32`) |
| `BETTER_AUTH_SECRET` | segredo ≥ 32 caracteres (`openssl rand -hex 32`) |
| `BETTER_AUTH_URL` | URL pública do painel, ex.: `https://painel.seudominio.com.br` |

**Antes de produção:** gere um **novo** token de API (o de desenvolvimento circulou em conversa) e use um usuário de API **somente leitura** — o painel nunca escreve no PortaOne. Troque também qualquer senha que tenha sido compartilhada.

## 3. Usuários da equipe

Não há cadastro público. Dois tipos de usuário: **admin** (também gerencia usuários) e **comum** (usa o painel, sem a tela de Usuários).

O primeiro administrador é criado pelo terminal, apontando para o banco de produção (pelo terminal o tipo padrão é `admin`):

```bash
DATABASE_URL=... BETTER_AUTH_SECRET=... npm run user:create -- pessoa@empresa.com "senha-forte" "Nome da Pessoa"
# para um usuário comum: acrescente  --role common
```

Depois disso, administradores criam, editam, redefinem a senha e excluem usuários em **Usuários** no painel. Regras: ninguém exclui a si mesmo, o último admin não pode ser excluído nem rebaixado, e redefinir a senha encerra as sessões abertas. A migration que introduziu os tipos promove os usuários que já existiam a admin.

## 4. Sincronização horária (cron-job.org)

O plano Hobby da Vercel não tem cron de hora em hora, então um job externo chama o endpoint:

- **URL:** `https://<painel>/api/cron/sync`
- **Método:** `POST` (GET também funciona)
- **Cabeçalho:** `Authorization: Bearer <CRON_SECRET>`
- **Agenda:** de hora em hora (`0 * * * *`)
- O endpoint responde **202 imediatamente** e termina o trabalho em segundo plano (limite de 300 s por execução); falhas aparecem em **Sincronização** no painel. Sem o cabeçalho correto a resposta é 401.

Só os customers **vinculados a um local** são sincronizados. Ao vincular um local novo, o painel dispara um backfill desde a **segunda-feira da semana que contém o dia 1º do mês anterior** (o dashboard compara mês atual × anterior e semanas completas). Para locais já vinculados com histórico menor, use **Carregar histórico** em Sincronização ou no aviso do dashboard.

## 5. Primeira vez

1. Entre no painel → **Clientes → Novo cliente** (dia inicial do período e dias até o vencimento).
2. No cliente, **Atualizar lista do PortaOne** e vincule cada customer a um local.
3. **Contas**: as contas dos períodos que fecham são geradas pelo cron (seção 9). Para gerar uma conta antes, ou de um período antigo, use **Gerar conta** na aba Contas do cliente (os dados do período são atualizados no PortaOne antes de gerar; se o PortaOne estiver fora do ar, nenhuma conta é gerada).
4. Clientes com cobrança fora do PortaOne (por exemplo, taxa extra por DIDs): lance o ajuste como *Credit Adjustment* no PortaOne **antes** do fechamento do período — o painel só mostra valores que existem no PortaOne. Se lançar depois que a conta já foi gerada, use **Regerar** (nasce a versão 2; a 1 fica guardada).

## 6. Conferência

```bash
npm test            # testes unitários e de integração (precisa do Postgres local: docker compose up -d)
npm run verify:live # sincroniza do PortaOne real para um banco descartável e confere com as planilhas de out/2026
npm run build
```

## 7. Cabeçalho, rodapé e logotipo das contas

Em **Configurações** (qualquer usuário logado) define-se o que sai no PDF: título e linhas do cabeçalho (até 5 linhas), rodapé (até 3 linhas) e se o logotipo aparece. Os padrões vêm do site público da LigueSemParar (telefone, e-mail de suporte e site). O botão **Pré-visualizar PDF** gera uma conta de exemplo com os valores do formulário, sem salvar.

O logotipo é o da LigueSemParar (`public/brand/liguesemparar-logo.svg`; para o PDF foi convertido em PNG transparente e embutido em `src/features/reports/pdf/logo.ts`). Para trocar a marca, substitua o SVG, gere o PNG novamente e atualize esse módulo. A migration `0003` cria a tabela `report_settings`.

## 8. Tipo de cliente (pré/pós) e saldo mínimo

Cada cliente tem um **tipo**: pré-pago (padrão) ou pós-pago. Pós-pago é o cliente de uso ilimitado com acerto no fim do mês (a migration `0004` marcou como pós-pagos, pelo nome, os clientes que já existiam quando ela foi aplicada; para os demais, escolha o tipo ao cadastrar ou editar o cliente). Para pós-pagos:

- a conta em PDF **não** tem a seção "Pagamentos / créditos manuais" nem coluna de saldo (as recargas são só saldo operacional);
- a listagem de XDRs não mostra créditos.

Em pré-pagos a conta mostra os créditos e o saldo disponível.

O **saldo mínimo por local** (opcional, no cadastro do cliente) alimenta o alerta de saldo: o painel soma o saldo disponível dos locais (`−balance` do customer no PortaOne) e avisa quando o MENOR saldo entre os locais fica abaixo do mínimo, porque o serviço é suspenso por customer.

- **Início (home):** mostra só o bloco **"Saldo abaixo do mínimo"**, e apenas quando há cliente nessa situação (sem alerta, o bloco não aparece). Cada linha traz o menor saldo, o local, o mínimo e quantos locais estão abaixo, com atalhos para o cliente e para a tela **Saldos**.
- **Saldos (menu lateral):** a lista completa de todos os clientes, com o saldo total, o menor saldo por local, o status (abaixo / dentro do mínimo / sem mínimo definido) e o detalhe de cada local ao expandir.

Os saldos são atualizados a cada sincronização horária; o botão **Atualizar saldos** (na home, dentro do alerta, e na tela Saldos) consulta o PortaOne na hora.

## 9. Contas mensais: geração automática e armazenamento

A conta de telefonia é um **PDF mensal por cliente**, gerado pelo mesmo cron horário da sincronização (`/api/cron/sync`): primeiro atualiza os dados e, em seguida, gera as contas devidas.

- **Quando:** 6 h (horário de Brasília) depois que o período do cliente fecha, por exemplo, período 26→25: gerada em 26 às 06:00. Só olha períodos que fecharam há no máximo 10 dias (no primeiro uso não inunda de contas antigas; essas se geram manualmente na aba Contas do cliente). Clientes inativos ou sem locais ficam de fora.
- **Idempotente:** rodar de hora em hora não duplica. Se o PortaOne estiver fora do ar, a conta não é gerada e o cron tenta de novo na hora seguinte (o erro aparece em **Sincronização**, como "geração de contas").
- **Documento fixo:** a conta guarda o PDF e os totais da época. "Regerar" cria a **versão 2** (a 1 continua guardada). O vencimento é o fim do período + os dias do cadastro do cliente.
- **Onde ficam os PDFs:** em desenvolvimento, na pasta `.storage/invoices/` (ou `INVOICE_STORAGE_DIR`). Na Vercel, no **Vercel Blob em modo privado** (não existe URL pública; o download passa por `/api/invoices/<id>/pdf`, com sessão).

### Configurar o Vercel Blob (uma vez)

1. Crie o store privado e conecte ao projeto: `vercel blob create-store contas --access private` (ou **Storage → Create → Blob (Private)** no painel e **Connect Project**).
2. Isso injeta `BLOB_STORE_ID` (credencial OIDC) ou `BLOB_READ_WRITE_TOKEN`. Sem uma delas, a Vercel não gera contas (falha com mensagem clara, em vez de gravar no disco efêmero da função).
3. Faça um deploy e use **Gerar conta** em um cliente: o PDF aparece na aba Contas e o download funciona.

### E-mail do cliente

Cada cliente tem um campo de **e-mail** (Editar cliente). É para onde a conta é enviada (seção 10).

## 10. Envio das contas por e-mail (Resend) — sempre manual

Nenhuma conta é enviada sozinha. O cron só **gera** a conta; ela fica **aguardando revisão** e aparece na **home** (widget "Contas aguardando revisão") e na aba **Contas** do cliente. Um usuário abre **Revisar** (PDF ao lado do e-mail), confere e escolhe **Enviar e-mail** ou **Ignorar envio**. Uma conta ignorada continua na aba Contas e pode ser enviada depois; uma enviada pode ser **reenviada**. Regerar uma conta tira as versões anteriores ainda pendentes da fila.

Variáveis de ambiente:

| Variável | Para quê |
|---|---|
| `RESEND_API_KEY` | chave da API do Resend (uma chave "só envio" basta) |
| `EMAIL_FROM` | **obrigatória**; remetente de um **domínio verificado** no Resend, ex.: `LigueSemParar <contas@liguesemparar.com.br>` |
| `EMAIL_REPLY_TO` | opcional; para onde vão as respostas |
| `EMAIL_REDIRECT_TO` | opcional; **modo de teste**: todos os e-mails vão para este endereço (assunto com `[TESTE]` e o destinatário original no topo) |
| `EMAIL_TRANSPORT=log` | envio **simulado**: nenhum e-mail sai; só registra (bom para desenvolvimento) |

**Primeiro envio real:** defina `EMAIL_FROM` (domínio verificado) e, para testar sem risco, `EMAIL_REDIRECT_TO` com o seu e-mail; revise uma conta e envie. Quando estiver satisfeito, remova `EMAIL_REDIRECT_TO`.

Todo envio fica registrado (tabela `email_messages`: destinatários, assunto, anexos, status, id do Resend e quem enviou). O motor de e-mail (`src/features/email`) é genérico: para outro tipo de e-mail, crie um template em `src/features/email/templates/` e chame `sendEmail(...)`.

## 11. Franquia de minutos das linhas DC (widget da home)

A home mostra, para um conjunto fixo de linhas de **outro portal PortaBilling** (o portal "DC", realm *Customer*, porta `8444`), uma barra de progresso com os **minutos de voz usados da franquia** de cada linha. Esse portal é usado **só para esse indicador**: nenhum xDR/ligação é lido e nada é gravado no banco.

| Variável | Para quê |
|---|---|
| `PORTAONE_DC_BASE_URL` | URL do portal DC, com a porta, ex.: `https://portal-dc.exemplo.com:8444` |
| `PORTAONE_DC_LOGIN` | login do cliente no portal DC |
| `PORTAONE_DC_PASSWORD` | senha desse login (o portal DC autentica por senha) |
| `PORTAONE_DC_ACCOUNTS` | ids das linhas, separados por vírgula, ex.: `linha-a-sip,linha-b-sip,linha-c-sip` |

Todas são opcionais: sem elas, o widget só avisa o que falta configurar (o resto do painel não é afetado). Na Vercel, cadastre as quatro em **Settings → Environment Variables** e faça um redeploy.

Como funciona:

- Cada linha vira uma coluna com **usado de limite**, % usado, minutos restantes e quando a franquia renova. A barra muda de cor: normal até 80%, **âmbar** a partir de 80% (atenção), **vermelha** a partir de 95% (crítico) e quando esgota (100%).
- A leitura usa `Account/get_full_vd_counter_info` e é guardada em memória por **1 minuto**; várias pessoas na home no mesmo minuto geram uma única consulta ao portal.
- Se uma atualização falhar, o widget mostra a **última leitura boa**, marcada como defasada. Se o portal **recusar o login**, as novas tentativas são pausadas por 10 minutos, porque o PortaBilling bloqueia a conta após várias senhas erradas.
- A home não espera esse portal: o widget carrega em segundo plano (com um esqueleto no lugar) e tem um limite de 8 s.
