# Protocolo

O Companion entende comandos de texto, iguais pelo Bluetooth (BLE) e pela serial. Os UUIDs e os estados aparecem em
três lugares: `firmware/firmware.ino`, `plugin/bin/companion` e `shared/protocol.ts`. O `pnpm test` confere que os três
batem e que os hooks só mandam comandos que existem.

## BLE

| O quê | Valor |
| --- | --- |
| Nome anunciado | `Claude Companion` |
| Serviço | `5d1e0000-23fd-4dbe-89ca-ba268b36c947` |
| Comando (escrita, com ou sem resposta) | `5d1e0001-23fd-4dbe-89ca-ba268b36c947` |
| Status (leitura e notificação) | `5d1e0002-23fd-4dbe-89ca-ba268b36c947` |

- Um comando por escrita, em UTF-8, com até 31 bytes.
- A notificação do status só avisa que algo mudou: leia o valor para ter o JSON inteiro. A notificação é cortada no MTU
  (20 bytes no mínimo), e a leitura não.
- O Companion continua anunciando depois de conectar, então a ponte do plugin e o painel do site ficam conectados ao mesmo
  tempo.
- Não há pareamento: quem estiver no alcance do Bluetooth consegue mudar os olhos ou desligar o Companion. Nada do
  Claude passa por aqui além do estado (nem prompt, nem código).

## Serial

115200 baud pelo USB-C, uma linha por comando (termine com `\n`). É como o Wokwi conversa com o firmware.

## Comandos

| Comando | Efeito |
| --- | --- |
| `idle` | Repouso: de fábrica, LEDs apagados (o difusor deixa os olhos brancos) |
| `thinking` | Pensando: de fábrica, os olhos alternam entre amarelo e laranja vibrante |
| `done` | Pronto: de fábrica verde, com dois bipes subindo |
| `question` | Dúvida: de fábrica azul pulsando, com três bipes (tum, tum, tim?) |
| `error` | Erro: de fábrica vermelho, com dois bipes descendo |
| `vol N` | Volume de 0 a 100 (0 é mudo). Bipa para conferir e fica guardado na flash |
| `bri N` | Brilho de 5 a 100. Fica guardado na flash |
| `flip N` | Corrige olhos montados de ponta-cabeça: bit 0 o esquerdo, bit 1 o direito (0 a 3). Acende a pupila de cima em branco por 2 s para conferir e fica guardado na flash |
| `color RRGGBB RRGGBB` | Cores de brincadeira: a primeira na pupila de cima, a segunda na de baixo, nos dois olhos, até o próximo estado |
| `look ESTADO N RRGGBB [RRGGBB]` | Cor e animação de um estado (a partir do 1.3.0), guardadas na flash. `N` é a animação (tabela abaixo); a segunda cor só vale no alternar e, sem ela, repete a primeira. No apagado, as cores podem ficar de fora |
| `look ESTADO reset` | Volta o estado à cor e à animação de fábrica |
| `sound LUGAR N` | Som de um estado ou do lembrete (a partir do 1.4.0), guardado na flash. `LUGAR` é um estado ou `here` (a risadinha "estou aqui"); `N` é um som de fábrica (tabela abaixo), 0 é silêncio |
| `sound LUGAR tune N` | Guarda como som do lugar a música enviada com `new` e `+`, se chegaram exatamente N notas, até 300 (24 antes do 1.7.0) |
| `sound LUGAR reset` | Volta o lugar ao som de fábrica |
| `remind MIN VEZES` | De quanto em quanto tempo (1 a 60 min) e quantas vezes (0 a 10; 0 desliga) a risadinha toca parado em `done`, `question` ou `error` (a partir do 1.6.0), guardado na flash. `remind reset` volta a 2 min e 3 vezes |
| `music N` | Toca a música N (1 a 34, a ordem de `SONGS` em `shared/protocol.ts`) com os olhos piscando; um toque no botão para |
| `new` | Começa uma música enviada: para a que estiver tocando e esvazia as notas |
| `+ Hz ms Hz ms ...` | Junta notas à música enviada, as que couberem em 31 bytes. 0 Hz é pausa; até 300 notas no total |
| `tune N` | Toca a música enviada se chegaram exatamente N notas; senão, faz o som de erro. Some ao desligar |
| `off` | Desliga (deep sleep). Para ligar, segure o botão por 1 s |
| `status` | Só na serial: imprime o status (no BLE, leia a característica de status) |
| `wifi ssid NOME`, `wifi pass SENHA` | Rede Wi-Fi (2,4 GHz) e senha (a partir do 1.5.0). Sem `trim`: espaços contam. Só valem depois do `wifi on` |
| `mqtt host HOST`, `mqtt user USUÁRIO`, `mqtt pass SENHA` | O broker MQTT (porta 8883, TLS). O painel pega os dados em `/api/devices/provision` |
| `wifi + RESTO` | Continua o último campo, para valores que não cabem em 31 bytes (o `netCommands` de `shared/protocol.ts` corta) |
| `wifi on` | Guarda a rede e o broker na flash e conecta. Nunca imprime as senhas |
| `wifi off`, `wifi forget` | Desconecta (guardando a configuração) ou esquece a rede e o broker |
| `pair` | Por 10 s, o status (serial e BLE) leva também a `key` do Companion, para o painel ligá-lo à conta. Nunca pela internet |
| `unpair` | Tira a chave do status antes dos 10 s |

Animações do `look` (a ordem de `ANIMS` em `shared/protocol.ts`):

| N | Animação | De fábrica em |
| --- | --- | --- |
| 0 | Apagado: LEDs apagados, o difusor fica branco | `idle` |
| 1 | Fixo: a cor acesa | `done` (`00ff00`), `error` (`ff0000`) |
| 2 | Pulsar: a cor respirando, a cada 1,6 s | `question` (`1e6eff`) |
| 3 | Alternar: vai e volta entre as duas cores, a cada 1,2 s | `thinking` (`ffbe00` e `ff4800`) |
| 4 | Piscar: meio segundo aceso, meio apagado | |

Por exemplo, `look done 2 00ff00` deixa o pronto verde pulsando, e `look idle 1 202020` acende o repouso bem fraco. O
`look` não entra no status: o painel guarda a sua cópia. Um `look` que não dá para entender não muda nada; na serial,
aparece `look inválido: ...`.

Sons do `sound` (a ordem de `SOUNDS` em `shared/protocol.ts`):

| N | Som | De fábrica em |
| --- | --- | --- |
| 0 | Silêncio | `idle`, `thinking` |
| 1 | Pronto: dois bipes subindo | `done` |
| 2 | Erro: dois bipes descendo | `error` |
| 3 | Dúvida: tum, tum, tim? | `question` |
| 4 | Risadinha | `here` |
| 5 | Bipe (o do volume) | |
| 6 | Ligar | |
| 7 | Desligar | |

Pronto e erro tocam toda vez que chegam; os outros estados, só ao entrar (a permissão e a pergunta chegam juntas, e o
pensando se repete a cada ferramenta). Nada toca por cima de uma música. Para uma melodia sua, mande `new`, os `+` com as
notas e `sound done tune 3`, por exemplo; o painel faz isso pelo teclado. O `sound` também não entra no status, e um
`sound` que não dá para entender não muda nada; na serial, aparece `sound inválido: ...`.

Parado em `done`, `question` ou `error`, o Companion dá uma risadinha ("estou aqui!") a cada 2 min, até 3 vezes (o som do
`here`; o `remind` muda o tempo e as vezes). Um novo estado zera a contagem; volume 0 deixa tudo mudo.

Comando desconhecido não muda nada; na serial, aparece `comando desconhecido: ...`.

## Status

```json
{ "fw": "1.6.0", "state": "done", "vol": 60, "bri": 40, "flip": 0, "bat": 87, "mv": 4012, "i2c": [60], "net": "mqtt", "rssi": -61, "id": "b58f…c19a", "remind": [2, 3] }
```

| Campo | O quê |
| --- | --- |
| `fw` | Versão do firmware |
| `state` | Um dos cinco estados |
| `vol`, `bri` | Volume (0 a 100) e brilho (5 a 100) |
| `flip` | Olhos invertidos (0 a 3, como no comando `flip`). Não vem no firmware 1.0.0 |
| `bat` | Carga da bateria em %, ou `-1` sem bateria (só USB, ou no Wokwi) |
| `mv` | Tensão da bateria em mV |
| `i2c` | Endereços (decimal) encontrados no boot no superpoder das costas |
| `net` | `off` (sem Wi-Fi), `wifi` (no Wi-Fi, sem o broker) ou `mqtt` (na internet). A partir do 1.5.0 |
| `rssi` | Sinal do Wi-Fi em dBm (0 sem Wi-Fi) |
| `id` | Identidade do Companion na internet: 16 bytes aleatórios em hexadecimal, criados no primeiro boot |
| `remind` | `[minutos, vezes]` da risadinha (o `remind`). A partir do 1.6.0 |
| `key` | Só nos 10 s depois do `pair`, e só na serial e no BLE: a chave (32 bytes em hexadecimal) que assina os comandos |

O site confere cada campo em `parseStatus` (`shared/protocol.ts`) antes de mostrar.

## Pela internet

Com o Wi-Fi e o broker configurados (pelo painel, no cartão Wi-Fi e acesso remoto), o Companion conecta no broker
MQTT por TLS (só a raiz ISRG Root X1 é aceita, embutida no firmware), numa task própria para o loop nunca esperar.

| Tópico | O quê |
| --- | --- |
| `companion/<id>/cmd` | Comandos, um por mensagem: `<contador> <HMAC> <comando>` |
| `companion/<id>/status` | O status JSON (sem a chave), retido. Publicado ao conectar e quando muda o estado, o volume, o brilho, os olhos ou a bateria (de 10 em 10%). `offline` (retido) quando cai ou desliga |

O HMAC é o HMAC-SHA256, com a chave do Companion, de `<contador> <comando>`, e vão os 16 primeiros bytes em
hexadecimal (`signCommand` em `shared/remote.ts`). O Companion só aceita a mensagem se o HMAC confere e o contador é
maior que o último aceito (guardado na flash): todos os Companions usam o mesmo usuário do broker, então quem ouvir uma
mensagem não consegue repeti-la nem forjar outra. `wifi`, `mqtt` e `pair` nunca são aceitos pela internet, e o servidor
só repassa os comandos de `remoteAllowed`. O comando aceito entra na mesma fila (`inbox`) que os do BLE.

O servidor guarda a chave cifrada e começa o contador no relógio (milissegundos) quando o Companion é ligado à conta,
então ligar de novo sempre fica acima do último contador que ele aceitou.

## Quando o plugin manda cada estado

Os hooks estão em `plugin/hooks/hooks.json`. Todos rodam com `"async": true`: o Claude nunca espera pelo Companion.

| Evento do Claude Code | Comando |
| --- | --- |
| `SessionStart` | `companion start` (sobe a ponte) e `idle` |
| `UserPromptSubmit`, `PostToolUse` | `thinking` |
| `PermissionRequest`, `Elicitation`, `PreToolUse` de `AskUserQuestion` e `ExitPlanMode` | `question` |
| `PostToolUseFailure`, `StopFailure` | `error` |
| `Stop` | `done` |
| `SessionEnd` | `idle` |

Recusar um pedido de permissão não dispara nenhum hook: os olhos ficam azuis até o próximo passo do Claude. Todo
comando que termina com erro (inclusive um `grep` sem resultado) dispara `PostToolUseFailure`, então o vermelho com som
aparece no meio do trabalho e volta ao laranja no passo seguinte.

## Ponte do plugin

`plugin/bin/companion bridge` segura uma conexão só, para todas as sessões do Claude na máquina, e ouve comandos
por UDP em `127.0.0.1:47321` (mude com `COMPANION_PORT`). Cada datagrama é um comando. Para `status`, a ponte responde
ao remetente com o JSON do Companion, ou `{"connected":false}` se ele não estiver conectado. Quando a conexão volta, a
ponte reenvia o último estado. O log fica em `~/.cache/claude-companion/bridge.log`.

A conexão é pela serial da USB quando o Companion está no cabo, senão pelo BLE. A ponte procura `/dev/cu.usbmodem*`
(macOS) e `/dev/ttyACM*` (Linux), manda `status` e só fica com a porta se a resposta for o JSON do Companion; outra
placa recebe esse `status` uma vez e é deixada em paz até ser desligada. Conectada pelo BLE, a ponte troca para o cabo
assim que ele aparece; sem o cabo, volta ao BLE.

A ponte também atende HTTP na mesma porta (TCP), para o painel do site, que não fala UDP: `GET /status` devolve o JSON e
`POST /send`, com o comando no corpo, manda o comando. Só o site local (`http://localhost:*`) e o publicado
(`https://companion.imrocha.dev` e `https://patogordo.github.io`) passam no CORS; outra origem recebe 403.

Com `COMPANION_SIM=localhost:4000` no ambiente, a ponte fala com o firmware rodando no Wokwi em vez do Bluetooth: manda
os comandos pela serial simulada (a porta `rfc2217ServerPort` do `firmware/wokwi.toml`) e responde ao `status` com a
linha de status que o firmware imprime.
