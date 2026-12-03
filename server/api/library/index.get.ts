// Músicas e presets da conta
export default defineEventHandler(async event => readLibrary((await requireUser(event)).id))
