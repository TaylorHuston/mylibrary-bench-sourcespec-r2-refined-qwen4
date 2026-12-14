/**
 * ISBN helpers: input normalization, checksum validation, and
 * ISBN-10 -> canonical ISBN-13 conversion. Pure functions, no I/O.
 */

/** Strip whitespace and hyphens; uppercase so a trailing check `x` counts. */
export function normalizeIsbnInput(raw: string): string {
  return raw.replace(/[\s-]/g, "").toUpperCase();
}

export function isValidIsbn10(isbn: string): boolean {
  if (!/^[0-9]{9}[0-9X]$/.test(isbn)) {
    return false;
  }
  let sum = 0;
  for (let i = 0; i < 9; i += 1) {
    sum += Number(isbn[i]) * (10 - i);
  }
  sum += isbn[9] === "X" ? 10 : Number(isbn[9]);
  return sum % 11 === 0;
}

export function isValidIsbn13(isbn: string): boolean {
  if (!/^[0-9]{13}$/.test(isbn)) {
    return false;
  }
  let sum = 0;
  for (let i = 0; i < 12; i += 1) {
    sum += Number(isbn[i]) * (i % 2 === 0 ? 1 : 3);
  }
  return (10 - (sum % 10)) % 10 === Number(isbn[12]);
}

/** Convert a validated ISBN-10 (first 9 digits + check) to its ISBN-13 form. */
export function isbn10ToIsbn13(isbn10: string): string {
  const core = `978${isbn10.slice(0, 9)}`;
  let sum = 0;
  for (let i = 0; i < 12; i += 1) {
    sum += Number(core[i]) * (i % 2 === 0 ? 1 : 3);
  }
  return core + String((10 - (sum % 10)) % 10);
}

/**
 * Canonicalize user-entered ISBN input to a valid ISBN-13.
 * Accepts 10- or 13-digit forms with optional hyphens/spaces and a
 * trailing check character; returns null when the checksum or length is wrong.
 */
export function canonicalizeIsbn(raw: string): string | null {
  const normalized = normalizeIsbnInput(raw);
  if (isValidIsbn13(normalized)) {
    return normalized;
  }
  if (isValidIsbn10(normalized)) {
    return isbn10ToIsbn13(normalized);
  }
  return null;
}