import type { MaskInputOptions } from 'maska'

// Máscaras dos campos (maska). O valor mascarado já sai no formato que o Companion e a validação esperam.
export const masks = {
  // #ff6a00: o # fixo e seis dígitos hexadecimais, em minúsculas
  hex: {
    mask: '!#HHHHHH',
    tokens: { H: { pattern: /[0-9a-fA-F]/, transform: (c: string) => c.toLowerCase() } },
  } satisfies MaskInputOptions,
  // 0 a 100 (volume, brilho)
  percent: { mask: '###' } satisfies MaskInputOptions,
  // 0 a 99 (minutos e vezes do lembrete)
  count: { mask: '##' } satisfies MaskInputOptions,
}
