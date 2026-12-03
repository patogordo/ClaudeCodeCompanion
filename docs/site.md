# O site

O site em [companion.imrocha.dev](https://companion.imrocha.dev) é um Nuxt 4 que roda como SPA (`ssr: false`) com um
servidor Nitro. Tudo o que fala com o Companion acontece no navegador (Web Bluetooth ou a ponte local do plugin); o
servidor só cuida das contas e da biblioteca de cada pessoa. Sem conta, o painel funciona do mesmo jeito.

## Rotas

| Rota | O quê |
| --- | --- |
| `/` | Página inicial: estados, como funciona, vídeos, peças e o convite para o painel |
| `/painel` | O painel: conectar, olhos, som e luz, cores e sons dos estados, presets, músicas, suas músicas (pela IA ou no teclado), superpoderes e o plugin |
| `/entrar` | Entrar ou criar conta: passkey, Google, GitHub ou e-mail e senha. `?voltar=` diz para onde ir depois |
| `/conta` | Nome, senha, passkeys, contas Google/GitHub ligadas, sair e excluir a conta |
| `/redefinir-senha` | Senha nova, pelo link do e-mail |
| `/autorizar` | Permissão do OAuth para o conector do Claude (vem do `/api/auth/oauth2/authorize`) |
| `/privacidade`, `/termos` | Política de Privacidade e Termos de Uso |

## API

| Rota | O quê |
| --- | --- |
| `/api/auth/*` | Better Auth (`server/api/auth/[...all].ts`). OAuth volta em `/api/auth/callback/google` e `.../github` |
| `GET /api/me` | A conta da sessão (ou `null`) e os logins sociais configurados |
| `GET /api/library` | Músicas e presets da conta |
| `PUT /api/library/songs`, `PUT /api/library/presets` | Salva itens (`{ items: [...] }`); o mesmo nome troca o que existe |
| `DELETE /api/library/:kind/:name` | Apaga um item pelo nome |
| `POST /api/library/sync` | Ao entrar: junta à conta o que estava no navegador, sem duplicar (nome repetido fica com o da conta) |
| `GET /api/devices`, `POST /api/devices`, `DELETE /api/devices/:id` | Companions ligados à conta. O `POST` leva `{ id, key, name }`, lidos pelo `pair` |
| `GET /api/devices/provision` | Endereço, usuário e senha do broker MQTT, para o painel mandar ao Companion (10 por hora) |
| `POST /api/devices/:id/command` | `{ commands: [...] }`: só os de `remoteAllowed` (`shared/remote.ts`), assinados e publicados em ordem |
| `GET /api/devices/:id/status` | O status retido no broker, ou `{ online: false }` (espera até 3 s) |
| `POST /api/mcp` | Servidor MCP (Streamable HTTP, respostas em JSON) para o conector do Claude, com token OAuth |
| `/.well-known/oauth-authorization-server`, `/.well-known/oauth-protected-resource/api/mcp` | Descoberta do OAuth (plugin `mcp` do Better Auth) |

Tudo o que entra passa pelo zod de `shared/library.ts`, com os mesmos limites do navegador: até 50 músicas de até 300
notas (`shared/songs.ts`, que também confere cada nota) e até 30 presets (`shared/presets.ts`).

## MongoDB

| Coleção | Conteúdo |
| --- | --- |
| `user`, `session`, `account`, `verification`, `passkey` | Do Better Auth: contas, sessões, logins ligados, tokens de e-mail e passkeys |
| `songs` | Uma música por documento: `userId`, `name`, `bpm`, `notes`, `updatedAt`. Nome único por conta |
| `devices` | Um Companion por documento: `userId`, `deviceId` (único), `key` (cifrada com AES-GCM, chave derivada do `BETTER_AUTH_SECRET`), `name`, `counter`, `createdAt` |
| `oauthClient`, `oauthAccessToken`, `oauthRefreshToken`, `oauthConsent`, `jwks` | Do OAuth do conector (Better Auth) |
| `presets` | Um preset por documento: `userId`, `name`, `vol`, `bri`, `flip`, `top`, `bottom`, `looks` e `sounds` (opcionais), `updatedAt`. Nome único por conta |

O adaptador do Better Auth não cria índices: `ensureIndexes` (`server/utils/db.ts`) cria os únicos, os TTL de sessões
e tokens e os de busca. Roda no boot do servidor e no `pnpm db:push` (ou `pnpm db:push:prod`, que lê o
`.env.production`). Pode rodar quantas vezes quiser. As contas usam transações, então o MongoDB precisa ser um replica
set (o Atlas já é; o `docker-compose.yml` sobe um de um nó). Excluir a conta apaga também as músicas e os presets dela.

## Acesso pela internet e conector do Claude

O Companion entra no Wi-Fi e no broker MQTT (CloudAMQP) pelo cartão Wi-Fi e acesso remoto do painel: conectado pelo
USB ou pelo BLE, o painel busca o broker em `/api/devices/provision`, manda tudo ao Companion (`netCommands`), lê o id e
a chave pelo `pair` e liga o Companion à conta. Depois, o botão Conectar pela internet (no cartão de conexão, ao lado
do Bluetooth e da ponte) faz o painel inteiro funcionar pela API (`useCompanion`, `via === 'internet'`), perguntando o
status a cada 10 s só com a aba visível.

O painel lembra, neste navegador, o último jeito que conectou (e o Companion da internet) e, ao abrir, tenta esse
jeito uma vez sozinho, caindo para a internet se a conta tiver um Companion (`app/utils/autoConnect.ts`). Não deu:
mostra uma mensagem calma e destaca o botão, sem novas tentativas. O Bluetooth só reconecta sozinho em navegador com
`getDevices` (no Chrome, ainda atrás de uma flag); nos outros, tenta só a internet (se a conta tiver um Companion) e, sem ela, o botão
do Bluetooth fica em destaque esperando o clique.

Formato das mensagens em `docs/protocolo.md`.

O mesmo vale para o Claude: em Claude (app do celular ou claude.ai) → Configurações → Conectores → Adicionar conector
personalizado, cole `https://companion.imrocha.dev/api/mcp`. O Claude registra o cliente sozinho (registro dinâmico),
manda para o `/entrar` (qualquer login) e para o `/autorizar`. Ferramentas: `listar_companions`, `status`,
`mudar_estado`, `cor_dos_olhos`, `volume`, `brilho`, `tocar_musica` (de fábrica ou das suas músicas) e `desligar`; todas
passam pelo mesmo `sendRemote` do painel (dono, lista de comandos e assinatura).

## Estatísticas

Google Analytics 4 (propriedade "Claude Code Companion", ID em `runtimeConfig.public.gaId`, trocável por
`NUXT_PUBLIC_GA_ID`). O `AnalyticsBanner` pergunta uma vez; só depois do "Aceitar" o `useAnalytics` carrega o gtag.js,
sem os sinais de publicidade. A escolha fica no localStorage (`companion:analytics`) e muda na página de privacidade. A
CSP libera o Google Tag Manager e o Google Analytics.

## Segurança

- `server/middleware/00.security.ts`: cabeçalhos (CSP, `X-Frame-Options`, `nosniff`), CSRF (só aceita escrita na API
  vinda do próprio site), limite do corpo (8 kB; 512 kB na biblioteca) e JSON obrigatório.
- A CSP libera `http://localhost:47321`, a ponte do plugin no computador da pessoa.
- O `/api/mcp` e o token, registro, revogação e introspecção do OAuth (`/api/auth/oauth2/*`) ficam fora do CSRF: são
  chamados de servidor para servidor, sem cookie.
- `server/utils/rate-limit.ts`: 60 escritas por minuto na biblioteca, por conta.
- O broker tem um usuário só (plano gratuito): a assinatura com a chave de cada Companion é o que impede uma conta de
  mandar no Companion de outra. A senha do Wi-Fi vai só para o Companion; o site guarda a chave dele, cifrada. O Better Auth tem os próprios limites,
  contados pelo IP em que o app confia (`NUXT_TRUST_PROXY=1` na Vercel).
- O pedido de senha nova responde no mesmo tempo com ou sem conta (`server/utils/steady.ts`), e os e-mails têm teto
  por destinatário e por cliente (`server/utils/mail.ts`).

## Interface

- Tailwind 4 com as cores em variáveis CSS (`app/assets/css/main.css`): creme e terracota no claro, carvão quente no
  escuro, seguindo o tema do sistema. Títulos em Fraunces, texto em Inter (as duas servidas pelo próprio site).
- Todo modal, folha e o menu do celular usam `BaseModal`, que chama `useBackClose`: o voltar do Android ou do navegador
  fecha a camada em vez de sair da tela.
- Máscaras com `maska` (`app/plugins/maska.ts`, opções em `app/utils/masks.ts`): código de cor `#RRGGBB`, números de
  volume e brilho. E-mails com `type="email"`, `inputmode` e `autocomplete` certos.
- Os vídeos de "Veja funcionando" ficam em `app/utils/videos.ts`: ponha os arquivos em `public/videos/` e acrescente
  na lista. Vazia, aparecem os espaços reservados.

## PWA

`public/site.webmanifest`, ícones gerados do `public/logo.svg` (`pnpm icons`, que também gera o logo dos e-mails em
`server/assets/mail/`), `public/sw.js` (guarda o app para abrir sem internet; sem nada guardado, `public/offline.html`)
e o convite para instalar (`InstallBanner`, no fim do painel). O service worker só é registrado no build de produção.

## Variáveis de ambiente

Estão todas em [`.env.example`](../.env.example). Em produção:

| Variável | Valor |
| --- | --- |
| `DATABASE_URL` | String do Atlas, com o nome do banco no caminho (`.../companion?...`) |
| `BETTER_AUTH_SECRET` | 32+ caracteres aleatórios (`openssl rand -base64 32`) |
| `BETTER_AUTH_URL` | `https://companion.imrocha.dev` (domínio das passkeys, links dos e-mails, retorno do OAuth) |
| `NUXT_SITE_URL` | `https://companion.imrocha.dev` |
| `NUXT_TRUST_PROXY` | `1` |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Do Google Cloud (OAuth, aplicativo da Web) |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | De um OAuth App do GitHub |
| `MAIL_HOST`, `MAIL_PORT`, `MAIL_USERNAME`, `MAIL_PASSWORD`, `MAIL_FROM` | SMTP dos e-mails da conta (587 com STARTTLS ou 465) |
| `BETTER_AUTH_TRUSTED_ORIGINS` | Opcional: outros endereços aceitos, separados por vírgula |
| `MQTT_URL`, `MQTT_USERNAME`, `MQTT_PASSWORD` | Broker MQTT do acesso pela internet: `mqtts://host:8883`, usuário (`vhost:usuário` no CloudAMQP) e senha |

Retornos do OAuth (cadastre os dois em cada provedor que for usar):

- Produção: `https://companion.imrocha.dev/api/auth/callback/google` e `https://companion.imrocha.dev/api/auth/callback/github`
- Local: `http://localhost:3500/api/auth/callback/google` e `http://localhost:3500/api/auth/callback/github`

O GitHub aceita um único endereço de retorno por OAuth App: use um app para produção e outro para desenvolvimento.

## Rodar local

```bash
docker compose up -d   # MongoDB (porta 27031) e smtp4dev (caixa em http://localhost:7851)
cp .env.example .env   # e preencha o BETTER_AUTH_SECRET
pnpm db:push           # índices
pnpm dev               # http://localhost:3500
```

Os e-mails de confirmação e de senha nova chegam no smtp4dev. Sem `MAIL_HOST`, o link aparece no terminal. As
passkeys funcionam em `localhost`.

## Deploy

A Vercel publica sozinha a cada push na `main` (preset Nuxt, `nuxt build`). O workflow `.github/workflows/ci.yml` só
confere formatação, tipos, testes e build. Antes do primeiro deploy com contas: as variáveis acima na Vercel e
`pnpm db:push:prod` uma vez (os índices também são criados no boot, mas sem segurar a subida).
