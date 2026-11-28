# voipel-panel

Painel interno de gestão de contas VoIP lidas do PortaOne: cadastro de clientes e locais de acesso, espelho dos XDRs em Postgres e relatório mensal em PDF.

- Design: `docs/superpowers/specs/2026-11-28-voipel-panel-design.md`
- Plano de implementação: `docs/superpowers/plans/2026-11-28-voipel-panel.md`
- Deploy e operação: `docs/deploy.md`

## Desenvolvimento

```bash
cp .env.example .env.local     # preencha as credenciais do PortaOne
docker compose up -d           # Postgres local (bancos voipel e voipel_test)
npm install
npm run db:migrate
npm run user:create -- voce@empresa.com "senha" "Seu Nome"
npm run dev                    # http://localhost:3000
npm test
```
