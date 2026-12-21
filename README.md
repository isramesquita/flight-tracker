# Flight Tracker (€0/mês)

Monitor pessoal e **100% gratuito** de preços de voos com:
- **Scanner automático** em Node.js 20+ (zero dependências de runtime) rodando no **GitHub Actions**
- **Travelpayouts / Aviasales Data API v3** (gratuita, sem cartão)
- **Combinações de só-ida + só-volta** (`one_way=true`) além de ida/volta combinada — inclusive **open-jaw** entre aeroportos vizinhos (ex.: ida `PRG→OPO`, volta `LIS→BUD`)
- **Alertas no Telegram** com trava de repetidos (±2 dias na mesma rota, só apita de novo se cair ≥ 10%)
- **Painel web mobile-first** (GitHub Pages / Cloudflare Pages) que lê o histórico direto do repo e edita alertas via GitHub API

---

## O que já vem migrado

- **Aeroportos e custos ida+volta:** `VIE` (€0), `BTS` (€20), `PRG` (€20), `BUD` (€30), `MUC` (€50), `LIS` (€120), `OPO` (€120).  
  *(Em combinações só-ida + só-volta, cada perna soma metade do custo do aeroporto.)*
- **7 alertas ativos:**
  1. `Portugal` (`curta`, teto €100, `both` + open-jaw)
  2. `Londres` (`curta`, teto €150, exclui `STN`, `both` + open-jaw)
  3. `Explorar` (`explorar`, teto €60)
  4. `Rio` (`longa`, teto €900, `VIE`/`LIS`/`OPO`, grade mensal)
  5. `Auckland` (`longa`, teto €800, `VIE`, grade mensal)
  6. `Portugal a Viena` (`curta`, teto €100, custo **pelo destino**)
  7. `HYROX Basel` (`evento`, 10–11/02 a 14–16/02/2027, teto €120)

---

## Setup grátis em 10 minutos

### 1. Travelpayouts (token + marker)
1. Crie uma conta gratuita em [travelpayouts.com](https://www.travelpayouts.com/) (não precisa de cartão).
2. No painel → **API / Developers**, copie seu **API Token** e seu **Marker** (número de afiliado).

### 2. Bot do Telegram
1. Fale com `@BotFather` no Telegram, envie `/newbot` e copie o **Bot Token**.
2. Envie qualquer mensagem para o seu novo bot.
3. Abra `https://api.telegram.org/bot<SEU_TOKEN>/getUpdates` no navegador e copie o `chat.id`.

### 3. Subir para o GitHub
1. Crie um repositório no GitHub (público = Actions ilimitado + Pages grátis; privado = 2.000 min/mês grátis no Actions, e este projeto usa ~40 min/mês).
2. Dê push desta pasta para a branch `main`.
3. Em **Settings → Secrets and variables → Actions**, adicione:
   - `TRAVELPAYOUTS_TOKEN`
   - `TRAVELPAYOUTS_MARKER` (opcional, mas recomendado pelos termos)
   - `TELEGRAM_BOT_TOKEN`
   - `TELEGRAM_CHAT_ID`
4. Em **Settings → Pages → Build and deployment**, escolha **GitHub Actions**.
5. Em **Actions**, rode `Deploy Painel (GitHub Pages)` uma vez (ou dê push).

### 4. Editar alertas e clicar em "Rodar" pelo celular
1. No GitHub: **Settings → Developer settings → Personal access tokens → Fine-grained tokens**.
2. Crie um token restrito **apenas a esse repositório**, com permissões:
   - `Contents`: **Read and write**
   - `Actions`: **Read and write**
3. No painel (aba **Aeroportos → Conexão GitHub**), preencha `owner`, `repo`, `branch` (`main`) e cole o token. Ele fica salvo **só no `localStorage` do seu celular**.

---

## Comandos locais

```bash
# Rodar testes unitários do scanner
npm test

# Simular varredura completa sem rede nem Telegram
npm run scan:mock

# Rodar scanner real sem enviar Telegram nem commitar
TRAVELPAYOUTS_TOKEN=... npm run scan:dry

# Rodar painel em desenvolvimento
npm run web:dev

# Gerar build estático do painel (web/dist/)
npm run web:build
```

---

## Limites honestos da API gratuita (Travelpayouts Data API v3)
- Os preços vêm de **cache** (últimas ~48h–7d de buscas), não de GDS em tempo real.
- A API v3 não garante informar **bagagem incluída**. Por isso, todo alerta e modal de detalhe lembram de confirmar bagagem e valor final ao abrir o link.
- Em combinações **só-ida + só-volta (`separate`)**, são **2 reservas independentes** — confira e compre as duas juntas antes que o preço mude.
