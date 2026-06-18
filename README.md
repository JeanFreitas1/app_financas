# App Finanças — Fase 0

## Rodar local
1. `docker compose up -d` (aguarde healthy)
2. `npm install`
3. `npx prisma migrate deploy`
4. `npx auth secret --raw` → cole em `AUTH_SECRET` no `.env`
5. Configure o Google OAuth (abaixo) e preencha `AUTH_GOOGLE_ID`/`AUTH_GOOGLE_SECRET`
6. `npm run dev` → http://localhost:3000
7. Testes: `npm test` (precisa de Docker rodando)

## Google OAuth (dev)
1. https://console.cloud.google.com/ → criar projeto `app-financas`.
2. APIs e serviços → Tela de permissão OAuth → **External** → preencher nome/e-mails → adicionar **test user** `jeanenglished@gmail.com`.
3. Credenciais → Criar → **ID do cliente OAuth** → **Aplicativo da Web**.
   - JavaScript origins: `http://localhost:3000`
   - Redirect URI: `http://localhost:3000/api/auth/callback/google`
4. Copiar Client ID/Secret → `.env`.
