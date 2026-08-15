"use client";

import { useActionState, useState } from "react";
import { transitionApplicationAction } from "@/server/actions/application-actions";
import { initialActionState } from "@/server/actions/shared";
import {
  APPLICATION_STATUS_LABELS,
  APPLICATION_TRANSITIONS,
  STAFF_ONLY_APPLICATION_STATUSES,
  type ApplicationStatus,
} from "@/lib/enums";
import { FormMessage, SubmitButton } from "@/components/form";
import { Card, Field, SectionHeading } from "@/components/ui";

/** Statuses that warrant an explanation before they are set. */
const NEEDS_NOTE: ApplicationStatus[] = ["DECLINED", "WITHDRAWN"];

const ACTION_LABELS: Record<ApplicationStatus, string> = {
  DRAFT: "Return to draft",
  SUBMITTED: "Submit for underwriting",
  UNDER_REVIEW: "Move to review",
  APPROVED: "Approve",
  DECLINED: "Decline",
  WITHDRAWN: "Withdraw",
};

export function ApplicationActions({
  applicationId,
  status,
  isStaff,
}: {
  applicationId: string;
  status: string;
  isStaff: boolean;
}) {
  const [state, formAction] = useActionState(transitionApplicationAction, initialActionState);
  const [pendingStatus, setPendingStatus] = useState<ApplicationStatus | null>(null);

  const current = status as ApplicationStatus;
  const allowed = (APPLICATION_TRANSITIONS[current] ?? []).filter(
    (next) => isStaff || !STAFF_ONLY_APPLICATION_STATUSES.includes(next),
  );

  if (allowed.length === 0) {
    return (
      <Card>
        <SectionHeading title="Next steps" />
        <FormMessage state={state} />
        <p className="muted text-sm">
          This application is {APPLICATION_STATUS_LABELS[current].toLowerCase()} — no further changes
          are possible.
        </p>
      </Card>
    );
  }

  return (
    <Card>
      <SectionHeading
        title="Next steps"
        description={
          isStaff
            ? "Every change is written to the application's history."
            : "You can withdraw this application at any point before a decision."
        }
      />
      <FormMessage state={state} />

      {pendingStatus && NEEDS_NOTE.includes(pendingStatus) ? (
        <form action={formAction} className="space-y-3 mt-3">
          <input type="hidden" name="applicationId" value={applicationId} />
          <input type="hidden" name="status" value={pendingStatus} />

          <Field
            label={pendingStatus === "DECLINED" ? "Reason for declining" : "Reason for withdrawing"}
            htmlFor="transition-note"
            hint="Recorded in the application history."
          >
            <textarea id="transition-note" name="note" className="textarea" rows={3} />
          </Field>

          <div className="flex items-center gap-2">
            <SubmitButton className="btn btn-danger btn-sm" pendingLabel="Saving…">
              {ACTION_LABELS[pendingStatus]}
            </SubmitButton>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setPendingStatus(null)}
            >
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2 mt-3">
          {allowed.map((next) =>
            NEEDS_NOTE.includes(next) ? (
              <button
                key={next}
                type="button"
                className="btn btn-danger btn-sm"
                onClick={() => setPendingStatus(next)}
              >
                {ACTION_LABELS[next]}
              </button>
            ) : (
              <form key={next} action={formAction}>
                <input type="hidden" name="applicationId" value={applicationId} />
                <input type="hidden" name="status" value={next} />
                <SubmitButton
                  className={
                    next === "APPROVED" ? "btn btn-accent btn-sm" : "btn btn-secondary btn-sm"
                  }
                >
                  {ACTION_LABELS[next]}
                </SubmitButton>
              </form>
            ),
          )}
        </div>
      )}
    </Card>
  );
}
