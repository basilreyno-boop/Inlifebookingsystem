"use client";

import { useFormStatus } from "react-dom";
import type { ReactNode } from "react";
import type { ActionState } from "@/server/actions/shared";

/**
 * Submit button that disables itself while its form is in flight, so a slow
 * booking cannot be double-submitted by an impatient click.
 */
export function SubmitButton({
  children,
  pendingLabel,
  className = "btn btn-primary",
  disabled,
}: {
  children: ReactNode;
  pendingLabel?: string;
  className?: string;
  disabled?: boolean;
}) {
  const { pending } = useFormStatus();

  return (
    <button type="submit" className={className} disabled={pending || disabled}>
      {pending ? (pendingLabel ?? "Working…") : children}
    </button>
  );
}

/** Success or error banner for an action result. */
export function FormMessage({ state }: { state: ActionState }) {
  if (state.ok && state.message) {
    return (
      <p className="alert alert-success" role="status">
        {state.message}
      </p>
    );
  }

  if (!state.ok && state.error) {
    return (
      <p className="alert alert-error" role="alert">
        {state.error}
      </p>
    );
  }

  return null;
}
