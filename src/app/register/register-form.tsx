"use client";

import { useActionState } from "react";
import { registerAction } from "@/server/actions/auth-actions";
import { initialActionState } from "@/server/actions/shared";
import { FormMessage, SubmitButton } from "@/components/form";
import { Card, Field } from "@/components/ui";

export function RegisterForm() {
  const [state, formAction] = useActionState(registerAction, initialActionState);

  return (
    <Card>
      <form action={formAction} className="space-y-4">
        <FormMessage state={state} />

        <Field label="Full name" htmlFor="fullName" error={state.fieldErrors?.fullName} required>
          <input
            id="fullName"
            name="fullName"
            className="input"
            autoComplete="name"
            required
            aria-invalid={state.fieldErrors?.fullName ? true : undefined}
          />
        </Field>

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

        <Field
          label="Mobile number"
          htmlFor="phone"
          error={state.fieldErrors?.phone}
          hint="Optional — your agent will use it to confirm consultations."
        >
          <input
            id="phone"
            name="phone"
            type="tel"
            className="input"
            autoComplete="tel"
            placeholder="+63 917 000 0000"
            aria-invalid={state.fieldErrors?.phone ? true : undefined}
          />
        </Field>

        <Field
          label="Password"
          htmlFor="password"
          error={state.fieldErrors?.password}
          hint="At least 8 characters."
          required
        >
          <input
            id="password"
            name="password"
            type="password"
            className="input"
            autoComplete="new-password"
            required
            minLength={8}
            aria-invalid={state.fieldErrors?.password ? true : undefined}
          />
        </Field>

        <Field
          label="Confirm password"
          htmlFor="confirmPassword"
          error={state.fieldErrors?.confirmPassword}
          required
        >
          <input
            id="confirmPassword"
            name="confirmPassword"
            type="password"
            className="input"
            autoComplete="new-password"
            required
            aria-invalid={state.fieldErrors?.confirmPassword ? true : undefined}
          />
        </Field>

        <SubmitButton className="btn btn-primary w-full" pendingLabel="Creating account…">
          Create account
        </SubmitButton>
      </form>
    </Card>
  );
}
