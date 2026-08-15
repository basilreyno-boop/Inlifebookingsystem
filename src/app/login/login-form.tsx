"use client";

import { useActionState } from "react";
import { loginAction } from "@/server/actions/auth-actions";
import { initialActionState } from "@/server/actions/shared";
import { FormMessage, SubmitButton } from "@/components/form";
import { Card, Field } from "@/components/ui";

export function LoginForm({ next }: { next?: string }) {
  const [state, formAction] = useActionState(loginAction, initialActionState);

  return (
    <Card>
      <form action={formAction} className="space-y-4">
        <FormMessage state={state} />

        {next ? <input type="hidden" name="next" value={next} /> : null}

        <Field label="Email" htmlFor="email" error={state.fieldErrors?.email} required>
          <input
            id="email"
            name="email"
            type="email"
            className="input"
            autoComplete="email"
            required
            aria-invalid={state.fieldErrors?.email ? true : undefined}
          />
        </Field>

        <Field label="Password" htmlFor="password" error={state.fieldErrors?.password} required>
          <input
            id="password"
            name="password"
            type="password"
            className="input"
            autoComplete="current-password"
            required
            aria-invalid={state.fieldErrors?.password ? true : undefined}
          />
        </Field>

        <SubmitButton className="btn btn-primary w-full" pendingLabel="Signing in…">
          Sign in
        </SubmitButton>
      </form>
    </Card>
  );
}
