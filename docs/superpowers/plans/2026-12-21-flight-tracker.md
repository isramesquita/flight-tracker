# Flight Tracker (v2 — €0/mês) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Construir um tracker de voos próprio, 100% gratuito, com scanner Node.js no GitHub Actions (Travelpayouts Data API v3), combinações ida+volta **e** só-ida + só-volta (com open-jaw opcional), alertas deduplicados no Telegram e painel web mobile-first que edita alertas direto via GitHub API.

**Architecture:** Repositório único com `config/` e `data/` em JSON, `scanner/` em ESM puro (Node 20+, zero dependências externas de runtime, testado com `node:test`), workflows GitHub Actions para varreduras agendadas e deploy do painel, e `web/` em React + TypeScript + Vite (build estático servindo GitHub Pages ou Cloudflare Pages).

**Tech Stack:** Node.js 20+ (ESM), `node:test`, Travelpayouts/Aviasales Data API v3, Telegram Bot API, GitHub Actions, React 18/19, TypeScript, Vite, CSS tokens próprios.

**Spec:** [2026-12-21-flight-tracker-design.md](file:///Users/israelmesquita/Desktop/PROFISSIONAL/Flight%20Tracker/docs/superpowers/specs/2026-12-21-flight-tracker-design.md)

## Global Constraints

- Custo mensal obrigatório: **€0/mês** (zero serviços pagos ou que exijam cartão).
- Idioma da UI, alertas do Telegram e README: **português informal do Brasil**.
- Fuso horário de referência para datas/horários e "hoje": **`Europe/Vienna`**.
- **Nunca** salvar tokens, senhas ou chaves de API no código ou no repositório.
- **Nunca** incluir ou recomendar o aeroporto **`STN`** (Stansted) em resultados ou formulários.
- Todo alerta no Telegram e detalhe no painel deve lembrar que **preço é de cache e bagagem não é garantida pela API v3**.
- Ofertas `separate` (só-ida + só-volta) devem avisar que são **2 reservas independentes** e exibir os **2 links de reserva**.
- Sem reprodução de áudio/vídeo no Mac durante build/testes.

## Review Focus

1. **Aeroporto fora da tabela de custos ou `STN` escondido em `destination_airport` (ex.: consulta `LON`):** deve usar custo `0` para aeroporto desconhecido e descartar `STN` mesmo quando não estava explicitado no alerta.
2. **Virada de horário de verão/inverno em `Europe/Vienna` e diferença de noites:** calcular `nights` comparando datas civis (`YYYY-MM-DD`) em UTC para evitar erro de ±1 noite por DST.
3. **Pernas `separate` com open-jaw em `costMode: "origem"` e `costMode: "destino"`:** garantir que `PRG→OPO / OPO→PRG` some exatamente o mesmo deslocamento que ida+volta (`€10 + €10 = €20`), e `PRG→OPO / LIS→BUD` some `PRG/2 + BUD/2 = €25`.
4. **Deduplicação ±2 dias quando o preço cai ≥ 10%:** mesma rota com ida 1 dia depois e preço igual/maior deve ser suprimida; mesma rota com ida 1 dia depois e preço `<= 90%` do menor avisado deve disparar novamente e atualizar o registro.
5. **Resultados da API com `expires_at` passado, alerta `evento` vencido ou falha parcial de uma rota:** ignorar voos expirados, marcar alerta vencido sem quebrar o scanner e continuar processando demais alertas mesmo se uma rota falhar na API.

---

### Task 1: Configuração Inicial, Dados Migrados e Estrutura do Repositório

**Files:**
- Create: `package.json`
- Create: `.gitignore`
- Create: `config/airports.json`
- Create: `config/alerts.json`
- Create: `data/latest.json`
- Create: `data/history.json`
- Create: `data/notified.json`
- Create: `data/runs.json`

**Interfaces:**
- Produces: schema JSON consumido por `scanner/` e `web/`:
  - `airports.json`: `Array<{ code: string, name: string, cost: number }>` (7 aeroportos: `VIE 0`, `BTS 20`, `PRG 20`, `BUD 30`, `MUC 50`, `LIS 120`, `OPO 120`)
  - `alerts.json`: `Array<AlertConfig>` com os 7 alertas migrados (`portugal`, `londres`, `explorar`, `rio`, `auckland`, `amxbx419h`, `hyroxbasel`), já com `tripMode` (`"both"` para `curta`/`longa`/`evento`, `"roundtrip"` para `explorar`) e `allowOpenJaw` (`true` quando `tripMode !== "roundtrip"`).
  - `data/*.json` inicializados vazios válidos.

- [ ] **Step 1: Criar `package.json` (scripts `test`, `scan`, `scan:dry`, `scan:mock`, `dev`, `build`), `.gitignore`, `config/*.json` e `data/*.json` iniciais.**
- [ ] **Step 2: Validar os JSONs e confirmar que nenhum token está presente.**
  Run: `node -e "for (const p of ['config/airports.json','config/alerts.json','data/latest.json','data/history.json','data/notified.json','data/runs.json']) JSON.parse(require('fs').readFileSync(p,'utf8')); console.log('JSONs OK')"`
  Expected: `JSONs OK`

---

### Task 2: Núcleo de Datas, Preços e Regras de Negócio (`scanner/lib/date.mjs`, `pricing.mjs`, `matcher.mjs`)

**Files:**
- Create: `scanner/lib/date.mjs`
- Create: `scanner/lib/pricing.mjs`
- Create: `scanner/lib/matcher.mjs`
- Test: `scanner/tests/core.test.mjs`

**Interfaces:**
- Produces:
  - `getViennaToday(now?: Date): string` (`YYYY-MM-DD`)
  - `getViennaNowIso(now?: Date): string`
  - `addDays(dateStr: string, days: number): string`
  - `diffNights(depDate: string, retDate: string): number` (cálculo civil imune a DST)
  - `getWeekday(dateStr: string): number` (`0` = dom ... `6` = sáb)
  - `getHourFromIso(iso: string): number | null`
  - `listMonthsInRange(fromDate: string, toDate: string): string[]` (`YYYY-MM`)
  - `computeGroundCost({ alert, airportsMap, bookingType, outOrigin, outDest, retOrigin, retDest }): { total: number, outCost: number, retCost: number }`
  - `computeMedian(values: number[]): number | null`
  - `isDeal({ candidateTotal, ceiling, dailyPricesLast30 }): { isDeal: boolean, reason: "ceiling" | "median" | null, median: number | null }`
  - `filterLeg(leg, alert, today, side: "out" | "ret"): boolean`
  - `filterRoundtrip(offer, alert, today): boolean`
  - `buildSeparateOffers({ outLegs, retLegs, alert, airportsMap, maxPerPair?: number }): Offer[]`
  - `rankAlertOffers({ roundtripOffers, separateOffers, alert }): Offer[]`

- [ ] **Step 1: Escrever testes falhando em `scanner/tests/core.test.mjs`** cobrindo:
  - `diffNights` em transição DST europeia (ex.: 2027-03-27 → 2027-03-29 = 2 noites).
  - `STN` descartado em `roundtrip` e em pernas `separate` (mesmo quando vindo dentro de consulta `LON`).
  - `costMode: "origem"`, `"destino"` e `"nenhum"` para `roundtrip` e `separate` (incluindo open-jaw `PRG→OPO / LIS→BUD` = `€10 + €15 = €25`, e aeroporto fora da tabela = `0`).
  - `allowOpenJaw: false` rejeita combinação com aeroportos diferentes na volta.
  - Filtros de `curta` (qui/sex ≥ 17h na ida, dom/seg/ter na volta, 2–5 noites, máx. 1 escala) e `evento` (datas exatas, qualquer dia/horário).
  - `isDeal` abaixo do teto e `<= 80%` da mediana quando há ≥ 7 dias distintos.
- [ ] **Step 2: Rodar `node --test scanner/tests/core.test.mjs` e confirmar que falha (módulos ainda não existem).**
- [ ] **Step 3: Implementar `scanner/lib/date.mjs`, `scanner/lib/pricing.mjs` e `scanner/lib/matcher.mjs`.**
- [ ] **Step 4: Rodar `node --test scanner/tests/core.test.mjs` e confirmar PASS.**

---

### Task 3: Cliente Travelpayouts Data API v3 + Fixtures (`scanner/lib/travelpayouts.mjs`, `fixtures.mjs`)

**Files:**
- Create: `scanner/lib/travelpayouts.mjs`
- Create: `scanner/lib/fixtures.mjs`
- Test: `scanner/tests/travelpayouts.test.mjs`

**Interfaces:**
- Consumes: `scanner/lib/date.mjs`
- Produces:
  - `buildAffiliateUrl(linkPath: string, marker?: string): string`
  - `normalizeOffer(raw, { tripType: "roundtrip" | "oneway", marker, now }): NormalizedLeg | NormalizedRoundtrip | null` (descarta expirados e `STN`)
  - `fetchPricesForDates(params, { token, marker, fetchImpl?, now? }): Promise<Normalized[]>` (com retry simples, timeout e header `Accept-Encoding: gzip, deflate`)
  - `fetchGroupedPrices({ origin, destination, groupBy, token, marker, fetchImpl? }): Promise<Array<{ month: string, price: number, airline: string, transfers: number, departureAt: string, returnAt: string, url: string }>>`
  - `fetchExplorePrices({ origin, token, marker, fetchImpl?, now? }): Promise<NormalizedRoundtrip[]>` (consulta `/aviasales/v3/prices_for_dates` sem `destination`; se falhar ou vier vazio, faz fallback automático para `/v2/prices/latest`)
  - `createMockApi({ now? }): MockClient` (gera resultados realistas para `--mock`, incluindo um exemplo de `separate` mais barato que `roundtrip` em Portugal e um exemplo de Londres próximo ao teto para testar o painel e Telegram!)

- [ ] **Step 1: Escrever testes em `scanner/tests/travelpayouts.test.mjs`** com `fetchImpl` mockado verificando: URL/headers enviados, descarte de `expires_at` passado, normalização de `link` com `marker`, fallback do modo `explorar`, e tratamento de erro HTTP 500 sem quebrar.
- [ ] **Step 2: Rodar `node --test scanner/tests/travelpayouts.test.mjs` e verificar FAIL.**
- [ ] **Step 3: Implementar `scanner/lib/travelpayouts.mjs` e `scanner/lib/fixtures.mjs`.**
- [ ] **Step 4: Rodar `node --test scanner/tests/travelpayouts.test.mjs` e verificar PASS.**

---

### Task 4: Deduplicação, Formatação Telegram e Orquestrador CLI (`scanner/lib/notify.mjs`, `scanner/index.mjs`)

**Files:**
- Create: `scanner/lib/notify.mjs`
- Create: `scanner/index.mjs`
- Test: `scanner/tests/notify.test.mjs`

**Interfaces:**
- Consumes: `date.mjs`, `pricing.mjs`, `matcher.mjs`, `travelpayouts.mjs`, `fixtures.mjs`
- Produces:
  - `filterNewAlerts({ candidates, notified, today, isExplore }): { fresh: Candidate[], skipped: Candidate[] }` (trava ±2 dias / queda ≤ 90% nos últimos 14 dias; 30 dias / queda ≤ 90% no `explorar`)
  - `pruneNotified(notified, today): NotifiedEntry[]`
  - `pruneHistory(history, today, maxDays?: number): HistoryStore` (`maxDays = 180`)
  - `formatTelegramMessage({ findings, group }): string` (HTML limpo, inclui `Ida + volta separadas` + 2 links quando `separate`, nota de cache/bagagem, aviso de voo separado para Rio saindo de `LIS`/`OPO`)
  - `sendTelegramMessage({ text, token, chatId, fetchImpl? }): Promise<boolean>`
  - CLI `node scanner/index.mjs --group=curtas|longas|all [--dry-run] [--mock]`

- [ ] **Step 1: Escrever testes em `scanner/tests/notify.test.mjs`** verificando:
  - mesma rota ida +1 dia e mesmo preço → suprimida;
  - mesma rota ida +1 dia e preço ≤ 90% → liberada;
  - `explorar` mesma cidade após 10 dias mesmo preço → suprimida; após queda de 12% → liberada;
  - formatação HTML para oferta `roundtrip` e oferta `separate` (com 2 links e aviso de reservas independentes + cache/bagagem);
  - `pruneHistory` remove registros com mais de 180 dias.
- [ ] **Step 2: Rodar `node --test scanner/tests/notify.test.mjs` e verificar FAIL.**
- [ ] **Step 3: Implementar `scanner/lib/notify.mjs` e `scanner/index.mjs`.**
- [ ] **Step 4: Rodar todos os testes + `--mock --dry-run`:**
  Run: `npm test && node scanner/index.mjs --group=all --mock --dry-run`
  Expected: todos os testes PASS e saída legível das mensagens Telegram simuladas.

---

### Task 5: Workflows GitHub Actions (`.github/workflows/`)

**Files:**
- Create: `.github/workflows/scan-short.yml`
- Create: `.github/workflows/scan-long.yml`
- Create: `.github/workflows/deploy-pages.yml`

- [ ] **Step 1: Criar `scan-short.yml`** (cron `43 6,18 * * *` + `workflow_dispatch`, Node 20, roda `node scanner/index.mjs --group=curtas`, commita e faz push apenas se `data/` mudou, permissões `contents: write`).
- [ ] **Step 2: Criar `scan-long.yml`** (cron `17 11 * * *` + `workflow_dispatch`, Node 20, roda `node scanner/index.mjs --group=longas`, commita e faz push apenas se `data/` mudou).
- [ ] **Step 3: Criar `deploy-pages.yml`** (build de `web/` com Vite + deploy oficial para GitHub Pages em push no `main` ou `workflow_dispatch`).
- [ ] **Step 4: Validar sintaxe YAML dos 3 arquivos.**

---

### Task 6: Painel Web Mobile-First (`web/`)

**Files:**
- Create: `web/index.html`, `web/vite.config.ts`, `web/tsconfig.json`, `web/package.json`
- Create: `web/src/main.tsx`, `web/src/types.ts`, `web/src/styles.css`
- Create: `web/src/lib/data.ts`, `web/src/lib/github.ts`, `web/src/lib/format.ts`
- Create: `web/src/components/PriceChart.tsx`, `web/src/components/MonthlyGrid.tsx`
- Create: `web/src/components/FlightDetailModal.tsx`, `web/src/components/AlertFormModal.tsx`
- Create: `web/src/App.tsx`

**Interfaces:**
- Lê `config/airports.json`, `config/alerts.json`, `data/latest.json`, `data/history.json`, `data/notified.json`, `data/runs.json` via paths relativos (`./data/...`, com script de sync/copy ou `vite.config.ts` copiando `config/` e `data/` para `public/` no dev/build).
- 4 abas fixas no rodapé (mobile-first, claro, cartões arredondados, destaque esmeralda `#0f8f6f` / `#0b6e56`):
  - **Início:** status das duas rotinas, botão "Rodar agora", resumo dos alertas com melhor preço vs. teto (e selo `Separadas` quando aplicável), últimos achados.
  - **Alertas:** lista com toggle ativo/inativo, melhor preço atual, editar/excluir, `+ Novo alerta`.
  - **Preços:** seletor de alerta, gráfico SVG diário com linha tracejada do teto, grade mensal (`MonthlyGrid`) para `longa` (Rio e Auckland) e histórico clicável.
  - **Aeroportos:** custos de deslocamento editáveis + painel **GitHub Sync** (owner, repo, branch, fine-grained PAT salvo no `localStorage`, status de conexão e disparo de workflow).
- **AlertFormModal:** todos os campos, recusa `STN`, seletor de `costMode` (`origem`/`destino`/`nenhum`), `tripMode` (`both`/`roundtrip`/`separate`), toggle `allowOpenJaw`.
- **FlightDetailModal:** decomposição (ida + volta + deslocamento), selo `2 reservas independentes` + 2 botões **"Reservar ida"** / **"Reservar volta"** quando `separate`, comparação com teto/mediana e aviso de cache/bagagem.

- [ ] **Step 1: Configurar `web/` com Vite + React + TypeScript e copiar/servir `config/` e `data/` no build.**
- [ ] **Step 2: Implementar types, helpers (`data.ts`, `github.ts`, `format.ts`) e componentes (`PriceChart`, `MonthlyGrid`, `FlightDetailModal`, `AlertFormModal`).**
- [ ] **Step 3: Implementar `App.tsx` e `styles.css` mobile-first completo.**
- [ ] **Step 4: Build e type-check do frontend:**
  Run: `cd web && npm install && npm run build`
  Expected: TypeScript limpo e `web/dist/` gerado sem erros.

---

### Task 7: Popular Dados de Demo (`--mock`), README e Verificação Visual Real

**Files:**
- Modify: `README.md` (criar guia passo a passo completo em português: Travelpayouts, Telegram BotFather + chat_id, GitHub Secrets, Fine-grained PAT, GitHub Pages / Cloudflare Pages, e como testar localmente)

- [ ] **Step 1: Rodar o scanner em modo `--mock` para gerar `data/*.json` populados de demonstração (ou verificar sem poluir — melhor rodar `--mock` com flag para gravar um preview ou deixar `data/` com estado inicial limpo e testar visual com preview gerado localmente e confirmado antes de finalizar).** Vamos confirmar no fim: `data/` de produção deve ficar limpo ou claramente marcado `isMock: true`? Melhor: gerar `data/` **limpo** no final após verificar visualmente com mock, ou deixar o painel ter um banner claro caso carregue dados mockados! Melhor ainda: no `web/`, `npm run build` em cima dos `data/` limpos (estado real de primeiro acesso com empty states bonitos e úteis) + verificação no browser usando mock temporário (e depois reverter `data/` para limpo!).
- [ ] **Step 2: Rodar `npm test` + `cd web && npm run build` + verificação de browser via Chrome DevTools / screenshot mobile (`390×844`) se disponível.**
- [ ] **Step 3: Escrever `README.md` enxuto e prático.**
