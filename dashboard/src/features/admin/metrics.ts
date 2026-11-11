export function finiteMetric(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return null
  return Math.floor(value)
}

export function displayMetric(value: unknown): string {
  const normalized = finiteMetric(value)
  return normalized === null ? '—' : new Intl.NumberFormat('en-US').format(normalized)
}
