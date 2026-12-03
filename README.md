<p align="center"><img src="public/logo.svg" alt="" width="96"></p>

<h1 align="center">Claude Code Companion</h1>

<p align="center">O mascote do <strong>Claude Code</strong> na sua mesa, com olhos de LED que mostram, pelo cabo USB ou
por Bluetooth, o que ele está fazendo.<br>
<a href="https://companion.imrocha.dev">companion.imrocha.dev</a></p>

---

O corpo é o mascote em pixel art, impresso em 3D. Os olhos são as duas janelinhas dele, com LEDs atrás de um difusor
branco: em repouso ficam brancos. Enquanto o Claude pensa, alternam entre amarelo e laranja. Quando ele termina, ficam
verdes e tocam um som. Se ele tiver uma dúvida, ficam azuis. Se algo der errado, ficam vermelhos e tocam outro som. Dá
para tirar os olhos da tela e ainda saber a hora de voltar.

> **Projeto pessoal, sem fins comerciais.** É um hobby, feito para uso próprio e sem intenção de venda. O mascote do
> Claude Code e os nomes Claude e Claude Code pertencem à Anthropic, e reconheço isso: este projeto não tem nenhuma
> relação com a Anthropic, nem é apoiado ou endossado por ela. Se a Anthropic quiser a remoção de qualquer parte, basta
> entrar em contato pelo [GitHub](https://github.com/patogordo) ou abrir uma
> [issue](https://github.com/patogordo/ClaudeCodeCompanion/issues), e eu removo.

<p align="center">
  <img src="docs/screenshots/site.png" alt="A página inicial do site, com o mascote de olhos laranja no estado Pensando" width="720">
</p>

<!-- GIF do Companion de verdade mudando de cor: docs/screenshots/companion.gif, quando houver -->

## Os estados

| Olhos | Som | Quando |
| --- | --- | --- |
| Brancos (LEDs apagados atrás do difusor) | | A sessão abre ou fecha, ou você dá um toque curto no botão |
| Alternando entre amarelo e laranja | | Você manda um prompt, e a cada ferramenta que o Claude usa |
| Verde | Dois bipes subindo | O Claude termina a resposta |
| Azul pulsando | | O Claude pede permissão, faz uma pergunta ou apresenta um plano |
| Vermelho | Dois bipes descendo | Um comando falha ou a API dá erro |

Ligar e desligar: segure o botão por 1 s. Ao ligar, os olhos abrem em branco, piscam duas vezes e se apagam devagar,
com uma escala subindo; ao desligar, acendem em branco, a pálpebra fecha de cima para baixo e a escala desce.

## Como funciona

```
Claude Code ── hooks ──► companion send … ── UDP ──► ponte (USB ou BLE) ──┐
                                                                          ├──► Companion (XIAO ESP32-C3)
Painel no navegador ───────────── Web Bluetooth ──────────────────────────┘
```

- **Firmware** (`firmware/`): Seeed XIAO ESP32-C3, dois LEDs atrás de cada olho, buzzer, botão e bateria que carrega
  pelo USB-C. Cada olho tem o próprio fio de dados. Peças e ligações em
  [`docs/hardware.md`](docs/hardware.md).
- **Plugin do Claude Code** (`plugin/`): hooks que mandam o estado a cada passo, sem nunca fazer o Claude esperar, e uma
  ponte em Python que segura uma conexão só para todas as sessões: pelo cabo USB, se estiver ligado ao computador,
  senão por Bluetooth (bleak). Tem também uma skill: peça ao Claude
  "abaixa o volume do companion" ou "quanto tem de bateria?".
- **Site** (`app/`, `server/`): a página do projeto e o painel, que conecta pelo Web Bluetooth (ou pela ponte do
  plugin) e mostra os olhos ao vivo, a bateria e os superpoderes; ajusta volume e brilho, testa os estados, toca
  músicas (inclusive as que você pedir a uma IA), guarda presets e desliga. Funciona ao mesmo tempo que o plugin. Com
  uma conta (opcional), suas músicas e presets ficam na nuvem.

O protocolo (UUIDs, comandos, status) está em [`docs/protocolo.md`](docs/protocolo.md).

## Imprimir o corpo

<p align="center"><img src="docs/screenshots/3d-frente.png" alt="O Companion impresso em 3D, de frente" width="360"></p>

O corpo, a tampa, os difusores dos olhos e as tampinhas dos tubos de luz estão em `3d/` (STL), já na posição de
imprimir e sem suporte. Material, cores, configurações e onde vai cada componente:
[`docs/impressao-3d.md`](docs/impressao-3d.md). O modelo é paramétrico: mude as medidas no começo do `3d/gerar.py` e
rode `uv run 3d/gerar.py`.

## Simular no Wokwi

Precisa do [arduino-cli](https://arduino.github.io/arduino-cli/) com o core do ESP32 e a biblioteca Adafruit
NeoPixel, e do [wokwi-cli](https://docs.wokwi.com/wokwi-ci/cli-installation) com um token em `WOKWI_CLI_TOKEN`.

```bash
arduino-cli config add board_manager.additional_urls https://espressif.github.io/arduino-esp32/package_esp32_index.json
arduino-cli core install esp32:esp32
arduino-cli lib install "Adafruit NeoPixel" PubSubClient

pnpm firmware   # compila para firmware/build
pnpm sim        # roda no terminal: digite thinking, done, question, error, vol 30, status...
pnpm sim:test   # liga, obedece, desliga e liga de novo (firmware/test.scenario.yaml)
```

### No VS Code, vendo os olhos

1. Com a extensão [Wokwi Simulator](https://marketplace.visualstudio.com/items?itemName=wokwi.wokwi-vscode), abra a
   pasta do firmware: `code firmware`. Na primeira vez, `F1` → **Wokwi: Request a New License** (grátis, pelo
   navegador).
2. `pnpm firmware`, depois `F1` → **Wokwi: Start Simulator**. Os olhos são os quatro NeoPixels (dois por olho).
3. No terminal da serial, digite `thinking`, `done`, `question`, `error`, `vol 30`... O botão vermelho (ou a tecla `P`,
   com o simulador em foco) liga e desliga segurando 1 s.

O simulador não tem difusor: em repouso, o LED aparece escuro, e não branco. Também dá para criar um projeto em
[wokwi.com](https://wokwi.com) com o `firmware.ino` (como `sketch.ino`), o `diagram.json` e o `libraries.txt`.

### Com o Claude de verdade mexendo nos olhos

O Wokwi não simula o rádio Bluetooth, mas o `wokwi.toml` publica a serial simulada na porta TCP 4000, e a ponte do
plugin sabe falar com ela. Com o simulador rodando (no VS Code ou com `pnpm sim`):

```bash
claude plugin marketplace add .
claude plugin install companion@companion --scope local   # só neste projeto
```

e, em `.claude/settings.local.json`, `{"env": {"COMPANION_SIM": "localhost:4000"}}`. Abra o Claude Code nesta pasta e
peça qualquer coisa: os olhos do simulador acompanham cada passo. Se uma ponte já estiver rodando de outra sessão,
pare antes (`pkill -f "companion bridge"`).

## Gravar no XIAO

```bash
pnpm firmware
arduino-cli upload -p /dev/cu.usbmodem* --fqbn esp32:esp32:XIAO_ESP32C3:PartitionScheme=min_spiffs firmware
```

A ponte pode continuar conectada pelo cabo: o XIAO reinicia ao gravar e ela reconecta sozinha.

## Ligar ao Claude Code

```bash
claude plugin marketplace add patogordo/ClaudeCodeCompanion
claude plugin install companion@companion
```

Abra o Claude Code. Na primeira sessão, o plugin sobe a ponte em segundo plano (com o [uv](https://docs.astral.sh/uv/),
que baixa o bleak sozinho; sem o uv, rode `pip install bleak`). No macOS, permita o Bluetooth para o terminal quando o
sistema pedir. O plugin vale para todas as sessões, e daí em diante o Companion conecta sozinho: pelo cabo USB, se
estiver ligado ao computador, ou pelo Bluetooth, ligado perto dele. Ligar o cabo no meio troca para ele.

Se algo não acender: `~/.cache/claude-companion/bridge.log` diz o que a ponte está vendo, e `companion status` (pelo
Claude, com a skill) mostra se o Companion está conectado.

## Pela internet e pelo app do Claude

No painel, com o Companion conectado pelo cabo ou pelo Bluetooth e a conta aberta, o cartão **Wi-Fi e acesso remoto**
manda a rede Wi-Fi (2,4 GHz) e liga o Companion à sua conta. Daí em diante, o painel conecta nele pela internet, de
qualquer lugar.

### Pelo Claude (conector MCP)

O site é um servidor MCP: o Claude manda no Companion pela internet, de qualquer lugar. Antes, o Companion precisa
estar no Wi-Fi e ligado à sua conta (o passo acima). O passo a passo também está no painel, no fim do cartão **Wi-Fi e
acesso remoto**.

**No claude.ai e no app do celular**

1. Em [claude.ai](https://claude.ai/settings/connectors), pelo navegador ou pelo app do computador: **Configurações →
   Conectores → Adicionar conector personalizado**.
2. Nome `Companion`, endereço:

   ```
   https://companion.imrocha.dev/api/mcp
   ```

3. **Conectar**: o Claude abre o site para você entrar (com a mesma conta em que o Companion está) e pede para
   permitir o acesso.
4. Numa conversa, ligue o Companion no menu de ferramentas, ao lado do campo de texto. No app do celular o conector
   aparece sozinho depois de adicionado no claude.ai.

**No Claude Code**

```bash
claude mcp add --transport http companion https://companion.imrocha.dev/api/mcp
```

Depois, dentro do Claude Code, `/mcp` → `companion` → entrar.

**O que dá para pedir**

| Ferramenta          | Exemplo de pedido                                       |
| ------------------- | ------------------------------------------------------- |
| `listar_companions` | "quais Companions eu tenho?"                            |
| `status`            | "como está a bateria do Companion?"                     |
| `mudar_estado`      | "põe o Companion pensando"                              |
| `cor_dos_olhos`     | "deixa os olhos do Companion verdes"                    |
| `volume`, `brilho`  | "abaixa o volume do Companion", "brilho no máximo"      |
| `lembrete`          | "risadinha a cada 5 min, só 2 vezes"                    |
| `tocar_musica`      | "toca Zelda's Lullaby no Companion" (ou uma das suas)   |
| `desligar`          | "desliga o Companion"                                   |

Com mais de um Companion na conta, diga qual pelo nome. Para cortar o acesso, remova o conector no Claude ou tire o
Companion da conta no painel.

## Site

<p align="center"><img src="docs/screenshots/painel.png" alt="O painel no modo escuro: o mascote, os botões de conexão e os controles dos olhos" width="720"></p>

Em [companion.imrocha.dev](https://companion.imrocha.dev): a página do projeto em `/` e o painel em `/painel`. Use o
Chrome ou o Edge, no computador ou no Android, para o Bluetooth: Safari, Firefox e iPhone não têm Web Bluetooth. Pela
ponte, qualquer navegador serve. Dá para instalar como app (PWA).

**Conectar pela ponte:** com a ponte do plugin rodando (o Claude Code aberto com o plugin, ou
`plugin/bin/companion bridge`), o painel fala com ela em `http://localhost:47321`. É assim que ele alcança o simulador
do Wokwi (`COMPANION_SIM=localhost:4000 plugin/bin/companion bridge`). O Chrome pode pedir permissão para o site
acessar a rede local.

**Contas:** opcionais, com e-mail e senha, Google, GitHub ou passkey (Better Auth e MongoDB). Sem conta, suas músicas e
presets ficam no navegador; ao entrar, eles vão para a conta, sem duplicar.

### Rodar local

Precisa do Node 22.18+, do pnpm e do Docker (para o MongoDB e a caixa de e-mails de teste).

```bash
pnpm install
docker compose up -d   # MongoDB (27031) e smtp4dev (e-mails em http://localhost:7851)
cp .env.example .env   # preencha o BETTER_AUTH_SECRET: openssl rand -base64 32
pnpm db:push           # cria os índices
pnpm dev               # http://localhost:3500
```

Sem o banco, o painel abre e conecta ao Companion do mesmo jeito; só a conta fica fora do ar.

### Variáveis e deploy

As variáveis estão no [`.env.example`](.env.example) e explicadas em [`docs/site.md`](docs/site.md): `DATABASE_URL`,
`BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `NUXT_SITE_URL`, `NUXT_TRUST_PROXY`, `GOOGLE_CLIENT_ID/SECRET`,
`GITHUB_CLIENT_ID/SECRET` e `MAIL_HOST/PORT/USERNAME/PASSWORD/FROM`. Retornos do OAuth:

- `https://companion.imrocha.dev/api/auth/callback/google` e `https://companion.imrocha.dev/api/auth/callback/github`
- `http://localhost:3500/api/auth/callback/google` e `http://localhost:3500/api/auth/callback/github` (local)

O site está na Vercel, que publica a cada push na `main`. O workflow `.github/workflows/ci.yml` confere formatação,
tipos, testes e build em todo push. Antes do primeiro deploy com contas, rode `pnpm db:push:prod` (lê o
`.env.production`). Em outro servidor, `pnpm build` gera `.output/server/index.mjs`; precisa de HTTPS (o Web Bluetooth
e as passkeys exigem) e de entrar no `PORTAL_ORIGINS` da ponte.

## Onde fica cada coisa

| Caminho | Conteúdo |
| --- | --- |
| `firmware/firmware.ino` | Firmware: olhos, sons, botão, bateria, BLE e serial |
| `firmware/diagram.json`, `wokwi.toml`, `test.scenario.yaml` | Circuito, configuração e teste do Wokwi |
| `plugin/` | Plugin do Claude Code: `hooks/hooks.json`, a ponte `bin/companion` e a skill `skills/companion` |
| `.claude-plugin/marketplace.json` | Marketplace local, para instalar o plugin desta pasta |
| `app/pages/` | As páginas do site: início, painel, entrar, conta, senha nova, privacidade e termos |
| `app/composables/` | A conexão com o Companion (`useCompanion`), a biblioteca (`useLibrary`), a conta e o voltar que fecha modais |
| `server/` | API: contas (Better Auth), biblioteca no MongoDB, e-mails, segurança |
| `shared/protocol.ts` | UUIDs, estados e validação do status, usados pelo site e pelos testes |
| `shared/songs.ts`, `shared/presets.ts`, `shared/library.ts` | Suas músicas e presets: o prompt para a IA, a validação (também no servidor) e os comandos |
| `tests/` | Confere que firmware, plugin e site falam o mesmo protocolo, e a validação da biblioteca |
| `scripts/` | `db-push.ts` (índices do MongoDB) e `icons.mjs` (ícones a partir do logo) |
| `3d/` | STL do corpo para imprimir e o `gerar.py`, que gera os STL |
| `docs/` | Hardware, energia, impressão 3D, protocolo, o site e capturas de tela |
| `public/` | Logo, ícones, imagens, manifest e service worker do PWA |

## Licença

O código é MIT. O mascote e as marcas Claude e Claude Code são da Anthropic e não fazem parte da licença (veja o aviso
no começo desta página).
