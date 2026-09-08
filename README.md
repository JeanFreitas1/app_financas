# App Finanças

App de finanças pessoais multi-tenant — "espaços" financeiros **isolados** (ex: Pessoal × Empresa, que nunca se misturam). Mobile-first / PWA. Construído **fase por fase**; cada fase é um ciclo `brainstorming → spec → plano → implementação`. Spec do MVP: `especificacao-financas-mvp.md`. Specs por fase: `docs/superpowers/specs/`.

## Roadmap (fases)

| Fase | Escopo | Status |
|------|--------|--------|
| **0** | Base + Espaços: auth Google, workspaces (criar/alternar/convite), isolamento por espaço (2 camadas: extension + RLS), schema | ✅ Completa (mergeada) |
| **1** | Núcleo: contas de ativo, categorias, lançamento manual, transferência, extrato, saldo consolidado | ✅ Completa (mergeada) |
| **2** | Projeção: recorrência, estimativa/confirmação, transações futuras/`PENDING`, saldo previsto | ✅ Completa (mergeada) |
| **3** | Cartão: fatura (fechamento/vencimento), parcelamento, pagar fatura | ✅ Completa (mergeada) |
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
8. E2E (Playwright): `npm run e2e` — sobe o `next dev` sozinho, cria um usuário de teste
   (`e2e@financas.local`) com sessão injetada direto no banco (sem passar pelo Google) e percorre
   as etapas 03–13 do `GUIA-DE-TESTES.html`. Relatório e traces ficam em `%TEMP%/app-financas-e2e`
   (fora do projeto de propósito: gravar ali dentro dispara o watcher do Next e recompila em loop).
   Primeira vez: `npx playwright install chromium`.
   `npm run e2e:visual` semeia dados e fotografa todas as telas (2 temas × 2 tamanhos) em `%TEMP%/app-financas-e2e/shots`.

## Google OAuth (dev)

> ✅ **Validado** — login Google ponta a ponta testado e funcionando 100% (smoke manual, 2026-06-20: login → bootstrap "Pessoal" → dashboard).

1. https://console.cloud.google.com/ → criar projeto `app-financas`.
2. APIs e serviços → Tela de permissão OAuth → **External** → preencher nome/e-mails → adicionar **test user** `jeanenglished@gmail.com`.
3. Credenciais → Criar → **ID do cliente OAuth** → **Aplicativo da Web**.
   - JavaScript origins: `http://localhost:3000`
   - Redirect URI: `http://localhost:3000/api/auth/callback/google`
4. Copiar Client ID/Secret → `.env`.

## Smoke test (Fase 1 — UI)

> Validação manual no browser dos fluxos da Fase 1. Pré-requisito: app rodando (`npm run dev`) com Docker/Postgres no ar e login Google configurado.

**Setup**
- Suba o app com `npm run dev` (Docker/Postgres no ar).
- Abra `/login` sem session cookie: confirme página mínima, fundo cinza escuro e botão "Entrar com Google".
- Clique "Entrar com Google", complete o OAuth e confirme que cai no `/dashboard` autenticado.
- No 1º login, confirme que o espaço "Pessoal" foi criado automaticamente com ~10 categorias pt-BR (Alimentação, Transporte, Moradia, Contas, Saúde, Lazer, Compras, Educação, Salário, Outras receitas).
- Faça logout/login novamente e confirme que NÃO há categorias duplicadas (seed idempotente).

### Entrada & navegação
- [ ] Acesse qualquer rota `/(app)/*` sem session cookie e confirme redirecionamento para `/login`.
- [ ] No dashboard, confirme o BottomNav fixo na base com 5 abas: Início | Lançamentos | FAB + | Contas | Mais (ícone + label, fundo branco).
- [ ] Toque "Início" → vai para `/dashboard`, aba fica azul, demais cinzas.
- [ ] Toque "Lançamentos" → vai para `/lancamentos`, aba fica azul.
- [ ] Toque "Contas" → vai para `/contas`, aba fica azul.
- [ ] Toque "Mais" → vai para `/mais/espacos`, aba fica azul.
- [ ] No header, confirme o seletor "Espaços" com o espaço atual e opção de trocar.
- [ ] Com 2+ espaços, troque o espaço no header e confirme que a página recarrega e que contas/categorias/transações/saldo refletem apenas o espaço ativo (sem mistura de dados).

### Quick-add (fluxo principal, alvo <5s)
- [ ] Toque o FAB + central e confirme que o QuickAddSheet abre (backdrop preto 40%, sheet branco arredondado no topo com handle visual).
- [ ] Digite no Numpad (ex.: `5` `0` `0`) e confirme o display "R$ 5,00"; toque ⌫ e confirme que volta para "R$ 0,50".
- [ ] Deixe o tipo em "Despesa" (vermelho), toque "Receita" (verde) e confirme que os chips de categoria trocam para o tipo escolhido e a seleção de categoria é zerada.
- [ ] Toque um chip de categoria e confirme seleção destacada (fundo escuro, texto branco).
- [ ] Toque um chip de conta e confirme seleção destacada.
- [ ] Use o input de data e confirme que o padrão é hoje (fuso America/Sao_Paulo, formato YYYY-MM-DD).
- [ ] Tente "Salvar" com valor 0 → confirme erro "Informe um valor maior que zero." (sheet permanece aberto).
- [ ] Tente "Salvar" sem conta selecionada → confirme erro "Selecione uma conta." (sheet permanece aberto).
- [ ] Tente "Salvar" com data no futuro → confirme que o lançamento NÃO é criado e que aparece um erro de validação de data (regra: data ≤ hoje, fuso America/Sao_Paulo).
- [ ] Preencha um caminho feliz completo (ex.: R$ 15,00, Despesa, Alimentação, conta, hoje) e toque "Salvar": confirme botão "Salvando…", sheet fecha, transação aparece em `/lancamentos` agrupada no dia de hoje e o saldo atualiza.
- [ ] Reabra o quick-add e confirme que categoria e conta do lançamento anterior vêm pré-selecionadas (defaults por espaço em localStorage).
- [ ] Toque "+ nova" nos chips de categoria, informe um nome no `prompt()` e confirme que a categoria é criada inline e fica auto-selecionada.
- [ ] Force um erro de servidor no submit e confirme mensagem em vermelho inline com o sheet ainda aberto.
- [ ] Feche o sheet pelo backdrop ou pelo ✕ e confirme que ele desaparece.

### Contas
- [ ] Abra `/contas`: confirme h1 "Contas", botão "+ Nova conta" e lista de contas ativas em cards (nome, tipo, saldo). Se vazio, confirme "Nenhuma conta ainda. Crie a primeira!".
- [ ] Confirme o saldo formatado em BRL (`formatCents`), com cor vermelha (`text-red-600`) quando negativo.
- [ ] Toque "+ Nova conta": confirme o sheet "Nova conta" com Nome, Tipo (apenas CHECKING/SAVINGS/CASH — sem CREDIT_CARD) e Saldo inicial.
- [ ] No campo Saldo inicial, digite `1500,00` e confirme o preview formatado "1.500,00" abaixo do input.
- [ ] Tente criar conta com nome vazio e confirme erro (faixa vermelha no topo ou erro no campo "name"), botão desabilitado durante o salvamento.
- [ ] Crie a conta (ex.: nome, CHECKING, R$ 1.000): confirme que o sheet fecha, a conta entra na lista e o saldo consolidado aumenta em R$ 1.000.
- [ ] Toque "Editar" em uma conta: confirme sheet "Editar conta" só com o Nome preenchido (sem Tipo/Saldo), botão "Salvar alterações"; salve e confirme o novo nome na lista.
- [ ] Toque "Arquivar" em uma conta: confirme o `confirm()` "Arquivar esta conta? Ela ficará oculta da lista principal."; ao confirmar, a conta sai da lista principal.
- [ ] Expanda o `<details>` "Arquivadas (N)" e confirme a conta arquivada com badge cinza "Arquivada" (sem botões Editar/Arquivar).
- [ ] Confirme que o saldo consolidado MANTÉM as contas arquivadas (o valor total não cai ao arquivar).

### Categorias (em Mais)
- [ ] Abra `/mais/categorias`: confirme h1 "Categorias" e duas seções, "DESPESAS" e "RECEITAS", cada uma com a árvore de categorias.
- [ ] Confirme que cada linha mostra ícone (emoji, padrão 📁), bolinha de cor, nome e 3 ações (editar/arquivar/excluir); filhos aparecem indentados.
- [ ] Toque "+ Nova categoria": confirme o form inline com Tipo (EXPENSE/INCOME), Nome, Categoria Pai, Ícone (emoji) e Cor (color picker).
- [ ] Mude o "Tipo" entre EXPENSE e INCOME e confirme que o select "Categoria Pai" recarrega só com categorias do tipo escolhido e a seleção de pai é resetada.
- [ ] Crie uma filha (ex.: "Supermercado" com pai "Alimentação", ícone 🛒, cor): confirme que aparece indentada sob o pai com ícone/cor corretos.
- [ ] Tente criar categoria sem nome e confirme erro em vermelho (faixa) no topo do form.
- [ ] Toque "editar" em uma categoria: confirme o EditSheet com Nome e Categoria Pai (a própria categoria é excluída da lista de pais); altere o nome e confirme atualização na árvore.
- [ ] Toque "arquivar": confirme o `confirm()` "Arquivar esta categoria? Ela ficará oculta da lista."; ao confirmar, ela some da árvore e dos seletores do quick-add/filtros (transações existentes mantêm a categoria).
- [ ] Toque "excluir": confirme o `confirm()` com o nome avisando que é PERMANENTE e que transações perdem o vínculo (histórico mantido); ao confirmar, a categoria é removida.

### Lançamentos
- [ ] Abra `/lancamentos`: confirme h1 "Lançamentos", os filtros (Conta, Categoria, De, Até) e a lista sem limite de 10.
- [ ] Confirme que os lançamentos vêm agrupados por dia (mais recentes primeiro), com header do dia (ex.: "20 jun seg").
- [ ] Em cada linha, confirme ícone/cor da categoria, descrição (ou nome da categoria), conta + quem lançou (nome/email) e valor à direita com sinal/cor: verde "+" para receita/transferência IN, vermelho "−" para despesa/transferência OUT.
- [ ] Confirme um lançamento sem categoria exibindo "Sem descrição" com bolinha cinza.
- [ ] Com workspace sem lançamentos, confirme o card "Nenhum lançamento encontrado.".
- [ ] No filtro "Conta", selecione uma conta e confirme `?accountId=...` na URL e lista refiltrada.
- [ ] No filtro "Categoria" (árvore indentada Despesas+Receitas), selecione uma e confirme `?categoryId=...` na URL e lista refiltrada.
- [ ] Preencha "De" e/ou "Até" e confirme `?from=YYYY-MM-DD&to=YYYY-MM-DD` na URL e lista no intervalo.
- [ ] Aplique conta + categoria + período juntos e confirme que a URL combina todos os params e a lista reflete a interseção.
- [ ] Com filtros ativos, confirme que o botão "Limpar" aparece; toque nele e confirme que a URL volta sem params e a lista mostra tudo novamente.

### Dashboard
- [ ] Abra `/dashboard`: confirme h1 "Painel", o BalanceCard (gradiente azul) com "Saldo consolidado" e "Disponível", e a seção "Últimos lançamentos" (até 10, agrupados por dia).
- [ ] Em espaço vazio, confirme R$ 0,00 em ambos os campos e a mensagem "Nenhum lançamento ainda." no card cinza.
- [ ] Crie uma despesa de R$ 100 (Alimentação, conta, hoje) e confirme que o saldo consolidado vai a −R$ 100 e a transação aparece em "Últimos lançamentos" no dia de hoje.
- [ ] Crie uma receita de R$ 500 (Salário, mesma conta, hoje) e confirme o saldo consolidado em R$ 400, com ambos os lançamentos listados hoje.
- [ ] Com 2 contas (ex.: R$ 500 e R$ 200 iniciais), confirme o saldo consolidado em R$ 700 (soma de todas as contas).

**Fora do escopo da UI da Fase 1**
- NÃO há fluxo de transferência na interface: o QuickAddSheet só oferece Despesa/Receita. Transferências existem apenas via ação/teste (`createTransfer`), nunca pelo quick-add ou por formulário na UI. Editar/excluir uma transação de transferência pela tela de Lançamentos é bloqueado com erro estruturado ("Use a edição/exclusão de transferência").

**Comportamentos conhecidos (não são bugs)**
- Agrupamento por dia usa data UTC (`toISOString().slice(0,10)`): lançamentos perto da meia-noite BRT podem cair no dia seguinte na exibição.
- `updateCategory` não promove uma filha para raiz: enviar `parentId` vazio mantém o pai antigo (sem campo dedicado para "tornar raiz"); também não valida ciclos nem tipo do pai.
- "+ nova" categoria no quick-add usa `prompt()` nativo (sem form/validação rica); cancelar ou nome em branco não cria nada, erro aparece via `alert()`.
- Sem service worker e sem cache: o app não funciona offline na Fase 1 (offline é Fase 6).

## Smoke test (Fase 2 — Projeção)

> App rodando com Docker/Postgres no ar e login feito.

### Recorrências
- [ ] Em Mais → Recorrências, crie "Aluguel" (Despesa, Fixa-confirmo, Mensal, dia 10): aparece na lista com badge "Fixa, confirmo".
- [ ] Crie "Salário" (Receita, Automática, Mensal, dia 5).
- [ ] Crie "Luz" (Despesa, Estimativa, Mensal, dia 15).

### Projeção & dashboard
- [ ] No Dashboard, o card de saldo mostra "Previsto fim do mês".
- [ ] O gráfico "Projeção (12 meses)" desenha a área mês a mês.
- [ ] "Próximas contas (30 dias)" lista as ocorrências futuras de aluguel/salário/luz a vencer.

### Confirmação
- [ ] Quando uma estimativa (Luz) vence, o banner "A confirmar (N)" aparece no Dashboard e em Lançamentos.
- [ ] Confirmar a Luz ajustando o valor real (ex: R$ 215) move-a para CLEARED e atualiza o saldo.
- [ ] Uma recorrência "Automática" (Salário) vencida entra como CLEARED sozinha (sem aparecer em "A confirmar").

### Futuro avulso
- [ ] No quick-add, escolha uma data futura: aparece a dica "Agendado — entra como pendente".
- [ ] O lançamento futuro entra como PENDENTE (visível no filtro "Pendentes" de Lançamentos) e some em "Próximas contas".

### Lançamentos
- [ ] O filtro de status (Todos / Pendentes / Confirmados) refiltra a lista; default = Confirmados.
- [ ] Lançamentos PENDENTES exibem o badge "Pendente".

## Smoke test (Fase 3 — Cartão)

> App rodando com Docker/Postgres no ar e login feito.

- [ ] Criar conta tipo "Cartão de crédito" com limite, dia de fechamento e vencimento.
- [ ] Lançar despesa no cartão pelo quick-add → conferir que cai na fatura do mês certo (data × fechamento).
- [ ] Comprar parcelado (ex: 3×) → 3 parcelas em faturas de meses consecutivos; soma = total.
- [ ] Tela Contas: cartão mostra "Fatura atual", "Limite usado" e dias pro fechamento/vencimento.
- [ ] `/contas/[id]`: faturas listadas (Aberta/Fechada/Paga); "Pagar fatura" baixa o devido e marca Paga.
- [ ] Dashboard: "Próximas faturas" lista as faturas a vencer; "Disponível" desconta o devido do cartão (parcelas futuras NÃO descontam).
- [ ] Polish: ConfirmBanner e Recorrências aceitam valor em reais; `?status=BOGUS` em Lançamentos não quebra (cai em Confirmados).

## Smoke test (Fase 4 — Orçamento)

> App rodando com Docker/Postgres no ar e login feito.

- [ ] Em Mais → Orçamento, definir um orçamento (ex: R$ 800) numa categoria de despesa; a barra aparece.
- [ ] Lançar uma despesa nessa categoria → "realizado" e a barra sobem (no Orçamento e no dashboard "Orçado vs realizado").
- [ ] Gastar acima do orçado → barra vermelha + "Estourou o orçamento".
- [ ] Uma despesa PENDING futura no mês na categoria empurra o "projetado" (alerta "Projeção ultrapassa o orçamento") sem mudar o realizado.
- [ ] Dashboard → "Categoria no tempo": trocar a categoria no seletor mostra o gasto mês a mês.
- [ ] Categoria de receita NÃO aparece na tela Orçamento.

## Smoke test (Fase 5 — Caixinhas)

> App rodando com Docker/Postgres no ar e login feito.

- [ ] Em Mais → Caixinhas, criar caixinha (ex: IPVA, meta R$ 1.200, mensal R$ 100) → a contribuição do mês entra sozinha no extrato e o "Disponível" do dashboard desconta (sublabel "após faturas e caixinhas").
- [ ] Aporte manual ("Contribuir") soma no saldo da caixinha e reduz mais o disponível.
- [ ] Resgatar acima do saldo é bloqueado ("Saldo insuficiente na caixinha").
- [ ] Resgate válido reduz o saldo da caixinha e o disponível sobe de volta.
- [ ] Tap no card abre o extrato com rótulos certos (Automática / Aporte / Resgate); a Automática mostra o mês de competência (ex: jul/2026).
- [ ] Editar mensal para R$ 0 pausa (badge "pausada"); nenhum mês novo entra.
- [ ] Excluir caixinha (com confirmação) devolve o disponível.
- [ ] Saldo consolidado e projeção NÃO mudam com caixinhas (reserva é virtual).

## Smoke test (Fase 6 — final)

> `npm run build && npm start` (produção — o SW não roda em dev). Consolida também os itens ainda pendentes dos smokes das Fases 1–5 acima.

- [ ] **Instalável:** Chrome sinaliza instalação (ícone na omnibox); instalar no desktop (e Android se disponível; iPhone: Compartilhar → Adicionar à Tela de Início no Safari).
- [ ] **Offline básico:** visitar dashboard/lançamentos/contas → modo avião → reabrir: telas aparecem com banner "Sem conexão — dados podem estar desatualizados"; tela nunca visitada cai em `/~offline` com "Tentar de novo"; tentar salvar um lançamento falha com "Sem conexão. Tente novamente.".
- [ ] **Dark mode:** alternar Claro/Escuro/Sistema no Perfil; reload sem flash em qualquer combinação; gráficos (projeção, donut, categoria no tempo) legíveis no escuro; status bar acompanha o tema.
- [ ] **iPhone instalado:** BottomNav com respiro acima do home indicator; ícone correto na home screen (não screenshot).
- [ ] **Seletor de espaço:** trocar espaço pelo dropdown novo → dados trocam; "Gerenciar espaços" navega pra tela Espaços.
- [ ] **Hub Mais:** as 6 entradas navegam; Perfil mostra nome/e-mail/foto do Google; **Sair** desloga e limpa o cache (reabrir offline após sair NÃO mostra telas financeiras).
- [ ] **Drill-down:** tap em fatia/linha do donut abre o extrato filtrado da categoria (status Todos); "Sem categoria" não navega.
- [ ] **Dívidas quitadas:** promover subcategoria a raiz (editar → pai "— raiz —"); criar categoria pelo form do QuickAdd (sem prompt()); pagar fatura e arquivar conta com dialog próprio; fatura vencida some de "Próximas faturas"; "Fecha em Xd" nunca negativo.
- [ ] **Fases 1–5:** revisitar os checkboxes ainda abertos dos smokes anteriores.

## Smoke test (Fase 7 — redesign de layout)

> `npm run build && npm start` (produção). Conferir **nos dois temas** (Perfil → Claro/Escuro) e **nos dois tamanhos** (janela larga ≥1280px e janela estreita <1024px, ou celular de verdade).

### Sistema visual
- [ ] O app não está mais em Arial: o texto é Geist (compare com `docs/design/referencia-visual.html` lado a lado).
- [ ] Nenhum azul/verde/vermelho da paleta antiga sobrou: ação é latão, entrada é fria, saída é quente.
- [ ] Todo valor negativo aparece com o sinal `−` explícito, e continua legível em preto e branco (screenshot em escala de cinza).
- [ ] No escuro, valores negativos são legíveis (o `text-red-600` sobre fundo escuro estava em ~4,1:1 e falhava).

### Desktop (≥1024px)
- [ ] A sidebar aparece com os 9 destinos em duas seções nomeadas + rodapé (Espaços, Perfil); "Mais" **não** tem link.
- [ ] O item da rota atual está em latão; navegar entre rotas move a marcação.
- [ ] O seletor de espaço está no topo da sidebar, funciona e o header do celular sumiu.
- [ ] A `BottomNav` sumiu e não sobrou espaço morto embaixo do conteúdo.
- [ ] O conteúdo para de esticar: em 1920px ele fica centralizado, com no máximo 1280px.
- [ ] "+ Novo lançamento" no cabeçalho abre o quick-add; a tecla **N** também abre; **N** digitado dentro de um campo não abre nada.

### Celular (<1024px)
- [ ] A `BottomNav` continua com os 5 slots e o FAB central (agora em latão) e marca o destino ativo.
- [ ] O hub `/mais` continua listando as 6 entradas e todas navegam.
- [ ] O respiro acima do home indicator (safe-area) continua correto no app instalado.

### Rotas
- [ ] **Painel:** faixa de 3 indicadores (Disponível grande, Consolidado, Previsto) e três seções — *Fluxo*, *Para onde vai o dinheiro*, *A vencer*. No desktop são 2, 3 e 2 colunas; no celular, uma só, na mesma ordem.
- [ ] **Lançamentos:** a partir de ~768px o extrato é tabela (Descrição / Categoria / Valor, valores em mono alinhados à direita); abaixo disso o cabeçalho e a coluna de categoria somem e sobram duas colunas.
- [ ] **Contas:** Ativos e Cartões lado a lado a partir de ~768px.
- [ ] **Cartão (`/contas/[id]`):** indicadores no topo e faturas em tabela, com **régua dupla** antes de "Total em aberto".
- [ ] **Orçamento:** medidor em latão; estourado fica vermelho-quente com o chip "Estourado"; "Projeção acima" é chip neutro (sem amarelo em lugar nenhum).
- [ ] **Caixinhas:** cards com medidor; extrato interno com aporte/resgate no eixo frio/quente.
- [ ] **Categorias:** subcategoria é marcada por fio de indentação, não por caixa dentro de caixa.
- [ ] **Recorrências:** vira tabela a partir de ~768px.
- [ ] **Espaços:** cada espaço com o quadradinho da cor do `kind`, igual ao do seletor.
- [ ] **Perfil:** bloco único; "Sair" tem tratamento destrutivo (não é botão primário).
- [ ] **Login / Onboarding / Convite / Offline:** as quatro compartilham a mesma moldura centrada, com a marca em latão.

### Regressão
- [ ] Gráficos (projeção, donut, categoria no tempo) legíveis **nos dois temas**, com fatias vizinhas distinguíveis.
- [ ] Reload não pisca de tema em nenhuma combinação (Claro / Escuro / Sistema).
- [ ] PWA instalado continua instalável e a status bar acompanha a paleta nova.
- [ ] Offline: o banner "Sem conexão" agora é neutro (não amarelo) e continua aparecendo.
- [ ] Drill-down do donut continua abrindo o extrato filtrado; "Sem categoria" continua sem navegar.
- [ ] **Celular, ações de linha:** em Categorias e Caixinhas, as ações de cada linha (editar / arquivar / excluir, Contribuir / Resgatar) cabem na largura sem estourar nem espremer o nome do item.
- [ ] **Centavos legíveis:** nos dois temas, os centavos (o `,NN` menor) continuam legíveis no extrato, nas faturas e nos cards — é a informação mais rebaixada do sistema.
- [ ] **Cor de categoria:** a bolinha da categoria no extrato usa a cor escolhida pelo usuário, e a fatia do donut usa a rampa do sistema — as duas podem diferir para a mesma categoria, e isso é esperado.
