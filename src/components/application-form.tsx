"use client";

import { useActionState } from "react";
import {
  createApplicationAction,
  updateApplicationAction,
} from "@/server/actions/application-actions";
import { initialActionState } from "@/server/actions/shared";
import { PAYMENT_FREQUENCIES, PAYMENT_FREQUENCY_LABELS } from "@/lib/enums";
import { formatMoney } from "@/lib/format";
import { FormMessage, SubmitButton } from "@/components/form";
import { Card, Field, SectionHeading } from "@/components/ui";

export interface FormProduct {
  id: string;
  name: string;
  minCoverageAmount: number;
  maxCoverageAmount: number;
}

export interface FormOption {
  id: string;
  label: string;
}

/** Minor units back to a plain decimal string for editing. */
function toAmountValue(minorUnits: number): string {
  return (minorUnits / 100).toFixed(2);
}

export function NewApplicationForm({
  products,
  customers,
  agents,
  defaults,
}: {
  products: FormProduct[];
  customers: FormOption[];
  agents: FormOption[];
  defaults: { customerId?: string; productId?: string; appointmentId?: string };
}) {
  const [state, formAction] = useActionState(createApplicationAction, initialActionState);

  return (
    <Card>
      <form action={formAction} className="space-y-4">
        <FormMessage state={state} />

        {defaults.appointmentId ? (
          <input type="hidden" name="appointmentId" value={defaults.appointmentId} />
        ) : null}

        <Field label="Client" htmlFor="customerId" error={state.fieldErrors?.customerId} required>
          <select
            id="customerId"
            name="customerId"
            className="select"
            defaultValue={defaults.customerId ?? ""}
            required
          >
            <option value="">Select a client…</option>
            {customers.map((customer) => (
              <option key={customer.id} value={customer.id}>
                {customer.label}
              </option>
            ))}
          </select>
        </Field>

        {agents.length > 0 ? (
          <Field label="Handling agent" htmlFor="agentId" error={state.fieldErrors?.agentId} required>
            <select id="agentId" name="agentId" className="select" required>
              <option value="">Select an agent…</option>
              {agents.map((agent) => (
                <option key={agent.id} value={agent.id}>
                  {agent.label}
                </option>
              ))}
            </select>
          </Field>
        ) : null}

        <ProductAndFigures
          products={products}
          state={state}
          defaultProductId={defaults.productId}
        />

        <SubmitButton className="btn btn-accent" pendingLabel="Creating…">
          Create application
        </SubmitButton>
      </form>
    </Card>
  );
}

export function EditApplicationForm({
  applicationId,
  product,
  initial,
}: {
  applicationId: string;
  product: FormProduct;
  initial: {
    coverageAmount: number;
    premiumAmount: number;
    frequency: string;
    effectiveDate: string | null;
    beneficiaries: string;
    notes: string;
  };
}) {
  const [state, formAction] = useActionState(updateApplicationAction, initialActionState);

  return (
    <Card>
      <SectionHeading
        title="Edit figures"
        description="Editable while the application is a draft or newly submitted."
      />

      <form action={formAction} className="space-y-4 mt-2">
        <FormMessage state={state} />
        <input type="hidden" name="applicationId" value={applicationId} />

        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Coverage amount"
            htmlFor="coverageAmount"
            error={state.fieldErrors?.coverageAmount}
            hint={coverageHint(product)}
            required
          >
            <input
              id="coverageAmount"
              name="coverageAmount"
              className="input tnum"
              inputMode="decimal"
              defaultValue={toAmountValue(initial.coverageAmount)}
              required
            />
          </Field>

          <Field
            label="Premium"
            htmlFor="premiumAmount"
            error={state.fieldErrors?.premiumAmount}
            required
          >
            <input
              id="premiumAmount"
              name="premiumAmount"
              className="input tnum"
              inputMode="decimal"
              defaultValue={toAmountValue(initial.premiumAmount)}
              required
            />
          </Field>

          <Field label="Payment frequency" htmlFor="frequency" required>
            <select
              id="frequency"
              name="frequency"
              className="select"
              defaultValue={initial.frequency}
              required
            >
              {PAYMENT_FREQUENCIES.map((frequency) => (
                <option key={frequency} value={frequency}>
                  {PAYMENT_FREQUENCY_LABELS[frequency]}
                </option>
              ))}
            </select>
          </Field>

          <Field label="Effective date" htmlFor="effectiveDate" hint="Optional.">
            <input
              id="effectiveDate"
              name="effectiveDate"
              type="date"
              className="input"
              defaultValue={initial.effectiveDate ?? ""}
            />
          </Field>
        </div>

        <Field label="Beneficiaries" htmlFor="beneficiaries">
          <textarea
            id="beneficiaries"
            name="beneficiaries"
            className="textarea"
            rows={3}
            defaultValue={initial.beneficiaries}
          />
        </Field>

        <Field label="Notes" htmlFor="notes">
          <textarea
            id="notes"
            name="notes"
            className="textarea"
            rows={3}
            defaultValue={initial.notes}
          />
        </Field>

        <SubmitButton className="btn btn-primary btn-sm" pendingLabel="Saving…">
          Save changes
        </SubmitButton>
      </form>
    </Card>
  );
}

function ProductAndFigures({
  products,
  state,
  defaultProductId,
}: {
  products: FormProduct[];
  state: { fieldErrors?: Record<string, string> };
  defaultProductId?: string;
}) {
  return (
    <>
      <Field label="Product" htmlFor="productId" error={state.fieldErrors?.productId} required>
        <select
          id="productId"
          name="productId"
          className="select"
          defaultValue={defaultProductId ?? ""}
          required
        >
          <option value="">Select a product…</option>
          {products.map((product) => (
            <option key={product.id} value={product.id}>
              {product.name}
            </option>
          ))}
        </select>
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Coverage amount"
          htmlFor="coverageAmount"
          error={state.fieldErrors?.coverageAmount}
          hint="Amount in pesos, e.g. 2000000"
          required
        >
          <input
            id="coverageAmount"
            name="coverageAmount"
            className="input tnum"
            inputMode="decimal"
            placeholder="2000000"
            required
          />
        </Field>

        <Field
          label="Premium"
          htmlFor="premiumAmount"
          error={state.fieldErrors?.premiumAmount}
          hint="Amount per payment, in pesos."
          required
        >
          <input
            id="premiumAmount"
            name="premiumAmount"
            className="input tnum"
            inputMode="decimal"
            placeholder="2450"
            required
          />
        </Field>

        <Field label="Payment frequency" htmlFor="frequency" required>
          <select id="frequency" name="frequency" className="select" defaultValue="MONTHLY" required>
            {PAYMENT_FREQUENCIES.map((frequency) => (
              <option key={frequency} value={frequency}>
                {PAYMENT_FREQUENCY_LABELS[frequency]}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Effective date" htmlFor="effectiveDate" hint="Optional.">
          <input id="effectiveDate" name="effectiveDate" type="date" className="input" />
        </Field>
      </div>

      <Field
        label="Beneficiaries"
        htmlFor="beneficiaries"
        hint="One per line, with their share."
      >
        <textarea
          id="beneficiaries"
          name="beneficiaries"
          className="textarea"
          rows={3}
          placeholder="Spouse — Maria Santos (100%)"
        />
      </Field>

      <Field label="Notes" htmlFor="notes" hint="Underwriting context, outstanding documents…">
        <textarea id="notes" name="notes" className="textarea" rows={3} />
      </Field>
    </>
  );
}

function coverageHint(product: FormProduct): string {
  const parts: string[] = [];
  if (product.minCoverageAmount > 0) parts.push(`min ${formatMoney(product.minCoverageAmount)}`);
  if (product.maxCoverageAmount > 0) parts.push(`max ${formatMoney(product.maxCoverageAmount)}`);
  return parts.length > 0 ? parts.join(" · ") : "Amount in pesos.";
}
