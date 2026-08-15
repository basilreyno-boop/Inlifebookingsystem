/**
 * Application details are stored as a JSON string because SQLite has no JSON
 * column type. This module is the only place that shape is encoded or decoded.
 */

export interface ApplicationDetails {
  beneficiaries?: string;
  notes?: string;
}

export function encodeApplicationDetails(details: ApplicationDetails): string {
  return JSON.stringify({
    beneficiaries: details.beneficiaries ?? undefined,
    notes: details.notes ?? undefined,
  });
}

/** Never throws — a malformed or hand-edited row degrades to empty details. */
export function decodeApplicationDetails(raw: string): ApplicationDetails {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};

    const { beneficiaries, notes } = parsed as Record<string, unknown>;
    return {
      beneficiaries: typeof beneficiaries === "string" ? beneficiaries : undefined,
      notes: typeof notes === "string" ? notes : undefined,
    };
  } catch {
    return {};
  }
}
