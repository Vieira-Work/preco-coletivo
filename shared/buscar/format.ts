/**
 * Pure formatting helpers for the search page (buscar.vue).
 * No I/O — fully unit-testable.
 */

/**
 * Format a numeric value as BRL currency.
 * e.g. 5.55 → "R$ 5,55"
 */
export function formatBRL(value: number): string {
  return value.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}

/**
 * Format an ISO date string (e.g. "2026-10-26T00:00:00") as a readable
 * Brazilian date: "26/10/2026".
 *
 * Uses `split('T')[0]` to avoid timezone shifts (the date is already local).
 */
export function formatDate(isoDate: string): string {
  const datePart = isoDate.split('T')[0] // "2026-10-26"
  const [year, month, day] = datePart.split('-')
  return `${day}/${month}/${year}`
}
