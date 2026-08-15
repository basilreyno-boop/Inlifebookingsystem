"use client";

import { useActionState, useCallback, useEffect, useState, useTransition } from "react";
import { createBookingAction, fetchSlotsAction } from "@/server/actions/booking-actions";
import { initialActionState } from "@/server/actions/shared";
import { APPOINTMENT_MODES, APPOINTMENT_MODE_LABELS } from "@/lib/enums";
import { formatDuration, formatSlotDayHeading } from "@/lib/format";
import { FormMessage, SubmitButton } from "@/components/form";
import { Card, CategoryBadge, EmptyState, Field } from "@/components/ui";
import type { AvailabilityResult } from "@/server/scheduling-service";

export interface WizardProduct {
  id: string;
  name: string;
  category: string;
  description: string;
  consultationMinutes: number | null;
}

export interface WizardAgent {
  id: string;
  name: string;
  title: string;
  bio: string | null;
  timezone: string;
  slotDurationMinutes: number;
  productIds: string[];
}

export interface WizardCustomer {
  id: string;
  fullName: string;
  email: string;
}

/** Days of availability fetched per page. */
const PAGE_DAYS = 14;

/** Civil-date arithmetic on `YYYY-MM-DD`, free of any timezone interpretation. */
function addDaysISO(iso: string, days: number): string {
  const [year, month, day] = iso.split("-").map(Number);
  const shifted = new Date(Date.UTC(year, month - 1, day + days));
  return shifted.toISOString().slice(0, 10);
}

export function BookingWizard({
  products,
  agents,
  customers,
  isStaff,
  todayISO,
}: {
  products: WizardProduct[];
  agents: WizardAgent[];
  customers: WizardCustomer[];
  isStaff: boolean;
  todayISO: string;
}) {
  const [productId, setProductId] = useState<string>("");
  const [agentId, setAgentId] = useState<string>("");
  const [fromDate, setFromDate] = useState<string>(todayISO);
  const [selectedSlot, setSelectedSlot] = useState<string>("");
  const [availability, setAvailability] = useState<AvailabilityResult | null>(null);
  const [slotError, setSlotError] = useState<string>("");
  const [confirmation, setConfirmation] = useState<string>("");
  const [isLoadingSlots, startLoadingSlots] = useTransition();

  const [state, formAction] = useActionState(createBookingAction, initialActionState);

  const eligibleAgents = productId
    ? agents.filter((agent) => agent.productIds.includes(productId))
    : agents;

  const selectedProduct = products.find((product) => product.id === productId);
  const selectedAgent = agents.find((agent) => agent.id === agentId);

  const loadSlots = useCallback(
    (targetAgentId: string, targetProductId: string, from: string) => {
      if (!targetAgentId || !targetProductId) {
        setAvailability(null);
        return;
      }

      startLoadingSlots(async () => {
        const result = await fetchSlotsAction({
          agentId: targetAgentId,
          productId: targetProductId,
          from,
          days: PAGE_DAYS,
        });

        if (result.ok) {
          setAvailability(result.data);
          setSlotError("");
        } else {
          setAvailability(null);
          setSlotError(result.error);
        }
      });
    },
    [],
  );

  useEffect(() => {
    loadSlots(agentId, productId, fromDate);
  }, [agentId, productId, fromDate, loadSlots]);

  // A booking that succeeded should not leave a stale slot selected — the time
  // it points at is now taken. Clearing it unmounts the confirmation form, so
  // the success message is lifted up here first; otherwise it would flash and
  // disappear, leaving the client with no reference and no idea it worked.
  useEffect(() => {
    if (state.ok && state.message) {
      setConfirmation(state.message);
      setSelectedSlot("");
      loadSlots(agentId, productId, fromDate);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  function chooseProduct(id: string) {
    setProductId(id);
    setSelectedSlot("");
    setConfirmation("");
    // Keep the agent only if they still offer the newly chosen product.
    const stillEligible = agents.find((agent) => agent.id === agentId)?.productIds.includes(id);
    if (!stillEligible) setAgentId("");
  }

  function chooseAgent(id: string) {
    setAgentId(id);
    setSelectedSlot("");
    setConfirmation("");
    setFromDate(todayISO);
  }

  const durationMinutes =
    availability?.durationMinutes ??
    selectedProduct?.consultationMinutes ??
    selectedAgent?.slotDurationMinutes ??
    45;

  return (
    <div className="space-y-6">
      {confirmation ? (
        <div className="alert alert-success flex flex-wrap items-center justify-between gap-3" role="status">
          <span>{confirmation} We have sent it to the agent for confirmation.</span>
          <a href="/appointments" className="btn btn-secondary btn-sm">
            View my bookings
          </a>
        </div>
      ) : null}

      {/* Step 1 — product ------------------------------------------------- */}
      <Card>
        <StepHeading step={1} title="What would you like to talk about?" />

        {products.length === 0 ? (
          <EmptyState
            title="No products are available yet"
            description="An administrator needs to publish at least one product before consultations can be booked."
          />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 mt-4">
            {products.map((product) => (
              <button
                key={product.id}
                type="button"
                onClick={() => chooseProduct(product.id)}
                aria-pressed={productId === product.id}
                className="card text-left p-4 transition"
                style={
                  productId === product.id
                    ? { borderColor: "var(--color-accent-600)", boxShadow: "0 0 0 1px var(--color-accent-600)" }
                    : undefined
                }
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-medium text-sm">{product.name}</span>
                  <CategoryBadge category={product.category} />
                </div>
                <p className="muted text-xs mt-1.5 line-clamp-3">{product.description}</p>
                {product.consultationMinutes ? (
                  <p className="subtle text-xs mt-2">
                    {formatDuration(product.consultationMinutes)} consultation
                  </p>
                ) : null}
              </button>
            ))}
          </div>
        )}
      </Card>

      {/* Step 2 — agent --------------------------------------------------- */}
      {productId ? (
        <Card>
          <StepHeading step={2} title="Choose your agent" />

          {eligibleAgents.length === 0 ? (
            <EmptyState
              title="No agent is currently taking bookings for this product"
              description="Try a different product, or contact the office and someone will arrange it for you."
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 mt-4">
              {eligibleAgents.map((agent) => (
                <button
                  key={agent.id}
                  type="button"
                  onClick={() => chooseAgent(agent.id)}
                  aria-pressed={agentId === agent.id}
                  className="card text-left p-4 transition"
                  style={
                    agentId === agent.id
                      ? { borderColor: "var(--color-accent-600)", boxShadow: "0 0 0 1px var(--color-accent-600)" }
                      : undefined
                  }
                >
                  <p className="font-medium text-sm">{agent.name}</p>
                  <p className="subtle text-xs mt-0.5">{agent.title}</p>
                  {agent.bio ? <p className="muted text-xs mt-2 line-clamp-3">{agent.bio}</p> : null}
                </button>
              ))}
            </div>
          )}
        </Card>
      ) : null}

      {/* Step 3 — slot ---------------------------------------------------- */}
      {productId && agentId ? (
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <StepHeading
              step={3}
              title="Pick a time"
              subtitle={
                selectedAgent
                  ? `${formatDuration(durationMinutes)} · times shown in ${selectedAgent.timezone.replace("_", " ")}`
                  : undefined
              }
            />

            <div className="flex items-center gap-2">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setFromDate(addDaysISO(fromDate, -PAGE_DAYS))}
                disabled={fromDate <= todayISO || isLoadingSlots}
              >
                ← Earlier
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setFromDate(addDaysISO(fromDate, PAGE_DAYS))}
                disabled={isLoadingSlots}
              >
                Later →
              </button>
            </div>
          </div>

          <div className="mt-4">
            {isLoadingSlots ? (
              <p className="muted text-sm py-8 text-center">Checking availability…</p>
            ) : slotError ? (
              <p className="alert alert-error">{slotError}</p>
            ) : !availability || availability.days.length === 0 ? (
              <EmptyState
                title="No times available in this window"
                description="Try looking further ahead, or choose another agent."
              />
            ) : (
              <div className="space-y-5">
                {availability.days.map((day) => (
                  <div key={day.date}>
                    <h4 className="text-sm font-semibold mb-2">
                      {formatSlotDayHeading(day.date, availability.timezone)}
                    </h4>
                    <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-7 gap-2">
                      {day.slots.map((slot) => (
                        <button
                          key={slot.startAt}
                          type="button"
                          className="slot"
                          aria-pressed={selectedSlot === slot.startAt}
                          onClick={() => setSelectedSlot(slot.startAt)}
                        >
                          {slot.label}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>
      ) : null}

      {/* Step 4 — confirm ------------------------------------------------- */}
      {selectedSlot ? (
        <Card>
          <StepHeading step={4} title="Confirm the details" />

          <form action={formAction} className="space-y-4 mt-4">
            <FormMessage state={state} />

            <input type="hidden" name="agentId" value={agentId} />
            <input type="hidden" name="productId" value={productId} />
            <input type="hidden" name="startAt" value={selectedSlot} />

            <div
              className="rounded-lg p-3 text-sm sunken"
              style={{ border: "1px solid var(--border)" }}
            >
              <p className="font-medium">{selectedProduct?.name}</p>
              <p className="muted mt-0.5">
                {selectedAgent?.name} ·{" "}
                {availability
                  ? describeSlot(selectedSlot, availability)
                  : new Date(selectedSlot).toLocaleString()}
              </p>
            </div>

            {isStaff ? (
              <Field
                label="Client"
                htmlFor="customerId"
                error={state.fieldErrors?.customerId}
                required
              >
                <select id="customerId" name="customerId" className="select" required>
                  <option value="">Select a client…</option>
                  {customers.map((customer) => (
                    <option key={customer.id} value={customer.id}>
                      {customer.fullName} — {customer.email}
                    </option>
                  ))}
                </select>
              </Field>
            ) : null}

            <Field label="How would you like to meet?" htmlFor="mode" required>
              <select id="mode" name="mode" className="select" defaultValue="VIDEO" required>
                {APPOINTMENT_MODES.map((mode) => (
                  <option key={mode} value={mode}>
                    {APPOINTMENT_MODE_LABELS[mode]}
                  </option>
                ))}
              </select>
            </Field>

            <Field
              label="Anything your agent should know?"
              htmlFor="customerNotes"
              error={state.fieldErrors?.customerNotes}
              hint="Optional — questions, your situation, or what you want to cover."
            >
              <textarea id="customerNotes" name="customerNotes" className="textarea" rows={3} />
            </Field>

            <div className="flex items-center gap-3">
              <SubmitButton className="btn btn-accent" pendingLabel="Booking…">
                Confirm booking
              </SubmitButton>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setSelectedSlot("")}
              >
                Choose another time
              </button>
            </div>
          </form>
        </Card>
      ) : null}
    </div>
  );
}

function describeSlot(startAt: string, availability: AvailabilityResult): string {
  for (const day of availability.days) {
    const slot = day.slots.find((candidate) => candidate.startAt === startAt);
    if (slot) {
      return `${formatSlotDayHeading(day.date, availability.timezone)} at ${slot.label}`;
    }
  }
  return new Date(startAt).toLocaleString();
}

function StepHeading({
  step,
  title,
  subtitle,
}: {
  step: number;
  title: string;
  subtitle?: string;
}) {
  return (
    <div className="flex items-start gap-3">
      <span
        className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white mt-0.5"
        style={{ background: "var(--color-brand-700)" }}
        aria-hidden="true"
      >
        {step}
      </span>
      <div>
        <h3 className="font-semibold">{title}</h3>
        {subtitle ? <p className="subtle text-xs mt-0.5">{subtitle}</p> : null}
      </div>
    </div>
  );
}
