import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { formatAppointmentWhen, formatRelative } from "@/lib/format";
import { listAppointments } from "@/server/queries";
import {
  AppointmentStatusBadge,
  Card,
  EmptyState,
  ModeLabel,
  PageHeader,
  Stat,
} from "@/components/ui";
import { getDashboardCounts } from "@/server/queries";

export const metadata = { title: "Bookings" };

export default async function AppointmentsPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; welcome?: string }>;
}) {
  const user = await requireUser("/appointments");
  const { view, welcome } = await searchParams;
  const showPast = view === "past";

  const [appointments, counts] = await Promise.all([
    listAppointments(user, { upcoming: !showPast }),
    getDashboardCounts(user),
  ]);

  const isCustomer = user.role === "CUSTOMER";

  return (
    <>
      <PageHeader
        title={isCustomer ? "My bookings" : "Bookings"}
        description={
          isCustomer
            ? "Your consultations with Inlife agents."
            : "Every consultation you are handling, newest first."
        }
        actions={
          <Link href="/book" className="btn btn-accent">
            {isCustomer ? "Book a consultation" : "Book for a client"}
          </Link>
        }
      />

      {welcome ? (
        <p className="alert alert-success mb-6">
          Welcome to Inlife. Book your first consultation whenever you are ready.
        </p>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 mb-6">
        <Stat label="Upcoming" value={counts.upcomingAppointments} tone="accent" />
        <Stat
          label="Awaiting confirmation"
          value={counts.pendingAppointments}
          tone={counts.pendingAppointments > 0 ? "warning" : "neutral"}
        />
        <Stat label="Open applications" value={counts.openApplications} />
        <Stat label="Approved policies" value={counts.approvedApplications} />
      </div>

      <div className="flex items-center gap-2 mb-4">
        <Link
          href="/appointments"
          className={`btn btn-sm ${showPast ? "btn-ghost" : "btn-secondary"}`}
        >
          Upcoming
        </Link>
        <Link
          href="/appointments?view=past"
          className={`btn btn-sm ${showPast ? "btn-secondary" : "btn-ghost"}`}
        >
          Past
        </Link>
      </div>

      {appointments.length === 0 ? (
        <Card>
          <EmptyState
            title={showPast ? "Nothing in the past yet" : "No upcoming consultations"}
            description={
              showPast
                ? "Completed and cancelled consultations will appear here."
                : isCustomer
                  ? "Book a consultation and it will show up here straight away."
                  : "When clients book with you, their consultations appear here."
            }
            action={
              !showPast ? (
                <Link href="/book" className="btn btn-primary">
                  Book a consultation
                </Link>
              ) : null
            }
          />
        </Card>
      ) : (
        <div className="space-y-3">
          {appointments.map((appointment) => (
            <Link
              key={appointment.id}
              href={`/appointments/${appointment.id}`}
              className="card card-padded block transition hover:shadow-md"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">
                      {appointment.product?.name ?? "General consultation"}
                    </span>
                    <AppointmentStatusBadge status={appointment.status} />
                  </div>

                  <p className="muted text-sm mt-1">
                    {formatAppointmentWhen(
                      appointment.startAt,
                      appointment.endAt,
                      appointment.agent.timezone,
                    )}
                  </p>

                  <p className="subtle text-sm mt-1">
                    {isCustomer
                      ? `with ${appointment.agent.user.fullName}`
                      : `${appointment.customer.fullName} · ${appointment.customer.email}`}
                  </p>
                </div>

                <div className="text-right shrink-0">
                  <ModeLabel mode={appointment.mode} />
                  <p className="subtle text-xs mt-1 tnum">{appointment.reference}</p>
                  <p className="subtle text-xs">{formatRelative(appointment.startAt)}</p>
                </div>
              </div>

              {appointment.application ? (
                <p className="subtle text-xs mt-3">
                  Application {appointment.application.reference} ·{" "}
                  {appointment.application.status.toLowerCase().replace("_", " ")}
                </p>
              ) : null}
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
