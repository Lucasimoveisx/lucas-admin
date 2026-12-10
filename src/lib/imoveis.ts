// Tipos de imóvel aceitos no sistema (migration 0003).
// O valor é o que fica salvo no banco; o rótulo é o que aparece na tela.

export const TIPOS_IMOVEL = [
  { valor: 'apartamento', rotulo: 'Apartamento' },
  { valor: 'kitnet', rotulo: 'Kitnet / Studio' },
  { valor: 'casa', rotulo: 'Casa' },
  { valor: 'sobrado', rotulo: 'Sobrado' },
  { valor: 'cobertura', rotulo: 'Cobertura' },
  { valor: 'comercial', rotulo: 'Comercial / Loja' },
  { valor: 'galpao', rotulo: 'Galpão' },
  { valor: 'terreno', rotulo: 'Terreno' },
] as const

export const ROTULO_TIPO_IMOVEL: Record<string, string> = Object.fromEntries(
  TIPOS_IMOVEL.map((t) => [t.valor, t.rotulo]),
)

/** Rótulo do tipo para mostrar na tela; se vier um valor desconhecido, mostra ele mesmo. */
export function rotuloTipoImovel(valor: unknown): string {
  return ROTULO_TIPO_IMOVEL[String(valor ?? '')] ?? String(valor ?? '')
}

// Índices de reajuste e garantias aceitos no cadastro de contrato.
export const INDICES_REAJUSTE = [
  { valor: 'ipca', rotulo: 'IPCA' },
  { valor: 'igpm', rotulo: 'IGP-M' },
  { valor: 'inpc', rotulo: 'INPC' },
] as const

export const GARANTIAS = [
  { valor: 'caucao', rotulo: 'Caução' },
  { valor: 'fiador', rotulo: 'Fiador' },
  { valor: 'seguro-fianca', rotulo: 'Seguro-fiança' },
  { valor: 'titulo-capitalizacao', rotulo: 'Título de capitalização' },
] as const

export const ROTULO_GARANTIA: Record<string, string> = Object.fromEntries(
  GARANTIAS.map((g) => [g.valor, g.rotulo]),
)
