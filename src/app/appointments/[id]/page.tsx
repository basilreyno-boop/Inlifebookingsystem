import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import {
  DEFAULT_TIMEZONE,
  formatAppointmentWhen,
  formatDateTime,
  formatDuration,
  formatRelative,
  todayIn,
} from "@/lib/format";
import { toISODate } from "@/lib/timezone";
import { getAppointment } from "@/server/queries";
import { AppointmentActions } from "@/components/appointment-actions";
import {
  AppointmentStatusBadge,
  ApplicationStatusBadge,
  Card,
  CategoryBadge,
  DescriptionList,
  ModeLabel,
  PageHeader,
  SectionHeading,
} from "@/components/ui";

export const metadata = { title: "Booking" };

export default async function AppointmentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await requireUser(`/appointments/${id}`);
  const appointment = await getAppointment(id, user);

  if (!appointment) notFound();

  const isCustomer = user.role === "CUSTOMER";
  const isStaff = !isCustomer;
  const durationMinutes = Math.round(
    (appointment.endAt.getTime() - appointment.startAt.getTime()) / 60_000,
  );

  return (
    <>
      <PageHeader
        title={appointment.product?.name ?? "Consultation"}
        description={`Reference ${appointment.reference}`}
        actions={
          <Link href="/appointments" className="btn btn-secondary btn-sm">
            ← All bookings
          </Link>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr] items-start">
        <div className="space-y-4">
          <Card>
            <div className="flex flex-wrap items-center gap-2 mb-4">
              <AppointmentStatusBadge status={appointment.status} />
              {appointment.product ? (
                <CategoryBadge category={appointment.product.category} />
              ) : null}
              <span className="subtle text-xs ml-auto">
                {formatRelative(appointment.startAt)}
              </span>
            </div>

            <DescriptionList
              items={[
                {
                  term: "When",
                  value: formatAppointmentWhen(
                    appointment.startAt,
                    appointment.endAt,
                    appointment.agent.timezone,
                  ),
                },
                { term: "Length", value: formatDuration(durationMinutes) },
                { term: "Format", value: <ModeLabel mode={appointment.mode} /> },
                {
                  term: "Where",
                  value: appointment.location ?? <span className="subtle">To be confirmed</span>,
                },
                {
                  term: "Agent",
                  value: (
                    <>
                      {appointment.agent.user.fullName}
                      <span className="subtle block text-xs">{appointment.agent.title}</span>
                    </>
                  ),
                },
                {
                  term: "Client",
                  value: (
                    <>
                      {appointment.customer.fullName}
                      <span className="subtle block text-xs">{appointment.customer.email}</span>
                    </>
                  ),
                },
                { term: "Timezone", value: appointment.agent.timezone.replace("_", " ") },
                { term: "Booked", value: formatDateTime(appointment.createdAt) },
              ]}
            />

            {appointment.rescheduledFrom ? (
              <p className="subtle text-xs mt-4">
                Moved from {formatDateTime(new Date(appointment.rescheduledFrom), appointment.agent.timezone)}.
              </p>
            ) : null}

            {appointment.cancelledAt ? (
              <p className="alert alert-error mt-4">
                Cancelled {formatDateTime(appointment.cancelledAt)}
                {appointment.cancelledReason ? ` — ${appointment.cancelledReason}` : ""}.
              </p>
            ) : null}
          </Card>

          {appointment.customerNotes ? (
            <Card>
              <SectionHeading title="From the client" />
              <p className="text-sm whitespace-pre-wrap">{appointment.customerNotes}</p>
            </Card>
          ) : null}

          {isStaff && appointment.agentNotes ? (
            <Card>
              <SectionHeading title="Consultation notes" description="Internal only." />
              <p className="text-sm whitespace-pre-wrap">{appointment.agentNotes}</p>
            </Card>
          ) : null}

          <Card>
            <SectionHeading
              title="Policy application"
              description={
                appointment.application
                  ? "This consultation produced an application."
                  : isStaff
                    ? "File an application once the client is ready to proceed."
                    : "Your agent will file an application when you are ready."
              }
            />

            {appointment.application ? (
              <Link
                href={`/applications/${appointment.application.id}`}
                className="flex items-center justify-between gap-3 rounded-lg p-3 sunken text-sm"
                style={{ border: "1px solid var(--border)" }}
              >
                <span className="font-medium tnum">{appointment.application.reference}</span>
                <ApplicationStatusBadge status={appointment.application.status} />
              </Link>
            ) : isStaff && appointment.status === "COMPLETED" ? (
              <Link
                href={`/applications/new?appointmentId=${appointment.id}&customerId=${appointment.customer.id}&productId=${appointment.productId ?? ""}`}
                className="btn btn-accent btn-sm"
              >
                File an application
              </Link>
            ) : isStaff ? (
              <p className="muted text-sm">
                Mark the consultation completed to file an application from it.
              </p>
            ) : null}
          </Card>
        </div>

        <AppointmentActions
          appointmentId={appointment.id}
          agentId={appointment.agent.id}
          productId={appointment.productId}
          status={appointment.status}
          isStaff={isStaff}
          agentNotes={appointment.agentNotes}
          todayISO={toISODate(todayIn(appointment.agent.timezone || DEFAULT_TIMEZONE))}
        />
      </div>
    </>
  );
}
