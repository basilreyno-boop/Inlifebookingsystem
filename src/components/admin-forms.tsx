"use client";

import { useActionState } from "react";
import {
  createStaffUserAction,
  saveProductAction,
  setAgentProductsAdminAction,
  setUserActiveAction,
  toggleProductAction,
} from "@/server/actions/admin-actions";
import { initialActionState } from "@/server/actions/shared";
import { PRODUCT_CATEGORIES, PRODUCT_CATEGORY_LABELS, USER_ROLES, ROLE_LABELS } from "@/lib/enums";
import { FormMessage, SubmitButton } from "@/components/form";
import { Card, Field, SectionHeading } from "@/components/ui";

export interface ProductDraft {
  id: string;
  code: string;
  name: string;
  category: string;
  description: string;
  consultationMinutes: number | null;
  minCoverageAmount: number;
  maxCoverageAmount: number;
  isActive: boolean;
}

function toAmount(minorUnits: number): string {
  return minorUnits > 0 ? (minorUnits / 100).toFixed(2) : "0";
}

export function ProductForm({ product }: { product: ProductDraft | null }) {
  const [state, formAction] = useActionState(saveProductAction, initialActionState);

  return (
    <Card>
      <SectionHeading
        title={product ? `Edit ${product.name}` : "Add a product"}
        description={
          product
            ? "Changes apply to new applications; existing ones keep their agreed figures."
            : "Products are what clients choose from when booking a consultation."
        }
      />

      {/* `key` forces fresh defaults when switching between products. */}
      <form action={formAction} className="space-y-4" key={product?.id ?? "new"}>
        <FormMessage state={state} />

        {product ? <input type="hidden" name="productId" value={product.id} /> : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Code"
            htmlFor="code"
            error={state.fieldErrors?.code}
            hint="Letters, numbers and hyphens."
            required
          >
            <input
              id="code"
              name="code"
              className="input"
              defaultValue={product?.code ?? ""}
              placeholder="LIFE-SECURE"
              required
            />
          </Field>

          <Field label="Name" htmlFor="name" error={state.fieldErrors?.name} required>
            <input
              id="name"
              name="name"
              className="input"
              defaultValue={product?.name ?? ""}
              required
            />
          </Field>

          <Field label="Category" htmlFor="category" required>
            <select
              id="category"
              name="category"
              className="select"
              defaultValue={product?.category ?? "LIFE"}
              required
            >
              {PRODUCT_CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {PRODUCT_CATEGORY_LABELS[category]}
                </option>
              ))}
            </select>
          </Field>

          <Field
            label="Consultation length"
            htmlFor="consultationMinutes"
            error={state.fieldErrors?.consultationMinutes}
            hint="Minutes. Leave blank to use each agent's default."
          >
            <input
              id="consultationMinutes"
              name="consultationMinutes"
              type="number"
              min={15}
              max={480}
              step={5}
              className="input tnum"
              defaultValue={product?.consultationMinutes ?? ""}
            />
          </Field>

          <Field
            label="Minimum coverage"
            htmlFor="minCoverageAmount"
            error={state.fieldErrors?.minCoverageAmount}
            hint="Pesos. 0 for no minimum."
            required
          >
            <input
              id="minCoverageAmount"
              name="minCoverageAmount"
              className="input tnum"
              inputMode="decimal"
              defaultValue={product ? toAmount(product.minCoverageAmount) : "0"}
              required
            />
          </Field>

          <Field
            label="Maximum coverage"
            htmlFor="maxCoverageAmount"
            error={state.fieldErrors?.maxCoverageAmount}
            hint="Pesos. 0 for no maximum."
            required
          >
            <input
              id="maxCoverageAmount"
              name="maxCoverageAmount"
              className="input tnum"
              inputMode="decimal"
              defaultValue={product ? toAmount(product.maxCoverageAmount) : "0"}
              required
            />
          </Field>
        </div>

        <Field
          label="Description"
          htmlFor="description"
          error={state.fieldErrors?.description}
          hint="Shown to clients when they pick a product."
          required
        >
          <textarea
            id="description"
            name="description"
            className="textarea"
            rows={3}
            defaultValue={product?.description ?? ""}
            required
          />
        </Field>

        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="isActive"
            defaultChecked={product ? product.isActive : true}
            className="h-4 w-4"
          />
          Available to book
        </label>

        <SubmitButton className="btn btn-primary btn-sm" pendingLabel="Saving…">
          {product ? "Save product" : "Add product"}
        </SubmitButton>
      </form>
    </Card>
  );
}

export function ToggleProductButton({ productId, isActive }: { productId: string; isActive: boolean }) {
  const [state, formAction] = useActionState(toggleProductAction, initialActionState);

  return (
    <form action={formAction} title={state.error ?? undefined}>
      <input type="hidden" name="productId" value={productId} />
      <SubmitButton className="btn btn-ghost btn-sm">
        {isActive ? "Retire" : "Reinstate"}
      </SubmitButton>
    </form>
  );
}

export function ToggleUserButton({
  userId,
  isActive,
  disabled,
}: {
  userId: string;
  isActive: boolean;
  disabled?: boolean;
}) {
  const [state, formAction] = useActionState(setUserActiveAction, initialActionState);

  return (
    <form action={formAction} title={state.error ?? undefined}>
      <input type="hidden" name="userId" value={userId} />
      {/* Explicit "true"/"false" — the schema parses these, not JS truthiness. */}
      <input type="hidden" name="isActive" value={isActive ? "false" : "true"} />
      <SubmitButton className="btn btn-ghost btn-sm" disabled={disabled}>
        {isActive ? "Deactivate" : "Reactivate"}
      </SubmitButton>
    </form>
  );
}

export function NewStaffUserForm() {
  const [state, formAction] = useActionState(createStaffUserAction, initialActionState);

  return (
    <Card>
      <SectionHeading
        title="Add a person"
        description="Agents get a profile and a schedule; clients can also be created here if they cannot self-register."
      />

      <form action={formAction} className="space-y-4">
        <FormMessage state={state} />

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Full name" htmlFor="fullName" error={state.fieldErrors?.fullName} required>
            <input id="fullName" name="fullName" className="input" required />
          </Field>

          <Field label="Email" htmlFor="staff-email" error={state.fieldErrors?.email} required>
            <input id="staff-email" name="email" type="email" className="input" required />
          </Field>

          <Field label="Role" htmlFor="role" required>
            <select id="role" name="role" className="select" defaultValue="AGENT" required>
              {USER_ROLES.map((role) => (
                <option key={role} value={role}>
                  {ROLE_LABELS[role]}
                </option>
              ))}
            </select>
          </Field>

          <Field label="Phone" htmlFor="staff-phone" error={state.fieldErrors?.phone}>
            <input id="staff-phone" name="phone" type="tel" className="input" />
          </Field>

          <Field
            label="License number"
            htmlFor="licenseNumber"
            error={state.fieldErrors?.licenseNumber}
            hint="Required for agents."
          >
            <input id="licenseNumber" name="licenseNumber" className="input" placeholder="INL-2026-0001" />
          </Field>

          <Field
            label="Timezone"
            htmlFor="staff-timezone"
            hint="For agents. Defaults to Asia/Manila."
          >
            <input id="staff-timezone" name="timezone" className="input" placeholder="Asia/Manila" />
          </Field>
        </div>

        <Field
          label="Temporary password"
          htmlFor="staff-password"
          error={state.fieldErrors?.password}
          hint="At least 8 characters. Share it securely and ask them to change it."
          required
        >
          <input
            id="staff-password"
            name="password"
            type="password"
            className="input"
            minLength={8}
            required
          />
        </Field>

        <SubmitButton className="btn btn-primary btn-sm" pendingLabel="Creating…">
          Create account
        </SubmitButton>
      </form>
    </Card>
  );
}

export function AgentProductsAdminForm({
  agents,
  products,
}: {
  agents: { id: string; name: string; productIds: string[] }[];
  products: { id: string; name: string }[];
}) {
  const [state, formAction] = useActionState(setAgentProductsAdminAction, initialActionState);

  if (agents.length === 0) return null;

  return (
    <Card>
      <SectionHeading
        title="Who sells what"
        description="Assign the products each agent is licensed to advise on."
      />

      <FormMessage state={state} />

      <div className="space-y-4 mt-3">
        {agents.map((agent) => (
          <form
            key={agent.id}
            action={formAction}
            className="rounded-lg p-3 sunken"
            style={{ border: "1px solid var(--border)" }}
          >
            <input type="hidden" name="agentId" value={agent.id} />

            <p className="font-medium text-sm mb-2">{agent.name}</p>

            <div className="grid gap-1.5 sm:grid-cols-2">
              {products.map((product) => (
                <label key={product.id} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    name="productIds"
                    value={product.id}
                    defaultChecked={agent.productIds.includes(product.id)}
                    className="h-4 w-4"
                  />
                  {product.name}
                </label>
              ))}
            </div>

            <SubmitButton className="btn btn-secondary btn-sm mt-3">Save</SubmitButton>
          </form>
        ))}
      </div>
    </Card>
  );
}
