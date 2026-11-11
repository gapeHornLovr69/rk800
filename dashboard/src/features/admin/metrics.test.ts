import { describe, expect, it } from 'vitest'
import { displayMetric, finiteMetric } from './metrics'

describe('admin metric normalization', () => {
  it('accepts non-negative finite counts and floors fractions', () => {
    expect(finiteMetric(12)).toBe(12)
    expect(finiteMetric(12.8)).toBe(12)
  })

  it('rejects missing, negative, infinite, and non-numeric backend values', () => {
    expect(finiteMetric(undefined)).toBeNull()
    expect(finiteMetric(-1)).toBeNull()
    expect(finiteMetric(Number.POSITIVE_INFINITY)).toBeNull()
    expect(finiteMetric('12')).toBeNull()
  })

  it('renders missing telemetry honestly instead of inventing a value', () => {
    expect(displayMetric(undefined)).toBe('—')
    expect(displayMetric(1200)).toBe('1,200')
  })
})
