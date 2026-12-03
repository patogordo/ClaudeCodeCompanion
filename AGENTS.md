# AGENTS.md

Guia para agentes de código (e pessoas) neste repositório. O que o projeto faz está no `README.md`; o circuito, em
`docs/hardware.md`; o protocolo, em `docs/protocolo.md`.

## O projeto

O mascote do Claude Code em pixel art, de mesa, com um XIAO ESP32-C3 dentro: os olhos (dois LEDs atrás de um difusor
branco em cada janelinha) mostram o que o Claude Code está fazendo. Três partes falam o mesmo protocolo de texto:

- **Firmware** em Arduino (`firmware/firmware.ino`), simulado no Wokwi (`firmware/diagram.json`).
- **Plugin do Claude Code** (`plugin/`): hooks em `hooks/hooks.json` que chamam `bin/companion`, um script Python sem
  dependência para mandar comandos e com o bleak (via `uv run --script`) para a ponte, que fala pela serial da USB
  quando o Companion está no cabo e pelo BLE quando não está. Com
  `COMPANION_SIM=localhost:4000`, a ponte fala com o firmware no Wokwi pela serial simulada, sem Bluetooth.
- **Site** em Nuxt 4 como SPA (`ssr: false`) com servidor Nitro (na Vercel), TypeScript estrito, Tailwind 4. O
  painel (`/painel`) fala com o Companion pelo Web Bluetooth ou pela ponte; o servidor só tem contas (Better Auth +
  MongoDB) e a biblioteca de cada um (músicas e presets). Estrutura, rotas, coleções e variáveis em `docs/site.md`.

## Comandos

```bash
pnpm install
docker compose up -d     # MongoDB e smtp4dev para o site (cp .env.example .env antes)
pnpm db:push             # índices do MongoDB
pnpm dev                 # site em http://localhost:3500
pnpm build               # build de produção (.output)
pnpm icons               # ícones do PWA e logo dos e-mails a partir de public/logo.svg
pnpm test                # node --test tests/*.test.ts
pnpm typecheck           # vue-tsc
pnpm format              # Prettier (Markdown, firmware e plugin/bin ficam de fora)
pnpm firmware            # arduino-cli compile para firmware/build
pnpm sim                 # Wokwi no terminal, comandos pela serial (precisa de WOKWI_CLI_TOKEN)
pnpm sim:test            # cenário do Wokwi: liga, obedece, desliga e liga
claude plugin validate . # marketplace e plugin
uv run 3d/gerar.py       # STL do corpo (3d/), a partir das medidas no começo do script
```

Antes de entregar: `pnpm format`, `pnpm typecheck`, `pnpm test` e, se mexeu no site, `pnpm build`; se mexeu no firmware, `pnpm firmware` e
`pnpm sim:test`; se mexeu no plugin, `claude plugin validate .`.

## Invariantes (não quebre)

- **O protocolo mora em três lugares** (`firmware/firmware.ino`, `plugin/bin/companion`, `shared/protocol.ts`), na mesma
  ordem de estados. Mudou um? Mude os três e o `docs/protocolo.md`; o `pnpm test` confere UUIDs, estados e hooks.
- **Hooks nunca seguram o Claude.** Todos com `"async": true`, menos o `start` do `SessionStart`, que só dispara a ponte
  em segundo plano e sai. O `send` só manda um datagrama UDP: não importa o bleak nem espera resposta.
- **Repouso é LED apagado** (de fábrica; o `look` deixa mudar): o difusor é que deixa o olho branco. Os estados acendem as `LIT_ROWS` pupilas de cima
  numa cor só; cor diferente por pupila só no `color` e na festa das músicas, de brincadeira (o difusor mistura um
  pouco). Toda escrita nos LEDs passa pelo `pixelOf`, que aplica o `flip` (olho montado de ponta-cabeça).
- **Um fio de dados por olho: GPIO5 (esquerdo) e GPIO6 (direito).** Nada de LED nos GPIO20 e 21 (UART0, log do boot)
  nem nos GPIO8 e 9 (strapping: o C3 não dá boot). Ligações novas seguem a tabela de `docs/hardware.md`.
- **O loop nunca bloqueia**, fora as animações de ligar e desligar. Som é a fila de `play()`/`soundTick()`, não
  `delay()`. O callback do BLE só põe o comando na fila `inbox`; quem mexe nos LEDs é o loop.
- **O que vem do Companion passa pelo `parseStatus`** antes de ir para a tela do painel.
- **A biblioteca valida dos dois lados com as mesmas regras:** o zod de `shared/library.ts` (que usa o `songNotes` e os
  limites de `shared/songs.ts` e `shared/presets.ts`) roda no navegador e em toda rota de `server/api/library`. Mudou um
  limite? Mude lá, e o teste confere.
- **Sem conta, nada vai ao servidor:** músicas e presets ficam no localStorage. Ao entrar, o `useLibrary` junta à conta
  (nome repetido fica com o da conta) e limpa o navegador. Excluir a conta apaga a biblioteca (`afterDelete` em
  `server/utils/auth.ts`).
- **Toda camada por cima da tela (modal, folha, menu) usa o `BaseModal`**, que chama o `useBackClose`: o voltar do
  Android fecha a camada em vez de sair da página.
- **Escrita na API só do próprio site** (CSRF em `server/middleware/00.security.ts`). A CSP libera só a ponte local
  (`localhost:47321`); outro destino de rede precisa entrar lá.
- **Cores e textos em português com acento**, tokens de cor em `app/assets/css/main.css` (claro e escuro); nada de
  logo ou nome da Anthropic como se fosse do projeto.
- **Rede só pela USB ou pelo BLE:** `wifi`, `mqtt` e `pair` nunca entram pela internet (o firmware recusa e o
  `remoteAllowed` de `shared/remote.ts` também). Comando pela internet só com o HMAC da chave do Companion e contador
  crescente; o status do MQTT nunca leva a chave. Credenciais do broker só no ambiente, nunca no código.
- **Bateria:** desliga sozinho abaixo de `LOW_BATTERY_MV` por três leituras seguidas. Não tire essa proteção.
- **O 3D sai do `3d/gerar.py`**: mude as medidas lá e gere de novo, nunca edite um STL na mão. As peças saem na
  posição de imprimir sem suporte; o script confere o tamanho de cada uma. O furo do USB-C da tampa depende da altura
  do XIAO (`USB_Y`).
- **Nada de dado pessoal** em código, commits, exemplos ou testes. O protocolo só leva o estado, nunca conteúdo do
  Claude.
- O nome do plugin é `companion`: o Claude Code recusa nomes de plugin que começam com `claude-`.
