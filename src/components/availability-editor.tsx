"use client";

import { useActionState, useState } from "react";
import {
  addTimeOffAction,
  deleteTimeOffAction,
  saveAvailabilityAction,
  setAgentProductsAction,
  updateAgentSettingsAction,
} from "@/server/actions/availability-actions";
import { initialActionState } from "@/server/actions/shared";
import { WEEKDAY_LABELS } from "@/lib/enums";
import { minutesToClock } from "@/lib/timezone";
import { FormMessage, SubmitButton } from "@/components/form";
import { Card, Field, SectionHeading } from "@/components/ui";

export interface EditorRule {
  weekday: number;
  startMinute: number;
  endMinute: number;
}

export interface EditorTimeOff {
  id: string;
  label: string;
  reason: string | null;
}

export interface EditorSettings {
  title: string;
  bio: string;
  timezone: string;
  slotDurationMinutes: number;
  bufferMinutes: number;
  minNoticeHours: number;
  maxAdvanceDays: number;
  dailyBookingLimit: number;
  acceptsNewClients: boolean;
}

interface Row {
  /** Stable key so React does not reuse inputs across rows when one is removed. */
  key: string;
  weekday: number;
  start: string;
  end: string;
}

let rowCounter = 0;
function nextKey(): string {
  rowCounter += 1;
  return `row-${rowCounter}`;
}

export function WeeklyHoursEditor({ rules }: { rules: EditorRule[] }) {
  const [state, formAction] = useActionState(saveAvailabilityAction, initialActionState);
  const [rows, setRows] = useState<Row[]>(() =>
    rules.map((rule) => ({
      key: nextKey(),
      weekday: rule.weekday,
      start: minutesToClock(rule.startMinute),
      end: minutesToClock(rule.endMinute),
    })),
  );

  function addRow() {
    setRows((current) => [...current, { key: nextKey(), weekday: 1, start: "09:00", end: "17:00" }]);
  }

  function removeRow(key: string) {
    setRows((current) => current.filter((row) => row.key !== key));
  }

  function updateRow(key: string, patch: Partial<Row>) {
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  }

  return (
    <Card>
      <SectionHeading
        title="Weekly working hours"
        description="Clients can only book inside these windows. Add more than one window a day for a lunch break."
      />

      <form action={formAction} className="space-y-3">
        <FormMessage state={state} />

        {rows.length === 0 ? (
          <p className="muted text-sm py-3">
            No hours set — you will not appear as available to book.
          </p>
        ) : (
          <ul className="space-y-2">
            {rows.map((row) => (
              <li key={row.key} className="flex flex-wrap items-center gap-2">
                <select
                  name="weekday"
                  className="select w-40"
                  value={row.weekday}
                  onChange={(event) => updateRow(row.key, { weekday: Number(event.target.value) })}
                  aria-label="Day of week"
                >
                  {WEEKDAY_LABELS.map((label, index) => (
                    <option key={label} value={index}>
                      {label}
                    </option>
                  ))}
                </select>

                <input
                  type="time"
                  name="startTime"
                  className="input w-32"
                  value={row.start}
                  onChange={(event) => updateRow(row.key, { start: event.target.value })}
                  aria-label="Start time"
                  required
                />

                <span className="subtle text-sm">to</span>

                <input
                  type="time"
                  name="endTime"
                  className="input w-32"
                  value={row.end}
                  onChange={(event) => updateRow(row.key, { end: event.target.value })}
                  aria-label="End time"
                  required
                />

                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => removeRow(row.key)}
                  aria-label={`Remove ${WEEKDAY_LABELS[row.weekday]} window`}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className="flex items-center gap-2 pt-1">
          <button type="button" className="btn btn-secondary btn-sm" onClick={addRow}>
            Add a window
          </button>
          <SubmitButton className="btn btn-primary btn-sm" pendingLabel="Saving…">
            Save hours
          </SubmitButton>
        </div>
      </form>
    </Card>
  );
}

export function BookingSettingsForm({ settings }: { settings: EditorSettings }) {
  const [state, formAction] = useActionState(updateAgentSettingsAction, initialActionState);

  return (
    <Card>
      <SectionHeading
        title="Booking rules"
        description="How far ahead clients can book, and how much breathing room you keep between consultations."
      />

      <form action={formAction} className="space-y-4">
        <FormMessage state={state} />

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Title" htmlFor="title" error={state.fieldErrors?.title} required>
            <input id="title" name="title" className="input" defaultValue={settings.title} required />
          </Field>

          <Field
            label="Timezone"
            htmlFor="timezone"
            error={state.fieldErrors?.timezone}
            hint="IANA name, e.g. Asia/Manila."
            required
          >
            <input
              id="timezone"
              name="timezone"
              className="input"
              defaultValue={settings.timezone}
              required
            />
          </Field>

          <Field
            label="Consultation length"
            htmlFor="slotDurationMinutes"
            error={state.fieldErrors?.slotDurationMinutes}
            hint="Minutes. A product can override this."
            required
          >
            <input
              id="slotDurationMinutes"
              name="slotDurationMinutes"
              type="number"
              min={15}
              max={480}
              step={5}
              className="input tnum"
              defaultValue={settings.slotDurationMinutes}
              required
            />
          </Field>

          <Field
            label="Gap between consultations"
            htmlFor="bufferMinutes"
            error={state.fieldErrors?.bufferMinutes}
            hint="Minutes kept free either side of a booking."
            required
          >
            <input
              id="bufferMinutes"
              name="bufferMinutes"
              type="number"
              min={0}
              max={120}
              step={5}
              className="input tnum"
              defaultValue={settings.bufferMinutes}
              required
            />
          </Field>

          <Field
            label="Minimum notice"
            htmlFor="minNoticeHours"
            error={state.fieldErrors?.minNoticeHours}
            hint="Hours before the earliest bookable slot."
            required
          >
            <input
              id="minNoticeHours"
              name="minNoticeHours"
              type="number"
              min={0}
              max={720}
              className="input tnum"
              defaultValue={settings.minNoticeHours}
              required
            />
          </Field>

          <Field
            label="Booking horizon"
            htmlFor="maxAdvanceDays"
            error={state.fieldErrors?.maxAdvanceDays}
            hint="Days ahead clients may book."
            required
          >
            <input
              id="maxAdvanceDays"
              name="maxAdvanceDays"
              type="number"
              min={1}
              max={365}
              className="input tnum"
              defaultValue={settings.maxAdvanceDays}
              required
            />
          </Field>

          <Field
            label="Daily limit"
            htmlFor="dailyBookingLimit"
            error={state.fieldErrors?.dailyBookingLimit}
            hint="Maximum bookings a day. 0 means no limit."
            required
          >
            <input
              id="dailyBookingLimit"
              name="dailyBookingLimit"
              type="number"
              min={0}
              max={50}
              className="input tnum"
              defaultValue={settings.dailyBookingLimit}
              required
            />
          </Field>
        </div>

        <Field label="Short bio" htmlFor="bio" hint="Shown to clients when they choose an agent.">
          <textarea id="bio" name="bio" className="textarea" rows={3} defaultValue={settings.bio} />
        </Field>

        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="acceptsNewClients"
            defaultChecked={settings.acceptsNewClients}
            className="h-4 w-4"
          />
          Accepting new clients
        </label>

        <SubmitButton className="btn btn-primary btn-sm" pendingLabel="Saving…">
          Save settings
        </SubmitButton>
      </form>
    </Card>
  );
}

export function TimeOffPanel({
  entries,
  todayISO,
}: {
  entries: EditorTimeOff[];
  todayISO: string;
}) {
  const [addState, addAction] = useActionState(addTimeOffAction, initialActionState);
  const [deleteState, deleteAction] = useActionState(deleteTimeOffAction, initialActionState);

  return (
    <Card>
      <SectionHeading
        title="Time off"
        description="Leave, training or holidays. Blocked time is removed from your bookable slots."
      />

      <FormMessage state={deleteState} />

      {entries.length > 0 ? (
        <ul className="space-y-2 mb-4">
          {entries.map((entry) => (
            <li
              key={entry.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg p-3 sunken text-sm"
              style={{ border: "1px solid var(--border)" }}
            >
              <span>
                {entry.label}
                {entry.reason ? <span className="subtle"> · {entry.reason}</span> : null}
              </span>
              <form action={deleteAction}>
                <input type="hidden" name="timeOffId" value={entry.id} />
                <SubmitButton className="btn btn-ghost btn-sm">Remove</SubmitButton>
              </form>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted text-sm mb-4">No upcoming time off.</p>
      )}

      <form action={addAction} className="space-y-3">
        <FormMessage state={addState} />

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="From date" htmlFor="startDate" error={addState.fieldErrors?.startDate} required>
            <input
              id="startDate"
              name="startDate"
              type="date"
              className="input"
              defaultValue={todayISO}
              required
            />
          </Field>

          <Field label="From time" htmlFor="startTime" error={addState.fieldErrors?.startTime} required>
            <input
              id="startTime"
              name="startTime"
              type="time"
              className="input"
              defaultValue="00:00"
              required
            />
          </Field>

          <Field label="To date" htmlFor="endDate" error={addState.fieldErrors?.endDate} required>
            <input
              id="endDate"
              name="endDate"
              type="date"
              className="input"
              defaultValue={todayISO}
              required
            />
          </Field>

          <Field label="To time" htmlFor="endTime" error={addState.fieldErrors?.endTime} required>
            <input
              id="endTime"
              name="endTime"
              type="time"
              className="input"
              defaultValue="23:59"
              required
            />
          </Field>
        </div>

        <Field label="Reason" htmlFor="reason" hint="Optional — only you and admins see this.">
          <input id="reason" name="reason" className="input" placeholder="Annual leave" />
        </Field>

        <SubmitButton className="btn btn-secondary btn-sm" pendingLabel="Blocking…">
          Block this time
        </SubmitButton>
      </form>
    </Card>
  );
}

export function AgentProductsPanel({
  products,
  selectedIds,
}: {
  products: { id: string; name: string; category: string }[];
  selectedIds: string[];
}) {
  const [state, formAction] = useActionState(setAgentProductsAction, initialActionState);
  const selected = new Set(selectedIds);

  return (
    <Card>
      <SectionHeading
        title="Products you advise on"
        description="Clients only see you when booking a product on this list."
      />

      <form action={formAction} className="space-y-3">
        <FormMessage state={state} />

        <ul className="space-y-2">
          {products.map((product) => (
            <li key={product.id}>
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  name="productIds"
                  value={product.id}
                  defaultChecked={selected.has(product.id)}
                  className="h-4 w-4 mt-0.5"
                />
                <span>
                  {product.name}
                  <span className="subtle block text-xs">{product.category.toLowerCase()}</span>
                </span>
              </label>
            </li>
          ))}
        </ul>

        <SubmitButton className="btn btn-primary btn-sm" pendingLabel="Saving…">
          Save products
        </SubmitButton>
      </form>
    </Card>
  );
}
