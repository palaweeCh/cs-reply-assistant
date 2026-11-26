/** Rounds half away from zero to `decimals` places (EPSILON absorbs binary error such as 1.005). */
export function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round((value + Math.sign(value) * Number.EPSILON) * factor) / factor;
}
