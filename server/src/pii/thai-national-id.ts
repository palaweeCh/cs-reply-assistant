const NATIONAL_ID_DIGITS = 13;
// A person's id starts with a category digit 1–8; 0 starts a juristic (company) tax id instead.
const PERSONAL_ID_FIRST_DIGIT = /^[1-8]/;

/**
 * A Thai personal id: 13 digits starting with 1–8, whose 13th digit equals
 * (11 - Σ d[i]·(13 - i) mod 11) mod 10 over the first 12 digits.
 */
export function isValidThaiNationalId(value: string): boolean {
  const digits = value.replace(/[-. ]/g, "");
  if (!/^\d+$/.test(digits) || digits.length !== NATIONAL_ID_DIGITS) return false;
  if (!PERSONAL_ID_FIRST_DIGIT.test(digits)) return false;
  let weightedSum = 0;
  for (let index = 0; index < NATIONAL_ID_DIGITS - 1; index += 1) {
    weightedSum += Number(digits[index]) * (NATIONAL_ID_DIGITS - index);
  }
  const checkDigit = (11 - (weightedSum % 11)) % 10;
  return checkDigit === Number(digits[NATIONAL_ID_DIGITS - 1]);
}
