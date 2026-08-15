import Link from "next/link";
import { requireUser } from "@/lib/auth";
import {
  APPLICATION_STATUSES,
  APPLICATION_STATUS_LABELS,
  PAYMENT_FREQUENCY_LABELS,
  type PaymentFrequency,
} from "@/lib/enums";
import { formatDate, formatMoney } from "@/lib/format";
import { listApplications } from "@/server/queries";
import {
  ApplicationStatusBadge,
  Card,
  CategoryBadge,
  EmptyState,
  PageHeader,
} from "@/components/ui";

export const metadata = { title: "Applications" };

export default async function ApplicationsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const user = await requireUser("/applications");
  const { status } = await searchParams;

  const activeFilter = APPLICATION_STATUSES.find((value) => value === status);

  const applications = await listApplications(user, {
    statuses: activeFilter ? [activeFilter] : undefined,
  });

  const isCustomer = user.role === "CUSTOMER";

  return (
    <>
      <PageHeader
        title={isCustomer ? "My applications" : "Policy applications"}
        description={
          isCustomer
            ? "Applications your agent has filed on your behalf, and where each one stands."
            : "Every application you are handling, from draft through to a decision."
        }
        actions={
          isCustomer ? null : (
            <Link href="/applications/new" className="btn btn-accent">
              New application
            </Link>
          )
        }
      />

      <div className="flex flex-wrap items-center gap-2 mb-4">
        <Link
          href="/applications"
          className={`btn btn-sm ${activeFilter ? "btn-ghost" : "btn-secondary"}`}
        >
          All
        </Link>
        {APPLICATION_STATUSES.map((value) => (
          <Link
            key={value}
            href={`/applications?status=${value}`}
            className={`btn btn-sm ${activeFilter === value ? "btn-secondary" : "btn-ghost"}`}
          >
            {APPLICATION_STATUS_LABELS[value]}
          </Link>
        ))}
      </div>

      {applications.length === 0 ? (
        <Card>
          <EmptyState
            title="No applications here"
            description={
              activeFilter
                ? "Nothing matches this filter yet."
                : isCustomer
                  ? "Once you have had a consultation, your agent will file an application for you."
                  : "File one from a completed consultation, or start a new application."
            }
          />
        </Card>
      ) : (
        <Card padded={false}>
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>Reference</th>
                  <th>Product</th>
                  <th>{isCustomer ? "Agent" : "Client"}</th>
                  <th>Coverage</th>
                  <th>Premium</th>
                  <th>Status</th>
                  <th>Updated</th>
                </tr>
              </thead>
              <tbody>
                {applications.map((application) => (
                  <tr key={application.id}>
                    <td>
                      <Link
                        href={`/applications/${application.id}`}
                        className="font-medium tnum underline"
                      >
                        {application.reference}
                      </Link>
                    </td>
                    <td>
                      <div className="flex items-center gap-2">
                        <span>{application.product.name}</span>
                        <CategoryBadge category={application.product.category} />
                      </div>
                    </td>
                    <td>
                      {isCustomer ? application.agent.user.fullName : application.customer.fullName}
                    </td>
                    <td className="tnum">{formatMoney(application.coverageAmount)}</td>
                    <td className="tnum">
                      {formatMoney(application.premiumAmount)}
                      <span className="subtle text-xs block">
                        {PAYMENT_FREQUENCY_LABELS[application.frequency as PaymentFrequency]}
                      </span>
                    </td>
                    <td>
                      <ApplicationStatusBadge status={application.status} />
                    </td>
                    <td className="subtle text-xs">
                      {formatDate(
                        application.decidedAt ?? application.submittedAt ?? application.createdAt,
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </>
  );
}
