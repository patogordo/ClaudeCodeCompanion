// Quem está no painel (null sem conta) e quais logins sociais existem neste servidor
export default defineEventHandler(async event => ({
  account: await sessionUser(event),
  providers: authProviders(),
}))
