import { describe, it, expect } from 'vitest'
import { formatBRL, formatDate } from './format.js'

describe('formatBRL', () => {
  it('formats whole reais with two decimal places', () => {
    expect(formatBRL(5)).toBe('R$ 5,00')
  })

  it('formats cents correctly', () => {
    expect(formatBRL(5.55)).toBe('R$ 5,55')
  })

  it('formats values with three decimal digits by rounding', () => {
    expect(formatBRL(1.999)).toBe('R$ 2,00')
  })

  it('formats zero', () => {
    expect(formatBRL(0)).toBe('R$ 0,00')
  })

  it('formats large values with thousand separator', () => {
    expect(formatBRL(1234.56)).toBe('R$ 1.234,56')
  })
})

describe('formatDate', () => {
  it('converts ISO date-time string to DD/MM/YYYY', () => {
    expect(formatDate('2026-10-26T00:00:00')).toBe('26/10/2026')
  })

  it('converts plain ISO date string to DD/MM/YYYY', () => {
    expect(formatDate('2026-01-05')).toBe('05/01/2026')
  })

  it('handles end-of-year date', () => {
    expect(formatDate('2025-12-31T23:59:59')).toBe('31/12/2025')
  })

  it('handles beginning-of-year date', () => {
    expect(formatDate('2026-01-01T00:00:00')).toBe('01/01/2026')
  })
})
