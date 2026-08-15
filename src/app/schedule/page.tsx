import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { DAY_MS } from "@/lib/scheduling";
import {
  formatDate,
  formatDuration,
  formatRelative,
  formatTimeRange,
  todayIn,
} from "@/lib/format";
import { toISODate, zonedTimeToUtc } from "@/lib/timezone";
import {
  getAgentDayAppointments,
  getAgentProfileByUserId,
  getDashboardCounts,
  listAppointments,
} from "@/server/queries";
import {
  AppointmentStatusBadge,
  Card,
  EmptyState,
  ModeLabel,
  PageHeader,
  SectionHeading,
  Stat,
} from "@/components/ui";

export const metadata = { title: "My schedule" };

/** How many days ahead the schedule board shows. */
const BOARD_DAYS = 7;

export default async function SchedulePage() {
  const user = await requireRole("AGENT");
  const profile = await getAgentProfileByUserId(user.id);

  if (!profile) {
    return (
      <Card>
        <EmptyState
          title="Your agent profile is missing"
          description="Ask an administrator to finish setting up your account."
        />
      </Card>
    );
  }

  const today = todayIn(profile.timezone);
  const boardStart = zonedTimeToUtc(today, 0, profile.timezone);
  const boardEnd = new Date(boardStart.getTime() + BOARD_DAYS * DAY_MS);

  const [appointments, counts, pending] = await Promise.all([
    getAgentDayAppointments(profile.id, boardStart, boardEnd),
    getDashboardCounts(user),
    listAppointments(user, { statuses: ["PENDING"], upcoming: true, take: 5 }),
  ]);

  // Bucket by local day so the board reads as a week, not a flat list.
  const days = Array.from({ length: BOARD_DAYS }, (_, offset) => {
    const dayStart = new Date(boardStart.getTime() + offset * DAY_MS);
    const dayEnd = new Date(dayStart.getTime() + DAY_MS);

    return {
      key: toISODate(today) + offset,
      date: dayStart,
      appointments: appointments.filter(
        (appointment) => appointment.startAt >= dayStart && appointment.startAt < dayEnd,
      ),
    };
  });

  const hoursThisWeek =
    appointments.reduce(
      (total, appointment) => total + (appointment.endAt.getTime() - appointment.startAt.getTime()),
      0,
    ) /
    3_600_000;

  return (
    <>
      <PageHeader
        title={`Good to see you, ${user.fullName.split(" ")[0]}`}
        description={`Your next ${BOARD_DAYS} days. Times are in ${profile.timezone.replace("_", " ")}.`}
        actions={
          <>
            <Link href="/availability" className="btn btn-secondary btn-sm">
              Availability
            </Link>
            <Link href="/book" className="btn btn-accent btn-sm">
              Book for a client
            </Link>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 mb-6">
        <Stat label="Upcoming" value={counts.upcomingAppointments} tone="accent" />
        <Stat
          label="Needs confirming"
          value={counts.pendingAppointments}
          tone={counts.pendingAppointments > 0 ? "warning" : "neutral"}
        />
        <Stat label="Booked this week" value={`${hoursThisWeek.toFixed(1)} h`} />
        <Stat label="Open applications" value={counts.openApplications} />
      </div>

      {pending.length > 0 ? (
        <Card className="mb-6">
          <SectionHeading
            title="Waiting on you"
            description="Clients have requested these times but nobody has confirmed them yet."
          />
          <ul className="space-y-2">
            {pending.map((appointment) => (
              <li key={appointment.id}>
                <Link
                  href={`/appointments/${appointment.id}`}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg p-3 sunken text-sm"
                  style={{ border: "1px solid var(--border)" }}
                >
                  <span>
                    <span className="font-medium">{appointment.customer.fullName}</span>
                    <span className="subtle"> · {appointment.product?.name ?? "Consultation"}</span>
                  </span>
                  <span className="subtle">
                    {formatDate(appointment.startAt, profile.timezone)} ·{" "}
                    {formatTimeRange(appointment.startAt, appointment.endAt, profile.timezone)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <div className="space-y-4">
        {days.map((day) => (
          <Card key={day.key} padded={false}>
            <div
              className="flex items-center justify-between px-5 py-3 border-b"
              style={{ borderColor: "var(--border)" }}
            >
              <h3 className="font-semibold text-sm">
                {formatDate(day.date, profile.timezone)}
                <span className="subtle font-normal ml-2">{formatRelative(day.date)}</span>
              </h3>
              <span className="subtle text-xs">
                {day.appointments.length === 0
                  ? "Clear"
                  : `${day.appointments.length} booking${day.appointments.length === 1 ? "" : "s"}`}
              </span>
            </div>

            {day.appointments.length === 0 ? (
              <p className="muted text-sm px-5 py-4">Nothing booked.</p>
            ) : (
              <ul>
                {day.appointments.map((appointment) => (
                  <li
                    key={appointment.id}
                    className="border-b last:border-b-0"
                    style={{ borderColor: "var(--border)" }}
                  >
                    <Link
                      href={`/appointments/${appointment.id}`}
                      className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm hover:bg-[var(--surface-sunken)]"
                    >
                      <span className="tnum font-medium w-36 shrink-0">
                        {formatTimeRange(appointment.startAt, appointment.endAt, profile.timezone)}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="font-medium">{appointment.customer.fullName}</span>
                        <span className="subtle block text-xs">
                          {appointment.product?.name ?? "General consultation"} ·{" "}
                          {formatDuration(
                            Math.round(
                              (appointment.endAt.getTime() - appointment.startAt.getTime()) / 60_000,
                            ),
                          )}
                        </span>
                      </span>
                      <ModeLabel mode={appointment.mode} />
                      <AppointmentStatusBadge status={appointment.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        ))}
      </div>
    </>
  );
}
