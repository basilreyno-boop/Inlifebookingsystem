import type { z } from "zod";
import { fieldErrorsOf } from "@/lib/validation";

/**
 * Result shape every form action returns, consumed by `useActionState`.
 *
 * Deliberately serialisable: server actions may only hand plain data back to
 * the client.
 */
export interface ActionState {
  ok: boolean;
  /** Shown on success. */
  message?: string;
  /** Shown on failure, when the problem is not tied to one field. */
  error?: string;
  /** Keyed by field name, rendered beneath the input. */
  fieldErrors?: Record<string, string>;
}

export const initialActionState: ActionState = { ok: false };

export function actionError(error: string, fieldErrors?: Record<string, string>): ActionState {
  return { ok: false, error, fieldErrors };
}

export function actionSuccess(message: string): ActionState {
  return { ok: true, message };
}

/** Turn a FormData into a plain object, collecting repeated keys into arrays. */
export function formDataToObject(formData: FormData): Record<string, unknown> {
  const result: Record<string, unknown> = {};

  for (const [key, value] of formData.entries()) {
    // File uploads are not used anywhere in this app; ignore them defensively
    // rather than letting a File object reach a string schema.
    if (typeof value !== "string") continue;

    const existing = result[key];
    if (existing === undefined) {
      result[key] = value;
    } else if (Array.isArray(existing)) {
      existing.push(value);
    } else {
      result[key] = [existing, value];
    }
  }

  return result;
}

export type ParseResult<T> = { ok: true; data: T } | { ok: false; state: ActionState };

/** Validate a form payload, returning either the parsed data or a form state. */
export function parseForm<Schema extends z.ZodTypeAny>(
  schema: Schema,
  formData: FormData,
): ParseResult<z.infer<Schema>> {
  const parsed = schema.safeParse(formDataToObject(formData));

  if (!parsed.success) {
    return {
      ok: false,
      state: {
        ok: false,
        error: "Please correct the highlighted fields.",
        fieldErrors: fieldErrorsOf(parsed.error),
      },
    };
  }

  return { ok: true, data: parsed.data };
}

/**
 * Read a repeated form field as a list, whatever its arity.
 * `getAll` already does this; this keeps the intent obvious at call sites.
 */
export function formList(formData: FormData, key: string): string[] {
  return formData.getAll(key).filter((value): value is string => typeof value === "string");
}
