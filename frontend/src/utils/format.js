const formatadorEnterCa = new Intl.NumberFormat('ca-ES')

/**
 * Formata un valor numèric (o cadena entera BIGINT) amb el format català.
 * Si no es pot interpretar com a enter/número, retorna el valor tal qual.
 */
export function formatNumeroCa(valor) {
  if (valor === null || valor === undefined || valor === '') return '—'
  if (typeof valor === 'number' && Number.isFinite(valor)) {
    return formatadorEnterCa.format(valor)
  }
  const text = String(valor).trim()
  if (/^-?\d+$/.test(text)) {
    try {
      return formatadorEnterCa.format(BigInt(text))
    } catch {
      return text
    }
  }
  const num = Number(text)
  return Number.isFinite(num) ? formatadorEnterCa.format(num) : text
}
