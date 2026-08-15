import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { decodeApplicationDetails } from "@/lib/application-details";
import {
  APPLICATION_STATUS_LABELS,
  PAYMENT_FREQUENCY_LABELS,
  type ApplicationStatus,
  type PaymentFrequency,
} from "@/lib/enums";
import { annualisedPremium, formatDate, formatDateTime, formatMoney } from "@/lib/format";
import { getApplication } from "@/server/queries";
import { ApplicationActions } from "@/components/application-actions";
import { EditApplicationForm } from "@/components/application-form";
import {
  ApplicationStatusBadge,
  Card,
  CategoryBadge,
  DescriptionList,
  PageHeader,
  SectionHeading,
} from "@/components/ui";

export const metadata = { title: "Application" };

export default async function ApplicationDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await requireUser(`/applications/${id}`);
  const application = await getApplication(id, user);

  if (!application) notFound();

  const isStaff = user.role !== "CUSTOMER";
  const details = decodeApplicationDetails(application.detailsJson);
  const status = application.status as ApplicationStatus;
  const frequency = application.frequency as PaymentFrequency;
  const isEditable = status === "DRAFT" || status === "SUBMITTED";

  return (
    <>
      <PageHeader
        title={application.product.name}
        description={`Application ${application.reference}`}
        actions={
          <Link href="/applications" className="btn btn-secondary btn-sm">
            ← All applications
          </Link>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr] items-start">
        <div className="space-y-4">
          <Card>
            <div className="flex flex-wrap items-center gap-2 mb-4">
              <ApplicationStatusBadge status={application.status} />
              <CategoryBadge category={application.product.category} />
            </div>

            <DescriptionList
              items={[
                { term: "Coverage", value: formatMoney(application.coverageAmount) },
                {
                  term: "Premium",
                  value: `${formatMoney(application.premiumAmount)} ${PAYMENT_FREQUENCY_LABELS[frequency].toLowerCase()}`,
                },
                {
                  term: "Annualised premium",
                  value: formatMoney(annualisedPremium(application.premiumAmount, frequency)),
                },
                {
                  term: "Effective date",
                  value: application.effectiveDate ? (
                    formatDate(application.effectiveDate)
                  ) : (
                    <span className="subtle">Not set</span>
                  ),
                },
                { term: "Client", value: application.customer.fullName },
                { term: "Agent", value: application.agent.user.fullName },
                {
                  term: "Submitted",
                  value: application.submittedAt ? (
                    formatDateTime(application.submittedAt)
                  ) : (
                    <span className="subtle">Not yet submitted</span>
                  ),
                },
                {
                  term: "Decided",
                  value: application.decidedAt ? (
                    formatDateTime(application.decidedAt)
                  ) : (
                    <span className="subtle">Pending</span>
                  ),
                },
              ]}
            />

            {application.decisionNotes ? (
              <div
                className={`alert mt-4 ${status === "APPROVED" ? "alert-success" : "alert-error"}`}
              >
                {application.decisionNotes}
              </div>
            ) : null}
          </Card>

          {details.beneficiaries ? (
            <Card>
              <SectionHeading title="Beneficiaries" />
              <p className="text-sm whitespace-pre-wrap">{details.beneficiaries}</p>
            </Card>
          ) : null}

          {details.notes ? (
            <Card>
              <SectionHeading title="Notes" />
              <p className="text-sm whitespace-pre-wrap">{details.notes}</p>
            </Card>
          ) : null}

          {application.appointment ? (
            <Card>
              <SectionHeading title="Came from" />
              <Link
                href={`/appointments/${application.appointment.id}`}
                className="flex items-center justify-between gap-3 rounded-lg p-3 sunken text-sm"
                style={{ border: "1px solid var(--border)" }}
              >
                <span className="font-medium tnum">{application.appointment.reference}</span>
                <span className="subtle">{formatDate(application.appointment.startAt)}</span>
              </Link>
            </Card>
          ) : null}

          <Card>
            <SectionHeading title="History" description="Every status change, in order." />
            <ol className="space-y-3">
              {application.events.map((event) => (
                <li key={event.id} className="flex gap-3 text-sm">
                  <span
                    aria-hidden="true"
                    className="mt-1.5 h-2 w-2 shrink-0 rounded-full"
                    style={{ background: "var(--color-accent-600)" }}
                  />
                  <div>
                    <p>
                      {event.fromStatus
                        ? `${APPLICATION_STATUS_LABELS[event.fromStatus as ApplicationStatus]} → `
                        : ""}
                      <span className="font-medium">
                        {APPLICATION_STATUS_LABELS[event.toStatus as ApplicationStatus] ??
                          event.toStatus}
                      </span>
                    </p>
                    {event.note ? <p className="muted mt-0.5">{event.note}</p> : null}
                    <p className="subtle text-xs mt-0.5">
                      {formatDateTime(event.createdAt)}
                      {event.actor ? ` · ${event.actor.fullName}` : ""}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </Card>
        </div>

        <div className="space-y-4">
          <ApplicationActions
            applicationId={application.id}
            status={application.status}
            isStaff={isStaff}
          />

          {isStaff && isEditable ? (
            <EditApplicationForm
              applicationId={application.id}
              product={{
                id: application.product.id,
                name: application.product.name,
                minCoverageAmount: application.product.minCoverageAmount,
                maxCoverageAmount: application.product.maxCoverageAmount,
              }}
              initial={{
                coverageAmount: application.coverageAmount,
                premiumAmount: application.premiumAmount,
                frequency: application.frequency,
                effectiveDate: application.effectiveDate
                  ? application.effectiveDate.toISOString().slice(0, 10)
                  : null,
                beneficiaries: details.beneficiaries ?? "",
                notes: details.notes ?? "",
              }}
            />
          ) : null}
        </div>
      </div>
    </>
  );
}
