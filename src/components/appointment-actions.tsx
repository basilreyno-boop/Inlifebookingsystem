"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import {
  cancelAppointmentAction,
  fetchSlotsAction,
  rescheduleAppointmentAction,
  saveAgentNotesAction,
  updateAppointmentStatusAction,
} from "@/server/actions/booking-actions";
import { initialActionState } from "@/server/actions/shared";
import { APPOINTMENT_TRANSITIONS, type AppointmentStatus } from "@/lib/enums";
import { formatSlotDayHeading } from "@/lib/format";
import { FormMessage, SubmitButton } from "@/components/form";
import { Card, Field, SectionHeading } from "@/components/ui";
import type { AvailabilityResult } from "@/server/scheduling-service";

interface Props {
  appointmentId: string;
  agentId: string;
  productId: string | null;
  status: string;
  isStaff: boolean;
  agentNotes: string | null;
  todayISO: string;
}

export function AppointmentActions(props: Props) {
  const status = props.status as AppointmentStatus;
  const isOpen = status === "PENDING" || status === "CONFIRMED";

  return (
    <div className="space-y-4">
      {props.isStaff ? <StatusPanel {...props} /> : null}
      {isOpen ? <ReschedulePanel {...props} /> : null}
      {isOpen ? <CancelPanel {...props} /> : null}
      {props.isStaff ? <NotesPanel {...props} /> : null}
    </div>
  );
}

/** Confirm, complete or mark a no-show — whichever the current status allows. */
function StatusPanel({ appointmentId, status }: Props) {
  const [state, formAction] = useActionState(updateAppointmentStatusAction, initialActionState);
  const allowed = APPOINTMENT_TRANSITIONS[status as AppointmentStatus].filter(
    (next) => next !== "CANCELLED",
  );

  if (allowed.length === 0) return null;

  const labels: Partial<Record<AppointmentStatus, string>> = {
    CONFIRMED: "Confirm booking",
    COMPLETED: "Mark completed",
    NO_SHOW: "Mark no-show",
  };

  return (
    <Card>
      <SectionHeading
        title="Update status"
        description="Confirming lets the client know the time is agreed."
      />
      <FormMessage state={state} />

      <div className="flex flex-wrap gap-2 mt-3">
        {allowed.map((next) => (
          <form key={next} action={formAction}>
            <input type="hidden" name="appointmentId" value={appointmentId} />
            <input type="hidden" name="status" value={next} />
            <SubmitButton
              className={next === "CONFIRMED" ? "btn btn-primary btn-sm" : "btn btn-secondary btn-sm"}
            >
              {labels[next] ?? next}
            </SubmitButton>
          </form>
        ))}
      </div>
    </Card>
  );
}

function ReschedulePanel({ appointmentId, agentId, productId, isStaff, todayISO }: Props) {
  const [state, formAction] = useActionState(rescheduleAppointmentAction, initialActionState);
  const [open, setOpen] = useState(false);
  const [fromDate, setFromDate] = useState(todayISO);
  const [selected, setSelected] = useState("");
  const [availability, setAvailability] = useState<AvailabilityResult | null>(null);
  const [error, setError] = useState("");
  const [isLoading, startLoading] = useTransition();

  useEffect(() => {
    if (!open) return;

    startLoading(async () => {
      const result = await fetchSlotsAction({
        agentId,
        productId: productId ?? undefined,
        from: fromDate,
        days: 14,
        // Without this the appointment's own time would look occupied.
        excludeAppointmentId: appointmentId,
      });

      if (result.ok) {
        setAvailability(result.data);
        setError("");
      } else {
        setAvailability(null);
        setError(result.error);
      }
    });
  }, [open, fromDate, agentId, productId, appointmentId]);

  useEffect(() => {
    if (state.ok) {
      setOpen(false);
      setSelected("");
    }
  }, [state]);

  if (!open) {
    return (
      <Card>
        <SectionHeading
          title="Need a different time?"
          description={
            isStaff
              ? "Moving a booking keeps its reference and notifies nobody automatically."
              : "Pick another slot — your booking keeps the same reference."
          }
        />
        <FormMessage state={state} />
        <button type="button" className="btn btn-secondary btn-sm mt-2" onClick={() => setOpen(true)}>
          Reschedule
        </button>
      </Card>
    );
  }

  return (
    <Card>
      <SectionHeading title="Pick a new time" />
      <FormMessage state={state} />

      <div className="flex items-center gap-2 my-3">
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => setFromDate(shiftISO(fromDate, -14))}
          disabled={fromDate <= todayISO || isLoading}
        >
          ← Earlier
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => setFromDate(shiftISO(fromDate, 14))}
          disabled={isLoading}
        >
          Later →
        </button>
        <button type="button" className="btn btn-ghost btn-sm ml-auto" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>

      {isLoading ? (
        <p className="muted text-sm py-6 text-center">Checking availability…</p>
      ) : error ? (
        <p className="alert alert-error">{error}</p>
      ) : !availability || availability.days.length === 0 ? (
        <p className="muted text-sm py-6 text-center">
          No times available in this window. Try looking further ahead.
        </p>
      ) : (
        <div className="space-y-4">
          {availability.days.map((day) => (
            <div key={day.date}>
              <h4 className="text-sm font-semibold mb-2">
                {formatSlotDayHeading(day.date, availability.timezone)}
              </h4>
              <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-6 gap-2">
                {day.slots.map((slot) => (
                  <button
                    key={slot.startAt}
                    type="button"
                    className="slot"
                    aria-pressed={selected === slot.startAt}
                    onClick={() => setSelected(slot.startAt)}
                  >
                    {slot.label}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {selected ? (
        <form action={formAction} className="mt-4 space-y-3">
          <input type="hidden" name="appointmentId" value={appointmentId} />
          <input type="hidden" name="startAt" value={selected} />

          <Field label="Reason (optional)" htmlFor="reschedule-reason">
            <input
              id="reschedule-reason"
              name="reason"
              className="input"
              placeholder="Clashes with work"
            />
          </Field>

          <SubmitButton className="btn btn-accent" pendingLabel="Moving…">
            Move booking
          </SubmitButton>
        </form>
      ) : null}
    </Card>
  );
}

function CancelPanel({ appointmentId, isStaff }: Props) {
  const [state, formAction] = useActionState(cancelAppointmentAction, initialActionState);
  const [confirming, setConfirming] = useState(false);

  return (
    <Card>
      <SectionHeading
        title="Cancel this booking"
        description={
          isStaff
            ? "The slot is released immediately and becomes bookable again."
            : "Please give as much notice as you can so the slot can go to someone else."
        }
      />
      <FormMessage state={state} />

      {confirming ? (
        <form action={formAction} className="space-y-3 mt-2">
          <input type="hidden" name="appointmentId" value={appointmentId} />

          <Field label="Reason (optional)" htmlFor="cancel-reason">
            <input
              id="cancel-reason"
              name="reason"
              className="input"
              placeholder="No longer needed"
            />
          </Field>

          <div className="flex items-center gap-2">
            <SubmitButton className="btn btn-danger btn-sm" pendingLabel="Cancelling…">
              Yes, cancel it
            </SubmitButton>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setConfirming(false)}
            >
              Keep booking
            </button>
          </div>
        </form>
      ) : (
        <button
          type="button"
          className="btn btn-danger btn-sm mt-2"
          onClick={() => setConfirming(true)}
        >
          Cancel booking
        </button>
      )}
    </Card>
  );
}

function NotesPanel({ appointmentId, agentNotes }: Props) {
  const [state, formAction] = useActionState(saveAgentNotesAction, initialActionState);

  return (
    <Card>
      <SectionHeading
        title="Consultation notes"
        description="Only you and administrators can see these — the client cannot."
      />
      <FormMessage state={state} />

      <form action={formAction} className="space-y-3 mt-2">
        <input type="hidden" name="appointmentId" value={appointmentId} />
        <textarea
          name="agentNotes"
          className="textarea"
          rows={5}
          defaultValue={agentNotes ?? ""}
          placeholder="What was discussed, what to follow up on…"
        />
        <SubmitButton className="btn btn-secondary btn-sm" pendingLabel="Saving…">
          Save notes
        </SubmitButton>
      </form>
    </Card>
  );
}

function shiftISO(iso: string, days: number): string {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}
