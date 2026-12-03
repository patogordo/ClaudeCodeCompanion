<script setup lang="ts">
useHead({ title: 'Política de Privacidade · Claude Code Companion' })
const ISSUES = 'https://github.com/patogordo/ClaudeCodeCompanion/issues'
const analytics = useAnalytics()
</script>

<template>
  <LegalPage title="Política de Privacidade" updated="3 de dezembro de 2026">
    <p>
      O Claude Code Companion é um projeto pessoal, de código aberto e sem fins comerciais. Esta página diz, sem
      rodeios, o que o site guarda sobre você e o que não guarda.
    </p>

    <h2>Sem conta</h2>
    <p>
      O painel funciona sem conta. Nesse caso, suas músicas e presets ficam só no armazenamento local do seu navegador
      (localStorage) e nunca chegam ao servidor. A conexão com o Companion, pelo Bluetooth ou pela ponte do plugin,
      acontece entre o seu navegador e o seu aparelho: nada disso passa pelo site.
    </p>

    <h2>Com conta</h2>
    <p>Se você criar uma conta, guardamos no banco de dados (MongoDB, hospedado no MongoDB Atlas):</p>
    <ul>
      <li>
        seu nome, seu e-mail e se ele foi confirmado e, se você entrar pelo Google ou pelo GitHub, o endereço da sua
        foto de perfil (ela não aparece no site);
      </li>
      <li>o hash da sua senha, se você criar uma (nunca a senha em si);</li>
      <li>as chaves públicas das suas passkeys (a parte privada fica só no seu aparelho);</li>
      <li>as sessões abertas, com o endereço IP e o navegador de cada uma, para manter você conectado;</li>
      <li>as músicas e os presets que você salvar.</li>
    </ul>
    <p>
      Ao entrar pelo Google ou pelo GitHub, o site recebe só o seu nome, o seu e-mail e a sua foto de perfil, que é o
      básico que esses serviços oferecem para login. Não pedimos acesso a mais nada: nem aos seus repositórios, nem aos
      seus contatos, nem aos seus arquivos.
    </p>

    <h2>Para que usamos</h2>
    <p>
      Só para fazer a conta funcionar: entrar, guardar e devolver suas músicas e presets, e mandar os e-mails de
      confirmação e de senha nova. Se você aceitar, contamos as visitas com o Google Analytics (páginas vistas, cliques
      e dados aproximados do aparelho e da região), sem anúncios e sem os sinais do Google para publicidade. Não
      mandamos propaganda e não vendemos dados.
    </p>

    <h2>Quem processa os dados</h2>
    <p>
      O site roda na Vercel, o banco fica no MongoDB Atlas, os e-mails saem por um provedor de SMTP e, com o seu aceite,
      as estatísticas de visitas ficam no Google Analytics. Esses serviços guardam os dados em nome do projeto e podem
      ficar fora do Brasil.
    </p>

    <h2>Cookies</h2>
    <p>
      Os necessários para manter você conectado (a sessão da conta) e, só se você aceitar, os do Google Analytics. O
      navegador também guarda o que você salva sem conta, se você dispensou o convite para instalar o app e a sua
      escolha sobre as estatísticas.
    </p>
    <p v-if="analytics.enabled">
      Estatísticas de visitas:
      {{
        analytics.choice.value === 'sim' ? 'aceitas' : analytics.choice.value === 'nao' ? 'recusadas' : 'sem resposta'
      }}.
      <button type="button" class="link" @click="analytics.set(analytics.choice.value === 'sim' ? 'nao' : 'sim')">
        {{ analytics.choice.value === 'sim' ? 'Recusar' : 'Aceitar' }}
      </button>
    </p>

    <h2>Seus direitos e como excluir a conta</h2>
    <p>
      Você pode ver e corrigir seus dados em <NuxtLink to="/conta">Sua conta</NuxtLink>, baixar o backup das suas
      músicas pelo painel e excluir a conta a qualquer momento, na mesma página, em "Excluir a conta". A exclusão apaga
      na hora a conta, as formas de entrar, as passkeys, as sessões, as músicas e os presets.
    </p>
    <p>
      Dúvidas ou pedidos sobre os seus dados (como prevê a LGPD, Lei 13.709/2018) podem ser feitos por uma
      <a :href="ISSUES">issue no GitHub</a>; se o assunto for pessoal, peça na issue um contato privado.
    </p>
  </LegalPage>
</template>
