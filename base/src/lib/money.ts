// Match the server's decimal rounding before multiplying quantities.
export function toMinorUnits(value: number): number {
  if (value < 0.005) return 0
  const [whole, fraction = ''] = String(value).split('.')
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0').slice(0, 2))
    + (Number(fraction[2] ?? 0) >= 5 ? 1 : 0)
}
