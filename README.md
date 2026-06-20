# App Finanças

App de finanças pessoais multi-tenant — "espaços" financeiros **isolados** (ex: Pessoal × Empresa, que nunca se misturam). Mobile-first / PWA. Construído **fase por fase**; cada fase é um ciclo `brainstorming → spec → plano → implementação`. Spec do MVP: `especificacao-financas-mvp.md`. Specs por fase: `docs/superpowers/specs/`.

## Roadmap (fases)

| Fase | Escopo | Status |
|------|--------|--------|
| **0** | Base + Espaços: auth Google, workspaces (criar/alternar/convite), isolamento por espaço (2 camadas: extension + RLS), schema | ✅ Completa (mergeada) |
| **1** | Núcleo: contas de ativo, categorias, lançamento manual, transferência, extrato, saldo consolidado | 🚧 Spec escrita |
| **2** | Projeção: recorrência, estimativa/confirmação, transações futuras/`PENDING`, saldo previsto | ⏳ Planejada |
| **3** | Cartão: fatura (fechamento/vencimento), parcelamento, pagar fatura | ⏳ Planejada |
| **4** | Orçamento por categoria (orçado vs realizado + projeção temporal) | ⏳ Planejada |
| **5** | Caixinhas (sinking funds: reserva virtual, contribuir/resgatar, disponível ajustado) | ⏳ Planejada |
| **6** | Dashboard completo (7 widgets) + PWA (manifest/service worker/offline) + polish mobile | ⏳ Planejada |

### Itens deferidos (executar na fase indicada)

Decisões da Fase 1 que empurram trabalho explícito pra frente — registradas aqui pra não se perderem:

- **Fase 2:** `RecurringRule.accountId/categoryId` ganham `@relation` + FK; lógica de `status PENDING`, datas futuras e motor de saldo previsto. (Na Fase 1 lançamentos são só `CLEARED` e `data ≤ hoje`.)
- **Fase 3:** contas `CREDIT_CARD`, fatura e parcelamento; campos "parcelar" no quick-add (ocultos na Fase 1).
- **Fase 4:** UI de `monthlyBudgetCents` (campo já existe no schema, sem uso até aqui).
- **Fase 5:** caixinhas descontando do `disponivel` (na Fase 1 `disponivel == consolidado`).
- **Fase 6:** dashboard completo, service worker / offline (na Fase 1 só `manifest.json` + metadata).
- **Sem fase fixa:** envio de e-mail de convite (hoje é link-only, copiado à mão).

## Rodar local
1. `docker compose up -d` (aguarde healthy)
2. `npm install`
3. `npx prisma migrate deploy`
4. `npx auth secret --raw` → cole em `AUTH_SECRET` no `.env`
5. Configure o Google OAuth (abaixo) e preencha `AUTH_GOOGLE_ID`/`AUTH_GOOGLE_SECRET`
6. `npm run dev` → http://localhost:3000
7. Testes: `npm test` (precisa de Docker rodando)

## Google OAuth (dev)

> ✅ **Validado** — login Google ponta a ponta testado e funcionando 100% (smoke manual, 2026-06-20: login → bootstrap "Pessoal" → dashboard).

1. https://console.cloud.google.com/ → criar projeto `app-financas`.
2. APIs e serviços → Tela de permissão OAuth → **External** → preencher nome/e-mails → adicionar **test user** `jeanenglished@gmail.com`.
3. Credenciais → Criar → **ID do cliente OAuth** → **Aplicativo da Web**.
   - JavaScript origins: `http://localhost:3000`
   - Redirect URI: `http://localhost:3000/api/auth/callback/google`
4. Copiar Client ID/Secret → `.env`.
