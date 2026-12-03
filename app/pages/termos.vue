<script setup lang="ts">
useHead({ title: 'Termos de Uso · Claude Code Companion' })
const GITHUB = 'https://github.com/patogordo/ClaudeCodeCompanion'
</script>

<template>
  <LegalPage title="Termos de Uso" updated="2 de dezembro de 2026">
    <p>
      O Claude Code Companion é um projeto pessoal, feito por hobby e sem fins comerciais. Usando o site, você concorda
      com estes termos, que são curtos de propósito.
    </p>

    <h2>O que o site oferece</h2>
    <p>
      Uma página sobre o Companion e um painel para controlar o seu pelo navegador. A conta é opcional e serve para
      guardar suas músicas e presets. É tudo gratuito, oferecido como está, sem garantia de funcionamento contínuo: o
      site pode mudar, ficar fora do ar ou ser encerrado.
    </p>

    <h2>Sua conta</h2>
    <ul>
      <li>Cuide da sua senha e das suas passkeys; o que for feito com a sua conta é responsabilidade sua.</li>
      <li>Não use o site para atacar, sobrecarregar ou tentar acessar dados de outras pessoas.</li>
      <li>Contas usadas para abuso podem ser excluídas.</li>
      <li>Você pode excluir a sua conta quando quiser, em <NuxtLink to="/conta">Sua conta</NuxtLink>.</li>
    </ul>

    <h2>Suas músicas</h2>
    <p>
      O que você salva é seu. Salve só melodias que você pode usar; o projeto não revisa nem publica o conteúdo de
      ninguém.
    </p>

    <h2>Hardware</h2>
    <p>
      As instruções de montagem, o firmware e os modelos 3D estão no <a :href="GITHUB">GitHub</a>, sob a licença MIT.
      Montar e usar o Companion é por sua conta e risco, principalmente a parte da bateria de lítio: siga a documentação
      e confira a polaridade antes de soldar.
    </p>

    <h2>Marcas</h2>
    <p>
      O projeto não tem relação com a Anthropic, nem é apoiado ou endossado por ela. O mascote e os nomes Claude e
      Claude Code pertencem à Anthropic. Se a Anthropic quiser a remoção de qualquer parte, basta abrir uma
      <a :href="`${GITHUB}/issues`">issue</a>.
    </p>

    <h2>Privacidade</h2>
    <p>O que guardamos e por quê está na <NuxtLink to="/privacidade">Política de Privacidade</NuxtLink>.</p>
  </LegalPage>
</template>
