import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { APPLICATION_STATUSES, APPLICATION_STATUS_LABELS } from "@/lib/enums";
import { formatDate, formatMoney, formatTimeRange } from "@/lib/format";
import { getAgencyOverview, listAppointments } from "@/server/queries";
import {
  AppointmentStatusBadge,
  Card,
  EmptyState,
  PageHeader,
  SectionHeading,
  Stat,
} from "@/components/ui";

export const metadata = { title: "Agency overview" };

export default async function AdminPage() {
  const user = await requireRole("ADMIN");

  const [overview, upcoming] = await Promise.all([
    getAgencyOverview(),
    // Cancelled bookings still sit in the future but are not "next up".
    listAppointments(user, { upcoming: true, take: 8, statuses: ["PENDING", "CONFIRMED"] }),
  ]);

  const totalApplications = Object.values(overview.applicationsByStatus).reduce(
    (sum, count) => sum + count,
    0,
  );

  return (
    <>
      <PageHeader
        title="Agency overview"
        description="How the whole book of business is tracking."
        actions={
          <>
            <Link href="/admin/products" className="btn btn-secondary btn-sm">
              Products
            </Link>
            <Link href="/admin/users" className="btn btn-secondary btn-sm">
              People
            </Link>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 mb-6">
        <Stat label="Active agents" value={overview.agents} />
        <Stat label="Clients" value={overview.clients} />
        <Stat label="Upcoming bookings" value={overview.upcoming} tone="accent" />
        <Stat
          label="Awaiting confirmation"
          value={overview.pending}
          tone={overview.pending > 0 ? "warning" : "neutral"}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2 items-start">
        <Card>
          <SectionHeading
            title="Application pipeline"
            description={`${totalApplications} application${totalApplications === 1 ? "" : "s"} in total.`}
          />

          {totalApplications === 0 ? (
            <p className="muted text-sm">No applications have been filed yet.</p>
          ) : (
            <ul className="space-y-2">
              {APPLICATION_STATUSES.map((status) => {
                const count = overview.applicationsByStatus[status] ?? 0;
                const share = totalApplications > 0 ? (count / totalApplications) * 100 : 0;

                return (
                  <li key={status}>
                    <Link
                      href={`/applications?status=${status}`}
                      className="flex items-center gap-3 text-sm"
                    >
                      <span className="w-32 shrink-0">{APPLICATION_STATUS_LABELS[status]}</span>
                      <span
                        className="h-2 flex-1 rounded-full overflow-hidden"
                        style={{ background: "var(--surface-sunken)" }}
                        aria-hidden="true"
                      >
                        <span
                          className="block h-full rounded-full"
                          style={{
                            width: `${share}%`,
                            background: "var(--color-accent-600)",
                          }}
                        />
                      </span>
                      <span className="tnum w-8 text-right subtle">{count}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}

          <div className="grid grid-cols-2 gap-4 mt-6 pt-4 border-t" style={{ borderColor: "var(--border)" }}>
            <div>
              <p className="subtle text-xs uppercase tracking-wide font-semibold">
                Approved coverage
              </p>
              <p className="text-lg font-semibold tnum mt-1">
                {formatMoney(overview.approvedCoverageTotal)}
              </p>
            </div>
            <div>
              <p className="subtle text-xs uppercase tracking-wide font-semibold">
                Approved premium
              </p>
              <p className="text-lg font-semibold tnum mt-1">
                {formatMoney(overview.approvedPremiumTotal)}
              </p>
            </div>
          </div>
        </Card>

        <Card>
          <SectionHeading
            title="Busiest agents"
            description="By upcoming confirmed and pending bookings."
          />

          {overview.busiestAgents.length === 0 ? (
            <p className="muted text-sm">No upcoming bookings.</p>
          ) : (
            <ul className="space-y-2">
              {overview.busiestAgents.map((agent) => (
                <li key={agent.agentId} className="flex items-center justify-between gap-3 text-sm">
                  <span>{agent.name}</span>
                  <span className="tnum subtle">{agent.count}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card className="mt-6" padded={false}>
        <div className="px-5 py-4 border-b" style={{ borderColor: "var(--border)" }}>
          <SectionHeading title="Next bookings across the agency" />
        </div>

        {upcoming.length === 0 ? (
          <EmptyState title="Nothing booked yet" />
        ) : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Agent</th>
                  <th>Client</th>
                  <th>Product</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {upcoming.map((appointment) => (
                  <tr key={appointment.id}>
                    <td>
                      <Link href={`/appointments/${appointment.id}`} className="underline">
                        {formatDate(appointment.startAt, appointment.agent.timezone)}
                      </Link>
                      <span className="subtle block text-xs tnum">
                        {formatTimeRange(
                          appointment.startAt,
                          appointment.endAt,
                          appointment.agent.timezone,
                        )}
                      </span>
                    </td>
                    <td>{appointment.agent.user.fullName}</td>
                    <td>{appointment.customer.fullName}</td>
                    <td>{appointment.product?.name ?? "—"}</td>
                    <td>
                      <AppointmentStatusBadge status={appointment.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
