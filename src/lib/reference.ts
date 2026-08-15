import { randomInt } from "node:crypto";

/**
 * Crockford-style alphabet: no I, L, O or U, so a reference read aloud over the
 * phone cannot be confused with 1, 0 or an unfortunate word.
 */
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

function randomCode(length: number): string {
  let code = "";
  for (let i = 0; i < length; i += 1) {
    code += ALPHABET[randomInt(ALPHABET.length)];
  }
  return code;
}

export function appointmentReference(): string {
  return `APT-${randomCode(6)}`;
}

export function applicationReference(): string {
  return `APP-${randomCode(6)}`;
}

/**
 * Generate a reference that is not already taken.
 *
 * The column carries a unique constraint, so this is a courtesy to keep the
 * happy path clean — the database remains the authority on collisions.
 */
export async function uniqueReference(
  generate: () => string,
  exists: (reference: string) => Promise<boolean>,
  attempts = 5,
): Promise<string> {
  for (let i = 0; i < attempts; i += 1) {
    const candidate = generate();
    if (!(await exists(candidate))) return candidate;
  }
  // Astronomically unlikely with 32^6 possibilities; widen rather than fail.
  return `${generate()}${randomCode(3)}`;
}
