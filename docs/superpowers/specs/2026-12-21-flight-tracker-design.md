# Flight Tracker (v2 — 100% Gratuito) — Documento de Design

**Data:** 2026-12-21  
**Workspace:** `/Users/israelmesquita/Desktop/PROFISSIONAL/Flight Tracker`  
**Idioma da UI e alertas:** Português do Brasil  
**Orçamento mensal:** **€0/mês** (obrigatório)

---

## 1. Intenção e o Porquê

Substituir o monitor de voos feito inicialmente dentro do Claude Cloud (2 rotinas agendadas + artifact de painel + Claude Doc + espelhamento no Notion) por um **projeto próprio, leve e 100% gratuito**, rodando na nuvem sem depender do Claude, sem bater cota de Notion e sem precisar deixar o Mac ligado.

O tracker precisa:
- Monitorar continuamente os mesmos **7 alertas** (e permitir criar/editar/pausar novos pelo celular).
- Somar o custo real de deslocamento até/do aeroporto (porta a porta).
- Guardar histórico de preços de forma confiável para gerar gráficos, tendências e alertas abaixo da mediana.
- Avisar no celular pelo **Telegram** apenas quando valer a pena (corrigindo os avisos repetidos de datas vizinhas que aconteciam antes).

## 2. Objetivos, Não-objetivos e Anti-objetivos

**Objetivos (Fase 1):**
- Custo fixo de **€0/mês** (GitHub repo + GitHub Actions + GitHub Pages/Cloudflare Pages + Travelpayouts Data API + Telegram Bot).
- Varredura automática 2x/dia para alertas `curta`/`evento` e 1x/dia para `longa`/`explorar` via GitHub Actions.
- Painel web **mobile-first** para ver status, melhores preços, gráficos/calendário mensal (especialmente útil para Rio e Auckland), gerenciar aeroportos e criar/editar/pausar alertas.
- Botão **"Rodar agora"** no painel disparando o workflow via GitHub API.
- Prevenir notificações duplicadas para a mesma rota com datas vizinhas (janela de tolerância de ±2 dias).
- Migrar já no início os 7 alertas e os 7 aeroportos com custos de deslocamento do tracker antigo.
- **Combinações só-ida + só-volta (`separateLegs`):** além de buscar passagens ida/volta combinadas, buscar pernas `one_way=true` separadas e cruzar ida + volta (inclusive entre aeroportos permitidos do mesmo alerta, ex.: ida `VIE→OPO` e volta `LIS→VIE` ou `PRG→LTN` + `LGW→BUD`) quando a soma sair mais barata.

**Não-objetivos (fora da Fase 1):**
- Compra ou emissão automática de passagens (fica para uma possível Fase 2; exige API paga/conta empresa tipo Duffel).
- Combinação automática de passagens separadas (ex.: `VIE → LIS` + `LIS → GIG` com cálculo de conexão). Por ora, o alerta `rio` busca `VIE`, `LIS` e `OPO` separadamente e avisa quando a origem é `LIS`/`OPO`.
- Múltiplos usuários, login completo ou backend dedicado.

**Anti-objetivos (o que seria um fracasso mesmo funcionando):**
- Qualquer serviço que exija cartão de crédito, assinatura ou estoure free tier gerando cobrança.
- Spam de notificações repetidas para o mesmo voo ou variação mínima de 1 dia nas datas.
- Interface pensada para desktop que fique ruim de usar no celular.
- Salvar ou expor tokens (Travelpayouts, Telegram Bot, GitHub PAT) no código-fonte ou no repositório.

## 3. Restrições e Limites Reais

- **Orçamento:** €0/mês.
- **Fonte de dados (Travelpayouts / Aviasales Data API v3):**
  - Gratuita para cadastro de afiliado sem cartão, sem limite apertado para uso pessoal.
  - **Cache:** os preços vêm de buscas recentes de outros usuários (aprox. últimas 48h a 7 dias), não de consulta GDS em tempo real. Promoções relâmpago em rotas muito nichadas (ex.: `BTS → OPO`) podem aparecer com atraso ou já ter subido.
  - **Bagagem:** a API v3 de dados não garante informar bagagem incluída (item pessoal vs mala despachada). Todo alerta no Telegram e o card/detalhe no painel exibem um lembrete claro para confirmar bagagem e preço final ao abrir o link.
  - **Filtros client-side:** dia da semana (`qui/sex` → `dom/seg/ter`), horário de partida (`≥ 17h`), faixa de noites, número de escalas e exclusão de `STN` são aplicados pelo nosso próprio scanner sobre os resultados retornados.
  - **Atribuição:** os links gerados pela API devem preservar o `marker` de afiliado da Travelpayouts conforme termos da plataforma.
- **Segurança:**
  - `TRAVELPAYOUTS_TOKEN`, `TRAVELPAYOUTS_MARKER`, `TELEGRAM_BOT_TOKEN` e `TELEGRAM_CHAT_ID` ficam apenas em **GitHub Repository Secrets**.
  - O token pessoal do GitHub (fine-grained PAT com acesso só a esse repo) usado para editar alertas e disparar "Rodar agora" pelo celular fica salvo apenas no `localStorage` do navegador do usuário (nunca commitado).
  - O repositório pode ser **público** (para GitHub Actions ilimitado e GitHub Pages grátis — não há dados pessoais sensíveis além dos aeroportos de interesse) ou privado (2.000 min/mês grátis no Actions; este projeto gasta ~30–60 min/mês). A escolha fica com o usuário no deploy; o design funciona igual nos dois casos (no privado, recomenda-se **Cloudflare Pages** ou token também para leitura se o repo não servir Pages).
- **Ambiente local (macOS):** sem tocar em som/áudio; scripts e UI desenvolvidos com Node.js/npm.

## 4. Abordagens Consideradas

| Abordagem | O que é | Trade-off | Decisão |
|---|---|---|---|
| **A. Nuvem 100% oficial (Travelpayouts + GitHub Actions + Painel estático + Telegram)** | API oficial grátis, roda 24/7 na nuvem, histórico em JSON no próprio repo, painel edita config via GitHub API | Preço de cache (48h–7d) e sem dado garantido de bagagem; em troca é estável, 100% €0 e nunca quebra por bloqueio | **Escolhida pelo usuário** |
| **B. Tempo real no Mac (`fast-flights` / Google Flights)** | Scraping local no IP residencial via LaunchAgent | Preço ao vivo, mas só roda com o Mac ligado, frágil contra mudanças do Google e ruim para *Explorar* | Descartada |
| **C. Híbrida (A + confirmação ao vivo SerpApi free)** | Travelpayouts 24/7 + SerpApi (250/mês) só para candidatos abaixo do teto | Zera falso alarme do cache, mas exige mais contas e configuração inicial | Descartada por ora (pode virar melhoria futura sem refazer a arquitetura) |

## 5. Arquitetura e Como Funciona

```text
GitHub Actions (cron)
  ├─ Curtas/Evento: 2x/dia (ex.: 06:43 e 18:43 UTC = ~07:43/19:43 CET)
  └─ Longas/Explorar: 1x/dia (ex.: 11:17 UTC = ~12:17 CET)
        │
        ▼
  scanner/ (Node.js 20+, TypeScript ou ESM sem build pesado)
    ├─ lê config/airports.json e config/alerts.json
    ├─ consulta Travelpayouts Data API v3 (EUR, gzip)
    ├─ lê data/history.json e data/notified.json
    ├─ aplica filtros, custos de deslocamento, regra de teto/mediana e deduplicação
    ├─ envia resumo formatado para o Telegram (Bot API) se houver achado novo
    └─ grava data/latest.json, data/history.json, data/notified.json e data/runs.json
        (commit automático no repo só quando há alteração)

Painel Web (mobile-first, SPA estática servida via GitHub Pages / Cloudflare Pages)
  ├─ Lê data/*.json e config/*.json diretamente
  ├─ 4 abas principais: Início, Alertas, Preços, Aeroportos (+ modal Detalhe do voo / Editar alerta / Configurações GitHub)
  └─ Se o usuário salvar um Fine-Grained GitHub PAT no celular:
       ├─ cria/edita/pausa/exclui alertas → commit direto em config/alerts.json
       ├─ edita aeroportos/custos → commit direto em config/airports.json
       └─ botão "Rodar agora" → workflow_dispatch no GitHub Actions
```

### 5.1 Estrutura de Dados (JSON versionado no repo)

**`config/airports.json`** (migrado do Claude):
| Código | Nome | Custo (€) |
|---|---|---:|
| `VIE` | Viena | 0 |
| `BTS` | Bratislava | 20 |
| `PRG` | Praga | 20 |
| `BUD` | Budapeste | 30 |
| `MUC` | Munique | 50 |
| `LIS` | Lisboa | 120 |
| `OPO` | Porto | 120 |

**`config/alerts.json`** (7 alertas iniciais migrados):
1. **Portugal** (`portugal`) — `curta` | origens: `VIE, BTS, PRG, BUD, MUC` | destinos: `OPO, LIS` | 2–5 noites | janela: +4 a +120 dias | teto: €100 | `costMode: "origem"`
2. **Londres** (`londres`) — `curta` | origens: `VIE, BTS, PRG, BUD, MUC` | destinos: `LHR, LGW, LTN, LCY` (bloqueia `STN`) | 2–5 noites | janela: +4 a +120 dias | teto: €150 | `costMode: "origem"`
3. **Explorar** (`explorar`) — `explorar` | origens: `VIE, BTS, PRG, BUD, MUC` | qualquer destino (exceto `STN`) | 2–5 noites | janela: +4 a +90 dias | teto: €60 | `costMode: "origem"`
4. **Rio** (`rio`) — `longa` | origens: `VIE, LIS, OPO` | destinos: `RIO` (`GIG`/`SDU`) | 14–21 noites | janela: +30 a +300 dias | teto: €900 | `costMode: "origem"`
5. **Auckland** (`auckland`) — `longa` | origens: `VIE` | destinos: `AKL` | 13–16 noites | janela: +30 a +300 dias | teto: €800 | `costMode: "origem"`
6. **Portugal a Viena** (`amxbx419h`) — `curta` | origens: `LIS, OPO` | destinos: `VIE, BTS, BUD, PRG, MUC` | 2–5 noites | janela: +2 a +4 dias | teto: €100 | `costMode: "destino"`
7. **HYROX Basel** (`hyroxbasel`) — `evento` | origens: `VIE, BTS, PRG, BUD, MUC` | destinos: `BSL` | ida `2027-02-10` a `2027-02-11` | volta `2027-02-14` a `2027-02-16` | teto: €120 | `costMode: "origem"`

Campos de cada alerta incluem `id`, `name`, `active`, `type` (`curta` | `longa` | `explorar` | `evento`), `origins`, `destinations`, `costMode` (`origem` | `destino` | `nenhum`), `tripMode` (`both` | `roundtrip` | `separate` — padrão `both` para `curta`/`longa`/`evento`, `roundtrip` para `explorar`), `allowOpenJaw` (`boolean`, padrão `true` quando `tripMode !== "roundtrip"`), `ceiling`, `nightsFrom`/`nightsTo`, `windowMode` (`dias` | `datas`), `winFrom`/`winTo`, `dateFrom`/`dateTo`, `retFrom`/`retTo`, e overrides opcionais (`flyDays`, `retFlyDays`, `minDepHour`, `maxStops`).

**Arquivos gerados pelo scanner (`data/`):**
- `latest.json` — melhor oferta atual por alerta, top candidatos e tabela mensal (`grouped_prices`) para alertas `longa`.
- `history.json` — série diária compacta (1 melhor preço por alerta/dia + histórico de achados) mantida por 180 dias para não inchar o repo.
- `notified.json` — registro de avisos enviados ao Telegram para controle de deduplicação (expira após a data da ida passar ou 30 dias no modo `explorar`).
- `runs.json` — últimas 30 execuções (horário, tarefa, duração, alertas checados, falhas de API, achados enviados).

### 5.2 Regras de Busca, Filtro e Preço

- **Preço comparável (`total`):** `price + deslocamento`.
  - Passagem **ida e volta combinada (`roundtrip`):**
    - `costMode: "origem"` → soma o custo do aeroporto de partida.
    - `costMode: "destino"` → soma o custo do aeroporto de chegada (`destination_airport`, 0 se fora da tabela).
    - `costMode: "nenhum"` → deslocamento = 0.
  - Combinação **só-ida + só-volta separadas (`separate`):**
    - Cada aeroporto da tabela representa o custo ida+volta, então cada perna soma metade (`custo / 2`) do aeroporto relevante (`origem` da ida + `destino` da volta no modo `origem`; `destino` da ida + `origem` da volta no modo `destino`; `0` no modo `nenhum`). Se for o mesmo aeroporto nas duas pontas, o valor é idêntico ao ida+volta; se forem aeroportos diferentes (open-jaw), reflete o deslocamento real de ida + volta.
- **Combinação de pernas separadas (`tripMode: "both" | "separate"`):**
  - Para cada alerta com `tripMode !== "roundtrip"` (e tipo != `explorar`), o scanner também consulta `/aviasales/v3/prices_for_dates?one_way=true` por mês para todas as origens→destinos (ida) e destinos→origens (volta).
  - Filtra cada perna antes de cruzar (sem `STN`, dentro da janela de datas, dia da semana e horário ≥ 17h na ida / dia da semana na volta em `curta`, máx. escalas) e mantém apenas as K pernas mais baratas por dia/aeroporto para cruzar rápido em memória.
  - Cruza ida + volta exigindo `noites ∈ [nightsFrom, nightsTo]` (ou datas dentro de `[dateFrom, dateTo]` e `[retFrom, retTo]` em `evento`). Quando `allowOpenJaw` é `false`, exige mesmo aeroporto de ida/volta (origem da ida = destino da volta e destino da ida = origem da volta).
  - Em `tripMode: "both"`, junta candidatos `roundtrip` e `separate` no mesmo ranking por `total` (mostrando o mais barato geral e, quando possível, o melhor de cada tipo no detalhe).
  - Cada oferta `separate` carrega `bookingType: "separate"`, `outbound` (voo, cia, horário, escalas, preço, link) e `return` (voo, cia, horário, escalas, preço, link).
- **Regras por tipo:**
  - `curta`: ida na qui (4) ou sex (5) a partir das 17h (quando o horário estiver presente no retorno da API), volta dom (0), seg (1) ou ter (2), noites dentro de `[nightsFrom, nightsTo]`, máx. 1 escala.
  - `evento`: ida dentro de `[dateFrom, dateTo]`, volta dentro de `[retFrom, retTo]`, qualquer dia/horário, máx. 1 escala. Se `dateTo` já passou, o alerta é pulado e marcado como `vencido` no status.
  - `longa`: noites dentro de `[nightsFrom, nightsTo]`, janela `[today+winFrom, today+winTo]`, máx. 2 escalas. Também consulta `grouped_prices` (`group_by=month`) para alimentar o gráfico/calendário mensal no painel.
  - `explorar`: busca as rotas mais baratas saindo de cada origem dentro da janela e noites configuradas (fallback documentado no item 6); fica com o menor `total` por cidade de destino e mostra até 8 cidades novas mais baratas.
- **Filtro global de aeroporto:** descarta qualquer resultado que chegue ou saia de `STN` (Stansted).
- **Filtro de expiração:** ignora resultados com `expires_at` já vencido.

### 5.3 Quando Avisar no Telegram (com correção de repetidos)

- Um candidato vira **achado** quando:
  - `total < ceiling`, **ou**
  - (alertas `curta`/`longa`/`evento`) há registros em ≥ 7 dias distintos dos últimos 30 **e** `total <= 0.80 * mediana`.
- **Deduplicação melhorada (resolve o bug do Claude):**
  - Para `curta`/`longa`/`evento`: um achado é considerado **repetido** se já existe envio em `notified.json` para o mesmo `alertId` + mesmo par `origem→destino` com data de ida dentro de **±2 dias** da ida já avisada (nos últimos 14 dias), **a menos que** o novo preço seja **≤ 90%** do menor preço já avisado para aquela janela.
  - Para `explorar`: uma cidade só volta a ser avisada se não foi avisada nos últimos 30 dias **ou** se o preço caiu para **≤ 90%** do último aviso.
- **Formato da mensagem no Telegram (HTML limpo e curto):**
  - Se não houver achados novos: **não manda mensagem** (silêncio, sem poluir o chat; erros críticos da API mandam aviso separado 1x por dia).
  - Com achados novos: cabeçalho com alerta + preço total + tag `(ida+volta separadas)` quando `bookingType === "separate"`, rota (mostrando open-jaw se houver, ex.: `PRG→OPO / LIS→VIE`), datas/horários, nº de escalas e companhia, decomposição (`Teto €X · Voo €Y + desloc. €Z`, ou `Ida €A + Volta €B + desloc. €Z`), até 2 outras datas/combinações baratas, nota *"⚠️ Preço de cache — confirme bagagem e valor final no link"* (e *"2 reservas independentes"* quando `separate`), aviso extra para `rio` se origem for `LIS`/`OPO`, e 1 ou 2 links clicáveis de reserva.

### 5.4 Painel Web Mobile-First

Visual limpo, claro, cartões arredondados, destaque em verde esmeralda/teal (inspirado no painel do Kiwi/Claude anterior, com ótima legibilidade em telas pequenas, sem dependências pesadas):
- **Aba Início:** status das duas rotinas (última/próxima rodada, erros), botão **"Rodar agora"**, resumo dos alertas com melhor preço vs. teto e últimos achados enviados.
- **Aba Alertas:** lista com toggle ativo/inativo, melhor preço atual (com selo `Separadas` quando vier de combinação só-ida + só-volta), botão **Editar**, formulário completo para criar/editar/excluir (recusa `STN` direto no formulário; permite escolher `costMode`, `tripMode`: *Ambas / Só ida+volta combinada / Só separadas*, e toggle *Permitir aeroportos diferentes na volta*).
- **Aba Preços:** seletor de alerta, gráfico SVG leve do menor preço diário com linha tracejada do teto, tabela/grade mensal para alertas `longa` (Rio e Auckland) e histórico clicável.
- **Aba Aeroportos:** custos de deslocamento editáveis + seção de **Configuração/Conexões** (status do token local do GitHub, instruções para conectar ao repo e testar disparo).
- **Modal Detalhe do Voo:** decomposição do preço (mostrando trecho de ida e trecho de volta separados quando for `separate`), comparação com o teto e mediana histórica, aviso de cache/bagagem (e de reservas independentes quando `separate`), e botão **"Ver oferta"** (ou **"Reservar ida"** + **"Reservar volta"**).

## 6. O que fica para o builder (decisões técnicas seguras)

- **Endpoint exato do modo `explorar` na Travelpayouts:** testar `/aviasales/v3/prices_for_dates` sem `destination` (ou usar `/v2/prices/latest` / `/v1/prices/cheap` se a v3 exigir `destination`) e encapsular no módulo da API.
- **Stack do painel:** Vite + React + TypeScript (ou HTML/TS enxuto com Tailwind/CSS tokens próprios) — escolha de menor atrito para build estático no GitHub Pages/Cloudflare Pages. (Recomendação do builder: **Vite + Preact/React + TypeScript + CSS limpo**, zero UI kits gigantes.)
- **Fuso horário:** todos os cálculos de "hoje" e formatação de datas/horas usam `Europe/Vienna`.
- **Testes automatizados:** testes unitários (Vitest ou `node:test`) cobrindo filtros de dia/hora/noites/STN, `costMode` (`origem`/`destino`/`nenhum`), cálculo de mediana, regra de deduplicação ±2 dias / queda de 10%, formatação de mensagem Telegram e geração do link de oferta.
- **Modo `--dry-run` no scanner:** permite rodar localmente e validar tudo sem enviar Telegram nem commitar no repo (e com fixture mockada caso `TRAVELPAYOUTS_TOKEN` ainda não esteja configurado).
- **Guia de setup (`README.md`):** passo a passo curto e claro para o Isi criar as 3 contas/chaves gratuitas (Travelpayouts token+marker, Telegram Bot via `@BotFather` + `chat_id`, e GitHub Secrets / fine-grained PAT) e publicar o painel grátis.
